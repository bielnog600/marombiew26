import type { ParsedExercise } from './trainingResultParser';

/**
 * Escada 3/7 (método 3/7 — Laurent et al. 2016; Stragier et al. 2019):
 * UMA série = degraus de 3, 4, 5, 6 e 7 reps com a mesma carga (~70% de 1RM,
 * ≈12RM) e 15 s entre os degraus. Nos estudos foram 3 séries com ~2–2,5 min
 * entre elas. No app a série roda no mesmo motor do Cluster (metodo 'cluster',
 * 5 blocos, pausa interna 15 s), com o alvo de cada bloco crescendo 3→7; o
 * método do plano fica com slug 'ladder_3_7'.
 */
export const LADDER_SLUG = 'ladder_3_7';
export const LADDER_RUNGS = [3, 4, 5, 6, 7] as const;
export const LADDER_REST_S = 15;
export const LADDER_SET_REST = '120s';
export const LADDER_TOTAL_REPS = LADDER_RUNGS.reduce((s, r) => s + r, 0); // 25

export const isLadder = (ex: Pick<ParsedExercise, 'method'> | null | undefined) => ex?.method?.slug === LADDER_SLUG;

/** Reps alvo do degrau `i` (0-based). */
export const ladderRungReps = (i: number) => LADDER_RUNGS[Math.max(0, Math.min(LADDER_RUNGS.length - 1, i))];

const clampInt = (v: unknown, d: number, min: number, max: number) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : d;
};

/** Patch: escada 3/7 com `series` séries (padrão 3, como nos estudos) e 2 min entre elas. */
export function ladderPatch(ex: ParsedExercise, series?: number): Partial<ParsedExercise> {
  const current = isLadder(ex) ? clampInt(ex.series, 3, 1, 5) : 3;
  const n = clampInt(series ?? current, 3, 1, 5);
  return {
    method: { slug: LADDER_SLUG, params: { pausa_s: LADDER_REST_S } },
    metodo: 'cluster',
    metodo_params: { aplicar: 'todas', blocos: LADDER_RUNGS.length, reps_bloco: LADDER_RUNGS[0], pausa_s: LADDER_REST_S } as ParsedExercise['metodo_params'],
    series: String(n),
    series2: '',
    reps: String(LADDER_TOTAL_REPS),
    pause: LADDER_SET_REST,
    setScheme: undefined,
  };
}

export function ladderSummary(ex: Pick<ParsedExercise, 'method' | 'series'>): string {
  if (!isLadder(ex)) return '';
  const n = clampInt(ex.series, 3, 1, 5);
  return `Escada 3/7 · ${n} ${n === 1 ? 'série' : 'séries'} de 3-4-5-6-7 reps · ${LADDER_REST_S}s entre os degraus · mesma carga`;
}

export function ladderExplanation(ex: Pick<ParsedExercise, 'method' | 'series'>): string {
  const n = clampInt(ex.series, 3, 1, 5);
  return `Escada 3/7: cada série é uma escada com a MESMA carga — 3 repetições, descansa ${LADDER_REST_S} segundos, 4, 5, 6 e 7 repetições, sempre com ${LADDER_REST_S} segundos entre os degraus. `
    + `Terminou a escada, descansa 2 minutos e faz a próxima (${n} ${n === 1 ? 'série' : 'séries'}). Use uma carga que você faria umas 12 repetições.`;
}
