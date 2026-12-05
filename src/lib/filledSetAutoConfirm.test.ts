import { describe, it, expect } from 'vitest';
import { autoConfirmFilledSets, isFilledUnconfirmed } from './filledSetAutoConfirm';
import { activitySetDisplay } from './adminActivitySets';

// Caso real do Guilherme: Sumô terra.
const guilherme = () => [
  { weight: '10', reps: '15', completed: false },
  { weight: '20', reps: '8', completed: true },
  { weight: '20', reps: '8', completed: true },
  { weight: '15', reps: '', completed: false },
];
const target = () => '8';

describe('séries preenchidas sem ✓', () => {
  it('auto-confirma as anteriores ao avançar para a série seguinte', () => {
    const sets = [{ weight: '10', reps: '15', completed: false }, { weight: '20', reps: '8', completed: false }];
    const res = autoConfirmFilledSets(sets, 'SUMÔ TERRA', target, 1);
    expect(res.confirmed).toEqual([1]);
    expect(res.sets[0].completed).toBe(true);
    expect(res.sets[1].completed).toBe(false);
  });

  it('ao finalizar grava a preenchida e nunca a série só com carga', () => {
    const res = autoConfirmFilledSets(guilherme(), 'SUMÔ TERRA', target);
    expect(res.confirmed).toEqual([1]);
    expect(res.sets.map((s) => s.completed)).toEqual([true, true, true, false]);
  });

  it('não conta série só com carga nem vazia; peso corporal só precisa de reps', () => {
    expect(isFilledUnconfirmed({ weight: '15', reps: '' }, 'SUMÔ TERRA', '8')).toBe(false);
    expect(isFilledUnconfirmed({ weight: '', reps: '' }, 'SUMÔ TERRA', '8')).toBe(false);
    expect(isFilledUnconfirmed({ weight: '', reps: '12' }, 'SUMÔ TERRA', '8')).toBe(false);
    expect(isFilledUnconfirmed({ weight: '', reps: '30' }, 'PRANCHA', '30s')).toBe(true);
  });

  it('Ao vivo mostra os valores e o rótulo da preenchida', () => {
    const row = activitySetDisplay({ weight: '10', reps: '15', completed: false }, '8', 'SUMÔ TERRA');
    expect(row).toMatchObject({ done: false, filled: true, weight: '10 kg', reps: '15', target: null });
    expect(activitySetDisplay({ weight: '15', reps: '', completed: false }, '8', 'SUMÔ TERRA').filled).toBe(false);
  });
});
