import { describe, it, expect } from 'vitest';
import { CadenceWave, CADENCE_WINDOW_MS } from '@/lib/liveCorrection/cadenceWave';

describe('Cadência ao vivo (onda)', () => {
  it('desenha a articulação que mais se mexe e ignora quem está parado', () => {
    const w = new CadenceWave();
    for (let t = 0; t <= 6000; t += 100) {
      // quadril vai e vem (stiff), joelho quase parado
      w.pushAngles({ hip: 120 + 50 * Math.cos((t / 3000) * 2 * Math.PI), knee: 160 + (t % 200 ? 1 : 0) }, t);
    }
    expect(w.activeJoint()).toBe('hip');
    const pts = w.points(6000).split(' ');
    expect(pts.length).toBeGreaterThan(30);
    const ys = pts.map((p) => Number(p.split(',')[1]));
    expect(Math.min(...ys)).toBeCloseTo(4, 0);
    expect(Math.max(...ys)).toBeCloseTo(36, 0);
  });

  it('parado = sem onda; janela de 8 s descarta o antigo', () => {
    const w = new CadenceWave();
    for (let t = 0; t <= 3000; t += 100) w.pushAngles({ hip: 170, knee: 175 }, t);
    expect(w.points(3000)).toBe('');
    w.pushAngles({ elbow: 60 }, 3000 + CADENCE_WINDOW_MS + 1);
    expect(w.points(3000 + CADENCE_WINDOW_MS + 1)).toBe('');
  });
});
