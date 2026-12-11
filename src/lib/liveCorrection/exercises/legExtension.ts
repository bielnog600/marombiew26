/**
 * Regra "leg_extension" (cadeira extensora) — vista lateral, sentado na máquina.
 * Exige quadril, joelho e tornozelo do lado mais próximo (igual ao leg press).
 */
import type { Side } from '../squatAnalysis';
import { arePointsVisible, nameHasKeyword, normalizeExerciseName } from './common';
import { AngleRuleCounter, hipHeightOf, kneeAngleOf, visibleSides, type AngleRuleSpec } from './angleRule';
import { LEG_PRESS_INSTRUCTION, legPressPoints, legPressRule, pickLegSide } from './legPress';
import type { ExerciseRule } from './types';

/** Joelho (quadril-joelho-tornozelo) acima disto = começou a estender. */
export const LEG_EXT_REP_START_KNEE_ANGLE = 125;
/** Joelho abaixo disto = voltou, fim da rep. */
export const LEG_EXT_REP_END_KNEE_ANGLE = 110;
/** Maior ângulo do joelho a partir disto = completa (quase reto). */
export const LEG_EXT_MIN_TOP_KNEE = 160;
/** Faltou até isto (graus) = "Estica um pouco mais". */
export const LEG_EXT_NEAR_MARGIN = 10;
/** Quadril subindo mais que isto (fração da coxa) na rep = "Quadril no banco". */
export const LEG_EXT_MAX_HIP_LIFT = 0.12;
/** Volta (do topo até dobrar) mais rápida que isto (s) = "Controla a volta". */
export const LEG_EXT_MIN_RETURN_SECONDS = 1.5;

export type LegExtensionError = 'ext_low' | 'ext_near' | 'ext_hip' | 'ext_return';
export const LEG_EXT_MESSAGES: Record<LegExtensionError, string> = {
  ext_low: 'Estica o joelho todo',
  ext_near: 'Estica um pouco mais',
  ext_hip: 'Quadril no banco',
  ext_return: 'Controla a volta',
};

/** Unilateral: vale a perna que estende (a outra fica parada dobrada). */
export const isUnilateralName = (name: string | null | undefined) => {
  const n = normalizeExerciseName(name);
  return nameHasKeyword(n, 'UNIL') || nameHasKeyword(n, 'ALTERNAND');
};

export function legExtensionSpec(exerciseName?: string | null): AngleRuleSpec {
  const unilateral = isUnilateralName(exerciseName);
  return {
    ruleId: 'leg_extension',
    direction: 'opening',
    start: LEG_EXT_REP_START_KNEE_ANGLE,
    end: LEG_EXT_REP_END_KNEE_ANGLE,
    target: LEG_EXT_MIN_TOP_KNEE,
    nearMargin: LEG_EXT_NEAR_MARGIN,
    farError: 'ext_low',
    nearError: 'ext_near',
    checks: [{ error: 'ext_hip', failed: (ctx) => !!ctx.aux.hip && ctx.aux.hip.start - ctx.aux.hip.min > LEG_EXT_MAX_HIP_LIFT }],
    tempo: { phase: 'return', minSeconds: LEG_EXT_MIN_RETURN_SECONDS, error: 'ext_return' },
    measureSide: pickLegSide,
    frame: (lms, w, h, side) => {
      const sides: Side[] = unilateral ? visibleSides(lms, side, legPressPoints) : [side];
      return { signal: Math.max(...sides.map((s) => kneeAngleOf(lms, w, h, s))), aux: { hip: hipHeightOf(lms, w, h, side) } };
    },
  };
}

const hint = `joelho até ${LEG_EXT_MIN_TOP_KNEE}° em cima`;

export const legExtensionRule: ExerciseRule = {
  id: 'leg_extension',
  label: 'Cadeira extensora',
  keywords: ['EXTENSORA'],
  view: 'side',
  instruction: () => LEG_PRESS_INSTRUCTION,
  silhouette: () => 'leg_press',
  messages: LEG_EXT_MESSAGES,
  minDescentSeconds: LEG_EXT_MIN_RETURN_SECONDS,
  needsFrontLeg: false,
  levelHints: { iniciante: hint, intermediario: hint, avancado: hint, pro: hint },
  createCounter: (level, _leg, name) => new AngleRuleCounter(legExtensionSpec(name), level),
  isBodyVisible: (lms, side) => arePointsVisible(lms, legPressPoints(side)),
  lostMessage: legPressRule.lostMessage,
  stillPoints: legPressRule.stillPoints,
  stillScale: legPressRule.stillScale,
  startHint: legPressRule.startHint,
  speakOncePerSeries: ['ext_hip'],
};
