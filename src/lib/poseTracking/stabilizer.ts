/**
 * Estabilização dos pontos do corpo (MediaPipe Pose) — lógica pura, usada pela Correção ao vivo
 * e pelo Contar com câmera. Para cada quadro:
 *  1. ponto com visibilidade baixa segura a última posição confiável por até POSE_HOLD_MS e só
 *     depois é entregue como perdido (visibilidade baixa), para as regras pararem de contar;
 *  2. com a calibração feita (pessoa parada no início da série), um segmento (braço, antebraço,
 *     coxa, perna, tronco) que estica ou pula mais que SEGMENT_MAX_CHANGE do calibrado tem o ponto
 *     que pulou segurado do mesmo jeito (ex.: joelho trocado com o outro);
 *  3. os pontos aceitos passam pelo filtro One Euro (x, y, z).
 * O esqueleto é desenhado com a saída daqui, então fica firme em cima da articulação.
 */
import { ONE_EURO_DEFAULTS, OneEuroFilter, type OneEuroParams } from './oneEuro';

export interface PosePt { x: number; y: number; z?: number; visibility?: number }

/** Visibilidade mínima para um ponto ser confiável (igual à das regras). */
export const POSE_MIN_VISIBILITY = 0.5;
/** Tempo máximo segurando a última posição confiável de um ponto. */
export const POSE_HOLD_MS = 300;
/**
 * Mudança máxima de um segmento, em fração do comprimento calibrado: esticar além disto, ou pular
 * isto de um quadro para o outro, descarta o quadro para aquele ponto. Encurtar aos poucos é
 * aceito (o membro vindo na direção da câmera encurta na imagem).
 */
export const SEGMENT_MAX_CHANGE = 0.25;
/** Quadro de referência do "pulo": com menos quadros por segundo a folga cresce na mesma proporção (até 3×). */
export const SEGMENT_JUMP_FRAME_MS = 40;
/** Quadros parados necessários para calibrar. */
export const CALIBRATION_MIN_SAMPLES = 8;

/** Segmentos medidos, dos dois lados: braço, antebraço, tronco, coxa e perna. */
export const POSE_SEGMENTS: readonly (readonly [number, number])[] = [
  [11, 13], [13, 15], [11, 23], [23, 25], [25, 27],
  [12, 14], [14, 16], [12, 24], [24, 26], [26, 28],
];

/**
 * Filtro por articulação: tronco e cabeça (ombros, quadris, rosto) bem firmes; cotovelo, punho,
 * joelho, tornozelo, mãos e pés reagem mais rápido ao começo do movimento (menos atraso).
 */
export const LIMB_POINTS: ReadonlySet<number> = new Set([13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 25, 26, 27, 28, 29, 30, 31, 32]);
export const ONE_EURO_LIMBS: OneEuroParams = { minCutoff: 1.2, beta: 35, dCutoff: 1 };
/** Ponto segurado continua na direção em que ia por até este tempo (depois para), sem salto ao voltar. */
export const POSE_EXTRAPOLATE_MS = 120;
/** Deslocamento máximo previsto enquanto segura (fração da tela). */
export const POSE_EXTRAPOLATE_MAX = 0.04;

const vis = (p?: PosePt) => (p ? p.visibility ?? 1 : 0);
const median = (values: number[]) => {
  const s = [...values].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

interface Good { x: number; y: number; z: number; visibility: number; t: number; rawX: number; rawY: number; vx: number; vy: number }

export class PoseStabilizer {
  private filters: [OneEuroFilter, OneEuroFilter, OneEuroFilter][] = [];
  private good: (Good | null)[] = [];
  private lastLen: (number | null)[] = POSE_SEGMENTS.map(() => null);
  private lastT: number | null = null;
  private samples: number[][] = POSE_SEGMENTS.map(() => []);
  private calib: (number | null)[] | null = null;
  /** Pontos segurados no último quadro (para testes e diagnóstico). */
  heldPoints: number[] = [];

  constructor(private readonly params: OneEuroParams = ONE_EURO_DEFAULTS, private readonly limbParams: OneEuroParams | null = ONE_EURO_LIMBS) {}

  private paramsFor(i: number): OneEuroParams {
    return this.limbParams && LIMB_POINTS.has(i) ? this.limbParams : this.params;
  }

  get calibrated() { return this.calib != null; }
  /** Comprimentos calibrados (mesma ordem de POSE_SEGMENTS); null = não calibrado. */
  get segmentLengths(): readonly (number | null)[] | null { return this.calib; }

  /** Corpo sumiu ou a câmera trocou: esquece os filtros (a calibração fica). */
  reset() {
    this.filters = [];
    this.good = [];
    this.lastLen = POSE_SEGMENTS.map(() => null);
    this.lastT = null;
    this.heldPoints = [];
  }

  /** Nova série/posicionamento: mede os segmentos de novo. */
  clearCalibration() {
    this.calib = null;
    this.samples = POSE_SEGMENTS.map(() => []);
  }

  private length(lms: readonly PosePt[], seg: readonly [number, number], aspect: number): number | null {
    const a = lms[seg[0]], b = lms[seg[1]];
    if (vis(a) < POSE_MIN_VISIBILITY || vis(b) < POSE_MIN_VISIBILITY) return null;
    return Math.hypot((a.x - b.x) * aspect, a.y - b.y);
  }

  /** Pessoa parada no início da série: guarda os comprimentos deste quadro. `aspect` = largura ÷ altura do vídeo. */
  observeStill(lms: readonly PosePt[], aspect = 1) {
    if (this.calib) return;
    POSE_SEGMENTS.forEach((seg, i) => {
      const len = this.length(lms, seg, aspect);
      if (len != null && len > 0) this.samples[i].push(len);
    });
  }

  /** Fecha a calibração com a mediana do que foi visto parado; false = poucos quadros (sem trava de segmento). */
  lockCalibration(): boolean {
    if (this.calib) return true;
    const lengths = this.samples.map((s) => (s.length >= CALIBRATION_MIN_SAMPLES ? median(s) : null));
    this.samples = POSE_SEGMENTS.map(() => []);
    if (!lengths.some((l) => l != null)) return false;
    this.calib = lengths;
    return true;
  }

  /** Quadro bruto → pontos estabilizados. `aspect` = largura ÷ altura do vídeo. */
  push<T extends PosePt>(raw: readonly T[], tMs: number, aspect = 1): PosePt[] {
    const dt = this.lastT == null ? SEGMENT_JUMP_FRAME_MS : Math.max(1, tMs - this.lastT);
    this.lastT = tMs;
    const suspect = new Set<number>();
    raw.forEach((p, i) => { if (vis(p) < POSE_MIN_VISIBILITY) suspect.add(i); });

    // Trava por comprimento de segmento (só depois de calibrar).
    const lens = POSE_SEGMENTS.map((seg) => this.length(raw, seg, aspect));
    const bad: number[] = [];
    if (this.calib) {
      const jumpFactor = Math.min(3, Math.max(1, dt / SEGMENT_JUMP_FRAME_MS));
      POSE_SEGMENTS.forEach((seg, s) => {
        const ref = this.calib![s], len = lens[s];
        if (ref == null || len == null) return;
        const prev = this.lastLen[s];
        const stretched = len > ref * (1 + SEGMENT_MAX_CHANGE);
        const jumped = prev != null && Math.abs(len - prev) > ref * SEGMENT_MAX_CHANGE * jumpFactor;
        if (!stretched && !jumped) return;
        bad.push(s);
        // Segura a ponta que mais se afastou da última posição aceita (sem referência, as duas).
        const moved = seg.map((i) => {
          const g = this.good[i];
          return g ? Math.hypot((raw[i].x - g.rawX) * aspect, raw[i].y - g.rawY) : Infinity;
        });
        if (moved[0] >= moved[1]) suspect.add(seg[0]);
        if (moved[1] >= moved[0]) suspect.add(seg[1]);
      });
    }

    const held: number[] = [];
    const out = raw.map((p, i): PosePt => {
      const g = this.good[i] ?? null;
      if (suspect.has(i)) {
        if (g && tMs - g.t <= POSE_HOLD_MS) {
          held.push(i);
          // Continua um pouco na direção em que ia (amortecido) em vez de congelar e depois pular.
          const lead = Math.min(tMs - g.t, POSE_EXTRAPOLATE_MS) / 1000;
          const clamp = (d: number) => Math.max(-POSE_EXTRAPOLATE_MAX, Math.min(POSE_EXTRAPOLATE_MAX, d));
          return { x: g.x + clamp(g.vx * lead), y: g.y + clamp(g.vy * lead), z: g.z, visibility: g.visibility };
        }
        if (vis(p) < POSE_MIN_VISIBILITY) {
          // Perdido de verdade: entrega como veio (as regras veem a visibilidade baixa) e recomeça o filtro.
          this.good[i] = null;
          this.filters[i]?.forEach((f) => f.reset());
          return { x: p.x, y: p.y, z: p.z ?? 0, visibility: vis(p) };
        }
        // Segmento continuou diferente depois do tempo de espera: aceita a nova posição.
      }
      const pr = this.paramsFor(i);
      const f = this.filters[i] ?? (this.filters[i] = [new OneEuroFilter(pr), new OneEuroFilter(pr), new OneEuroFilter(pr)]);
      const x = f[0].filter(p.x, tMs), y = f[1].filter(p.y, tMs), z = f[2].filter(p.z ?? 0, tMs);
      const visibility = vis(p);
      // Velocidade (fração da tela por segundo), suavizada, para o ponto segurado seguir o movimento.
      const dts = g ? (tMs - g.t) / 1000 : 0;
      const vx = g && dts > 0 ? 0.5 * g.vx + 0.5 * ((x - g.x) / dts) : 0;
      const vy = g && dts > 0 ? 0.5 * g.vy + 0.5 * ((y - g.y) / dts) : 0;
      this.good[i] = { x, y, z, visibility, t: tMs, rawX: p.x, rawY: p.y, vx, vy };
      return { x, y, z, visibility };
    });

    POSE_SEGMENTS.forEach((seg, s) => {
      const len = lens[s];
      if (len == null || held.includes(seg[0]) || held.includes(seg[1])) return;
      this.lastLen[s] = len;
      // A diferença persistiu (pessoa chegou mais perto/longe): o novo comprimento vira a referência.
      if (bad.includes(s) && this.calib) this.calib[s] = len;
    });
    this.heldPoints = held;
    return out;
  }
}
