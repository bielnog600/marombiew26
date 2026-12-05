import { requiresLoadLogging } from './exerciseLoadType';
import { isTimeBasedReps } from './sessionProgression';
import { executedRepsInteger } from './setRepsInput';

type SetLike = { weight?: unknown; reps?: unknown; completed?: boolean; subRecords?: Array<{ completed?: boolean }> };

/**
 * Série preenchida e sem ✓: reps (ou tempo) executadas + carga quando o
 * exercício usa carga. Só a carga (pré-preenchida pela sugestão) não conta.
 */
export function isFilledUnconfirmed(set: SetLike | undefined, exerciseName: string, targetReps?: string | null): boolean {
  if (!set || set.completed || set.subRecords?.length) return false;
  const reps = String(set.reps ?? '').trim();
  const timed = isTimeBasedReps(String(targetReps ?? '')) || isTimeBasedReps(reps);
  const repsOk = executedRepsInteger(reps) != null || (timed && /^\d+/.test(reps) && Number(reps.match(/^\d+/)![0]) > 0);
  if (!repsOk) return false;
  if (timed || !requiresLoadLogging(exerciseName)) return true;
  const w = parseFloat(String(set.weight ?? '').replace(',', '.'));
  return Number.isFinite(w) && w > 0;
}

/** Marca como feitas as séries preenchidas (opcionalmente só antes de `beforeIndex`). Retorna os números (1-based). */
export function autoConfirmFilledSets<T extends SetLike>(sets: T[], exerciseName: string, targetFor: (i: number) => string | null | undefined, beforeIndex = Infinity): { sets: T[]; confirmed: number[] } {
  const confirmed: number[] = [];
  const next = sets.map((s, i) => {
    if (i >= beforeIndex || !isFilledUnconfirmed(s, exerciseName, targetFor(i))) return s;
    confirmed.push(i + 1);
    return { ...s, completed: true };
  });
  return { sets: confirmed.length ? next : sets, confirmed };
}

export const autoConfirmToast = (nums: number[]) => nums.length === 1 ? `Série ${nums[0]} contabilizada` : `Séries ${nums.join(', ')} contabilizadas`;
