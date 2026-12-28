import type { ParsedExercise } from './trainingResultParser';
import { formatRestDuration } from './setTypeRest';

/**
 * Escada 3/7 (método 3/7 — Laurent et al. 2016; Stragier et al. 2019):
 * mesma carga (~70% de 1RM, ≈12RM) em 5 séries de 3, 4, 5, 6 e 7 reps,
 * com 15 s entre as séries. A escada pode ser repetida (rodadas) com
 * 2–3 min entre elas. É uma prescrição por série (como a pirâmide): cada
 * degrau é uma série de trabalho registrada normalmente.
 */
export const LADDER_SLUG = 'ladder_3_7';
export const LADDER_RUNGS = [3, 4, 5, 6, 7] as const;
export const LADDER_REST_S = 15;
export const LADDER_ROUND_REST_S = 150;

export interface LadderParams { rodadas: number; pausa_s: number; pausa_rodada_s: number }

export const isLadder = (ex: Pick<ParsedExercise, 'method'> | null | undefined) => ex?.method?.slug === LADDER_SLUG;

const clampInt = (v: unknown, d: number, min: number, max: number) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : d;
};

export function ladderParams(ex: Pick<ParsedExercise, 'method'>): LadderParams {
  const p = (ex.method?.params ?? {}) as Record<string, unknown>;
  return {
    rodadas: clampInt(p.rodadas, 1, 1, 3),
    pausa_s: clampInt(p.pausa_s, LADDER_REST_S, 10, 30),
    pausa_rodada_s: clampInt(p.pausa_rodada_s, LADDER_ROUND_REST_S, 60, 180),
  };
}

/** Patch que transforma o exercício numa escada 3/7 com `rodadas` repetições. */
export function ladderPatch(ex: ParsedExercise, rodadas?: number): Partial<ParsedExercise> {
  const prev = isLadder(ex) ? ladderParams(ex) : null;
  const r = clampInt(rodadas ?? prev?.rodadas ?? 1, 1, 1, 3);
  const reps = Array.from({ length: r }, () => LADDER_RUNGS.map(String)).flat();
  return {
    method: { slug: LADDER_SLUG, params: { rodadas: r, pausa_s: prev?.pausa_s ?? LADDER_REST_S, pausa_rodada_s: prev?.pausa_rodada_s ?? LADDER_ROUND_REST_S } },
    metodo: 'nenhum',
    metodo_params: undefined,
    series: String(reps.length),
    series2: '',
    reps: reps.join(' / '),
    setScheme: { mode: 'per_set', sets: reps.map((t, i) => ({ set_number: i + 1, set_type: 'work' as const, target_reps: t })) },
  };
}

/** Descanso depois do degrau `setIndex` (0-based): 15 s; no fim de cada rodada, a pausa entre rodadas. */
export function ladderRest(ex: Pick<ParsedExercise, 'method'>, setIndex: number): { seconds: number; label: string } | null {
  if (!isLadder(ex)) return null;
  const p = ladderParams(ex);
  const endOfRound = (setIndex + 1) % LADDER_RUNGS.length === 0;
  const seconds = endOfRound ? p.pausa_rodada_s : p.pausa_s;
  return { seconds, label: endOfRound ? `Fim da escada ${formatRestDuration(seconds)}` : `Escada ${formatRestDuration(seconds)}` };
}

export function ladderSummary(ex: Pick<ParsedExercise, 'method'>): string {
  if (!isLadder(ex)) return '';
  const p = ladderParams(ex);
  return `Escada 3/7 · 3-4-5-6-7 reps · ${p.pausa_s}s entre as séries · mesma carga${p.rodadas > 1 ? ` · ${p.rodadas} rodadas` : ''}`;
}

export function ladderExplanation(ex: Pick<ParsedExercise, 'method'>): string {
  const p = ladderParams(ex);
  return `Escada 3/7: com a MESMA carga, faça 3 repetições, descanse ${p.pausa_s} segundos, depois 4, 5, 6 e 7 repetições, sempre com ${p.pausa_s} segundos entre elas.`
    + (p.rodadas > 1 ? ` Descanse ${formatRestDuration(p.pausa_rodada_s)} e repita a escada (${p.rodadas} rodadas no total).` : '')
    + ' Use uma carga que você faria umas 12 repetições.';
}
