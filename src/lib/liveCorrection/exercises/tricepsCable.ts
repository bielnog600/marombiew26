/**
 * Regras de tríceps fora do francês — vista lateral, braço mais próximo da câmera:
 * - "triceps_pushdown": polia com corda, barra ou unilateral (em pé, empurrando para baixo);
 * - "triceps_skull": tríceps testa (deitado, descendo até a testa).
 * Exigem ombro, cotovelo, punho e quadril do braço medido.
 */
import {
  SIDE_UPPER_LOST_MESSAGE, SIDE_UPPER_START_HINT, SIDE_UPPER_STILL_POINTS,
  isSideArmVisible, pickArmSide, upperBodyStillScale,
} from './arms';
import { AngleRuleCounter, auxSpan, elbowAngleOf, trunkLeanOf, upperArmTiltOf, type AngleRuleSpec } from './angleRule';
import type { ExerciseRule } from './types';

/** Polia: cotovelo (ombro-cotovelo-punho) acima disto = começou a estender. */
export const PUSHDOWN_REP_START_ELBOW_ANGLE = 125;
/** Polia: cotovelo abaixo disto = voltou em cima, fim da rep. */
export const PUSHDOWN_REP_END_ELBOW_ANGLE = 110;
/** Polia: maior ângulo do cotovelo a partir disto = completa (esticou tudo embaixo). */
export const PUSHDOWN_MIN_BOTTOM_ELBOW = 165;
/** Faltou até isto (graus) = "Estica um pouco mais". */
export const PUSHDOWN_NEAR_MARGIN = 10;
/** Braço (ombro→cotovelo) mudando de inclinação mais que isto (graus) na rep = "Cotovelo parado". */
export const TRICEPS_MAX_UPPER_ARM_MOVE = 20;
/** Inclinação do tronco variando mais que isto (graus) na rep = "Sem balanço". */
export const PUSHDOWN_MAX_SWAY = 10;
/** Volta (de esticado até dobrar) mais rápida que isto (s) = "Controla a volta". */
export const PUSHDOWN_MIN_RETURN_SECONDS = 1.5;

export type PushdownError = 'pushdown_low' | 'pushdown_near' | 'pushdown_elbow' | 'pushdown_swing' | 'pushdown_return';
export const PUSHDOWN_MESSAGES: Record<PushdownError, string> = {
  pushdown_low: 'Estica tudo embaixo',
  pushdown_near: 'Estica um pouco mais',
  pushdown_elbow: 'Cotovelo parado',
  pushdown_swing: 'Sem balanço',
  pushdown_return: 'Controla a volta',
};

export const PUSHDOWN_INSTRUCTION = 'Celular de lado, com o corpo da cintura pra cima e o braço aparecendo';

export const pushdownSpec = (): AngleRuleSpec => ({
  ruleId: 'triceps_pushdown',
  direction: 'opening',
  start: PUSHDOWN_REP_START_ELBOW_ANGLE,
  end: PUSHDOWN_REP_END_ELBOW_ANGLE,
  target: PUSHDOWN_MIN_BOTTOM_ELBOW,
  nearMargin: PUSHDOWN_NEAR_MARGIN,
  farError: 'pushdown_low',
  nearError: 'pushdown_near',
  checks: [
    { error: 'pushdown_elbow', failed: (ctx) => auxSpan(ctx, 'arm') > TRICEPS_MAX_UPPER_ARM_MOVE },
    { error: 'pushdown_swing', failed: (ctx) => auxSpan(ctx, 'lean') > PUSHDOWN_MAX_SWAY },
  ],
  tempo: { phase: 'return', minSeconds: PUSHDOWN_MIN_RETURN_SECONDS, error: 'pushdown_return' },
  measureSide: pickArmSide,
  frame: (lms, w, h, side) => ({
    signal: elbowAngleOf(lms, w, h, side),
    aux: { arm: upperArmTiltOf(lms, w, h, side), lean: trunkLeanOf(lms, w, h, side) },
  }),
});

const pushdownHint = `cotovelo até ${PUSHDOWN_MIN_BOTTOM_ELBOW}° embaixo`;

const sideArmBase = {
  view: 'side' as const,
  needsFrontLeg: false,
  isBodyVisible: (lms: Parameters<typeof isSideArmVisible>[0], side: Parameters<typeof isSideArmVisible>[1]) => isSideArmVisible(lms, side),
  lostMessage: SIDE_UPPER_LOST_MESSAGE,
  stillPoints: SIDE_UPPER_STILL_POINTS,
  stillScale: (lms: Parameters<typeof upperBodyStillScale>[0], width: number, height: number) => upperBodyStillScale(lms, width, height),
  skeleton: 'arm_side' as const,
  startHint: SIDE_UPPER_START_HINT,
};

export const tricepsPushdownRule: ExerciseRule = {
  ...sideArmBase,
  id: 'triceps_pushdown',
  label: 'Tríceps polia',
  keywords: ['TRICEPS CORDA', 'TRICEPS BARRA', 'TRICEPS POLIA', 'TRICEPS UNILATERAL'],
  instruction: () => PUSHDOWN_INSTRUCTION,
  silhouette: () => 'side_upper',
  messages: PUSHDOWN_MESSAGES,
  minDescentSeconds: PUSHDOWN_MIN_RETURN_SECONDS,
  levelHints: { iniciante: pushdownHint, intermediario: pushdownHint, avancado: pushdownHint, pro: pushdownHint },
  createCounter: (level) => new AngleRuleCounter(pushdownSpec(), level),
};

/** Testa: cotovelo abaixo disto = começou a descer. */
export const SKULL_REP_START_ELBOW_ANGLE = 140;
/** Testa: cotovelo acima disto = voltou a subir, fim da rep. */
export const SKULL_REP_END_ELBOW_ANGLE = 150;
/** Testa: menor ângulo do cotovelo até isto = completa. */
export const SKULL_MAX_BOTTOM_ELBOW = 90;
/** Faltou até isto (graus) = "Desce um pouco mais". */
export const SKULL_NEAR_MARGIN = 10;
/** Maior ângulo em cima abaixo disto = "Estica em cima" (aviso). */
export const SKULL_MIN_LOCKOUT_ANGLE = 160;
/** Descida mais rápida que isto (s) = "Controla a descida". */
export const SKULL_MIN_DESCENT_SECONDS = 1.5;

export type SkullError = 'skull_low' | 'skull_near' | 'skull_lockout' | 'skull_elbow' | 'skull_descent';
export const SKULL_MESSAGES: Record<SkullError, string> = {
  skull_low: 'Desce mais',
  skull_near: 'Desce um pouco mais',
  skull_lockout: 'Estica em cima',
  skull_elbow: 'Cotovelo parado',
  skull_descent: 'Controla a descida',
};

export const SKULL_INSTRUCTION = 'Celular no chão, de lado do banco, com o tronco e os braços aparecendo';

export const skullSpec = (): AngleRuleSpec => ({
  ruleId: 'triceps_skull',
  direction: 'closing',
  start: SKULL_REP_START_ELBOW_ANGLE,
  end: SKULL_REP_END_ELBOW_ANGLE,
  target: SKULL_MAX_BOTTOM_ELBOW,
  nearMargin: SKULL_NEAR_MARGIN,
  farError: 'skull_low',
  nearError: 'skull_near',
  lockout: { below: { limit: SKULL_MIN_LOCKOUT_ANGLE, error: 'skull_lockout' } },
  checks: [{ error: 'skull_elbow', failed: (ctx) => auxSpan(ctx, 'arm') > TRICEPS_MAX_UPPER_ARM_MOVE }],
  tempo: { phase: 'first', minSeconds: SKULL_MIN_DESCENT_SECONDS, error: 'skull_descent' },
  measureSide: pickArmSide,
  frame: (lms, w, h, side) => ({ signal: elbowAngleOf(lms, w, h, side), aux: { arm: upperArmTiltOf(lms, w, h, side) } }),
});

const skullHint = `cotovelo até ${SKULL_MAX_BOTTOM_ELBOW}° embaixo`;

export const tricepsSkullRule: ExerciseRule = {
  ...sideArmBase,
  id: 'triceps_skull',
  label: 'Tríceps testa',
  keywords: ['TRICEPS TESTA'],
  instruction: () => SKULL_INSTRUCTION,
  silhouette: () => 'bench',
  messages: SKULL_MESSAGES,
  minDescentSeconds: SKULL_MIN_DESCENT_SECONDS,
  levelHints: { iniciante: skullHint, intermediario: skullHint, avancado: skullHint, pro: skullHint },
  createCounter: (level) => new AngleRuleCounter(skullSpec(), level),
  startHint: 'A contagem começa sozinha quando tronco e braço aparecerem parados por 2 segundos.',
};
