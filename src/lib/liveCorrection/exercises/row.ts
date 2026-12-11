/**
 * Regra "row" (remadas: curvada, máquina, cavalinho, unilateral, triângulo, remo) — vista lateral,
 * braço mais próximo da câmera. Exige ombro, cotovelo, punho e quadril do braço medido.
 * "REMADA ALTA" fica de fora (é ombro, outro movimento).
 */
import { toPx, type Landmark, type Side } from '../squatAnalysis';
import { nameHasKeyword, normalizeExerciseName, round6 } from './common';
import {
  SIDE_UPPER_LOST_MESSAGE, SIDE_UPPER_START_HINT, SIDE_UPPER_STILL_POINTS,
  isSideArmVisible, pickArmSide, upperBodyStillScale,
} from './arms';
import { ARM_POINTS } from './lateralRaise';
import { AngleRuleCounter, auxSpan, elbowAngleOf, trunkLeanOf, type AngleRepContext, type AngleRuleSpec, type AngleVerdict } from './angleRule';
import type { ExerciseRule } from './types';

/** Cotovelo (ombro-cotovelo-punho) abaixo disto = começou a puxar. */
export const ROW_REP_START_ELBOW_ANGLE = 130;
/** Cotovelo acima disto = esticou de volta, fim da rep. */
export const ROW_REP_END_ELBOW_ANGLE = 145;
/**
 * Completa quando o cotovelo chega à linha do tronco (quadril→ombro): distância para trás da
 * linha ÷ tronco a partir disto (um pouco antes da linha, pela imprecisão dos pontos).
 */
export const ROW_MIN_ELBOW_BEHIND = -0.05;
/** Faltou até isto (fração do tronco) = "Puxa um pouco mais". */
export const ROW_NEAR_MARGIN = 0.1;
/** Inclinação do tronco variando mais que isto (graus) na rep = aviso de tronco. */
export const ROW_MAX_SWAY = 12;
/** Volta (do fim da puxada até esticar) mais rápida que isto (s) = "Controla a volta". */
export const ROW_MIN_RETURN_SECONDS = 1.5;

export type RowError = 'row_short' | 'row_near' | 'row_swing' | 'row_lean' | 'row_chest' | 'row_return';
export const ROW_MESSAGES: Record<RowError, string> = {
  row_short: 'Puxa até o cotovelo passar do tronco',
  row_near: 'Puxa um pouco mais',
  row_swing: 'Sem balanço',
  row_lean: 'Mantém a inclinação',
  row_chest: 'Peito no apoio',
  row_return: 'Controla a volta',
};

export const ROW_INSTRUCTION = 'Coloca o celular de lado pra você, com o tronco, a cintura e o braço que puxa aparecendo';

/** Qual aviso de tronco vale: curvada mantém a inclinação; máquina/cavalinho/banco têm apoio de peito. */
export function rowTrunkError(exerciseName?: string | null): RowError {
  const n = normalizeExerciseName(exerciseName);
  if (nameHasKeyword(n, 'CURVADA')) return 'row_lean';
  if (['CAVALINHO', 'MAQ', 'MAQUINA', 'ART', 'LINEAR', 'BANCO'].some((k) => nameHasKeyword(n, k))) return 'row_chest';
  return 'row_swing';
}

/** Distância com sinal do ponto à linha quadril→ombro, em frações do tronco. */
export function sideOfTrunk(lms: Landmark[], w: number, h: number, side: Side, point: number): number {
  const a = ARM_POINTS[side];
  const hip = toPx(lms[a.hip], w, h), sh = toPx(lms[a.shoulder], w, h), p = toPx(lms[point], w, h);
  const dx = sh.x - hip.x, dy = sh.y - hip.y;
  const len2 = dx * dx + dy * dy || 1;
  return (dx * (p.y - hip.y) - dy * (p.x - hip.x)) / len2;
}

/** Quanto o cotovelo passou para trás da linha do tronco (o punho no início da rep marca a frente). */
export function rowElbowBehind(ctx: AngleRepContext): number {
  const wrist = ctx.aux.wrist, elbow = ctx.aux.elbow;
  if (!wrist || !elbow) return 0;
  return wrist.start >= 0 ? -elbow.min : elbow.max;
}

export function judgeRowPull(behind: number): AngleVerdict {
  const b = round6(behind);
  if (b >= ROW_MIN_ELBOW_BEHIND) return 'ok';
  return b >= ROW_MIN_ELBOW_BEHIND - ROW_NEAR_MARGIN ? 'near' : 'far';
}

export function rowSpec(exerciseName?: string | null): AngleRuleSpec {
  return {
    ruleId: 'row',
    direction: 'closing',
    start: ROW_REP_START_ELBOW_ANGLE,
    end: ROW_REP_END_ELBOW_ANGLE,
    judge: (ctx) => judgeRowPull(rowElbowBehind(ctx)),
    farError: 'row_short',
    nearError: 'row_near',
    checks: [{ error: rowTrunkError(exerciseName), failed: (ctx) => auxSpan(ctx, 'lean') > ROW_MAX_SWAY }],
    tempo: { phase: 'return', minSeconds: ROW_MIN_RETURN_SECONDS, error: 'row_return' },
    measureSide: pickArmSide,
    frame: (lms, w, h, side) => {
      const a = ARM_POINTS[side];
      return {
        signal: elbowAngleOf(lms, w, h, side),
        aux: {
          wrist: sideOfTrunk(lms, w, h, side, a.wrist),
          elbow: sideOfTrunk(lms, w, h, side, a.elbow),
          lean: trunkLeanOf(lms, w, h, side),
        },
      };
    },
  };
}

const hint = 'cotovelo até a linha do tronco';

export const rowRule: ExerciseRule = {
  id: 'row',
  label: 'Remada',
  keywords: ['REMADA', 'CAVALINHO', 'REMO'],
  // Remada alta é ombro (cotovelo sobe ao lado do corpo), não remada de costas.
  excludeKeywords: ['REMADA ALTA'],
  view: 'side',
  instruction: () => ROW_INSTRUCTION,
  silhouette: () => 'side_upper',
  messages: ROW_MESSAGES,
  minDescentSeconds: ROW_MIN_RETURN_SECONDS,
  needsFrontLeg: false,
  levelHints: { iniciante: hint, intermediario: hint, avancado: hint, pro: hint },
  createCounter: (level, _leg, name) => new AngleRuleCounter(rowSpec(name), level),
  isBodyVisible: (lms, side) => isSideArmVisible(lms, side),
  lostMessage: SIDE_UPPER_LOST_MESSAGE,
  stillPoints: SIDE_UPPER_STILL_POINTS,
  stillScale: (lms, width, height) => upperBodyStillScale(lms, width, height),
  skeleton: 'arm_side',
  startHint: SIDE_UPPER_START_HINT,
};
