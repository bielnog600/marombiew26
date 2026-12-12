import { autoConfirmFilledSets } from './filledSetAutoConfirm';

type NudgeSet = { completed?: boolean; reps?: unknown; weight?: unknown; subRecords?: Array<{ completed?: boolean }> };

/** Ao focar a série `focusIndex`: confirma as anteriores preenchidas e lista as anteriores ainda sem preencher (0-based). */
export function nudgeBeforeSet<T extends NudgeSet>(sets: T[], exerciseName: string, targetFor: (i: number) => string | null | undefined, focusIndex: number): { sets: T[]; confirmed: number[]; missing: number[] } {
  const res = autoConfirmFilledSets(sets, exerciseName, targetFor, focusIndex);
  const missing: number[] = [];
  res.sets.forEach((s, i) => { if (i < focusIndex && !s.completed && !s.subRecords?.some((r) => r.completed)) missing.push(i); });
  return { ...res, missing };
}

/** Séries anteriores a `index` ainda pendentes (0-based). */
export function pendingBefore<T extends NudgeSet>(sets: T[], index: number): number[] {
  return sets.slice(0, index).map((s, i) => (!s.completed && !s.subRecords?.some((r) => r.completed) ? i : -1)).filter((i) => i >= 0);
}

export function shakeSetRow(el: Element | null | undefined) {
  if (!el) return;
  el.classList.remove('set-shake');
  void (el as HTMLElement).offsetWidth;
  el.classList.add('set-shake');
  window.setTimeout(() => el.classList.remove('set-shake'), 700);
}

export function buzz() {
  try { navigator.vibrate?.([80, 60, 80]); } catch { /* iOS não vibra */ }
}

export const missingSetToast = (idx: number[]) =>
  idx.length === 1 ? `Preenche a série ${idx[0] + 1} antes: carga e reps` : `Preenche as séries ${idx.map((i) => i + 1).join(', ')} antes: carga e reps`;
