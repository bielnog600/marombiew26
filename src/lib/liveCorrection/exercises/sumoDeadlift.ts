/**
 * Regra "sumo_deadlift" (sumô terra, sumô terra Smith) — vista de FRENTE, corpo inteiro.
 * A rep é medida pela altura do corpo (ombros→tornozelos ÷ canela) em % da maior altura vista
 * na série (100 = em pé, quadril encaixado). Vale começar em pé ou já embaixo com a barra:
 * a primeira subida a partir do chão também conta.
 */
import {
  DEFAULT_DEPTH_LEVEL, MIN_DESCENT_SECONDS, normalizeDepthLevel,
  type DepthLevel, type Landmark, type Side,
} from '../squatAnalysis';
import { round6 } from './common';
import { LockoutHold } from './arms';
import {
  FRONT_LEGS_INSTRUCTION, FRONT_LEGS_START_HINT, frontLegMetrics, isFrontBodyVisible, isKneeCaving,
  type FrontLegMetrics,
} from './frontLegs';
import type { ExerciseRule, LiveRep, LiveRepCounter } from './types';

/** Altura do corpo abaixo disto (% da maior da série) = desceu, rep em andamento. */
export const SUMO_DL_REP_START = 85;
/** Acima disto = subiu de volta, fim da rep. */
export const SUMO_DL_REP_END = 93;
/** Pico em cima abaixo disto (% da maior altura da série) = não encaixou o quadril. */
export const SUMO_DL_MIN_LOCKOUT = 97;

export type SumoDeadliftError = 'hip_lock' | 'knee_out' | 'descent';
export const SUMO_DEADLIFT_MESSAGES: Record<SumoDeadliftError, string> = {
  hip_lock: 'Encaixa o quadril em cima',
  knee_out: 'Joelho pra fora',
  descent: 'Controla a descida',
};

export interface SumoDeadliftRep extends LiveRep {
  /** Menor altura do corpo na rep (% da maior da série). */
  bottomPercent: number;
  /** Maior altura em cima (% da maior da série). */
  topPercent: number;
}

interface Pending { min: number; descent: number | null; bottom: FrontLegMetrics | null }

export class SumoDeadliftCounter implements LiveRepCounter {
  readonly ruleId = 'sumo_deadlift' as const;
  readonly reps: SumoDeadliftRep[] = [];
  /** Maior altura do corpo vista na série (em pé). */
  private top = 0;
  /** Menor altura vista desde a última rep, fora de uma rep (para a 1ª subida a partir do chão). */
  private floor = Infinity;
  private floorMetrics: FrontLegMetrics | null = null;
  private phase: 'up' | 'down' = 'up';
  private last: number | null = null;
  private min = Infinity;
  private bottom: FrontLegMetrics | null = null;
  private bottomAt: number | null = null;
  private descentStartAt: number | null = null;
  private hold = new LockoutHold<Pending>();
  private depthLevel: DepthLevel;

  constructor(level: unknown = DEFAULT_DEPTH_LEVEL) { this.depthLevel = normalizeDepthLevel(level); }
  get level() { return this.depthLevel; }
  setDepthLevel(level: unknown) { this.depthLevel = normalizeDepthLevel(level); }
  get inRep() { return this.phase === 'down' || this.hold.active; }
  get atTop() { return !this.hold.active && this.phase === 'up' && this.last != null && this.last > SUMO_DL_REP_END; }

  reset() { this.reps.length = 0; this.top = 0; this.clear(); }
  abortRep() { this.clear(); }
  waitForStanding() { this.clear(); }
  measureSide(): Side { return 'left'; }
  update(lms: Landmark[], width: number, height: number, _side: Side, t?: number) {
    return this.push(frontLegMetrics(lms, width, height), t);
  }
  flush(): SumoDeadliftRep | null { return this.close(); }

  private clear() {
    this.phase = 'up';
    this.last = null;
    this.min = Infinity;
    this.bottom = null;
    this.bottomAt = null;
    this.descentStartAt = null;
    this.floor = Infinity;
    this.floorMetrics = null;
    this.hold.clear();
  }

  push(m: FrontLegMetrics, t?: number): SumoDeadliftRep | null {
    const now = t ?? null;
    if (m.ext > this.top) this.top = m.ext;
    const r = this.top > 0 ? (100 * m.ext) / this.top : 100;
    const prev = this.last;
    this.last = r;
    let out: SumoDeadliftRep | null = null;
    if (this.hold.active) {
      this.hold.track(r);
      if (r < SUMO_DL_REP_START || this.hold.shouldClose(r, now)) out = this.close();
    }
    if (this.phase === 'up') {
      if (m.ext < this.floor) { this.floor = m.ext; this.floorMetrics = m; }
      if (r > SUMO_DL_REP_END) this.descentStartAt = null;
      else if (now != null && prev != null && prev > SUMO_DL_REP_END) this.descentStartAt = now;
      if (r < SUMO_DL_REP_START) {
        this.phase = 'down';
        this.min = r;
        this.bottom = m;
        this.bottomAt = now;
        return out;
      }
      const floorPercent = (100 * this.floor) / this.top;
      if (!this.hold.active && r > SUMO_DL_REP_END && round6(floorPercent) < SUMO_DL_REP_START) {
        // Começou embaixo (barra no chão) e subiu: conta a primeira subida, sem tempo de descida.
        this.hold.open({ min: floorPercent, descent: null, bottom: this.floorMetrics }, r, now);
        this.floor = m.ext;
        this.floorMetrics = m;
      }
      return out;
    }
    if (r < this.min) {
      this.min = r;
      this.bottom = m;
      this.bottomAt = now;
      return out;
    }
    if (r <= SUMO_DL_REP_END) return out;
    const descent = this.descentStartAt != null && this.bottomAt != null && this.bottomAt >= this.descentStartAt
      ? Math.round((this.bottomAt - this.descentStartAt) / 10) / 100
      : null;
    this.hold.open({ min: this.min, descent, bottom: this.bottom }, r, now);
    this.phase = 'up';
    this.min = Infinity;
    this.bottom = null;
    this.bottomAt = null;
    this.descentStartAt = null;
    this.floor = m.ext;
    this.floorMetrics = m;
    return out;
  }

  private close(): SumoDeadliftRep | null {
    const taken = this.hold.take();
    if (!taken) return null;
    const { data, peak } = taken;
    const errors: SumoDeadliftError[] = [];
    const locked = round6(peak) >= SUMO_DL_MIN_LOCKOUT;
    if (!locked) errors.push('hip_lock');
    if (isKneeCaving(data.bottom)) errors.push('knee_out');
    const fastDescent = data.descent != null && data.descent < MIN_DESCENT_SECONDS;
    if (fastDescent) errors.push('descent');
    const rep: SumoDeadliftRep = {
      index: this.reps.length + 1,
      complete: locked,
      errors,
      descentSeconds: data.descent,
      fastDescent,
      bottomPercent: Math.round(data.min),
      topPercent: Math.round(peak),
    };
    this.reps.push(rep);
    return rep;
  }
}

const hint = 'subir até encaixar o quadril em cima';

export const sumoDeadliftRule: ExerciseRule = {
  id: 'sumo_deadlift',
  label: 'Sumô terra',
  keywords: ['SUMO TERRA', 'TERRA SUMO'],
  view: 'front',
  instruction: () => FRONT_LEGS_INSTRUCTION,
  silhouette: () => 'front_full',
  messages: SUMO_DEADLIFT_MESSAGES,
  minDescentSeconds: MIN_DESCENT_SECONDS,
  needsFrontLeg: false,
  levelHints: { iniciante: hint, intermediario: hint, avancado: hint, pro: hint },
  createCounter: (level) => new SumoDeadliftCounter(level),
  isBodyVisible: (lms) => isFrontBodyVisible(lms),
  skeleton: 'legs_front',
  startHint: FRONT_LEGS_START_HINT,
};
