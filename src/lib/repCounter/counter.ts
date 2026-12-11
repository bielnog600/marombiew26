/**
 * Contar com câmera — contagem de reps a partir do ângulo de uma articulação.
 * Puro (sem câmera): recebe (tempo em ms, ângulo em graus) e devolve reps, tempos e alertas.
 * A rep é um mínimo do ângulo suavizado com proeminência ≥ 30% da amplitude típica.
 */
import type { RepExerciseConfig } from './exercises';

/** Janela da média móvel do ângulo. */
export const SMOOTH_WINDOW_MS = 180;
/** Proeminência mínima = esta fração da amplitude típica. */
export const PROMINENCE_FRACTION = 0.3;
/** Piso da proeminência (graus): tremida nunca conta. */
export const MIN_PROMINENCE_DEG = 10;
/** Espaçamento mínimo entre reps. */
export const MIN_REP_GAP_MS = 1000;
/** Rep curta: amplitude abaixo desta fração da mediana. */
export const SHORT_REP_FRACTION = 0.7;
/** Ficando lento: concêntrica ≥ este fator × mediana das reps 2–5, a partir da 5ª. */
export const SLOW_FACTOR = 1.5;
export const SLOW_FROM_REP = 5;
/** Pausa: próxima rep não vem em 1,5× o intervalo médio. */
export const PAUSE_FACTOR = 1.5;
/** Série encerrada: sem nova rep por 4 s. */
export const END_IDLE_MS = 4000;
/** Movimento em andamento só segura o encerramento até este tempo. */
const ACTIVE_HOLD_MS = 8000;
/** Volta: conta a rep (agachamento) ao recuperar esta fração da descida. */
const RETURN_FRACTION = 0.7;
/** Topo estável por este tempo fecha a medição da volta. */
const PLATEAU_MS = 300;

export interface RepRecord {
  n: number;
  /** Momento do ponto fechado (ms). */
  bottomAt: number;
  /** Momento em que a rep foi contada (ms). */
  countedAt: number;
  /** Tempo fechando a articulação (s). */
  closingS: number;
  /** Tempo abrindo a articulação (s); null enquanto a volta não terminou. */
  openingS: number | null;
  /** Amplitude em graus. */
  amplitudeDeg: number;
  short: boolean;
  slow: boolean;
}

export type RepEvent =
  | { type: 'rep'; rep: RepRecord }
  | { type: 'short'; rep: RepRecord }
  | { type: 'slow'; rep: RepRecord; concentricS: number; baselineS: number };

export type RepStatus = 'waiting' | 'counting' | 'paused' | 'ended';

/** O que o fluxo sem toque precisa de um contador de série (o simples ou o de uma regra de correção). */
export interface SeriesCounter {
  readonly reps: RepRecord[];
  readonly count: number;
  /** Último valor do sinal (curva da tela). */
  smoothed: number;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  push(t: number, sample: any): RepEvent[];
  status(t?: number): RepStatus;
  finish(): RepRecord[];
  meanIntervalS(): number | null;
  /** Reps que vão para a série ao salvar; sem isto, todas as contadas. */
  savedCount?(): number;
}

export const median = (values: number[]): number => {
  if (!values.length) return 0;
  const s = [...values].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

type Sample = { t: number; a: number };

export class RepCounter implements SeriesCounter {
  readonly reps: RepRecord[] = [];
  private window: Sample[] = [];
  private phase: 'open' | 'closing' = 'open';
  private topA = -Infinity;
  /** Última vez perto do topo (início da descida). */
  private leaveT = 0;
  private topReachedT = 0;
  private botA = Infinity;
  private botT = 0;
  private lastNearBottomT = 0;
  private closingStartT = 0;
  private closingTraj: Sample[] = [];
  private openTraj: Sample[] = [];
  /** Rep cuja volta ainda está sendo medida. */
  private openRep: RepRecord | null = null;
  private openRepCounted = true;
  private openRepStartT = 0;
  private openRepBottomA = 0;
  private lastBottomT: number | null = null;
  private lastT = 0;
  /** Último ângulo suavizado (curva da tela). */
  smoothed = 180;

  constructor(private readonly cfg: Pick<RepExerciseConfig, 'concentric' | 'countAt' | 'typicalAmplitudeDeg'>) {}

  get count(): number { return this.reps.length; }

  private typicalAmplitude(): number {
    return this.reps.length ? median(this.reps.map((r) => r.amplitudeDeg)) : this.cfg.typicalAmplitudeDeg;
  }
  private prominence(): number {
    return Math.max(MIN_PROMINENCE_DEG, PROMINENCE_FRACTION * this.typicalAmplitude());
  }

  concentricOf(rep: RepRecord): number | null {
    return this.cfg.concentric === 'closing' ? rep.closingS : rep.openingS;
  }

  /** Mediana da concêntrica das reps 2–5 (referência do "ficando lento"). */
  baselineConcentric(): number | null {
    const base = this.reps.slice(1, 5).map((r) => this.concentricOf(r)).filter((v): v is number => v != null && v > 0);
    return base.length ? median(base) : null;
  }

  private count_(rep: RepRecord, t: number, events: RepEvent[]) {
    rep.n = this.reps.length + 1;
    rep.countedAt = t;
    this.reps.push(rep);
    events.push({ type: 'rep', rep });
    if (this.reps.length >= 3) {
      const med = median(this.reps.map((r) => r.amplitudeDeg));
      if (med > 0 && rep.amplitudeDeg < SHORT_REP_FRACTION * med) { rep.short = true; events.push({ type: 'short', rep }); }
    }
    this.checkSlow(rep, events);
  }

  private checkSlow(rep: RepRecord, events: RepEvent[]) {
    if (rep.slow || rep.n < SLOW_FROM_REP) return;
    const c = this.concentricOf(rep);
    const base = this.baselineConcentric();
    if (c == null || base == null) return;
    if (c >= SLOW_FACTOR * base) { rep.slow = true; events.push({ type: 'slow', rep, concentricS: c, baselineS: base }); }
  }

  /** Fecha (ou atualiza) o tempo da volta da rep em medição. */
  private measureOpening(events: RepEvent[]) {
    const rep = this.openRep;
    if (!rep || !this.openTraj.length) return;
    const margin = Math.max(3, 0.15 * this.prominence());
    const first = this.openTraj.find((s) => s.a >= this.topA - margin) ?? this.openTraj[this.openTraj.length - 1];
    rep.openingS = Math.max(0.05, (first.t - this.openRepStartT) / 1000);
    if (this.openRepCounted) this.checkSlow(rep, events);
  }

  /** Alimenta um quadro. Tempo em ms (monotônico), ângulo em graus. */
  push(t: number, rawAngle: number): RepEvent[] {
    const events: RepEvent[] = [];
    if (!Number.isFinite(rawAngle)) return events;
    this.lastT = t;
    this.window.push({ t, a: rawAngle });
    while (this.window.length > 1 && t - this.window[0].t > SMOOTH_WINDOW_MS) this.window.shift();
    const a = this.window.reduce((sum, s) => sum + s.a, 0) / this.window.length;
    this.smoothed = a;
    const thr = this.prominence();
    const margin = Math.max(3, 0.15 * thr);

    if (this.phase === 'open') {
      if (a > this.topA) { this.topA = a; this.topReachedT = t; }
      if (a >= this.topA - margin) this.leaveT = t;
      if (this.openRep) {
        if (this.openTraj.length < 900) this.openTraj.push({ t, a });
        if (!this.openRepCounted && a - this.openRepBottomA >= RETURN_FRACTION * this.openRep.amplitudeDeg) {
          this.openRepCounted = true;
          this.count_(this.openRep, t, events);
        }
        if (t - this.topReachedT >= PLATEAU_MS) this.measureOpening(events);
      }
      if (this.topA - a >= thr) {
        // Começou a fechar: a volta anterior termina aqui.
        this.measureOpening(events);
        this.openRep = null; this.openTraj = [];
        this.phase = 'closing';
        this.closingStartT = this.leaveT;
        this.botA = a; this.botT = t; this.lastNearBottomT = t;
        this.closingTraj = [{ t, a }];
      }
      return events;
    }

    // Fechando: procura o mínimo.
    this.closingTraj.push({ t, a });
    if (a < this.botA) { this.botA = a; this.botT = t; }
    if (a <= this.botA + margin) this.lastNearBottomT = t;
    if (a - this.botA >= thr) {
      const amplitude = this.topA - this.botA;
      const firstNear = this.closingTraj.find((s) => s.a <= this.botA + margin) ?? { t: this.botT, a: this.botA };
      const tooSoon = this.lastBottomT != null && this.botT - this.lastBottomT < MIN_REP_GAP_MS;
      this.phase = 'open';
      this.topA = a; this.topReachedT = t; this.leaveT = t;
      this.openTraj = [{ t, a }];
      if (tooSoon) { this.openRep = null; return events; }
      this.lastBottomT = this.botT;
      const rep: RepRecord = {
        n: 0, bottomAt: this.botT, countedAt: t,
        closingS: Math.max(0.05, (firstNear.t - this.closingStartT) / 1000),
        openingS: null, amplitudeDeg: amplitude, short: false, slow: false,
      };
      this.openRep = rep;
      this.openRepStartT = this.lastNearBottomT;
      this.openRepBottomA = this.botA;
      if (this.cfg.countAt === 'bottom') { this.openRepCounted = true; this.count_(rep, t, events); }
      else this.openRepCounted = false;
    }
    return events;
  }

  /** Intervalo médio entre reps (s); null com menos de 2. */
  meanIntervalS(): number | null {
    if (this.reps.length < 2) return null;
    return (this.reps[this.reps.length - 1].countedAt - this.reps[0].countedAt) / 1000 / (this.reps.length - 1);
  }

  /** Estado da série no instante `t`. */
  status(t: number = this.lastT): RepStatus {
    if (!this.reps.length) return 'waiting';
    const last = this.reps[this.reps.length - 1];
    const idle = t - last.countedAt;
    const moving = (this.phase === 'closing' && t - this.closingStartT < ACTIVE_HOLD_MS)
      || (this.openRep != null && !this.openRepCounted && t - this.openRep.bottomAt < ACTIVE_HOLD_MS);
    if (moving) return 'counting';
    if (idle >= END_IDLE_MS) return 'ended';
    const mean = this.meanIntervalS();
    if (mean != null && idle >= PAUSE_FACTOR * mean * 1000) return 'paused';
    return 'counting';
  }

  /** Fecha medições pendentes (botão Encerrar / fim automático). */
  finish(): RepRecord[] {
    this.measureOpening([]);
    return this.reps;
  }
}

/* ───────────── Resumo da série ───────────── */

export interface RirEstimate { label: string; value: number }

/** Queda de velocidade → RIR estimado (sempre apresentado como estimativa). */
export function rirFromVelocityDrop(drop: number | null): RirEstimate | null {
  if (drop == null || !Number.isFinite(drop)) return null;
  if (drop < 0.2) return { label: '3+', value: 3 };
  if (drop < 0.35) return { label: '2–3', value: 2 };
  if (drop < 0.5) return { label: '1–2', value: 1 };
  return { label: '0–1', value: 0 };
}

export interface RepSeriesSummary {
  reps: number;
  /** Concêntrica de cada rep (s); null quando não medida. */
  concentricS: (number | null)[];
  /** Velocidade de cada rep ÷ melhor das reps 2–5 (0–1+). */
  relativeSpeed: (number | null)[];
  /** Amplitude de cada rep ÷ mediana da série. */
  amplitudeRatio: number[];
  avgConcentricS: number | null;
  avgAmplitudeRatio: number | null;
  /** Queda de velocidade da última rep (0–1); null sem dados. */
  velocityDrop: number | null;
  rir: RirEstimate | null;
  durationS: number;
  meanIntervalS: number | null;
  slowReps: number[];
  shortReps: number[];
}

export function summarizeSeries(reps: RepRecord[], concentric: 'closing' | 'opening'): RepSeriesSummary {
  const conc = reps.map((r) => (concentric === 'closing' ? r.closingS : r.openingS));
  const speed = reps.map((r, i) => (conc[i] ? r.amplitudeDeg / (conc[i] as number) : null));
  const refIdx = reps.length >= 2 ? [1, 2, 3, 4] : [0];
  const best = Math.max(0, ...refIdx.map((i) => speed[i] ?? 0));
  const relativeSpeed = speed.map((v) => (v != null && best > 0 ? v / best : null));
  const med = median(reps.map((r) => r.amplitudeDeg));
  const amplitudeRatio = reps.map((r) => (med > 0 ? r.amplitudeDeg / med : 1));
  const known = conc.filter((v): v is number => v != null);
  let velocityDrop: number | null = null;
  if (reps.length >= 3) {
    for (let i = reps.length - 1; i >= 0; i--) {
      if (relativeSpeed[i] != null) { velocityDrop = Math.max(0, 1 - (relativeSpeed[i] as number)); break; }
    }
  }
  const first = reps[0], last = reps[reps.length - 1];
  return {
    reps: reps.length,
    concentricS: conc,
    relativeSpeed,
    amplitudeRatio,
    avgConcentricS: known.length ? known.reduce((a, b) => a + b, 0) / known.length : null,
    avgAmplitudeRatio: reps.length ? amplitudeRatio.reduce((a, b) => a + b, 0) / reps.length : null,
    velocityDrop,
    rir: rirFromVelocityDrop(velocityDrop),
    durationS: first && last ? Math.max(0, (last.countedAt - first.bottomAt) / 1000 + first.closingS) : 0,
    meanIntervalS: reps.length >= 2 ? (last.countedAt - first.countedAt) / 1000 / (reps.length - 1) : null,
    slowReps: reps.filter((r) => r.slow).map((r) => r.n),
    shortReps: reps.filter((r) => r.short).map((r) => r.n),
  };
}

/** Conteúdo de exercise_set_logs.camera_metrics. */
export interface CameraMetrics {
  reps_detectadas: number;
  reps_salvas: number;
  /** Por rep: tempo de ida e volta (s). */
  tempos: { ida: number; volta: number | null }[];
  /** Por rep: amplitude ÷ mediana da série. */
  amplitudes: number[];
  queda_velocidade: number | null;
  rir_estimado: string | null;
  exercicio_config: string;
  /** Regra da Correção ao vivo usada na contagem (ausente = contador simples). */
  regra?: string;
  /** A série foi contada com correções (aluno Premium). */
  correcoes?: boolean;
  /** Só com correções: reps completas/incompletas, erros por chave, descida e nível. */
  reps_completas?: number;
  reps_incompletas?: number;
  erros?: Record<string, number>;
  tempo_medio_descida?: number | null;
  reps_descida_rapida?: number;
  nivel?: string;
}

const round2 = (v: number) => Math.round(v * 100) / 100;

export function buildCameraMetrics(reps: RepRecord[], cfg: Pick<RepExerciseConfig, 'id' | 'concentric'>, savedReps: number): CameraMetrics {
  const s = summarizeSeries(reps, cfg.concentric);
  return {
    reps_detectadas: reps.length,
    reps_salvas: savedReps,
    // Ida = concêntrica; volta = a outra fase.
    tempos: reps.map((r) => {
      const ida = cfg.concentric === 'closing' ? r.closingS : r.openingS;
      const volta = cfg.concentric === 'closing' ? r.openingS : r.closingS;
      return { ida: round2(ida ?? 0), volta: volta == null ? null : round2(volta) };
    }),
    amplitudes: s.amplitudeRatio.map(round2),
    queda_velocidade: s.velocityDrop == null ? null : round2(s.velocityDrop),
    rir_estimado: s.rir?.label ?? null,
    exercicio_config: cfg.id,
  };
}

/* ───────────── Meta e frases ───────────── */

/** "6-8" → { min: 6, max: 8 }; "10" → { min: 10, max: 10 }; tempo/sem número → null. */
export function targetRepRange(reps: string | null | undefined): { min: number; max: number } | null {
  if (!reps) return null;
  const text = String(reps).toLowerCase();
  if (/\d\s*(s|seg|segundos?|min|minutos?)\b/.test(text) || /["'″]/.test(text)) return null;
  const nums = (text.match(/\d+/g) ?? []).map(Number).filter((n) => n > 0 && n <= 100);
  if (!nums.length) return null;
  return { min: Math.min(...nums), max: Math.max(...nums) };
}

/** Frase curta comparando com a meta do plano. */
export function targetComparison(done: number, range: { min: number; max: number } | null): string {
  if (!range) return `Fez ${done} ${done === 1 ? 'rep' : 'reps'}.`;
  const meta = range.min === range.max ? `${range.max}` : `${range.min}–${range.max}`;
  if (done < range.min) return `Meta ${meta} · fez ${done}. ${range.min - done === 1 ? 'Faltou 1.' : `Faltaram ${range.min - done}.`}`;
  if (done > range.max) return `Meta ${meta} · fez ${done}. ${done - range.max} acima da meta.`;
  return `Meta ${meta} · fez ${done}. Dentro da meta.`;
}

const WORDS = ['zero', 'um', 'dois', 'três', 'quatro', 'cinco', 'seis', 'sete', 'oito', 'nove', 'dez', 'onze', 'doze', 'treze', 'catorze', 'quinze', 'dezesseis', 'dezessete', 'dezoito', 'dezenove', 'vinte'];
export const numberWord = (n: number): string => (n >= 0 && n <= 20 && Number.isInteger(n) ? WORDS[n] : String(n));

/** O que a voz fala ao contar a rep `n` (meta opcional). Só o número, mais um aviso curto. */
export function repSpeech(n: number, target: number | null): string {
  const num = numberWord(n);
  if (!target || n >= target) return num;
  const left = target - n;
  if (left === 1) return `${num}. Última`;
  if (left === 2) return `${num}. Faltam duas`;
  if (target >= 4 && n === Math.ceil(target / 2)) return `${num}. Passou da metade`;
  return num;
}

export function slowSpeech(n: number, target: number | null): string {
  const left = target ? target - n : 0;
  if (left <= 0) return 'Ficando lento';
  return `Ficando lento, ${left === 1 ? 'falta uma' : `faltam ${left === 2 ? 'duas' : numberWord(left)}`}`;
}

/** "Boa. Descansa três minutos" */
export function restSpeech(seconds: number): string {
  if (!seconds || seconds <= 0) return 'Boa';
  const m = Math.floor(seconds / 60), s = Math.round(seconds % 60);
  const min = m === 1 ? 'um minuto' : m > 1 ? `${numberWord(m)} minutos` : '';
  const sec = s === 30 && m ? 'meio' : s ? `${s} segundos` : '';
  return `Boa. Descansa ${[min, sec].filter(Boolean).join(' e ')}`;
}

export const formatSecondsPt = (v: number | null | undefined): string =>
  v == null ? '—' : `${v.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} s`;
