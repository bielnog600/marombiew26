/**
 * Contador genérico de regras guiadas por UM ângulo (lógica pura, sem câmera).
 * Cada regra nova descreve o sinal, os limites e os avisos numa `AngleRuleSpec`; o ciclo da
 * rep, o topo que assenta (LockoutHold), os tempos e o descanso são os mesmos das regras antigas.
 */
import {
  DEFAULT_DEPTH_LEVEL, MIN_VISIBILITY, SIDE_POINTS, angleAt, normalizeDepthLevel, toPx,
  type DepthLevel, type Landmark, type Point, type Side,
} from '../squatAnalysis';
import { RepCycle, round6 } from './common';
import { AngleRest, LockoutHold, tiltFromVertical } from './arms';
import { ARM_POINTS } from './lateralRaise';
import type { ExerciseRuleId, LiveRep, LiveRepCounter } from './types';

/** O tempo da volta começa no último frame a até isto (graus) do ponto extremo, para não contar a pausa. */
export const ANGLE_EXTREME_MARGIN = 5;

/** Um frame: o ângulo principal e medidas auxiliares (balanço, cotovelo, quadril…). */
export interface AngleFrame { signal: number; aux?: Record<string, number> }
/** Medida auxiliar ao longo de uma rep. */
export interface AuxRange { start: number; min: number; max: number; atExtreme: number }
export interface AngleRepContext {
  /** Ponto extremo do ângulo na rep (menor em 'closing', maior em 'opening'). */
  extreme: number;
  /** Pico do lado da volta (só com `lockout`). */
  lockout: number | null;
  aux: Record<string, AuxRange>;
}
export type AngleVerdict = 'ok' | 'near' | 'far';

export interface AngleRuleSpec {
  ruleId: ExerciseRuleId;
  /** 'closing': a rep começa quando o ângulo cai abaixo de `start` e termina acima de `end`; 'opening': o contrário. */
  direction: 'closing' | 'opening';
  start: number;
  end: number;
  /** Extremo exigido (≤ em 'closing', ≥ em 'opening'), fixo ou por nível. Sem isto, usa `judge`. */
  target?: number | Record<DepthLevel, number>;
  /** Faltou até isto = aviso "um pouco mais" (continua incompleta). */
  nearMargin?: number;
  /** Amplitude medida por outra coisa que não o ângulo (ex.: cotovelo passando do tronco). */
  judge?(ctx: AngleRepContext): AngleVerdict;
  /** Também completa quando isto vale (ex.: halter na altura da orelha). */
  alsoComplete?(ctx: AngleRepContext): boolean;
  farError: string;
  nearError: string;
  /** Lado da volta: pico abaixo de `below.limit` ou acima de `above.limit` = aviso (a rep conta). */
  lockout?: { below?: { limit: number; error: string }; above?: { limit: number; error: string } };
  /** Avisos extras (a rep conta). */
  checks?: { error: string; failed(ctx: AngleRepContext): boolean }[];
  /** Fase excêntrica cronometrada: 'first' = da saída até o extremo; 'return' = do extremo até o fim. */
  tempo?: { phase: 'first' | 'return'; minSeconds: number; error: string };
  measureSide(lms: Landmark[]): Side;
  frame(lms: Landmark[], width: number, height: number, side: Side): AngleFrame;
}

export interface AngleRep extends LiveRep { extreme: number; lockoutAngle: number | null }

interface Pending { extreme: number; first: number | null; ret: number | null; aux: Record<string, AuxRange> }

export class AngleRuleCounter implements LiveRepCounter {
  readonly reps: AngleRep[] = [];
  private readonly sign: 1 | -1;
  private cycle: RepCycle;
  private hold = new LockoutHold<Pending>();
  private still = new AngleRest();
  private aux: Record<string, AuxRange> = {};
  private nearExtremeAt: number | null = null;
  /** Posição de repouso antes da rep (maior sinal fora da rep), para estimar o tempo do movimento inteiro. */
  private restTop = -Infinity;
  /** Medidas auxiliares no ponto de repouso (ex.: altura do quadril sentado antes de estender). */
  private restAux: Record<string, number> = {};
  private depthLevel: DepthLevel;

  constructor(readonly spec: AngleRuleSpec, level: unknown = DEFAULT_DEPTH_LEVEL) {
    this.sign = spec.direction === 'closing' ? 1 : -1;
    this.cycle = new RepCycle(this.sign * spec.start, this.sign * spec.end);
    this.depthLevel = normalizeDepthLevel(level);
  }

  get ruleId() { return this.spec.ruleId; }
  get level() { return this.depthLevel; }
  setDepthLevel(level: unknown) { this.depthLevel = normalizeDepthLevel(level); }
  get inRep() { return this.cycle.inRep || this.hold.active; }
  get atTop() { return !this.hold.active && this.cycle.atTop; }
  /** Na posição inicial ou parado em qualquer posição por 1 s (fim automático). */
  get resting() { return !this.hold.active && (this.cycle.atTop || this.still.resting); }

  reset() { this.cycle.reset(); this.reps.length = 0; this.hold.clear(); this.still.reset(); this.aux = {}; this.nearExtremeAt = null; this.restTop = -Infinity; this.restAux = {}; }
  abortRep() { this.cycle.abort(); this.hold.clear(); this.aux = {}; this.nearExtremeAt = null; }
  waitForStanding() { this.abortRep(); }
  measureSide(lms: Landmark[]): Side { return this.spec.measureSide(lms); }
  update(lms: Landmark[], width: number, height: number, side: Side, t?: number) {
    return this.pushFrame(this.spec.frame(lms, width, height, side), t);
  }
  flush(): AngleRep | null {
    const taken = this.hold.take();
    return taken ? this.build(taken.data, this.sign * taken.peak) : null;
  }

  pushFrame(f: AngleFrame, t?: number): AngleRep | null {
    const s = this.sign * f.signal;
    const now = t ?? null;
    this.still.push(f.signal, now);
    const values = f.aux ?? {};
    if (!this.cycle.inRep && s >= this.restTop) { this.restTop = s; this.restAux = values; }
    const ev = this.cycle.step(s, t);
    let out: AngleRep | null = null;
    if (this.hold.active) {
      this.hold.track(s);
      if (ev === 'start' || this.hold.shouldClose(s, now)) out = this.flush();
    }
    if (ev === 'start') {
      this.aux = {};
      for (const [k, v] of Object.entries(values)) {
        // "start" = posição de repouso antes da rep (o cruzamento do limite já é no meio do movimento).
        const r0 = this.restAux[k] ?? v;
        this.aux[k] = { start: r0, min: Math.min(r0, v), max: Math.max(r0, v), atExtreme: v };
      }
      this.nearExtremeAt = now;
    } else if (this.cycle.inRep) {
      for (const [k, v] of Object.entries(values)) {
        const r = this.aux[k] ?? (this.aux[k] = { start: v, min: v, max: v, atExtreme: v });
        if (v < r.min) r.min = v;
        if (v > r.max) r.max = v;
        if (ev === 'bottom') r.atExtreme = v;
      }
      if (s <= this.cycle.minAngle + ANGLE_EXTREME_MARGIN) this.nearExtremeAt = now;
    }
    if (ev === 'end') {
      const pending: Pending = {
        extreme: this.sign * this.cycle.minAngle,
        first: scaleSeconds(this.cycle.descentSeconds(), this.fullRangeFactor()),
        ret: now != null && this.nearExtremeAt != null && now >= this.nearExtremeAt
          ? scaleSeconds((now - this.nearExtremeAt) / 1000, this.fullRangeFactor()) : null,
        aux: this.aux,
      };
      this.cycle.finish();
      this.restTop = -Infinity;
      this.restAux = {};
      this.aux = {};
      if (this.spec.lockout) this.hold.open(pending, s, now);
      else out = this.build(pending, null);
    }
    return out;
  }

  /**
   * Os tempos são medidos só entre o limite de fim e o extremo (a parte que o ciclo enxerga);
   * aqui viram o tempo do movimento inteiro, do repouso até o extremo, na mesma velocidade.
   */
  private fullRangeFactor(): number {
    const min = this.cycle.minAngle;
    const seen = this.sign * this.spec.end - min;
    const full = this.restTop - min;
    if (!Number.isFinite(full) || !(seen > 0) || full <= seen) return 1;
    return Math.min(3, full / seen);
  }

  private verdict(ctx: AngleRepContext): AngleVerdict {
    const { spec } = this;
    if (spec.judge) return spec.judge(ctx);
    const required = typeof spec.target === 'number' ? spec.target : spec.target?.[this.depthLevel];
    if (required == null) return 'ok';
    const e = round6(ctx.extreme);
    const margin = spec.nearMargin ?? 0;
    if (spec.direction === 'closing') return e <= required ? 'ok' : e <= required + margin ? 'near' : 'far';
    return e >= required ? 'ok' : e >= required - margin ? 'near' : 'far';
  }

  private build(p: Pending, lockout: number | null): AngleRep {
    const { spec } = this;
    const ctx: AngleRepContext = { extreme: p.extreme, lockout, aux: p.aux };
    const errors: string[] = [];
    const verdict = this.verdict(ctx);
    const complete = verdict === 'ok' || !!spec.alsoComplete?.(ctx);
    if (!complete) errors.push(verdict === 'near' ? spec.nearError : spec.farError);
    if (lockout != null && spec.lockout) {
      const peak = round6(lockout);
      if (spec.lockout.below && peak < spec.lockout.below.limit) errors.push(spec.lockout.below.error);
      if (spec.lockout.above && peak > spec.lockout.above.limit) errors.push(spec.lockout.above.error);
    }
    for (const c of spec.checks ?? []) if (c.failed(ctx)) errors.push(c.error);
    const seconds = spec.tempo ? (spec.tempo.phase === 'first' ? p.first : p.ret) : p.first;
    const fast = !!spec.tempo && seconds != null && seconds < spec.tempo.minSeconds;
    if (fast) errors.push(spec.tempo!.error);
    const rep: AngleRep = {
      index: this.reps.length + 1,
      complete,
      errors,
      descentSeconds: seconds,
      fastDescent: fast,
      extreme: Math.round(p.extreme),
      lockoutAngle: lockout == null ? null : Math.round(lockout),
    };
    this.reps.push(rep);
    return rep;
  }
}

const scaleSeconds = (seconds: number | null, factor: number): number | null =>
  seconds == null ? null : Math.round(seconds * factor * 100) / 100;

/** Variação de uma medida auxiliar na rep (0 quando não medida). */
export const auxSpan = (ctx: AngleRepContext, key: string): number => {
  const r = ctx.aux[key];
  return r ? round6(r.max - r.min) : 0;
};

/* ───────────── Medidas compartilhadas (pontos 2D em pixels) ───────────── */

const seen = (l?: Landmark) => !!l && (l.visibility ?? 1) >= MIN_VISIBILITY;
const px = (lms: Landmark[], i: number, w: number, h: number): Point => toPx(lms[i], w, h);
export const BOTH_SIDES: readonly Side[] = ['left', 'right'];

/** Joelho (quadril-joelho-tornozelo) do lado. */
export function kneeAngleOf(lms: Landmark[], w: number, h: number, side: Side): number {
  const p = SIDE_POINTS[side];
  return angleAt(px(lms, p.hip, w, h), px(lms, p.knee, w, h), px(lms, p.ankle, w, h));
}
/** Cotovelo (ombro-cotovelo-punho) do lado. */
export function elbowAngleOf(lms: Landmark[], w: number, h: number, side: Side): number {
  const a = ARM_POINTS[side];
  return angleAt(px(lms, a.shoulder, w, h), px(lms, a.elbow, w, h), px(lms, a.wrist, w, h));
}
/** Inclinação do tronco (quadril→ombro) vs vertical, com sinal. */
export function trunkLeanOf(lms: Landmark[], w: number, h: number, side: Side): number {
  const a = ARM_POINTS[side];
  return tiltFromVertical(px(lms, a.hip, w, h), px(lms, a.shoulder, w, h));
}
/** Inclinação do braço (ombro→cotovelo) vs vertical, com sinal. */
export function upperArmTiltOf(lms: Landmark[], w: number, h: number, side: Side): number {
  const a = ARM_POINTS[side];
  return tiltFromVertical(px(lms, a.shoulder, w, h), px(lms, a.elbow, w, h));
}
/** Comprimento do tronco (ombro→quadril) do lado, em pixels. */
export function torsoLengthOf(lms: Landmark[], w: number, h: number, side: Side): number {
  const a = ARM_POINTS[side];
  const sh = px(lms, a.shoulder, w, h), hip = px(lms, a.hip, w, h);
  return Math.hypot(sh.x - hip.x, sh.y - hip.y) || 1;
}
/** Altura do quadril ÷ comprimento da coxa (diminui quando o quadril sobe na imagem). */
export function hipHeightOf(lms: Landmark[], w: number, h: number, side: Side): number {
  const p = SIDE_POINTS[side];
  const hip = px(lms, p.hip, w, h), knee = px(lms, p.knee, w, h);
  return hip.y / (Math.hypot(hip.x - knee.x, hip.y - knee.y) || 1);
}
/** Lados com os pontos visíveis; se nenhum, o lado medido. */
export function visibleSides(lms: Landmark[], side: Side, points: (s: Side) => readonly number[]): Side[] {
  const ok = BOTH_SIDES.filter((s) => points(s).every((i) => seen(lms[i])));
  return ok.length ? ok : [side];
}
