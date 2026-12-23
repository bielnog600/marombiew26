import { describe, it, expect } from 'vitest';
import { OneEuroFilter, ONE_EURO_DEFAULTS } from '@/lib/poseTracking/oneEuro';
import {
  PoseStabilizer, POSE_HOLD_MS, POSE_SEGMENTS, SEGMENT_MAX_CHANGE, type PosePt,
} from '@/lib/poseTracking/stabilizer';
import {
  FpsMonitor, PoseModelFallback, POSE_MODEL_URLS, POSE_MIN_CONFIDENCE, initialPoseTier, rememberLiteTier, POSE_LITE_MEMORY_MS,
} from '@/lib/poseTracking/modelPolicy';
import { LandmarkSmoother } from '@/lib/liveCorrection/squatAnalysis';

/** Ruído determinístico em [-1, 1]. */
function noise(seed: number) {
  let s = seed;
  return () => { s = (s * 1664525 + 1013904223) % 4294967296; return (s / 4294967296) * 2 - 1; };
}
const sd = (v: number[]) => { const m = v.reduce((a, b) => a + b, 0) / v.length; return Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / v.length); };
const FRAME = 1000 / 30;

describe('Filtro One Euro', () => {
  it('ponto parado com ruído fica firme (melhor que a média de 5 quadros)', () => {
    const rnd = noise(7), f = new OneEuroFilter(), mean = new LandmarkSmoother();
    const raw: number[] = [], out: number[] = [], avg: number[] = [];
    for (let i = 0; i < 300; i++) {
      const v = 0.5 + rnd() * 0.004;
      raw.push(v); out.push(f.filter(v, i * FRAME)); avg.push(mean.push([{ x: v, y: 0 }])[0].x);
    }
    const tail = (a: number[]) => sd(a.slice(60));
    expect(tail(out)).toBeLessThan(tail(raw) * 0.5);
    expect(tail(out)).toBeLessThan(tail(avg));
  });

  it('degrau: acompanha em poucos quadros', () => {
    const f = new OneEuroFilter();
    for (let i = 0; i < 30; i++) f.filter(0.2, i * FRAME);
    let v = 0;
    for (let i = 30; i < 34; i++) v = f.filter(0.5, i * FRAME);
    expect(v).toBeGreaterThan(0.2 + 0.3 * 0.9);
  });

  it('em movimento atrasa menos que a média de 5 quadros', () => {
    const f = new OneEuroFilter(), mean = new LandmarkSmoother();
    let a = 0, b = 0, truth = 0;
    for (let i = 0; i < 60; i++) {
      truth = 0.2 + (0.3 * i) / 30; // 0,3 tela/s
      a = f.filter(truth, i * FRAME); b = mean.push([{ x: truth, y: 0 }])[0].x;
    }
    expect(Math.abs(truth - a)).toBeLessThan(Math.abs(truth - b));
    expect(ONE_EURO_DEFAULTS.minCutoff).toBeGreaterThan(0);
  });
});

/** Perna esquerda de lado: quadril (23), joelho (25), tornozelo (27). */
function pose(over: Record<number, Partial<PosePt>> = {}): PosePt[] {
  // Só tronco e perna esquerda aparecem; o resto está fora de vista.
  const l: PosePt[] = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.1, z: 0, visibility: 0.1 }));
  l[11] = { x: 0.5, y: 0.2, z: 0, visibility: 0.9 };
  l[23] = { x: 0.5, y: 0.5, z: 0, visibility: 0.9 };
  l[25] = { x: 0.5, y: 0.7, z: 0, visibility: 0.9 };
  l[27] = { x: 0.5, y: 0.9, z: 0, visibility: 0.9 };
  for (const [i, p] of Object.entries(over)) l[+i] = { ...l[+i], ...p };
  return l;
}

function calibrated() {
  const s = new PoseStabilizer();
  let t = 0;
  for (let i = 0; i < 15; i++, t += FRAME) s.observeStill(s.push(pose(), t));
  expect(s.lockCalibration()).toBe(true);
  return { s, t };
}

describe('Estabilização dos pontos', () => {
  it('visibilidade baixa: segura a última posição por até 300 ms e depois entrega como perdido', () => {
    const s = new PoseStabilizer();
    let t = 0;
    for (let i = 0; i < 10; i++, t += FRAME) s.push(pose(), t);
    const lostAt = t;
    const bad = { 25: { x: 0.9, y: 0.2, visibility: 0.1 } };
    let out = s.push(pose(bad), t);
    expect(out[25].x).toBeCloseTo(0.5, 3);
    expect(out[25].visibility).toBeGreaterThanOrEqual(0.5);
    expect(s.heldPoints).toContain(25);
    while (t - lostAt <= POSE_HOLD_MS) { t += FRAME; out = s.push(pose(bad), t); }
    expect(out[25].visibility).toBeLessThan(0.5);
    expect(s.heldPoints).not.toContain(25);
    // Voltou: recomeça na posição nova, sem escorregar do lugar antigo.
    out = s.push(pose({ 25: { x: 0.6, y: 0.7 } }), t + FRAME);
    expect(out[25].x).toBeCloseTo(0.6, 5);
  });

  it('calibra os segmentos com a pessoa parada', () => {
    const { s } = calibrated();
    const thigh = POSE_SEGMENTS.findIndex(([a, b]) => a === 23 && b === 25);
    expect(s.segmentLengths![thigh]).toBeCloseTo(0.2, 2);
    const none = new PoseStabilizer();
    none.observeStill(pose());
    expect(none.lockCalibration()).toBe(false);
  });

  it('joelho que pula (segmento muda > 25%) é descartado e o ponto fica onde estava', () => {
    const { s, t } = calibrated();
    // Joelho vai parar em outro lugar: coxa de 0,20 para 0,36.
    const out = s.push(pose({ 25: { x: 0.8, y: 0.6 } }), t);
    expect(s.heldPoints).toEqual([25]);
    expect(out[25].x).toBeCloseTo(0.5, 3);
    expect(out[25].y).toBeCloseTo(0.7, 3);
    // No quadro seguinte o joelho volta: segue normalmente.
    const next = s.push(pose(), t + FRAME);
    expect(s.heldPoints).toEqual([]);
    expect(next[25].y).toBeCloseTo(0.7, 3);
    expect(SEGMENT_MAX_CHANGE).toBe(0.25);
  });

  it('movimento normal (coxa encurtando aos poucos, como no agachamento de frente) não é descartado', () => {
    const { s, t } = calibrated();
    let now = t;
    for (let i = 1; i <= 20; i++, now += FRAME) {
      s.push(pose({ 11: { y: 0.2 + 0.008 * i }, 23: { y: 0.5 + 0.008 * i } }), now); // tronco descendo: coxa encurta 4% por quadro
      expect(s.heldPoints).toEqual([]);
    }
  });

  it('diferença que persiste (pessoa chegou mais perto) vira a nova referência depois do tempo de espera', () => {
    const { s, t } = calibrated();
    const far = { 25: { x: 0.5, y: 0.8 }, 27: { x: 0.5, y: 1.1 } };
    let now = t, held = 0;
    for (let i = 0; i < 20; i++, now += FRAME) { s.push(pose(far), now); if (s.heldPoints.length) held++; }
    expect(held).toBeGreaterThan(0);
    expect(held).toBeLessThanOrEqual(Math.ceil(POSE_HOLD_MS / FRAME) + 1);
    expect(s.heldPoints).toEqual([]);
  });
});

describe('Modelo de pose', () => {
  it('completo por padrão; mesmas confianças; nunca o pesado', () => {
    expect(new PoseModelFallback().tier).toBe('full');
    expect(POSE_MODEL_URLS.full).toContain('pose_landmarker_full');
    expect(POSE_MODEL_URLS.lite).toContain('pose_landmarker_lite');
    expect(Object.values(POSE_MODEL_URLS).join()).not.toContain('heavy');
    expect(POSE_MIN_CONFIDENCE).toBe(0.6);
  });

  it('menos de 15 quadros/s por 3 s troca para o leve, uma vez só', () => {
    const fb = new PoseModelFallback('full');
    let fired = 0, t = 0;
    for (; t < 2900; t += 100) if (fb.frame(t, 90)) fired++; // ~11 fps, mas ainda não deu 3 s
    expect(fired).toBe(0);
    for (; t < 6000; t += 100) if (fb.frame(t, 90)) fired++;
    expect(fired).toBe(1);
    expect(fb.tier).toBe('lite');
  });

  it('aparelho rápido (ou câmera lenta com detecção rápida) continua no completo', () => {
    const fb = new PoseModelFallback('full');
    for (let t = 0; t < 10000; t += 33) expect(fb.frame(t, 25)).toBe(false);
    const dark = new PoseModelFallback('full');
    for (let t = 0; t < 10000; t += 100) expect(dark.frame(t, 30)).toBe(false); // câmera a 10 fps, detecção de 30 ms
    expect(dark.tier).toBe('full');
    const m = new FpsMonitor();
    expect(m.push(0, 50)).toBeNull();
  });

  it('lembra por alguns dias que o aparelho precisou do leve', () => {
    const store = new Map<string, string>();
    const storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v); } };
    expect(initialPoseTier(1000, storage)).toBe('full');
    rememberLiteTier(1000, storage);
    expect(initialPoseTier(2000, storage)).toBe('lite');
    expect(initialPoseTier(1000 + POSE_LITE_MEMORY_MS + 1, storage)).toBe('full');
    expect(initialPoseTier(0, { getItem: () => { throw new Error('bloqueado'); }, setItem: () => undefined })).toBe('full');
  });
});

describe('Pontos mais rápidos e sem salto', () => {
  it('ponto que some em movimento continua na direção em que ia (limitado), em vez de congelar', () => {
    const s = new PoseStabilizer();
    let t = 0;
    let x = 0.4;
    for (let i = 0; i < 12; i++, t += FRAME, x += 0.01) s.push(pose({ 15: { x, y: 0.5, visibility: 0.9 } }), t);
    const last = s.push(pose({ 15: { x, y: 0.5, visibility: 0.9 } }), t);
    t += FRAME;
    const held = s.push(pose({ 15: { x: 0.9, y: 0.9, visibility: 0.1 } }), t);
    expect(s.heldPoints).toContain(15);
    expect(held[15].x).toBeGreaterThan(last[15].x);
    expect(held[15].x - last[15].x).toBeLessThanOrEqual(0.04 + 1e-9);
  });
});
