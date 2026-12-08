/**
 * Gravação sem contagem: decide o fim sozinho quando o aluno fica parado depois de se mexer.
 * Puro: recebe a diferença entre dois quadros pequenos (0–1) e o relógio.
 */
export const STILL_STOP_MS = 4000;
/** Só vale "parado" depois de pelo menos este tempo de movimento (evita parar antes da série). */
export const MIN_MOVE_MS = 3000;
export const MOVE_THRESHOLD = 0.012;

export type MotionState = 'waiting' | 'moving' | 'still' | 'stop';

export class StillnessDetector {
  private lastT: number | null = null;
  private movedMs = 0;
  private stillSince: number | null = null;

  constructor(private readonly opts = { threshold: MOVE_THRESHOLD, stillMs: STILL_STOP_MS, minMoveMs: MIN_MOVE_MS }) {}

  /** `diff` = diferença média de brilho entre este quadro e o anterior (0–1). */
  push(t: number, diff: number): MotionState {
    const dt = this.lastT == null ? 0 : Math.min(1000, Math.max(0, t - this.lastT));
    this.lastT = t;
    if (diff >= this.opts.threshold) {
      this.movedMs += dt;
      this.stillSince = null;
      return 'moving';
    }
    if (this.movedMs < this.opts.minMoveMs) return 'waiting';
    if (this.stillSince == null) this.stillSince = t;
    return t - this.stillSince >= this.opts.stillMs ? 'stop' : 'still';
  }
}

/** Diferença média de brilho entre dois quadros RGBA do mesmo tamanho (0–1). */
export function frameDiff(a: Uint8ClampedArray, b: Uint8ClampedArray): number {
  const n = Math.min(a.length, b.length);
  if (!n) return 0;
  let sum = 0;
  for (let i = 0; i < n; i += 4) {
    const la = 0.2126 * a[i] + 0.7152 * a[i + 1] + 0.0722 * a[i + 2];
    const lb = 0.2126 * b[i] + 0.7152 * b[i + 1] + 0.0722 * b[i + 2];
    sum += Math.abs(la - lb);
  }
  return sum / (n / 4) / 255;
}
