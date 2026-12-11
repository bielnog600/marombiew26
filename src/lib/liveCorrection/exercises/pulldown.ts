/**
 * Regra "pulldown" (puxada alta, pulldown, puxada na polia/graviton/unilateral) — VISTA DE FRENTE
 * (ou de costas), sentado. Exige ombros, cotovelos, punhos e quadril, com os braços esticados em cima.
 */
import { LM, pickSide, toPx, type Landmark, type Side } from '../squatAnalysis';
import { FRONT_UPPER_STILL_POINTS, isFrontArmsVisible, upperBodyStillScale } from './arms';
import { ARM_POINTS } from './lateralRaise';
import { AngleRuleCounter, auxSpan, elbowAngleOf, type AngleRuleSpec, type AngleVerdict } from './angleRule';
import { isUnilateralName } from './legExtension';
import { round6 } from './common';
import type { ExerciseRule } from './types';

/** Média dos cotovelos abaixo disto = começou a puxar. */
export const PULL_REP_START_ELBOW_ANGLE = 130;
/** Média dos cotovelos acima disto = voltou a esticar em cima, fim da rep. */
export const PULL_REP_END_ELBOW_ANGLE = 150;
/**
 * Completa quando os punhos descem até perto do queixo: altura do punho acima da linha dos
 * ombros ÷ tronco até isto (o queixo fica a cerca de 1/4 do tronco acima dos ombros).
 */
export const PULL_MAX_WRIST_ABOVE_SHOULDER = 0.25;
/** Faltou até isto (fração do tronco) = "Puxa um pouco mais". */
export const PULL_NEAR_MARGIN = 0.15;
/** Diferença entre os cotovelos no fim da puxada acima disto (graus) = "Puxa os dois iguais". */
export const PULL_MAX_ASYMMETRY = 15;
/** Tronco encurtando/esticando mais que isto (fração) na rep = inclinou para puxar: "Sem balanço". */
export const PULL_MAX_TRUNK_CHANGE = 0.12;
/** Subida (do fim da puxada até esticar) mais rápida que isto (s) = "Controla a subida". */
export const PULL_MIN_RETURN_SECONDS = 1.5;

export type PulldownError = 'pull_short' | 'pull_near' | 'pull_asymmetry' | 'pull_swing' | 'pull_return';
export const PULL_MESSAGES: Record<PulldownError, string> = {
  pull_short: 'Puxa até o queixo',
  pull_near: 'Puxa um pouco mais',
  pull_asymmetry: 'Puxa os dois iguais',
  pull_swing: 'Sem balanço',
  pull_return: 'Controla a subida',
};

export const PULL_INSTRUCTION =
  'Coloca o celular de frente pra você, com o corpo da cintura pra cima e os braços aparecendo, inclusive esticados em cima';

export interface PulldownMetrics {
  leftElbow: number;
  rightElbow: number;
  /** Altura do punho acima da linha dos ombros ÷ tronco (negativo = abaixo dos ombros). */
  leftWrist: number;
  rightWrist: number;
  /** Altura do tronco (ombros→quadris) em pixels. */
  trunk: number;
}

export function pulldownMetrics(lms: Landmark[], w: number, h: number): PulldownMetrics {
  const P = (i: number) => toPx(lms[i], w, h);
  const shoulderY = (P(LM.leftShoulder).y + P(LM.rightShoulder).y) / 2;
  const hipY = (P(LM.leftHip).y + P(LM.rightHip).y) / 2;
  const trunk = Math.abs(hipY - shoulderY) || 1;
  const wrist = (s: Side) => (shoulderY - P(ARM_POINTS[s].wrist).y) / trunk;
  return {
    leftElbow: elbowAngleOf(lms, w, h, 'left'), rightElbow: elbowAngleOf(lms, w, h, 'right'),
    leftWrist: wrist('left'), rightWrist: wrist('right'), trunk,
  };
}

export function judgePulldown(minWristAbove: number): AngleVerdict {
  const m = round6(minWristAbove);
  if (m <= PULL_MAX_WRIST_ABOVE_SHOULDER) return 'ok';
  return m <= PULL_MAX_WRIST_ABOVE_SHOULDER + PULL_NEAR_MARGIN ? 'near' : 'far';
}

/** Frame do contador: bilateral usa a média dos braços; unilateral, o braço que puxa (cotovelo mais dobrado). */
export function pulldownFrame(m: PulldownMetrics, unilateral: boolean) {
  if (unilateral) {
    const left = m.leftElbow <= m.rightElbow;
    return { signal: left ? m.leftElbow : m.rightElbow, aux: { wrist: left ? m.leftWrist : m.rightWrist, trunk: m.trunk } };
  }
  return {
    signal: (m.leftElbow + m.rightElbow) / 2,
    aux: { wrist: (m.leftWrist + m.rightWrist) / 2, diff: Math.abs(m.leftElbow - m.rightElbow), trunk: m.trunk },
  };
}

export function pulldownSpec(exerciseName?: string | null): AngleRuleSpec {
  const unilateral = isUnilateralName(exerciseName);
  return {
    ruleId: 'pulldown',
    direction: 'closing',
    start: PULL_REP_START_ELBOW_ANGLE,
    end: PULL_REP_END_ELBOW_ANGLE,
    judge: (ctx) => judgePulldown(ctx.aux.wrist?.min ?? Infinity),
    farError: 'pull_short',
    nearError: 'pull_near',
    checks: [
      { error: 'pull_asymmetry', failed: (ctx) => !!ctx.aux.diff && round6(ctx.aux.diff.atExtreme) > PULL_MAX_ASYMMETRY },
      { error: 'pull_swing', failed: (ctx) => !!ctx.aux.trunk && auxSpan(ctx, 'trunk') / (ctx.aux.trunk.start || 1) > PULL_MAX_TRUNK_CHANGE },
    ],
    tempo: { phase: 'return', minSeconds: PULL_MIN_RETURN_SECONDS, error: 'pull_return' },
    measureSide: pickSide,
    frame: (lms, w, h) => pulldownFrame(pulldownMetrics(lms, w, h), unilateral),
  };
}

const hint = 'punhos até perto do queixo';

export const pulldownRule: ExerciseRule = {
  id: 'pulldown',
  label: 'Puxada',
  keywords: ['PUXADA', 'PULLDOWN', 'PULL DOWN'],
  excludeKeywords: ['TRICEPS'],
  view: 'front',
  instruction: () => PULL_INSTRUCTION,
  silhouette: () => 'front_upper',
  messages: PULL_MESSAGES,
  minDescentSeconds: PULL_MIN_RETURN_SECONDS,
  needsFrontLeg: false,
  levelHints: { iniciante: hint, intermediario: hint, avancado: hint, pro: hint },
  createCounter: (level, _leg, name) => new AngleRuleCounter(pulldownSpec(name), level),
  isBodyVisible: (lms) => isFrontArmsVisible(lms),
  lostMessage: 'Braços e cintura na câmera',
  stillPoints: FRONT_UPPER_STILL_POINTS,
  stillScale: (lms, width, height) => upperBodyStillScale(lms, width, height),
  skeleton: 'arms',
};
