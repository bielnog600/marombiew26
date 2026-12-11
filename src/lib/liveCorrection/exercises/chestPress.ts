/**
 * Regra "chest_press" (supino vertical / máquina sentada) — vista lateral, só tronco e braço.
 * A rep começa com o cotovelo dobrado (pegada perto do peito), estende e volta: a primeira
 * empurrada já conta, sem precisar ver o braço esticado antes.
 */
import {
  DEFAULT_DEPTH_LEVEL, angleAt, normalizeDepthLevel, toPx,
  type DepthLevel, type Landmark, type Side,
} from '../squatAnalysis';
import { round6 } from './common';
import {
  LockoutHold, SIDE_UPPER_LOST_MESSAGE, SIDE_UPPER_STILL_POINTS, isSideArmVisible, pickArmSide,
  tiltFromVertical, upperBodyStillScale,
} from './arms';
import { ARM_POINTS } from './lateralRaise';
import type { ExerciseRule, LiveRep, LiveRepCounter } from './types';

/** Cotovelo abaixo disto = voltando/dobrado (rep em andamento). */
export const CHEST_REP_START_ELBOW_ANGLE = 150;
/** Cotovelo acima disto = estendeu, fim da rep. */
export const CHEST_REP_END_ELBOW_ANGLE = 155;
/** Menor ângulo na volta até isto (com o cotovelo alinhado ao tronco) = completa. */
export const CHEST_MAX_BOTTOM_ANGLE = 90;
/** Ângulo até isto acima do exigido = "Volta um pouco mais" (continua incompleta). */
export const CHEST_NEAR_MARGIN = 10;
/** Cotovelo à frente da linha quadril→ombro até isto (fração do tronco) = alinhado ao tronco. */
export const CHEST_MAX_ELBOW_AHEAD = 0.15;
/** Maior ângulo em cima acima disto = "Não trava o cotovelo" (aviso). */
export const CHEST_MAX_TOP_ELBOW = 175;
/** Tronco (quadril→ombro) variando mais que isto (graus) dentro da rep = "Costas no encosto". */
export const CHEST_MAX_TRUNK_SWING = 10;
/** Volta mais rápida que isto (s) = "Controla a volta". */
export const CHEST_MIN_RETURN_SECONDS = 1.5;
/** Subiu isto do fundo e voltou a dobrar CHEST_REBOUND_DROP sem passar de 155° = não estendeu. */
export const CHEST_REBOUND_RISE = 30;
export const CHEST_REBOUND_DROP = 10;

export type ChestPressError = 'chest_back' | 'chest_back_near' | 'lockout' | 'elbow_lock' | 'chest_seat' | 'chest_return';
export const CHEST_PRESS_MESSAGES: Record<ChestPressError, string> = {
  chest_back: 'Volta mais',
  chest_back_near: 'Volta um pouco mais',
  lockout: 'Estica em cima',
  elbow_lock: 'Não trava o cotovelo',
  chest_seat: 'Costas no encosto',
  chest_return: 'Controla a volta',
};

export const CHEST_PRESS_INSTRUCTION = 'Celular de lado da máquina, com o corpo da cintura pra cima e o braço aparecendo';

export interface ChestPressMetrics {
  elbowAngle: number;
  /** Distância do cotovelo à linha quadril→ombro ÷ tronco, com sinal (lado da imagem). */
  elbowPerp: number;
  /** Mesma medida para o punho: diz para que lado da imagem fica a frente do corpo. */
  wristPerp: number;
  /** Inclinação quadril→ombro em relação à vertical (graus, com sinal). */
  trunkTilt: number;
}

export function chestPressMetrics(lms: Landmark[], width: number, height: number, side: Side): ChestPressMetrics {
  const a = ARM_POINTS[side];
  const P = (i: number) => toPx(lms[i], width, height);
  const sh = P(a.shoulder), el = P(a.elbow), wr = P(a.wrist), hip = P(a.hip);
  const trunk = Math.hypot(sh.x - hip.x, sh.y - hip.y) || 1;
  const ux = (sh.x - hip.x) / trunk, uy = (sh.y - hip.y) / trunk;
  const perp = (p: { x: number; y: number }) => ((p.x - hip.x) * uy - (p.y - hip.y) * ux) / trunk;
  return { elbowAngle: angleAt(sh, el, wr), elbowPerp: perp(el), wristPerp: perp(wr), trunkTilt: tiltFromVertical(hip, sh) };
}

export function judgeChestReturn(minElbow: number, elbowAligned: boolean) {
  const m = round6(minElbow);
  if (m <= CHEST_MAX_BOTTOM_ANGLE && elbowAligned) return { complete: true, near: false };
  return { complete: false, near: m <= CHEST_MAX_BOTTOM_ANGLE + CHEST_NEAR_MARGIN };
}

export interface ChestPressRep extends LiveRep {
  minElbowAngle: number;
  /** Maior ângulo em cima. */
  topElbowAngle: number;
  /** Cotovelo à frente do tronco no ponto mais recuado (fração do tronco). */
  elbowAhead: number;
  trunkSwing: number;
}

interface Pending { min: number; ahead: number; swing: number; descent: number | null }

export class ChestPressCounter implements LiveRepCounter {
  readonly ruleId = 'chest_press' as const;
  readonly reps: ChestPressRep[] = [];
  private phase: 'up' | 'down' = 'up';
  private last: number | null = null;
  private min = Infinity;
  private bottomAt: number | null = null;
  private descentStartAt: number | null = null;
  private riseMax = -Infinity;
  private riseMaxAt: number | null = null;
  private minPerp = Infinity;
  private maxPerp = -Infinity;
  private minTilt = Infinity;
  private maxTilt = -Infinity;
  /** Punho mais afastado do tronco visto na série: o sinal diz onde é a frente. */
  private frontRef = 0;
  private hold = new LockoutHold<Pending>();
  private depthLevel: DepthLevel;

  constructor(level: unknown = DEFAULT_DEPTH_LEVEL) { this.depthLevel = normalizeDepthLevel(level); }
  get level() { return this.depthLevel; }
  setDepthLevel(level: unknown) { this.depthLevel = normalizeDepthLevel(level); }
  get inRep() { return this.phase === 'down' || this.hold.active; }
  /** Braço estendido, sem rep aberta. */
  get atTop() { return !this.hold.active && this.phase === 'up' && this.last != null && this.last > CHEST_REP_END_ELBOW_ANGLE; }

  reset() { this.reps.length = 0; this.frontRef = 0; this.clear(); }
  /** Não espera ver o braço esticado: na máquina a série começa dobrado. */
  abortRep() { this.clear(); }
  waitForStanding() { this.clear(); }
  measureSide(lms: Landmark[]): Side { return pickArmSide(lms); }
  update(lms: Landmark[], width: number, height: number, side: Side, t?: number) {
    return this.push(chestPressMetrics(lms, width, height, side), t);
  }
  flush(): ChestPressRep | null {
    const taken = this.hold.take();
    return taken ? this.build(taken.data, taken.peak, false) : null;
  }

  private clear() {
    this.phase = 'up';
    this.last = null;
    this.descentStartAt = null;
    this.hold.clear();
    this.resetRep();
  }

  private resetRep() {
    this.min = Infinity;
    this.bottomAt = null;
    this.riseMax = -Infinity;
    this.riseMaxAt = null;
    this.minPerp = Infinity;
    this.maxPerp = -Infinity;
    this.minTilt = Infinity;
    this.maxTilt = -Infinity;
  }

  private track(m: ChestPressMetrics) {
    this.minPerp = Math.min(this.minPerp, m.elbowPerp);
    this.maxPerp = Math.max(this.maxPerp, m.elbowPerp);
    this.minTilt = Math.min(this.minTilt, m.trunkTilt);
    this.maxTilt = Math.max(this.maxTilt, m.trunkTilt);
  }

  private startRep(m: ChestPressMetrics, t: number | null) {
    this.phase = 'down';
    this.resetRep();
    this.min = m.elbowAngle;
    this.bottomAt = t;
    this.riseMax = m.elbowAngle;
    this.riseMaxAt = t;
    this.track(m);
  }

  private pending(): Pending {
    const ahead = this.frontRef >= 0 ? this.minPerp : -this.maxPerp;
    const descent = this.descentStartAt != null && this.bottomAt != null && this.bottomAt >= this.descentStartAt
      ? Math.round((this.bottomAt - this.descentStartAt) / 10) / 100
      : null;
    return { min: this.min, ahead, swing: this.maxTilt - this.minTilt, descent };
  }

  push(m: ChestPressMetrics, t?: number): ChestPressRep | null {
    const a = m.elbowAngle;
    const now = t ?? null;
    const prev = this.last;
    this.last = a;
    if (Math.abs(m.wristPerp) > Math.abs(this.frontRef)) this.frontRef = m.wristPerp;
    let out: ChestPressRep | null = null;
    if (this.hold.active) {
      this.hold.track(a);
      if (a < CHEST_REP_START_ELBOW_ANGLE || this.hold.shouldClose(a, now)) {
        const taken = this.hold.take()!;
        out = this.build(taken.data, taken.peak, false);
      }
    }
    if (this.phase === 'up') {
      if (a > CHEST_REP_END_ELBOW_ANGLE) this.descentStartAt = null;
      else if (now != null && prev != null && prev > CHEST_REP_END_ELBOW_ANGLE) this.descentStartAt = now;
      if (a < CHEST_REP_START_ELBOW_ANGLE) this.startRep(m, now);
      return out;
    }

    this.track(m);
    if (a < this.min) {
      this.min = a;
      this.bottomAt = now;
      this.riseMax = a;
      this.riseMaxAt = now;
      return out;
    }
    if (a > CHEST_REP_END_ELBOW_ANGLE) {
      this.hold.open(this.pending(), a, now);
      this.phase = 'up';
      this.descentStartAt = null;
      return out;
    }
    if (a > this.riseMax) { this.riseMax = a; this.riseMaxAt = now; }
    if (this.riseMax - this.min >= CHEST_REBOUND_RISE && a <= this.riseMax - CHEST_REBOUND_DROP) {
      // Não estendeu e já voltou a dobrar: fecha esta e começa a próxima.
      const rep = this.build(this.pending(), this.riseMax, true);
      this.descentStartAt = this.riseMaxAt;
      this.startRep(m, now);
      return rep;
    }
    return out;
  }

  private build(data: Pending, peak: number, partial: boolean): ChestPressRep {
    const errors: ChestPressError[] = [];
    const aligned = Number.isFinite(data.ahead) ? round6(data.ahead) <= CHEST_MAX_ELBOW_AHEAD : true;
    const verdict = judgeChestReturn(data.min, aligned);
    if (!verdict.complete) errors.push(verdict.near ? 'chest_back_near' : 'chest_back');
    if (partial) errors.push('lockout');
    else if (round6(peak) > CHEST_MAX_TOP_ELBOW) errors.push('elbow_lock');
    const swing = Number.isFinite(data.swing) ? data.swing : 0;
    if (round6(swing) > CHEST_MAX_TRUNK_SWING) errors.push('chest_seat');
    const fastDescent = data.descent != null && data.descent < CHEST_MIN_RETURN_SECONDS;
    if (fastDescent) errors.push('chest_return');
    const rep: ChestPressRep = {
      index: this.reps.length + 1,
      complete: verdict.complete,
      errors,
      descentSeconds: data.descent,
      fastDescent,
      minElbowAngle: Math.round(data.min),
      topElbowAngle: Math.round(peak),
      elbowAhead: Number.isFinite(data.ahead) ? Math.round(data.ahead * 100) / 100 : 0,
      trunkSwing: Math.round(swing),
    };
    this.reps.push(rep);
    return rep;
  }
}

const hint = `cotovelo até ${CHEST_MAX_BOTTOM_ANGLE}° e alinhado ao tronco`;

export const chestPressRule: ExerciseRule = {
  id: 'chest_press',
  label: 'Supino vertical',
  keywords: ['SUPINO VERTICAL', 'SUPINO VERT'],
  view: 'side',
  instruction: () => CHEST_PRESS_INSTRUCTION,
  silhouette: () => 'side_upper',
  messages: CHEST_PRESS_MESSAGES,
  minDescentSeconds: CHEST_MIN_RETURN_SECONDS,
  needsFrontLeg: false,
  levelHints: { iniciante: hint, intermediario: hint, avancado: hint, pro: hint },
  createCounter: (level) => new ChestPressCounter(level),
  isBodyVisible: (lms, side) => isSideArmVisible(lms, side),
  lostMessage: SIDE_UPPER_LOST_MESSAGE,
  stillPoints: SIDE_UPPER_STILL_POINTS,
  stillScale: (lms, width, height) => upperBodyStillScale(lms, width, height),
  skeleton: 'arm_side',
  startHint: 'A contagem começa sozinha quando você aparecer de lado, sentado na máquina, da cintura pra cima, parado, por 2 segundos.',
  speakOncePerSeries: ['elbow_lock'],
};
