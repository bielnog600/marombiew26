/**
 * Regra "stiff" (stiff, RDL, terra romeno) — vista lateral.
 * Não mede a coluna arredondada (os pontos do MediaPipe não permitem com confiança); cobra o que dá
 * pra ver: quadril indo pra trás e a cabeça alinhada com o tronco (orelha na linha quadril-ombro).
 */
import {
  DEFAULT_DEPTH_LEVEL, POSITION_MESSAGES, SIDE_POINTS, angleAt, normalizeDepthLevel, pickSide, toPx, trunkAngle,
  type DepthLevel, type Landmark, type Side,
} from '../squatAnalysis';
import { RepCycle, nameHasKeyword, normalizeExerciseName, round6 } from './common';
import type { ExerciseRule, LiveRep, LiveRepCounter } from './types';

/** Quadril (ombro-quadril-joelho) abaixo disto = começou a descer. */
export const STIFF_REP_START_HIP_ANGLE = 150;
/** Quadril acima disto = estendido no topo, fim da rep. */
export const STIFF_REP_END_HIP_ANGLE = 165;
/** Joelho no fundo abaixo disto = dobrou demais ("Menos joelho, quadril pra trás"); a rep conta. */
export const STIFF_MIN_KNEE_ANGLE = 135;
/** Inclinação mínima do tronco (ombro-quadril vs vertical) no fundo, por nível. */
export const STIFF_MIN_TRUNK_LEAN: Record<DepthLevel, number> = {
  iniciante: 45,
  intermediario: 55,
  avancado: 65,
  pro: 75,
};
/** Faltou até isto (graus) para o exigido = "Desce um pouco mais" (continua incompleta). */
export const STIFF_NEAR_MARGIN = 10;
/** Descida mais rápida que isto (s) = "Controla a descida". */
export const STIFF_MIN_DESCENT_SECONDS = 2.0;
/**
 * Primeiro movimento da série que desce rápido (menos que isto, s) ou com o joelho muito dobrado é
 * pegar a barra do suporte/chão: não conta. A contagem começa na primeira descida de verdade.
 */
export const STIFF_PICKUP_MAX_DESCENT_SECONDS = 1.2;
export const STIFF_PICKUP_KNEE_ANGLE = 125;
/** Quadril-ombro-orelha abaixo disto no fundo = cabeça fora da linha (olhando pra frente/cima ou caída). */
export const STIFF_MIN_NECK_ANGLE = 135;
/** Quadril atrás do tornozelo menos que isto (fração da coxa) no fundo = não levou o quadril pra trás. */
export const STIFF_MIN_HIP_BACK = 0.1;

export type StiffError = 'depth' | 'depth_near' | 'hip_back' | 'neck' | 'knee' | 'descent';
export const STIFF_MESSAGES: Record<StiffError, string> = {
  depth: 'Desce mais',
  depth_near: 'Desce um pouco mais',
  hip_back: 'Joga o quadril pra trás',
  neck: 'Queixo encaixado, coluna reta',
  knee: 'Menos joelho, quadril pra trás',
  descent: 'Controla a descida',
};

/** Peso morto convencional: o joelho dobra de propósito, então "Menos joelho" não vale. */
export const isConventionalDeadlift = (name: string | null | undefined) => nameHasKeyword(normalizeExerciseName(name), 'PESO MORTO');

export interface StiffMetrics {
  hipAngle: number;
  kneeAngle: number;
  /** Inclinação do tronco em relação à vertical (0 = em pé). */
  trunkLean: number;
  /** Quadril-ombro-orelha (180 = cabeça na linha do tronco). Ausente = orelha não visível. */
  neckAngle?: number;
  /** Quadril atrás do tornozelo, em fração da coxa (positivo = atrás). Ausente = não deu pra medir. */
  hipBack?: number;
}

export function stiffMetrics(lms: Landmark[], width: number, height: number, side: Side): StiffMetrics {
  const p = SIDE_POINTS[side];
  const sh = toPx(lms[p.shoulder], width, height);
  const hip = toPx(lms[p.hip], width, height);
  const knee = toPx(lms[p.knee], width, height);
  const ankle = toPx(lms[p.ankle], width, height);
  const m: StiffMetrics = { hipAngle: angleAt(sh, hip, knee), kneeAngle: angleAt(hip, knee, ankle), trunkLean: trunkAngle(sh, hip) };
  const earLm = lms[side === 'left' ? 7 : 8];
  if (earLm && (earLm.visibility ?? 1) >= 0.5) m.neckAngle = angleAt(hip, sh, toPx(earLm, width, height));
  const thigh = Math.hypot(hip.x - knee.x, hip.y - knee.y);
  const facing = Math.sign(sh.x - hip.x); // inclinado, o ombro fica à frente do quadril
  if (thigh > 0 && facing !== 0) m.hipBack = ((ankle.x - hip.x) * facing) / thigh;
  return m;
}

export function judgeStiffDepth(maxTrunkLean: number, level: unknown = DEFAULT_DEPTH_LEVEL) {
  const required = STIFF_MIN_TRUNK_LEAN[normalizeDepthLevel(level)];
  const lean = round6(maxTrunkLean);
  if (lean >= required) return { deepEnough: true, near: false };
  return { deepEnough: false, near: lean >= required - STIFF_NEAR_MARGIN };
}

export interface StiffRep extends LiveRep {
  minHipAngle: number;
  bottomKneeAngle: number;
  maxTrunkLean: number;
}

export class StiffRepCounter implements LiveRepCounter {
  readonly ruleId = 'stiff' as const;
  readonly reps: StiffRep[] = [];
  private cycle = new RepCycle(STIFF_REP_START_HIP_ANGLE, STIFF_REP_END_HIP_ANGLE);
  private maxLean = 0;
  private bottomKnee = 180;
  private bottomNeck: number | null = null;
  private bottomHipBack: number | null = null;
  /** Já passou o primeiro movimento da série (que pode ser só pegar a barra). */
  private pickupChecked = false;
  private depthLevel: DepthLevel;

  /** `checkKnee` falso = peso morto convencional, em que dobrar o joelho faz parte do movimento. */
  constructor(level: unknown = DEFAULT_DEPTH_LEVEL, readonly checkKnee = true) { this.depthLevel = normalizeDepthLevel(level); }
  get level() { return this.depthLevel; }
  setDepthLevel(level: unknown) { this.depthLevel = normalizeDepthLevel(level); }
  get inRep() { return this.cycle.inRep; }
  get atTop() { return this.cycle.atTop; }
  reset() { this.cycle.reset(); this.reps.length = 0; this.pickupChecked = false; this.clearRep(); }
  abortRep() { this.cycle.abort(); this.clearRep(); }
  private clearRep() { this.maxLean = 0; this.bottomKnee = 180; this.bottomNeck = null; this.bottomHipBack = null; }
  /** Guarda cabeça e quadril no ponto de maior inclinação (o fundo do stiff). */
  private takeBottom(m: StiffMetrics) {
    if (m.trunkLean < this.maxLean) return;
    this.maxLean = m.trunkLean;
    this.bottomNeck = m.neckAngle ?? this.bottomNeck;
    this.bottomHipBack = m.hipBack ?? this.bottomHipBack;
  }
  waitForStanding() { this.abortRep(); }
  measureSide(lms: Landmark[]): Side { return pickSide(lms); }
  update(lms: Landmark[], width: number, height: number, side: Side, t?: number) {
    return this.push(stiffMetrics(lms, width, height, side), t);
  }

  push(m: StiffMetrics, t?: number): StiffRep | null {
    const ev = this.cycle.step(m.hipAngle, t);
    if (ev === 'start') {
      this.clearRep();
      this.bottomKnee = m.kneeAngle;
      this.takeBottom(m);
    } else if (ev === 'bottom') {
      this.bottomKnee = m.kneeAngle; // joelho medido no ponto mais baixo
      this.takeBottom(m);
    } else if (ev === 'none' && this.cycle.inRep) {
      this.takeBottom(m);
    }
    if (ev !== 'end') return null;

    const descentSeconds = this.cycle.descentSeconds();
    // Pegar a barra: primeiro movimento rápido ou agachando. Não conta; a próxima descida já vale.
    if (!this.pickupChecked) {
      this.pickupChecked = true;
      const quick = descentSeconds != null && descentSeconds < STIFF_PICKUP_MAX_DESCENT_SECONDS;
      const crouch = this.checkKnee && this.bottomKnee < STIFF_PICKUP_KNEE_ANGLE;
      if (quick || crouch) {
        this.cycle.finish();
        this.clearRep();
        return null;
      }
    }

    const errors: StiffError[] = [];
    const { deepEnough, near } = judgeStiffDepth(this.maxLean, this.depthLevel);
    if (!deepEnough) errors.push(near ? 'depth_near' : 'depth');
    if (this.bottomHipBack != null && this.maxLean >= 30 && this.bottomHipBack < STIFF_MIN_HIP_BACK) errors.push('hip_back');
    if (this.bottomNeck != null && this.maxLean >= 30 && this.bottomNeck < STIFF_MIN_NECK_ANGLE) errors.push('neck');
    if (this.checkKnee && this.bottomKnee < STIFF_MIN_KNEE_ANGLE) errors.push('knee');
    const fastDescent = descentSeconds != null && descentSeconds < STIFF_MIN_DESCENT_SECONDS;
    if (fastDescent) errors.push('descent');
    const rep: StiffRep = {
      index: this.reps.length + 1,
      complete: deepEnough,
      errors,
      descentSeconds,
      fastDescent,
      minHipAngle: Math.round(this.cycle.minAngle),
      bottomKneeAngle: Math.round(this.bottomKnee),
      maxTrunkLean: Math.round(this.maxLean),
    };
    this.reps.push(rep);
    this.cycle.finish();
    this.clearRep();
    return rep;
  }
}

export const stiffRule: ExerciseRule = {
  id: 'stiff',
  label: 'Stiff',
  // Good morning e peso morto são o mesmo movimento de quadril (tronco reto, quadril pra trás, encaixa em cima).
  keywords: ['STIFF', 'RDL', 'TERRA ROMENO', 'GOOD MORNING', 'PESO MORTO'],
  view: 'side',
  instruction: () => POSITION_MESSAGES.no_body,
  silhouette: () => 'standing',
  messages: STIFF_MESSAGES,
  minDescentSeconds: STIFF_MIN_DESCENT_SECONDS,
  // Joelho: avisa 1x por série. Quadril pra trás e cabeça/coluna alinhada repetem (o mais importante).
  speakOncePerSeries: ['knee'],
  needsFrontLeg: false,
  levelHints: {
    iniciante: `tronco inclinado pelo menos ${STIFF_MIN_TRUNK_LEAN.iniciante}°`,
    intermediario: `tronco inclinado pelo menos ${STIFF_MIN_TRUNK_LEAN.intermediario}°`,
    avancado: `tronco inclinado pelo menos ${STIFF_MIN_TRUNK_LEAN.avancado}°`,
    pro: `tronco inclinado pelo menos ${STIFF_MIN_TRUNK_LEAN.pro}°`,
  },
  createCounter: (level, _leg, name) => new StiffRepCounter(level, !isConventionalDeadlift(name)),
};
