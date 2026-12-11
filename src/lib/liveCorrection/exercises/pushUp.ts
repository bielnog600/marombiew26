/**
 * Regra "push_up" (flexão de braço e flexão adaptada com joelho no chão) — vista lateral.
 * Exige ombro, cotovelo, punho, quadril e tornozelo (joelho na adaptada) do lado mais próximo.
 */
import { LM, SIDE_POINTS, angleAt, pickSide, toPx, type Landmark, type Side } from '../squatAnalysis';
import { arePointsVisible, nameHasKeyword, normalizeExerciseName } from './common';
import { ARM_POINTS } from './lateralRaise';
import { upperBodyStillScale } from './arms';
import { AngleRuleCounter, elbowAngleOf, type AngleRuleSpec } from './angleRule';
import type { ExerciseRule } from './types';

/** Cotovelo (ombro-cotovelo-punho) abaixo disto = começou a descer. */
export const PUSH_UP_REP_START_ELBOW_ANGLE = 140;
/** Cotovelo acima disto = empurrou de volta, fim da rep. */
export const PUSH_UP_REP_END_ELBOW_ANGLE = 150;
/** Menor ângulo do cotovelo até isto = completa (peito perto do chão). */
export const PUSH_UP_MAX_BOTTOM_ELBOW = 95;
/** Faltou até isto (graus) = "Desce um pouco mais". */
export const PUSH_UP_NEAR_MARGIN = 10;
/** Linha ombro-quadril-pé fugindo de reta mais que isto (graus) = quadril caindo ou subindo. */
export const PUSH_UP_MAX_LINE_BREAK = 20;
/** Descida mais rápida que isto (s) = "Controla a descida". */
export const PUSH_UP_MIN_DESCENT_SECONDS = 1.5;

export type PushUpError = 'pushup_low' | 'pushup_near' | 'pushup_hip_low' | 'pushup_hip_high' | 'pushup_descent';
export const PUSH_UP_MESSAGES: Record<PushUpError, string> = {
  pushup_low: 'Desce o peito',
  pushup_near: 'Desce um pouco mais',
  pushup_hip_low: 'Sobe o quadril',
  pushup_hip_high: 'Desce o quadril',
  pushup_descent: 'Controla a descida',
};

export const PUSH_UP_INSTRUCTION = 'Coloca o celular no chão, de lado, com o corpo inteiro aparecendo, das mãos aos pés';

/** Flexão adaptada: joelho no chão, a linha do corpo vai do ombro ao joelho. */
export const isKneePushUp = (name: string | null | undefined) => nameHasKeyword(normalizeExerciseName(name), 'ADAP');

export const pushUpPoints = (side: Side, knees: boolean): number[] => {
  const a = ARM_POINTS[side], p = SIDE_POINTS[side];
  return [a.shoulder, a.elbow, a.wrist, p.hip, knees ? p.knee : p.ankle];
};

/**
 * Quebra da linha do corpo em graus: 0 = reta; positivo = quadril abaixo da linha ombro→pé
 * (caindo); negativo = quadril acima (subindo).
 */
export function bodyLineBreak(lms: Landmark[], w: number, h: number, side: Side, knees: boolean): number {
  const p = SIDE_POINTS[side];
  const sh = toPx(lms[p.shoulder], w, h), hip = toPx(lms[p.hip], w, h), foot = toPx(lms[knees ? p.knee : p.ankle], w, h);
  const bend = 180 - angleAt(sh, hip, foot);
  const dx = foot.x - sh.x;
  const lineY = Math.abs(dx) > 1e-6 ? sh.y + ((foot.y - sh.y) * (hip.x - sh.x)) / dx : (sh.y + foot.y) / 2;
  return hip.y >= lineY ? bend : -bend;
}

export function pushUpSpec(exerciseName?: string | null): AngleRuleSpec {
  const knees = isKneePushUp(exerciseName);
  return {
    ruleId: 'push_up',
    direction: 'closing',
    start: PUSH_UP_REP_START_ELBOW_ANGLE,
    end: PUSH_UP_REP_END_ELBOW_ANGLE,
    target: PUSH_UP_MAX_BOTTOM_ELBOW,
    nearMargin: PUSH_UP_NEAR_MARGIN,
    farError: 'pushup_low',
    nearError: 'pushup_near',
    checks: [
      { error: 'pushup_hip_low', failed: (ctx) => !!ctx.aux.line && ctx.aux.line.max > PUSH_UP_MAX_LINE_BREAK },
      { error: 'pushup_hip_high', failed: (ctx) => !!ctx.aux.line && ctx.aux.line.min < -PUSH_UP_MAX_LINE_BREAK },
    ],
    tempo: { phase: 'first', minSeconds: PUSH_UP_MIN_DESCENT_SECONDS, error: 'pushup_descent' },
    measureSide: pickSide,
    frame: (lms, w, h, side) => ({ signal: elbowAngleOf(lms, w, h, side), aux: { line: bodyLineBreak(lms, w, h, side, knees) } }),
  };
}

const hint = `cotovelo até ${PUSH_UP_MAX_BOTTOM_ELBOW}° embaixo`;

export const pushUpRule: ExerciseRule = {
  id: 'push_up',
  label: 'Flexão de braço',
  // "FLEXÃO DE PUNHO", "FLEXÃO NÓRDICA" e "FLEXÃO+ALPINISTA" são outros exercícios.
  keywords: ['FLEXAO DE BRACO'],
  view: 'side',
  instruction: () => PUSH_UP_INSTRUCTION,
  silhouette: () => 'plank',
  messages: PUSH_UP_MESSAGES,
  minDescentSeconds: PUSH_UP_MIN_DESCENT_SECONDS,
  needsFrontLeg: false,
  levelHints: { iniciante: hint, intermediario: hint, avancado: hint, pro: hint },
  createCounter: (level, _leg, name) => new AngleRuleCounter(pushUpSpec(name), level),
  // Vale para a flexão normal e a adaptada: o pé pode ficar fora na adaptada, então basta o joelho OU o tornozelo.
  isBodyVisible: (lms, side) => arePointsVisible(lms, pushUpPoints(side, false)) || arePointsVisible(lms, pushUpPoints(side, true)),
  lostMessage: 'Corpo inteiro na câmera',
  stillPoints: [LM.leftShoulder, LM.rightShoulder, LM.leftHip, LM.rightHip],
  stillScale: (lms, width, height) => upperBodyStillScale(lms, width, height),
  startHint: 'A contagem começa sozinha quando você aparecer de lado, na posição da flexão, parado, por 2 segundos.',
};
