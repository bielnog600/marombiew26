/**
 * Regra "front_raise" (elevação frontal, com halter, barra ou polia; os dois braços ou um) —
 * vista lateral. Exige ombro, cotovelo, punho e quadril do braço mais próximo.
 */
import { angleAt, toPx, type Landmark, type Side } from '../squatAnalysis';
import {
  SIDE_UPPER_LOST_MESSAGE, SIDE_UPPER_START_HINT, SIDE_UPPER_STILL_POINTS,
  isSideArmVisible, pickArmSide, sideArmPoints, upperBodyStillScale,
} from './arms';
import { ARM_POINTS } from './lateralRaise';
import { AngleRuleCounter, auxSpan, trunkLeanOf, visibleSides, type AngleRuleSpec } from './angleRule';
import type { ExerciseRule } from './types';

/** Braço (quadril-ombro-punho) acima disto = começou a subir. */
export const FRONT_RAISE_REP_START = 35;
/** Braço abaixo disto = desceu, fim da rep. */
export const FRONT_RAISE_REP_END = 20;
/** Pico a partir disto = completa (altura do ombro). */
export const FRONT_RAISE_MIN_PEAK = 80;
/** Faltou até isto (graus) = "Sobe um pouco mais". */
export const FRONT_RAISE_NEAR_MARGIN = 10;
/** Pico acima disto = "Não precisa passar do ombro" (a rep conta). */
export const FRONT_RAISE_MAX_PEAK = 110;
/** Inclinação do tronco variando mais que isto (graus) na rep = "Sem balanço". */
export const FRONT_RAISE_MAX_SWAY = 10;
/** Descida (do pico até o fim) mais rápida que isto (s) = "Controla a descida". */
export const FRONT_RAISE_MIN_DESCENT_SECONDS = 1.5;

export type FrontRaiseError = 'front_low' | 'front_near' | 'front_high' | 'front_swing' | 'front_descent';
export const FRONT_RAISE_MESSAGES: Record<FrontRaiseError, string> = {
  front_low: 'Sobe até a linha do ombro',
  front_near: 'Sobe um pouco mais',
  front_high: 'Não precisa passar do ombro',
  front_swing: 'Sem balanço',
  front_descent: 'Controla a descida',
};

export const FRONT_RAISE_INSTRUCTION = 'Celular de lado, com o corpo da cintura pra cima e o braço aparecendo, inclusive esticado na frente';

/** Elevação do braço: 0 = ao lado do corpo, 90 = na altura do ombro. */
export function armElevationOf(lms: Landmark[], w: number, h: number, side: Side): number {
  const a = ARM_POINTS[side];
  return angleAt(toPx(lms[a.hip], w, h), toPx(lms[a.shoulder], w, h), toPx(lms[a.wrist], w, h));
}

export const frontRaiseSpec = (): AngleRuleSpec => ({
  ruleId: 'front_raise',
  direction: 'opening',
  start: FRONT_RAISE_REP_START,
  end: FRONT_RAISE_REP_END,
  target: FRONT_RAISE_MIN_PEAK,
  nearMargin: FRONT_RAISE_NEAR_MARGIN,
  farError: 'front_low',
  nearError: 'front_near',
  checks: [
    { error: 'front_high', failed: (ctx) => ctx.extreme > FRONT_RAISE_MAX_PEAK },
    { error: 'front_swing', failed: (ctx) => auxSpan(ctx, 'lean') > FRONT_RAISE_MAX_SWAY },
  ],
  tempo: { phase: 'return', minSeconds: FRONT_RAISE_MIN_DESCENT_SECONDS, error: 'front_descent' },
  measureSide: pickArmSide,
  // Alternado/unilateral: vale o braço que estiver subindo.
  frame: (lms, w, h, side) => ({
    signal: Math.max(...visibleSides(lms, side, sideArmPoints).map((s) => armElevationOf(lms, w, h, s))),
    aux: { lean: trunkLeanOf(lms, w, h, side) },
  }),
});

const hint = `braço até ${FRONT_RAISE_MIN_PEAK}° (altura do ombro)`;

export const frontRaiseRule: ExerciseRule = {
  id: 'front_raise',
  label: 'Elevação frontal',
  keywords: ['ELEVACAO FRONTAL', 'ELEVACAO UNIL FRONTAL'],
  view: 'side',
  instruction: () => FRONT_RAISE_INSTRUCTION,
  silhouette: () => 'side_upper',
  messages: FRONT_RAISE_MESSAGES,
  minDescentSeconds: FRONT_RAISE_MIN_DESCENT_SECONDS,
  needsFrontLeg: false,
  levelHints: { iniciante: hint, intermediario: hint, avancado: hint, pro: hint },
  createCounter: (level) => new AngleRuleCounter(frontRaiseSpec(), level),
  isBodyVisible: (lms, side) => isSideArmVisible(lms, side),
  lostMessage: SIDE_UPPER_LOST_MESSAGE,
  stillPoints: SIDE_UPPER_STILL_POINTS,
  stillScale: (lms, width, height) => upperBodyStillScale(lms, width, height),
  skeleton: 'arm_side',
  startHint: SIDE_UPPER_START_HINT,
};
