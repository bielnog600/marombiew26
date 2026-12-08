import { describe, expect, it } from 'vitest';
import { repExerciseFor } from '@/lib/repCounter/exercises';
import { RepSessionFlow, type FlowAction, type FlowSet } from '@/lib/repCounter/sessionFlow';

const SQUAT = repExerciseFor('Agachamento livre')!;
const STEP = 1000 / 30;
const set = (over: Partial<FlowSet> = {}): FlowSet => ({ completed: false, countable: true, restSeconds: 180, ...over });

/** Alimenta o fluxo como a câmera faria, a 30 quadros por segundo, sem nenhum toque. */
class Rig {
  t = 0;
  actions: FlowAction[] = [];
  /** Descanso do app: instante em que termina; null = sem descanso. */
  restEndsAt: number | null = null;
  constructor(public flow: RepSessionFlow, public sets: FlowSet[]) {}
  private tick(visible: boolean, angle: number | null) {
    const remaining = this.restEndsAt != null && this.restEndsAt > this.t ? Math.ceil((this.restEndsAt - this.t) / 1000) : null;
    const out = [...this.flow.frame(this.t, visible, angle), ...this.flow.rest(this.t, remaining)];
    for (const a of out) {
      // O app grava a série e inicia o descanso dela, como o ✓ manual.
      if (a.type === 'save') {
        this.sets = this.sets.map((s, i) => (i === a.setIndex ? { ...s, completed: true } : s));
        this.flow.setSets(this.sets);
        this.restEndsAt = this.t + this.sets[a.setIndex].restSeconds * 1000;
      }
      if (a.type === 'skipRest') this.restEndsAt = null;
    }
    this.actions.push(...out);
    this.t += STEP;
  }
  stand(seconds: number) { for (let i = 0; i < seconds * 30; i++) this.tick(true, 170); }
  away(seconds: number) { for (let i = 0; i < seconds * 30; i++) this.tick(false, null); }
  reps(n: number, down = 1.2, up = 1.0) {
    const ease = (from: number, to: number, s: number) => { const k = Math.round(s * 30); for (let i = 1; i <= k; i++) this.tick(true, from + (to - from) * (1 - Math.cos((Math.PI * i) / k)) / 2); };
    for (let i = 0; i < n; i++) { ease(170, 80, down); ease(80, 170, up); this.stand(0.4); }
  }
  spoken() { return this.actions.flatMap((a) => (a.type === 'speak' ? [a.text] : [])); }
  saves() { return this.actions.flatMap((a) => (a.type === 'save' ? [{ set: a.setIndex, reps: a.reps.length, last: a.last }] : [])); }
}
const rig = (sets: FlowSet[]) => new Rig(new RepSessionFlow(SQUAT, sets), sets);

describe('contar com câmera — sem tocar na tela', () => {
  it('começa sozinho com o corpo estável por 2 s e fala "Série X. Valendo."', () => {
    const r = rig([set({ completed: true }), set(), set()]);
    r.away(3);
    expect(r.flow.phase).toBe('position');
    r.stand(1.5);
    expect(r.flow.phase).toBe('position');
    // Sumir do quadro zera a contagem dos 2 s.
    r.away(0.2);
    r.stand(1.9);
    expect(r.flow.phase).toBe('position');
    r.stand(0.3);
    expect(r.flow.phase).toBe('counting');
    expect(r.flow.activeIndex).toBe(1);
    expect(r.spoken()).toEqual(['Série 2. Valendo.']);
  });

  it('4 s sem rep encerra e salva sozinho, uma única vez, com a fala da série', () => {
    const r = rig([set({ restSeconds: 60 }), set()]);
    r.stand(2.2);
    r.reps(8);
    r.stand(3);
    expect(r.saves()).toEqual([]);
    r.stand(8);
    expect(r.saves()).toEqual([{ set: 0, reps: 8, last: false }]);
    expect(r.flow.phase).toBe('rest');
    expect(r.spoken()).toContain('Série 1: 8 reps. Descansa 1 minuto.');
    // Encerrar de novo (toque repetido) não grava outra vez.
    expect(r.flow.end(r.t)).toEqual([]);
    expect(r.saves()).toHaveLength(1);
  });

  it('descanso termina e a próxima série começa a contar sozinha', () => {
    const r = rig([set({ restSeconds: 30 }), set({ restSeconds: 30 })]);
    r.stand(2.2);
    r.reps(6);
    r.stand(5);
    expect(r.flow.phase).toBe('rest');
    r.away(15);
    expect(r.spoken()).not.toContain('Prepara.');
    r.away(6);
    expect(r.spoken().filter((s) => s === 'Prepara.')).toHaveLength(1);
    r.away(12);
    expect(r.flow.phase).toBe('counting');
    expect(r.flow.activeIndex).toBe(1);
    expect(r.spoken().at(-1)).toBe('Série 2.');
    r.stand(1);
    r.reps(5);
    r.stand(5);
    expect(r.saves()).toEqual([{ set: 0, reps: 6, last: false }, { set: 1, reps: 5, last: true }]);
  });

  it('começar antes do fim do descanso: a 2ª rep encerra o descanso e a série vale', () => {
    const r = rig([set(), set()]);
    r.stand(2.2);
    r.reps(6);
    r.stand(5);
    r.stand(20);
    expect(r.flow.phase).toBe('rest');
    r.reps(1);
    expect(r.flow.phase).toBe('counting');
    expect(r.flow.provisional).toBe(true);
    expect(r.restEndsAt).not.toBeNull();
    r.reps(4);
    expect(r.flow.provisional).toBe(false);
    expect(r.restEndsAt).toBeNull();
    r.stand(5);
    expect(r.saves().at(-1)).toEqual({ set: 1, reps: 5, last: true });
  });

  it('um movimento solto no descanso (sentar e levantar) não vira série', () => {
    const r = rig([set(), set()]);
    r.stand(2.2);
    r.reps(6);
    r.stand(5);
    r.stand(10);
    r.reps(1);
    r.stand(6);
    expect(r.flow.phase).toBe('rest');
    expect(r.saves()).toHaveLength(1);
    expect(r.actions.some((a) => a.type === 'discard')).toBe(true);
    expect(r.restEndsAt).not.toBeNull();
  });

  it('última série: fala "Exercício concluído." e para no resumo do exercício', () => {
    const r = rig([set({ completed: true }), set()]);
    r.stand(2.2);
    r.reps(7);
    r.stand(5);
    expect(r.saves()).toEqual([{ set: 1, reps: 7, last: true }]);
    expect(r.flow.phase).toBe('finished');
    expect(r.flow.activeIndex).toBeNull();
    expect(r.spoken().at(-1)).toBe('Série 2: 7 reps. Exercício concluído.');
    // Depois disso nada mais é contado nem salvo.
    r.reps(3);
    r.stand(6);
    expect(r.saves()).toHaveLength(1);
  });

  it('série de método (fora da câmera) não é contada nem anunciada como exercício concluído', () => {
    const r = rig([set({ restSeconds: 60 }), set({ countable: false })]);
    r.stand(2.2);
    r.reps(6);
    r.stand(5);
    expect(r.saves()).toEqual([{ set: 0, reps: 6, last: true }]);
    expect(r.spoken().at(-1)).toBe('Série 1: 6 reps. Descansa 1 minuto.');
  });

  it('sem nenhuma rep, Encerrar volta a posicionar e não salva', () => {
    const r = rig([set()]);
    r.stand(2.2);
    expect(r.flow.end(r.t)).toEqual([{ type: 'empty' }]);
    expect(r.flow.phase).toBe('position');
  });
});
