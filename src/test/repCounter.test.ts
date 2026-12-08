import { describe, expect, it } from 'vitest';
import { repExerciseFor } from '@/lib/repCounter/exercises';
import {
  RepCounter, buildCameraMetrics, repSpeech, restSpeech, rirFromVelocityDrop, slowSpeech, summarizeSeries,
  targetComparison, targetRepRange, type RepEvent,
} from '@/lib/repCounter/counter';

const FPS = 30;
const ROW = repExerciseFor('Remada baixa')!;
const SQUAT = repExerciseFor('Agachamento Smith')!;

type Segment = { hold?: number; close?: number; open?: number; top?: number; bottom?: number };

/** Sinal sintético: cada rep fecha (top→bottom) em `close` s e volta em `open` s; `hold` = parado no topo. */
function run(counter: RepCounter, segments: Segment[], opts: { noise?: number; startAt?: number } = {}) {
  const events: RepEvent[] = [];
  let t = opts.startAt ?? 0;
  let angle = 160;
  const step = 1000 / FPS;
  const feed = (a: number) => {
    const jitter = opts.noise ? Math.sin(t / 37) * opts.noise : 0;
    events.push(...counter.push(t, a + jitter));
    angle = a; t += step;
  };
  const ease = (from: number, to: number, seconds: number) => {
    const n = Math.max(1, Math.round(seconds * FPS));
    for (let i = 1; i <= n; i++) feed(from + (to - from) * (1 - Math.cos((Math.PI * i) / n)) / 2);
  };
  for (const seg of segments) {
    if (seg.hold) { const n = Math.round(seg.hold * FPS); for (let i = 0; i < n; i++) feed(angle); }
    if (seg.close) {
      const top = seg.top ?? 160, bottom = seg.bottom ?? 60;
      ease(top, bottom, seg.close);
      ease(bottom, top, seg.open ?? seg.close);
    }
  }
  return { events, t };
}
const rep = (close = 1.0, open = 1.4, extra: Segment = {}): Segment => ({ close, open, ...extra });
const count = (events: RepEvent[], type: RepEvent['type']) => events.filter((e) => e.type === type).length;

describe('contar com câmera — contagem', () => {
  it('12 reps limpas contam 12', () => {
    const c = new RepCounter(ROW);
    const { events } = run(c, [{ hold: 1 }, ...Array.from({ length: 12 }, () => rep())], { noise: 1.5 });
    expect(c.count).toBe(12);
    expect(count(events, 'rep')).toBe(12);
    expect(count(events, 'short')).toBe(0);
    expect(count(events, 'slow')).toBe(0);
    // Tempos medidos perto do sinal (ida 1,0 s, volta 1,4 s).
    c.finish();
    expect(c.reps[5].closingS).toBeGreaterThan(0.6);
    expect(c.reps[5].closingS).toBeLessThan(1.2);
    expect(c.reps[5].openingS!).toBeGreaterThan(0.9);
    expect(c.reps[5].openingS!).toBeLessThan(1.6);
  });

  it('tremida pequena não conta', () => {
    const c = new RepCounter(ROW);
    // 20 s oscilando ±6° a 3 Hz no topo.
    for (let i = 0; i < 20 * FPS; i++) c.push((i * 1000) / FPS, 160 + 6 * Math.sin((2 * Math.PI * 3 * i) / FPS));
    expect(c.count).toBe(0);
    expect(c.status()).toBe('waiting');
  });

  it('tremida entre reps não vira rep extra e respeita 1,0 s entre reps', () => {
    const c = new RepCounter(ROW);
    run(c, [rep(), rep(), rep(), { close: 0.25, open: 0.25, top: 160, bottom: 150 }, rep(), rep()]);
    expect(c.count).toBe(5);
    // Duas descidas completas em menos de 1 s contam uma só.
    const fast = new RepCounter(ROW);
    run(fast, [{ close: 0.3, open: 0.3 }, { close: 0.3, open: 0.3 }]);
    expect(fast.count).toBe(1);
  });

  it('marca rep curta (amplitude < 70% da mediana)', () => {
    const c = new RepCounter(ROW);
    const { events } = run(c, [rep(), rep(), rep(), rep(), rep(1, 1.4, { bottom: 105 }), rep()]);
    expect(c.count).toBe(6);
    const short = events.filter((e) => e.type === 'short');
    expect(short).toHaveLength(1);
    expect(short[0].rep.n).toBe(5);
    expect(summarizeSeries(c.reps, 'closing').shortReps).toEqual([5]);
  });

  it('desaceleração marca "ficando lento" a partir da 6ª', () => {
    const c = new RepCounter(ROW);
    const { events } = run(c, [
      rep(), rep(), rep(), rep(), rep(),
      rep(2.2), rep(2.4), rep(2.6),
    ]);
    expect(c.count).toBe(8);
    const slow = events.filter((e) => e.type === 'slow');
    expect(slow.map((e) => e.rep.n)).toEqual([6, 7, 8]);
    const first = slow[0] as Extract<RepEvent, { type: 'slow' }>;
    expect(first.concentricS).toBeGreaterThanOrEqual(1.5 * first.baselineS);
    const s = summarizeSeries(c.finish(), 'closing');
    expect(s.velocityDrop!).toBeGreaterThan(0.5);
    expect(s.rir?.label).toBe('0–1');
  });

  it('agachamento conta na volta e mede a subida como concêntrica', () => {
    const c = new RepCounter(SQUAT);
    const { events } = run(c, [rep(1.2, 1.0), rep(1.2, 1.0), rep(1.2, 1.0), rep(1.2, 1.0), rep(1.2, 1.0), rep(1.2, 2.4), { hold: 1 }]);
    expect(c.count).toBe(6);
    expect(events.filter((e) => e.type === 'slow').map((e) => e.rep.n)).toEqual([6]);
    // Desceu e não voltou: não conta.
    const half = new RepCounter(SQUAT);
    const step = 1000 / FPS;
    for (let i = 0; i <= 45; i++) half.push(i * step, 160 - (100 * i) / 45);
    for (let i = 0; i < 60; i++) half.push((46 + i) * step, 60 + Math.min(35, i));
    expect(half.count).toBe(0);
  });

  it('pausa não encerra; 4 s parado encerra', () => {
    const c = new RepCounter(ROW);
    const first = run(c, [rep(0.8, 1.0), rep(0.8, 1.0), rep(0.8, 1.0), rep(0.8, 1.0)]);
    expect(c.count).toBe(4);
    expect(c.status(first.t)).toBe('counting');
    // Parado 3,2 s no topo: passou de 1,5× o intervalo (1,8 s) e ainda não chegou a 4 s.
    const held = run(c, [{ hold: 2.2 }], { startAt: first.t });
    expect(c.status(held.t)).toBe('paused');
    // Volta a contar depois da pausa.
    const more = run(c, [rep(0.8, 1.0), rep(0.8, 1.0)], { startAt: held.t });
    expect(c.count).toBe(6);
    expect(c.status(more.t)).toBe('counting');
    // 4 s parado depois da última rep: série encerrada.
    const idle = run(c, [{ hold: 4.2 }], { startAt: more.t });
    expect(c.status(idle.t)).toBe('ended');
    expect(c.count).toBe(6);
  });

  it('antes da primeira rep a série nunca encerra', () => {
    const c = new RepCounter(ROW);
    const r = run(c, [{ hold: 30 }]);
    expect(c.status(r.t)).toBe('waiting');
  });
});

describe('contar com câmera — exercícios suportados', () => {
  it.each([
    ['Remada baixa', 'row'], ['REMADA SENTADA', 'row'], ['Remada curvada', 'row'], ['Remada unilateral', 'row'],
    ['Puxada alta', 'pull'], ['Puxada frente', 'pull'], ['Pulldown', 'pull'], ['Barra fixa', 'pull'],
    ['Agachamento Smith', 'squat'], ['AGACHAMENTO LIVRE', 'squat'], ['Hack machine', 'squat'],
    ['Rosca direta', 'curl'], ['Rosca alternada', 'curl'], ['Rosca martelo', 'curl'], ['ROSCA SCOTT', 'curl'],
  ])('%s é suportado', (name, id) => {
    expect(repExerciseFor(name)?.id).toBe(id);
  });
  it.each(['Leg press', 'LEG PRESS 45', 'Cadeira extensora', 'Supino reto', 'Agachamento búlgaro', 'Tríceps pulldown', '', null])('%s não é suportado', (name) => {
    expect(repExerciseFor(name as string | null)).toBeNull();
  });
  it('cotovelo para puxadas/roscas e joelho para agachamento', () => {
    expect(ROW.joint).toBe('cotovelo');
    expect(repExerciseFor('Rosca direta')!.landmarks.left).toEqual([11, 13, 15]);
    expect(SQUAT.joint).toBe('joelho');
    expect(SQUAT.landmarks.right).toEqual([24, 26, 28]);
  });
});

describe('contar com câmera — RIR, voz e registro', () => {
  it('queda de velocidade → RIR estimado', () => {
    expect(rirFromVelocityDrop(0.1)?.label).toBe('3+');
    expect(rirFromVelocityDrop(0.2)?.label).toBe('2–3');
    expect(rirFromVelocityDrop(0.35)?.label).toBe('1–2');
    expect(rirFromVelocityDrop(0.47)?.value).toBe(1);
    expect(rirFromVelocityDrop(0.51)?.label).toBe('0–1');
    expect(rirFromVelocityDrop(null)).toBeNull();
  });
  it('frases da voz', () => {
    expect(repSpeech(3, 12)).toBe('três');
    expect(repSpeech(6, 12)).toBe('seis. Passou da metade');
    expect(repSpeech(10, 12)).toBe('dez. Faltam duas');
    expect(repSpeech(11, 12)).toBe('onze. Última');
    expect(repSpeech(12, 12)).toBe('doze');
    expect(repSpeech(4, null)).toBe('quatro');
    expect(slowSpeech(9, 12)).toBe('Ficando lento, faltam três');
    expect(slowSpeech(12, 12)).toBe('Ficando lento');
    expect(restSpeech(180)).toBe('Boa. Descansa três minutos');
    expect(restSpeech(90)).toBe('Boa. Descansa um minuto e meio');
    expect(restSpeech(45)).toBe('Boa. Descansa 45 segundos');
  });
  it('meta do plano', () => {
    expect(targetRepRange('6-8')).toEqual({ min: 6, max: 8 });
    expect(targetRepRange('12')).toEqual({ min: 12, max: 12 });
    expect(targetRepRange('30s')).toBeNull();
    expect(targetComparison(7, { min: 6, max: 8 })).toBe('Meta 6–8 · fez 7. Dentro da meta.');
    expect(targetComparison(5, { min: 6, max: 8 })).toBe('Meta 6–8 · fez 5. Faltou 1.');
    expect(targetComparison(10, { min: 6, max: 8 })).toBe('Meta 6–8 · fez 10. 2 acima da meta.');
  });
  it('camera_metrics guarda detectadas, salvas, tempos, amplitudes, queda, RIR e config', () => {
    const c = new RepCounter(ROW);
    run(c, [rep(), rep(), rep(), rep(), rep(), rep(1.8)]);
    const m = buildCameraMetrics(c.finish(), ROW, 7);
    expect(m.reps_detectadas).toBe(6);
    expect(m.reps_salvas).toBe(7);
    expect(m.tempos).toHaveLength(6);
    expect(m.tempos[0].ida).toBeGreaterThan(0);
    expect(m.amplitudes).toHaveLength(6);
    expect(m.queda_velocidade).toBeGreaterThan(0.2);
    expect(m.rir_estimado).toMatch(/^\d/);
    expect(m.exercicio_config).toBe('row');
  });
});
