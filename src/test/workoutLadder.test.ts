import { describe, expect, it } from 'vitest';
import { isLadder, ladderPatch, ladderRest, ladderSummary } from '@/lib/workoutLadder';
import { restAfterSet } from '@/lib/setTypeRest';
import { methodExplanation, methodSummary } from '@/lib/workoutExecutionMethods';
import type { ParsedExercise } from '@/lib/trainingResultParser';

const base: ParsedExercise = { exercise: 'SUPINO RETO', series: '3', series2: '', reps: '8-10', rir: '', pause: '120s', description: '', variation: '' };

describe('Escada 3/7', () => {
  it('monta 3-4-5-6-7 reps como séries de trabalho', () => {
    const ex = { ...base, ...ladderPatch(base) } as ParsedExercise;
    expect(isLadder(ex)).toBe(true);
    expect(ex.series).toBe('5');
    expect(ex.reps).toBe('3 / 4 / 5 / 6 / 7');
    expect(ex.setScheme?.sets.map((s) => s.set_type)).toEqual(['work', 'work', 'work', 'work', 'work']);
    expect(methodSummary(ex)).toContain('Escada 3/7');
    expect(methodExplanation(ex)[0]).toContain('MESMA carga');
  });

  it('descanso de 15 s entre degraus e pausa longa no fim de cada escada', () => {
    const ex = { ...base, ...ladderPatch(base, 2) } as ParsedExercise;
    expect(ex.series).toBe('10');
    expect(ladderRest(ex, 0)!.seconds).toBe(15);
    expect(ladderRest(ex, 4)!.seconds).toBe(150);
    expect(ladderRest(ex, 5)!.seconds).toBe(15);
    const r = restAfterSet({ setTypes: Array(10).fill('work'), setIndex: 3, planPauseSeconds: 120, method: ex.method });
    expect(r.seconds).toBe(15);
    expect(ladderSummary(ex)).toContain('2 rodadas');
  });

  it('sem escada, o descanso continua o mesmo', () => {
    expect(restAfterSet({ setTypes: ['work', 'work'], setIndex: 0, planPauseSeconds: 90, method: null }).seconds).toBe(90);
  });
});
