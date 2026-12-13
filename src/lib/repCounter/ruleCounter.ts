/**
 * Câmera única do treino: liga as regras da Correção ao vivo ao fluxo sem toque do
 * "Contar com câmera" (lógica pura, sem câmera nem React).
 * - `cameraModeFor` decide, pelo nome e pelo Premium, se a série é contada pelo contador
 *   simples, por uma regra (com ou sem correções) ou pela tela de tempo (prancha).
 * - `RuleSeriesCounter` deixa o contador de uma regra com a cara que o fluxo espera.
 */
import {
  VOICE_COOLDOWN_MS, normalizeDepthLevel, planRepSpeech,
  type DepthLevel, type Landmark, type Side,
} from '@/lib/liveCorrection/squatAnalysis';
import {
  TEMPO_ERROR, TEMPO_MESSAGE, applyTempoGate,
  autoFinishRepCount, markSpokenOnce, matchExerciseRule, speakableErrors, summarizeLiveReps,
  type ExerciseRule, type LiveRep, type LiveRepCounter, type LiveSessionSummary,
} from '@/lib/liveCorrection/exercises';
import { numberPhraseKey, splitSpeech, voicePhraseKey } from '@/lib/liveCorrection/voice/phrases';
import {
  END_IDLE_MS, PAUSE_FACTOR, RepCounter, summarizeSeries,
  type CameraMetrics, type RepEvent, type RepRecord, type RepStatus, type SeriesCounter,
} from './counter';
import { repExerciseFor, type RepExerciseConfig } from './exercises';
import { REP_VOICE } from './voiceLines';

/** Rep em andamento só segura o encerramento até este tempo (igual ao contador simples). */
export const RULE_ACTIVE_HOLD_MS = 8000;
/** Pontos fora do quadro por mais que isto cancelam a rep em andamento. */
export const RULE_BODY_LOST_MS = 600;

export type CameraMode =
  /** Contador simples (só conta reps). */
  | { kind: 'count'; config: RepExerciseConfig }
  /** Regra da Correção ao vivo dentro do fluxo sem toque; `corrections` = aluno Premium. */
  | { kind: 'rule'; rule: ExerciseRule; corrections: boolean; timing: RepExerciseConfig | null }
  /** Exercício de tempo (prancha): só Premium, na tela de tempo. */
  | { kind: 'timed'; rule: ExerciseRule };

/**
 * Como a câmera conta este exercício. Com Premium, a regra de correção manda; sem Premium,
 * o contador simples segue como antes e a regra (quando só ela existe) conta sem corrigir.
 */
export function cameraModeFor(exerciseName: string | null | undefined, premium: boolean): CameraMode | null {
  const rule = matchExerciseRule(exerciseName);
  const config = repExerciseFor(exerciseName);
  if (rule?.timed) return premium ? { kind: 'timed', rule } : null;
  if (rule && premium) return { kind: 'rule', rule, corrections: true, timing: config && !config.signal ? config : null };
  if (config) return { kind: 'count', config };
  if (rule) return { kind: 'rule', rule, corrections: false, timing: null };
  return null;
}

/** O que a tela entrega a cada quadro no modo regra. */
export interface RuleSample {
  lms: Landmark[];
  width: number;
  height: number;
  side: Side;
  /** Ângulo do contador simples do mesmo exercício (só para medir tempos); null/ausente = sem. */
  angle?: number | null;
}

/** Rep contada por uma regra: mantém o veredito da correção junto dos tempos. */
export interface RuleRepRecord extends RepRecord { live: LiveRep }
export type RuleRepEvent = { type: 'rep'; rep: RuleRepRecord };

export interface RuleCounterOptions {
  corrections: boolean;
  level?: unknown;
  exerciseName?: string | null;
  frontLeg?: Side;
  /** Config do contador simples do mesmo exercício: mede ida/volta para o RIR estimado. */
  timing?: Pick<RepExerciseConfig, 'concentric' | 'countAt' | 'typicalAmplitudeDeg'> | null;
}

export class RuleSeriesCounter implements SeriesCounter {
  readonly reps: RuleRepRecord[] = [];
  readonly live: LiveRepCounter;
  readonly corrections: boolean;
  smoothed = 180;
  /** Fase concêntrica dos tempos medidos; 'opening' sem tempos (nenhum RIR estimado). */
  concentric: 'closing' | 'opening' = 'opening';
  /** Há tempos de ida/volta em todas as reps (RIR estimado disponível). */
  timed = false;
  private readonly timing: RepCounter | null;
  private readonly timingConcentric: 'closing' | 'opening' | null;
  private repStartedAt: number | null = null;
  private lastSampleAt: number | null = null;
  private lastT = 0;

  constructor(readonly rule: ExerciseRule, opts: RuleCounterOptions) {
    this.corrections = opts.corrections;
    this.live = rule.createCounter(normalizeDepthLevel(opts.level), opts.frontLeg ?? 'left', opts.exerciseName);
    this.timing = opts.timing ? new RepCounter(opts.timing) : null;
    this.timingConcentric = opts.timing?.concentric ?? null;
  }

  get count(): number { return this.reps.length; }
  get completeCount(): number { return this.reps.filter((r) => r.live.complete).length; }
  get level(): DepthLevel { return this.live.level; }

  /**
   * Com correções só as completas vão para a série. Sem nenhuma completa, as contadas, menos as
   * rápidas demais ("Mais devagar" nunca conta).
   */
  savedCount(): number {
    if (!this.corrections) return this.reps.length;
    return this.completeCount || this.reps.filter((r) => !r.live.errors.includes(TEMPO_ERROR)).length;
  }

  private record(live: LiveRep, t: number): RuleRepEvent {
    const rep: RuleRepRecord = {
      n: this.reps.length + 1,
      bottomAt: this.repStartedAt ?? t,
      countedAt: t,
      closingS: Math.max(0.05, live.descentSeconds ?? 0.05),
      openingS: null,
      amplitudeDeg: 1,
      short: false,
      slow: false,
      live,
    };
    this.reps.push(rep);
    this.repStartedAt = null;
    return { type: 'rep', rep };
  }

  push(t: number, s: RuleSample): RepEvent[] {
    this.lastT = t;
    // Corpo sumiu no meio da rep: a rep em andamento não vale.
    if (this.lastSampleAt != null && t - this.lastSampleAt > RULE_BODY_LOST_MS) { this.live.abortRep(); this.repStartedAt = null; }
    this.lastSampleAt = t;
    if (this.timing && s.angle != null && Number.isFinite(s.angle)) { this.timing.push(t, s.angle); this.smoothed = this.timing.smoothed; }
    const wasInRep = this.live.inRep;
    const rep = this.live.update(s.lms, s.width, s.height, s.side, t);
    if (!wasInRep && this.live.inRep && this.repStartedAt == null) this.repStartedAt = t;
    if (!rep) return [];
    // Com correções, rep rápida demais não conta (vira incompleta e pede "Mais devagar").
    if (this.corrections) {
      const prev = this.reps[this.reps.length - 1];
      applyTempoGate(rep, this.rule, prev ? (t - prev.countedAt) / 1000 : null);
    }
    return [this.record(rep, t)];
  }

  meanIntervalS(): number | null {
    if (this.reps.length < 2) return null;
    return (this.reps[this.reps.length - 1].countedAt - this.reps[0].countedAt) / 1000 / (this.reps.length - 1);
  }

  status(t: number = this.lastT): RepStatus {
    if (!this.reps.length) return 'waiting';
    const idle = t - this.reps[this.reps.length - 1].countedAt;
    if (this.live.inRep && this.repStartedAt != null && t - this.repStartedAt < RULE_ACTIVE_HOLD_MS) return 'counting';
    // Búlgaro/afundo: a série só fecha sozinha depois de reps nas duas pernas (troca de perna leva tempo).
    if (idle >= END_IDLE_MS && autoFinishRepCount(this.rule, this.live.reps) > 0) return 'ended';
    const mean = this.meanIntervalS();
    if (mean != null && idle >= PAUSE_FACTOR * mean * 1000) return 'paused';
    return 'counting';
  }

  /** Fecha a rep que ainda esperava o topo e junta os tempos do contador simples, quando houver. */
  finish(): RuleRepRecord[] {
    const pending = this.live.flush?.();
    if (pending) this.record(pending, this.lastT);
    this.timed = false;
    this.concentric = 'opening';
    const timing = this.timing?.finish() ?? [];
    if (timing.length && this.timingConcentric) {
      const used = new Set<RepRecord>();
      let previous = -Infinity;
      const pairs = this.reps.map((r) => {
        // Rep do contador simples cujo ponto fechado caiu dentro desta rep da regra.
        const match = [...timing].reverse().find((g) => !used.has(g) && g.bottomAt > previous && g.bottomAt <= r.countedAt);
        previous = r.countedAt;
        if (match) used.add(match);
        return match ?? null;
      });
      if (pairs.every(Boolean)) {
        this.reps.forEach((r, i) => {
          const g = pairs[i]!;
          r.closingS = g.closingS; r.openingS = g.openingS; r.amplitudeDeg = g.amplitudeDeg;
        });
        this.timed = true;
        this.concentric = this.timingConcentric;
      }
    }
    return this.reps;
  }

  summary(): LiveSessionSummary {
    return summarizeLiveReps(this.reps.map((r) => r.live), this.rule.messages);
  }
}

export const isRuleRep = (rep: RepRecord): rep is RuleRepRecord => !!(rep as RuleRepRecord).live;

/** Medições da série contada por uma regra (exercise_set_logs.camera_metrics). */
export function buildRuleCameraMetrics(counter: RuleSeriesCounter, savedReps: number): CameraMetrics {
  const s = summarizeSeries(counter.reps, counter.concentric);
  const round2 = (v: number) => Math.round(v * 100) / 100;
  const base: CameraMetrics = {
    reps_detectadas: counter.reps.length,
    reps_salvas: savedReps,
    tempos: counter.timed
      ? counter.reps.map((r) => {
        const ida = counter.concentric === 'closing' ? r.closingS : r.openingS;
        const volta = counter.concentric === 'closing' ? r.openingS : r.closingS;
        return { ida: round2(ida ?? 0), volta: volta == null ? null : round2(volta) };
      })
      : [],
    amplitudes: counter.timed ? s.amplitudeRatio.map(round2) : [],
    queda_velocidade: counter.timed && s.velocityDrop != null ? round2(s.velocityDrop) : null,
    rir_estimado: counter.timed ? s.rir?.label ?? null : null,
    exercicio_config: counter.rule.id,
    regra: counter.rule.id,
    correcoes: counter.corrections,
  };
  if (!counter.corrections) return base;
  const live = counter.summary();
  return {
    ...base,
    reps_completas: live.complete,
    reps_incompletas: live.incomplete,
    erros: Object.fromEntries(live.errors.map((e) => [e.key, e.count])),
    tempo_medio_descida: live.avgDescentSeconds,
    reps_descida_rapida: live.fastDescentReps,
    nivel: counter.level,
  };
}

/** Linha de camera_sessions da série (o mesmo registro que a tela antiga da Correção ao vivo gravava). */
export function cameraSessionRow(input: {
  studentId: string; exerciseName: string; counter: RuleSeriesCounter; side: Side; startedAt: Date; endedAt: Date;
}) {
  const s = input.counter.summary();
  return {
    student_id: input.studentId,
    exercise_name: input.exerciseName,
    exercise_rule: input.counter.rule.id,
    started_at: input.startedAt.toISOString(),
    ended_at: input.endedAt.toISOString(),
    duration_seconds: Math.max(0, Math.round((input.endedAt.getTime() - input.startedAt.getTime()) / 1000)),
    total_reps: s.total,
    complete_reps: s.complete,
    incomplete_reps: s.incomplete,
    errors: Object.fromEntries(s.errors.map((e) => [e.key, e.count])),
    camera_side: input.side,
    tempo_medio_descida: s.avgDescentSeconds,
    reps_descida_rapida: s.fastDescentReps,
    depth_level: input.counter.level,
  };
}

export interface RuleRepSpeech {
  /** Áudios gravados, na ordem: número (só rep completa), correção, "Faltam duas"/"Última". */
  clips: string[];
  /** Texto do balão da tela. */
  text: string;
  /** A correção entrou na fala (reinicia o intervalo de 3 s). */
  correctionSpoken: boolean;
  tone: 'ok' | 'error';
}

/**
 * O que falar e mostrar ao fim de uma rep com correções: o número só nas completas, a
 * correção no máximo 1 a cada 3 s e os avisos de "1x por série" só uma vez (iguais à tela antiga).
 */
export function ruleRepSpeech(input: {
  rule: ExerciseRule; rep: LiveRep; completeCount: number; target: number | null;
  lastCorrectionAt: number | null; now: number; spokenOnce: Set<string>;
}): RuleRepSpeech {
  const { rule, rep, completeCount, target } = input;
  const messages: Record<string, string> = { ...rule.messages, [TEMPO_ERROR]: TEMPO_MESSAGE };
  const spoken = speakableErrors(rep.errors, rule.speakOncePerSeries, input.spokenOnce);
  // "Mais devagar" fura o intervalo de 3 s: toda rep rápida ouve o aviso.
  const lastAt = rep.errors[0] === TEMPO_ERROR ? null : input.lastCorrectionAt;
  const plan = planRepSpeech({ complete: rep.complete, errors: spoken }, completeCount, lastAt, input.now, messages);
  const clips: string[] = [];
  if (rep.complete) clips.push(numberPhraseKey(completeCount));
  if (plan.correctionSpoken) {
    markSpokenOnce(spoken, rule.speakOncePerSeries, input.spokenOnce);
    for (const e of spoken) for (const part of splitSpeech(messages[e] ?? '')) clips.push(voicePhraseKey(part));
  } else if (rep.complete && target && completeCount < target) {
    const left = target - completeCount;
    if (left === 1) clips.push(REP_VOICE.ultima.key);
    else if (left === 2) clips.push(REP_VOICE.faltamDuas.key);
  }
  return {
    clips,
    text: rep.errors.length ? rep.errors.map((e) => messages[e] ?? e).join(' · ') : 'Boa!',
    correctionSpoken: plan.correctionSpoken,
    tone: rep.errors.length ? 'error' : 'ok',
  };
}

/** Chaves de áudio das correções de uma regra (para baixar primeiro ao abrir a câmera). */
export function ruleVoiceKeys(rule: ExerciseRule): string[] {
  const out = new Set<string>();
  for (const m of [...Object.values(rule.messages), TEMPO_MESSAGE]) for (const part of splitSpeech(m)) out.add(voicePhraseKey(part));
  return [...out];
}

export { VOICE_COOLDOWN_MS };
