/**
 * Onda da cadência na correção ao vivo: mostra o vai e vem do movimento nos últimos segundos,
 * pra o aluno ver o ritmo (descida lenta, subida controlada, pausa).
 *
 * Genérico para qualquer exercício: acompanha os ângulos de joelho, quadril, cotovelo e ombro do
 * lado medido e desenha o que mais se mexeu na janela (no stiff = quadril, na rosca = cotovelo).
 */
import { angleAt, toPx, type Landmark, type Side } from './squatAnalysis';

export const CADENCE_WINDOW_MS = 8000;
/** Ângulo precisa variar pelo menos isto (graus) na janela pra virar onda; abaixo = parado. */
export const CADENCE_MIN_RANGE = 12;

const IDX: Record<Side, { sh: number; el: number; wr: number; hip: number; knee: number; ankle: number }> = {
  left: { sh: 11, el: 13, wr: 15, hip: 23, knee: 25, ankle: 27 },
  right: { sh: 12, el: 14, wr: 16, hip: 24, knee: 26, ankle: 28 },
};

type Joint = 'knee' | 'hip' | 'elbow' | 'shoulder';
const JOINTS: Joint[] = ['knee', 'hip', 'elbow', 'shoulder'];

const visible = (l?: Landmark) => !!l && (l.visibility ?? 1) >= 0.5;

export function jointAngles(lms: Landmark[], side: Side, w: number, h: number): Partial<Record<Joint, number>> {
  const i = IDX[side];
  const p = (k: number) => (visible(lms[k]) ? toPx(lms[k], w, h) : null);
  const sh = p(i.sh), el = p(i.el), wr = p(i.wr), hip = p(i.hip), knee = p(i.knee), ankle = p(i.ankle);
  const out: Partial<Record<Joint, number>> = {};
  if (hip && knee && ankle) out.knee = angleAt(hip, knee, ankle);
  if (sh && hip && knee) out.hip = angleAt(sh, hip, knee);
  if (sh && el && wr) out.elbow = angleAt(sh, el, wr);
  if (hip && sh && el) out.shoulder = angleAt(hip, sh, el);
  return out;
}

export class CadenceWave {
  private frames: { t: number; a: Partial<Record<Joint, number>> }[] = [];

  reset() { this.frames = []; }

  push(lms: Landmark[], side: Side, w: number, h: number, t: number) {
    this.pushAngles(jointAngles(lms, side, w, h), t);
  }

  pushAngles(a: Partial<Record<Joint, number>>, t: number) {
    this.frames.push({ t, a });
    while (this.frames.length && t - this.frames[0].t > CADENCE_WINDOW_MS) this.frames.shift();
  }

  /** Articulação que mais se mexeu na janela (ou null se está tudo parado). */
  activeJoint(): Joint | null {
    let best: Joint | null = null, bestRange = CADENCE_MIN_RANGE;
    for (const j of JOINTS) {
      let lo = Infinity, hi = -Infinity;
      for (const f of this.frames) { const v = f.a[j]; if (v == null) continue; if (v < lo) lo = v; if (v > hi) hi = v; }
      if (hi - lo >= bestRange) { bestRange = hi - lo; best = j; }
    }
    return best;
  }

  /** Pontos do polyline num viewBox 0..100 × 0..40 (direita = agora). Vazio = sem movimento. */
  points(now: number): string {
    const j = this.activeJoint();
    if (!j) return '';
    const pts = this.frames.filter((f) => f.a[j] != null).map((f) => ({ t: f.t, v: f.a[j]! }));
    if (pts.length < 2) return '';
    let lo = Infinity, hi = -Infinity;
    for (const p of pts) { if (p.v < lo) lo = p.v; if (p.v > hi) hi = p.v; }
    const span = Math.max(hi - lo, 1);
    const t0 = now - CADENCE_WINDOW_MS;
    // ângulo alto (estendido) em cima, fechado embaixo
    return pts
      .map((p) => `${Math.max(0, ((p.t - t0) / CADENCE_WINDOW_MS) * 100).toFixed(1)},${(4 + ((hi - p.v) / span) * 32).toFixed(1)}`)
      .join(' ');
  }
}
