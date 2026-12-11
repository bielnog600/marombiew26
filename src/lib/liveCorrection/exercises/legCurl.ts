/**
 * Regra "leg_curl" (cadeira flexora, mesa flexora, flexora em pé/unilateral) — vista lateral.
 * Exige quadril, joelho e tornozelo do lado mais próximo.
 */
import type { Side } from '../squatAnalysis';
import { arePointsVisible, nameHasKeyword, normalizeExerciseName } from './common';
import { AngleRuleCounter, hipHeightOf, kneeAngleOf, visibleSides, type AngleRuleSpec } from './angleRule';
import { legPressPoints, legPressRule, pickLegSide } from './legPress';
import { isUnilateralName } from './legExtension';
import type { ExerciseRule } from './types';

/** Joelho (quadril-joelho-tornozelo) abaixo disto = começou a dobrar. */
export const LEG_CURL_REP_START_KNEE_ANGLE = 140;
/** Joelho acima disto = voltou a esticar, fim da rep. */
export const LEG_CURL_REP_END_KNEE_ANGLE = 150;
/** Menor ângulo do joelho exigido: sentado dobra um pouco menos que deitado/em pé. */
export const LEG_CURL_MAX_BOTTOM_KNEE = { seated: 95, other: 90 } as const;
/** Faltou até isto (graus) = "Dobra um pouco mais". */
export const LEG_CURL_NEAR_MARGIN = 10;
/** Mesa flexora: quadril subindo mais que isto (fração da coxa) na rep = "Quadril no banco". */
export const LEG_CURL_MAX_HIP_LIFT = 0.12;
/** Volta (do fundo até esticar) mais rápida que isto (s) = "Controla a volta". */
export const LEG_CURL_MIN_RETURN_SECONDS = 1.5;

export type LegCurlError = 'flex_low' | 'flex_near' | 'flex_hip' | 'flex_return';
export const LEG_CURL_MESSAGES: Record<LegCurlError, string> = {
  flex_low: 'Dobra mais o joelho',
  flex_near: 'Dobra um pouco mais',
  flex_hip: 'Quadril no banco',
  flex_return: 'Controla a volta',
};

export const LEG_CURL_INSTRUCTION = 'Celular de lado da máquina, com quadril, joelho e pé aparecendo';

const has = (name: string | null | undefined, keyword: string) => nameHasKeyword(normalizeExerciseName(name), keyword);
/** Em pé, unilateral ou alternando: vale a perna que dobra. */
export const isSingleLegCurl = (name: string | null | undefined) => isUnilateralName(name) || has(name, 'EM PE');

export function legCurlSpec(exerciseName?: string | null): AngleRuleSpec {
  const single = isSingleLegCurl(exerciseName);
  const prone = has(exerciseName, 'MESA');
  return {
    ruleId: 'leg_curl',
    direction: 'closing',
    start: LEG_CURL_REP_START_KNEE_ANGLE,
    end: LEG_CURL_REP_END_KNEE_ANGLE,
    target: has(exerciseName, 'CADEIRA') ? LEG_CURL_MAX_BOTTOM_KNEE.seated : LEG_CURL_MAX_BOTTOM_KNEE.other,
    nearMargin: LEG_CURL_NEAR_MARGIN,
    farError: 'flex_low',
    nearError: 'flex_near',
    checks: prone ? [{ error: 'flex_hip', failed: (ctx) => !!ctx.aux.hip && ctx.aux.hip.start - ctx.aux.hip.min > LEG_CURL_MAX_HIP_LIFT }] : [],
    tempo: { phase: 'return', minSeconds: LEG_CURL_MIN_RETURN_SECONDS, error: 'flex_return' },
    measureSide: pickLegSide,
    frame: (lms, w, h, side) => {
      const sides: Side[] = single ? visibleSides(lms, side, legPressPoints) : [side];
      return { signal: Math.min(...sides.map((s) => kneeAngleOf(lms, w, h, s))), aux: { hip: hipHeightOf(lms, w, h, side) } };
    },
  };
}

export const legCurlRule: ExerciseRule = {
  id: 'leg_curl',
  label: 'Flexora',
  keywords: ['FLEXORA'],
  view: 'side',
  instruction: () => LEG_CURL_INSTRUCTION,
  silhouette: () => 'leg_press',
  messages: LEG_CURL_MESSAGES,
  minDescentSeconds: LEG_CURL_MIN_RETURN_SECONDS,
  needsFrontLeg: false,
  levelHints: {
    iniciante: `joelho até ${LEG_CURL_MAX_BOTTOM_KNEE.seated}° (cadeira) ou ${LEG_CURL_MAX_BOTTOM_KNEE.other}°`,
    intermediario: `joelho até ${LEG_CURL_MAX_BOTTOM_KNEE.seated}° (cadeira) ou ${LEG_CURL_MAX_BOTTOM_KNEE.other}°`,
    avancado: `joelho até ${LEG_CURL_MAX_BOTTOM_KNEE.seated}° (cadeira) ou ${LEG_CURL_MAX_BOTTOM_KNEE.other}°`,
    pro: `joelho até ${LEG_CURL_MAX_BOTTOM_KNEE.seated}° (cadeira) ou ${LEG_CURL_MAX_BOTTOM_KNEE.other}°`,
  },
  createCounter: (level, _leg, name) => new AngleRuleCounter(legCurlSpec(name), level),
  isBodyVisible: (lms, side) => arePointsVisible(lms, legPressPoints(side)),
  lostMessage: legPressRule.lostMessage,
  stillPoints: legPressRule.stillPoints,
  stillScale: legPressRule.stillScale,
  startHint: legPressRule.startHint,
  speakOncePerSeries: ['flex_hip'],
};
