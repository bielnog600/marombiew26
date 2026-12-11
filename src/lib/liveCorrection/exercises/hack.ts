/**
 * Regra "hack" (hack machine) — vista lateral, corpo inteiro, costas apoiadas na máquina.
 * Mede só o joelho (quadril-joelho-tornozelo): a máquina é inclinada, então a altura do quadril
 * na imagem não vale como no agachamento livre, e a inclinação do tronco não é cobrada.
 */
import {
  DEFAULT_DEPTH_LEVEL, SIDE_POINTS, angleAt, normalizeDepthLevel, pickSide, toPx,
  type DepthLevel, type Landmark, type Side,
} from '../squatAnalysis';
import { RepCycle, round6 } from './common';
import { LockoutHold } from './arms';
import type { ExerciseRule, LiveRep, LiveRepCounter } from './types';

/** Joelho abaixo disto = começou a descer. */
export const HACK_REP_START_KNEE_ANGLE = 150;
/** Joelho acima disto = subiu de volta, fim da rep. */
export const HACK_REP_END_KNEE_ANGLE = 165;
/** Menor ângulo do joelho exigido, por nível (90° ≈ coxa paralela à plataforma). */
export const HACK_MAX_BOTTOM_KNEE: Record<DepthLevel, number> = {
  iniciante: 100,
  intermediario: 90,
  avancado: 80,
  pro: 70,
};
/** Faltou até isto (graus) = "Desce um pouco mais" (continua incompleta). */
export const HACK_NEAR_MARGIN = 10;
/** Maior ângulo no topo acima disto = "Não trava o joelho" (aviso). */
export const HACK_MAX_TOP_KNEE = 175;
/** Descida mais rápida que isto (s) = "Controla a descida". */
export const HACK_MIN_DESCENT_SECONDS = 1.5;

export type HackError = 'hack_low' | 'hack_near' | 'knee_lock' | 'descent';
export const HACK_MESSAGES: Record<HackError, string> = {
  hack_low: 'Desce mais',
  hack_near: 'Desce um pouco mais',
  knee_lock: 'Não trava o joelho',
  descent: 'Controla a descida',
};

export const HACK_INSTRUCTION = 'Coloca o celular no chão, ao lado da máquina, com o corpo inteiro aparecendo';

export function hackKneeAngle(lms: Landmark[], width: number, height: number, side: Side): number {
  const p = SIDE_POINTS[side];
  return angleAt(toPx(lms[p.hip], width, height), toPx(lms[p.knee], width, height), toPx(lms[p.ankle], width, height));
}

export function judgeHackDepth(minKnee: number, level: unknown = DEFAULT_DEPTH_LEVEL) {
  const required = HACK_MAX_BOTTOM_KNEE[normalizeDepthLevel(level)];
  const m = round6(minKnee);
  if (m <= required) return { deepEnough: true, near: false };
  return { deepEnough: false, near: m <= required + HACK_NEAR_MARGIN };
}

export interface HackRep extends LiveRep {
  minKneeAngle: number;
  topKneeAngle: number;
}

interface Pending { min: number; descent: number | null }

export class HackCounter implements LiveRepCounter {
  readonly ruleId = 'hack' as const;
  readonly reps: HackRep[] = [];
  private cycle = new RepCycle(HACK_REP_START_KNEE_ANGLE, HACK_REP_END_KNEE_ANGLE);
  private hold = new LockoutHold<Pending>();
  private depthLevel: DepthLevel;

  constructor(level: unknown = DEFAULT_DEPTH_LEVEL) { this.depthLevel = normalizeDepthLevel(level); }
  get level() { return this.depthLevel; }
  setDepthLevel(level: unknown) { this.depthLevel = normalizeDepthLevel(level); }
  /** Também enquanto o topo da rep ainda não assentou. */
  get inRep() { return this.cycle.inRep || this.hold.active; }
  get atTop() { return !this.hold.active && this.cycle.atTop; }

  reset() { this.cycle.reset(); this.reps.length = 0; this.hold.clear(); }
  abortRep() { this.cycle.abort(); this.hold.clear(); }
  waitForStanding() { this.abortRep(); }
  measureSide(lms: Landmark[]): Side { return pickSide(lms); }
  update(lms: Landmark[], width: number, height: number, side: Side, t?: number) {
    return this.push(hackKneeAngle(lms, width, height, side), t);
  }

  flush(): HackRep | null { return this.close(); }

  push(kneeAngle: number, t?: number): HackRep | null {
    const now = t ?? null;
    const ev = this.cycle.step(kneeAngle, t);
    let out: HackRep | null = null;
    if (this.hold.active) {
      this.hold.track(kneeAngle);
      if (ev === 'start' || this.hold.shouldClose(kneeAngle, now)) out = this.close();
    }
    if (ev === 'end') {
      this.hold.open({ min: this.cycle.minAngle, descent: this.cycle.descentSeconds() }, kneeAngle, now);
      this.cycle.finish();
    }
    return out;
  }

  private close(): HackRep | null {
    const taken = this.hold.take();
    if (!taken) return null;
    const { data, peak } = taken;
    const errors: HackError[] = [];
    const { deepEnough, near } = judgeHackDepth(data.min, this.depthLevel);
    if (!deepEnough) errors.push(near ? 'hack_near' : 'hack_low');
    if (round6(peak) > HACK_MAX_TOP_KNEE) errors.push('knee_lock');
    const fastDescent = data.descent != null && data.descent < HACK_MIN_DESCENT_SECONDS;
    if (fastDescent) errors.push('descent');
    const rep: HackRep = {
      index: this.reps.length + 1,
      complete: deepEnough,
      errors,
      descentSeconds: data.descent,
      fastDescent,
      minKneeAngle: Math.round(data.min),
      topKneeAngle: Math.round(peak),
    };
    this.reps.push(rep);
    return rep;
  }
}

export const hackRule: ExerciseRule = {
  id: 'hack',
  label: 'Hack machine',
  keywords: ['HACK MACHINE', 'HACK'],
  // "GÊMEOS NO HACK" é panturrilha e "GOOD MORNING HACK" é outro movimento.
  excludeKeywords: ['GEMEOS', 'PANTURRILHA', 'GOOD MORNING'],
  view: 'side',
  instruction: () => HACK_INSTRUCTION,
  silhouette: () => 'standing',
  messages: HACK_MESSAGES,
  minDescentSeconds: HACK_MIN_DESCENT_SECONDS,
  needsFrontLeg: false,
  levelHints: {
    iniciante: `joelho até ${HACK_MAX_BOTTOM_KNEE.iniciante}°`,
    intermediario: `joelho até ${HACK_MAX_BOTTOM_KNEE.intermediario}° (coxa paralela)`,
    avancado: `joelho até ${HACK_MAX_BOTTOM_KNEE.avancado}°`,
    pro: `joelho até ${HACK_MAX_BOTTOM_KNEE.pro}°`,
  },
  createCounter: (level) => new HackCounter(level),
  // "Não trava o joelho" é aviso: fala no máximo 1x por série.
  speakOncePerSeries: ['knee_lock'],
};
