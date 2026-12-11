/**
 * Peças compartilhadas pelas regras de perna em vista de FRENTE (sumô). Lógica pura, sem câmera.
 * De frente não dá para medir o ângulo do joelho de perfil, então tudo usa alturas na imagem
 * divididas pelo comprimento da canela (joelho→tornozelo), que quase não muda nessa vista.
 */
import { LM, SIDE_POINTS, toPx, type Landmark, type Side } from '../squatAnalysis';
import { arePointsVisible } from './common';

/** Cabeça, ombros, quadris, joelhos e tornozelos dos dois lados. */
export const FRONT_LEG_POINTS: readonly number[] = [
  LM.nose, LM.leftShoulder, LM.rightShoulder, LM.leftHip, LM.rightHip,
  LM.leftKnee, LM.rightKnee, LM.leftAnkle, LM.rightAnkle,
];
export const isFrontBodyVisible = (lms: Landmark[] | null | undefined) => arePointsVisible(lms, FRONT_LEG_POINTS);

/**
 * "Joelho pra fora": no fundo, o joelho precisa ficar pelo menos isto (fração da canela) para
 * FORA da linha quadril→tornozelo. Menos que isto = joelho fechando para dentro (valgo).
 */
export const SUMO_MIN_KNEE_OUT = 0.05;
/**
 * O valgo só é avaliado com o joelho dobrado: quadril a menos de 0,75 canela acima do joelho
 * (com a perna reta o joelho fica em cima da linha e a medida não diz nada).
 */
export const SUMO_VALGUS_MIN_BEND = -0.75;

export const FRONT_LEGS_INSTRUCTION = 'Coloca o celular no chão ou apoiado, de frente pra você, com o corpo inteiro aparecendo, dos pés à cabeça';
export const FRONT_LEGS_START_HINT = 'A contagem começa sozinha quando você aparecer de frente, de corpo inteiro, parado, por 2 segundos.';

export interface FrontLegMetrics {
  /** Média das pernas de (quadril.y − joelho.y) ÷ canela: −1 ≈ em pé, 0 = quadril na altura do joelho. */
  hipDepth: number;
  /** (tornozelos.y − ombros.y) ÷ canela: altura do corpo; diminui ao dobrar quadril e joelhos. */
  ext: number;
  /** Menor distância do joelho para fora da linha quadril→tornozelo, entre as duas pernas (÷ canela). */
  kneeOut: number;
}

export function frontLegMetrics(lms: Landmark[], width: number, height: number): FrontLegMetrics {
  const P = (i: number) => toPx(lms[i], width, height);
  const midHipX = (P(LM.leftHip).x + P(LM.rightHip).x) / 2;
  const midAnkleX = (P(LM.leftAnkle).x + P(LM.rightAnkle).x) / 2;
  let depth = 0, shinSum = 0, kneeOut = Infinity;
  for (const s of ['left', 'right'] as Side[]) {
    const p = SIDE_POINTS[s];
    const hip = P(p.hip), knee = P(p.knee), ankle = P(p.ankle);
    const shin = Math.hypot(knee.x - ankle.x, knee.y - ankle.y) || 1;
    shinSum += shin;
    depth += (hip.y - knee.y) / shin;
    // "Fora" = para longe do meio do corpo (vale com a câmera espelhada ou não).
    const out = Math.sign(hip.x - midHipX) || Math.sign(ankle.x - midAnkleX) || (s === 'left' ? 1 : -1);
    const dy = ankle.y - hip.y;
    const lineX = dy > 1e-6 ? hip.x + ((ankle.x - hip.x) * (knee.y - hip.y)) / dy : hip.x;
    kneeOut = Math.min(kneeOut, ((knee.x - lineX) * out) / shin);
  }
  const shin = shinSum / 2;
  const shoulderY = (P(LM.leftShoulder).y + P(LM.rightShoulder).y) / 2;
  const ankleY = (P(LM.leftAnkle).y + P(LM.rightAnkle).y) / 2;
  return { hipDepth: depth / 2, ext: (ankleY - shoulderY) / shin, kneeOut };
}

/** Joelho fechou para dentro no fundo (só vale com o joelho dobrado). */
export function isKneeCaving(bottom: { hipDepth: number; kneeOut: number } | null): boolean {
  return !!bottom && bottom.hipDepth >= SUMO_VALGUS_MIN_BEND && bottom.kneeOut < SUMO_MIN_KNEE_OUT;
}
