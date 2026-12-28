import { describe, expect, it } from 'vitest';
import { isLadder, ladderPatch, ladderSummary } from '@/lib/workoutLadder';
import { restAfterSet } from '@/lib/setTypeRest';
import { clusterBlockReps, makeSubRecords, methodExplanation, methodOnSet, methodSummary, seriesMethod } from '@/lib/workoutExecutionMethods';
import type { ParsedExercise } from '@/lib/trainingResultParser';

const base: ParsedExercise = { exercise: 'SUPINO RETO', series: '4', series2: '', reps: '8-10', rir: '', pause: '90s', description: '', variation: '' };

describe('Escada 3/7', () => {
  const ex = { ...base, ...ladderPatch(base) } as ParsedExercise;

  it('cada série é uma escada 3-4-5-6-7; 3 séries com 2 min entre elas (como nos estudos)', () => {
    expect(isLadder(ex)).toBe(true);
    expect(ex.series).toBe('3');
    expect(ex.reps).toBe('25');
    expect(ex.pause).toBe('120s');
    expect(seriesMethod(ex)).toBe('cluster');
    expect(methodOnSet(ex, 0, 3)).toBe(true);
    expect(methodSummary(ex)).toContain('3 séries de 3-4-5-6-7');
    expect(methodExplanation(ex)[0]).toContain('MESMA carga');
  });

  it('degraus com alvo 3→7 e 15 s entre eles; entre séries vale a pausa do plano', () => {
    const parts = makeSubRecords(ex, { weight: '30', reps: '' });
    expect(parts.map((p) => p.label)).toEqual(['3 reps', '4 reps', '5 reps', '6 reps', '7 reps']);
    expect([0, 1, 2, 3, 4].map((i) => clusterBlockReps(ex, i))).toEqual([3, 4, 5, 6, 7]);
    expect(restAfterSet({ setTypes: ['work', 'work', 'work'], setIndex: 0, planPauseSeconds: 120, method: ex.method }).seconds).toBe(120);
  });

  it('número de séries ajustável', () => {
    const two = { ...ex, ...ladderPatch(ex, 2) } as ParsedExercise;
    expect(two.series).toBe('2');
    expect(ladderSummary(two)).toContain('2 séries');
  });
});
