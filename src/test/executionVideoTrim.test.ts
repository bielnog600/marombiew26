import { describe, it, expect } from 'vitest';
import { clampTrim, initialTrim, fmtClock, EXEC_VIDEO_MAX_S } from '@/lib/executionVideoTrim';

describe('Corte do vídeo de execução (até 60 s)', () => {
  it('começa com os primeiros 60 s (ou o vídeo inteiro)', () => {
    expect(initialTrim(95)).toEqual({ start: 0, end: 60 });
    expect(initialTrim(40)).toEqual({ start: 0, end: 40 });
  });
  it('trecho nunca passa de 60 s: a outra ponta acompanha', () => {
    const prev = { start: 0, end: 60 };
    expect(clampTrim({ start: 20, end: 60 }, prev, 120)).toEqual({ start: 20, end: 60 });
    expect(clampTrim({ start: 0, end: 90 }, prev, 120)).toEqual({ start: 30, end: 90 });
    expect(clampTrim({ start: 50, end: 60 }, { start: 40, end: 60 }, 120)).toEqual({ start: 50, end: 60 });
    const moved = clampTrim({ start: 70, end: 100 }, { start: 30, end: 100 }, 120);
    expect(moved.end - moved.start).toBeLessThanOrEqual(EXEC_VIDEO_MAX_S);
  });
  it('mínimo de 3 s', () => {
    expect(clampTrim({ start: 59, end: 60 }, { start: 0, end: 60 }, 120)).toEqual({ start: 57, end: 60 });
  });
  it('relógio', () => { expect(fmtClock(95)).toBe('1:35'); });
});
