/**
 * Vídeo de execução do aluno: até 60 s. Vídeo mais longo (ou pesado demais) abre o corte para o aluno
 * escolher o trecho antes de enviar. Lógica pura do trecho (sem DOM).
 */
export const EXEC_VIDEO_MAX_S = 60;
export const EXEC_VIDEO_MIN_S = 3;

export interface TrimRange { start: number; end: number }

const round = (v: number) => Math.round(v * 10) / 10;

/** Trecho inicial: do começo até 60 s (ou o vídeo inteiro, se for menor). */
export function initialTrim(duration: number): TrimRange {
  return { start: 0, end: round(Math.min(duration, EXEC_VIDEO_MAX_S)) };
}

/**
 * Aplica o que veio do slider de 2 pontas. Se o trecho passar de 60 s, a outra ponta acompanha;
 * se ficar menor que 3 s, a ponta que mexeu para no mínimo.
 */
export function clampTrim(next: TrimRange, prev: TrimRange, duration: number): TrimRange {
  let start = Math.max(0, Math.min(next.start, duration));
  let end = Math.max(0, Math.min(next.end, duration));
  const movedStart = start !== prev.start;
  if (end - start > EXEC_VIDEO_MAX_S) {
    if (movedStart) end = Math.min(duration, start + EXEC_VIDEO_MAX_S);
    else start = Math.max(0, end - EXEC_VIDEO_MAX_S);
  }
  const min = Math.min(EXEC_VIDEO_MIN_S, duration);
  if (end - start < min) {
    if (movedStart) start = Math.max(0, end - min);
    else end = Math.min(duration, start + min);
  }
  return { start: round(start), end: round(end) };
}

export const trimSeconds = (t: TrimRange) => Math.max(0, t.end - t.start);

export const fmtClock = (s: number) => {
  const v = Math.max(0, Math.round(s));
  return `${Math.floor(v / 60)}:${String(v % 60).padStart(2, '0')}`;
};
