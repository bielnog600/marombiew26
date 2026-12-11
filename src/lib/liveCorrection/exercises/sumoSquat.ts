/**
 * Regra "sumo_squat" (agachamento sumô com halter) — vista de FRENTE, corpo inteiro, pés afastados.
 * Profundidade pela altura do quadril em relação ao joelho; "Joelho pra fora" quando o joelho fecha.
 */
import {
  DEFAULT_DEPTH_LEVEL, DEPTH_LEVELS, MIN_DESCENT_SECONDS, NEAR_DEPTH_MARGIN, normalizeDepthLevel, requiredHipDepthFor,
  type DepthLevel, type Landmark, type Side,
} from '../squatAnalysis';
import { RepCycle, round6 } from './common';
import {
  FRONT_LEGS_INSTRUCTION, FRONT_LEGS_START_HINT, frontLegMetrics, isFrontBodyVisible, isKneeCaving,
  type FrontLegMetrics,
} from './frontLegs';
import type { ExerciseRule, LiveRep, LiveRepCounter } from './types';

/**
 * Sinal da rep = −hipDepth × 100 (≈ 90–110 em pé com os pés afastados, 0 = quadril na altura do joelho).
 * Abaixo disto = começou a descer.
 */
export const SUMO_SQUAT_REP_START = 65;
/** Acima disto = subiu de volta, fim da rep. */
export const SUMO_SQUAT_REP_END = 80;

export type SumoSquatError = 'depth' | 'depth_near' | 'knee_out' | 'descent';
export const SUMO_SQUAT_MESSAGES: Record<SumoSquatError, string> = {
  depth: 'Desce mais',
  depth_near: 'Desce um pouco mais',
  knee_out: 'Joelho pra fora',
  descent: 'Controla a descida',
};

/** Completa = quadril chegou ao exigido pelo nível (mesmos níveis do agachamento); faltou até 0,10 = "quase". */
export function judgeSumoSquatDepth(maxHipDepth: number, level: unknown = DEFAULT_DEPTH_LEVEL) {
  const required = requiredHipDepthFor(level);
  const d = round6(maxHipDepth);
  if (d >= required) return { deepEnough: true, near: false };
  return { deepEnough: false, near: d >= round6(required - NEAR_DEPTH_MARGIN) };
}

export interface SumoSquatRep extends LiveRep {
  maxHipDepth: number;
  bottomKneeOut: number;
}

export class SumoSquatCounter implements LiveRepCounter {
  readonly ruleId = 'sumo_squat' as const;
  readonly reps: SumoSquatRep[] = [];
  private cycle = new RepCycle(SUMO_SQUAT_REP_START, SUMO_SQUAT_REP_END);
  private bottom: FrontLegMetrics | null = null;
  private depthLevel: DepthLevel;

  constructor(level: unknown = DEFAULT_DEPTH_LEVEL) { this.depthLevel = normalizeDepthLevel(level); }
  get level() { return this.depthLevel; }
  setDepthLevel(level: unknown) { this.depthLevel = normalizeDepthLevel(level); }
  get inRep() { return this.cycle.inRep; }
  get atTop() { return this.cycle.atTop; }

  reset() { this.cycle.reset(); this.reps.length = 0; this.bottom = null; }
  abortRep() { this.cycle.abort(); this.bottom = null; }
  waitForStanding() { this.abortRep(); }
  /** De frente os dois lados contam; o lado só serve para o "parado". */
  measureSide(): Side { return 'left'; }
  update(lms: Landmark[], width: number, height: number, _side: Side, t?: number) {
    return this.push(frontLegMetrics(lms, width, height), t);
  }

  push(m: FrontLegMetrics, t?: number): SumoSquatRep | null {
    const ev = this.cycle.step(-m.hipDepth * 100, t);
    if (ev === 'start' || ev === 'bottom') this.bottom = m;
    if (ev !== 'end') return null;
    const maxDepth = -this.cycle.minAngle / 100;
    const errors: SumoSquatError[] = [];
    const { deepEnough, near } = judgeSumoSquatDepth(maxDepth, this.depthLevel);
    if (!deepEnough) errors.push(near ? 'depth_near' : 'depth');
    if (isKneeCaving(this.bottom)) errors.push('knee_out');
    const descentSeconds = this.cycle.descentSeconds();
    const fastDescent = descentSeconds != null && descentSeconds < MIN_DESCENT_SECONDS;
    if (fastDescent) errors.push('descent');
    const rep: SumoSquatRep = {
      index: this.reps.length + 1,
      complete: deepEnough,
      errors,
      descentSeconds,
      fastDescent,
      maxHipDepth: Math.round(maxDepth * 100) / 100,
      bottomKneeOut: Math.round((this.bottom?.kneeOut ?? 0) * 100) / 100,
    };
    this.reps.push(rep);
    this.cycle.finish();
    this.bottom = null;
    return rep;
  }
}

export const sumoSquatRule: ExerciseRule = {
  id: 'sumo_squat',
  label: 'Agachamento sumô',
  keywords: ['SUMO'],
  // "SUMÔ TERRA" é o levantamento terra (regra própria).
  excludeKeywords: ['TERRA'],
  view: 'front',
  instruction: () => FRONT_LEGS_INSTRUCTION,
  silhouette: () => 'front_full',
  messages: SUMO_SQUAT_MESSAGES,
  minDescentSeconds: MIN_DESCENT_SECONDS,
  needsFrontLeg: false,
  levelHints: Object.fromEntries(
    (Object.keys(DEPTH_LEVELS) as DepthLevel[]).map((l) => [l, DEPTH_LEVELS[l].hint]),
  ) as Record<DepthLevel, string>,
  createCounter: (level) => new SumoSquatCounter(level),
  isBodyVisible: (lms) => isFrontBodyVisible(lms),
  skeleton: 'legs_front',
  startHint: FRONT_LEGS_START_HINT,
};
