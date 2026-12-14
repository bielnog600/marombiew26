import { describe, it, expect } from 'vitest';
import { mergeResumedSets, mergeResumedState } from '@/lib/workoutResumeMerge';

describe('Retomada do treino: nada some ao fechar o app', () => {
  it('fica a série mais preenchida de cada lado', () => {
    const local = { 2: [{ reps: '12', weight: '10', completed: true }, { reps: '', weight: '10', completed: false }] };
    const server = { 2: [{ reps: '', weight: '', completed: false }, { reps: '11', weight: '10', completed: true }], 3: [{ reps: '10', weight: '12', completed: true }] };
    expect(mergeResumedSets(local as any, server as any)).toEqual({
      2: [{ reps: '12', weight: '10', completed: true }, { reps: '11', weight: '10', completed: true }],
      3: [{ reps: '10', weight: '12', completed: true }],
    });
  });
  it('empate fica com o aparelho; sem uma das cópias usa a outra', () => {
    const a = { 0: [{ reps: '10', weight: '20', completed: false }] };
    const b = { 0: [{ reps: '9', weight: '20', completed: false }] };
    expect(mergeResumedSets(a as any, b as any)).toEqual(a);
    expect(mergeResumedSets(null, b as any)).toEqual(b);
    expect(mergeResumedSets(a as any, null)).toEqual(a);
  });
  it('estado: índice do aparelho, séries juntadas, campos do servidor mantidos', () => {
    const st = mergeResumedState(
      { currentIndex: 7, sets: { 1: [{ reps: '', weight: '', completed: false }] } },
      { currentIndex: 5, progressionRecommendations: { v: 1 }, sets: { 1: [{ reps: '8', weight: '30', completed: true }] } },
    );
    expect(st).toEqual({ currentIndex: 7, progressionRecommendations: { v: 1 }, sets: { 1: [{ reps: '8', weight: '30', completed: true }] } });
  });
});
