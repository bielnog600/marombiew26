import { autoConfirmFilledSets } from './filledSetAutoConfirm';
import { requiresLoadLogging } from './exerciseLoadType';
import { isTimeBasedReps } from './sessionProgression';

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

export type PartialSet = { index: number; missing: Array<'weight' | 'reps'> };

/**
 * Séries começadas e incompletas (só carga ou só reps), sem ✓. Carga colocada
 * pelo app (`weightAuto`) não conta como digitada; exercício sem carga/por tempo só exige reps.
 */
export function partialSets<T extends NudgeSet & { weightAuto?: string }>(sets: T[], exerciseName: string, targetFor: (i: number) => string | null | undefined): PartialSet[] {
  const out: PartialSet[] = [];
  sets.forEach((s, i) => {
    if (!s || s.completed || s.subRecords?.length) return;
    const reps = String(s.reps ?? '').trim();
    const wRaw = String(s.weight ?? '').trim();
    const typedWeight = !!wRaw && !(s.weightAuto && wRaw === s.weightAuto);
    const w = parseFloat(wRaw.replace(',', '.'));
    const hasWeight = typedWeight && Number.isFinite(w) && w > 0;
    const timed = isTimeBasedReps(String(targetFor(i) ?? '')) || isTimeBasedReps(reps);
    const needsLoad = !timed && requiresLoadLogging(exerciseName);
    if (reps && needsLoad && !hasWeight) out.push({ index: i, missing: ['weight'] });
    else if (!reps && hasWeight) out.push({ index: i, missing: ['reps'] });
  });
  return out;
}

export const partialSetToast = (p: PartialSet[]) => {
  const what = (m: PartialSet['missing']) => (m[0] === 'weight' ? 'a carga' : 'as reps');
  if (p.length === 1) return `Série ${p[0].index + 1}: falta ${what(p[0].missing)}. Toca de novo em Próximo para pular`;
  return `Séries ${p.map((x) => x.index + 1).join(', ')} incompletas. Toca de novo em Próximo para pular`;
};

/** Treme a linha e marca em vermelho só o campo que falta. */
export function flagMissingFields(row: Element | null | undefined, missing: PartialSet['missing']) {
  if (!row) return;
  shakeSetRow(row);
  missing.forEach((f) => {
    const el = row.querySelector(`[data-set-field="${f}"]`);
    if (!el) return;
    el.classList.add('set-missing');
    window.setTimeout(() => el.classList.remove('set-missing'), 2500);
  });
}

export type SkipReason = 'dor' | 'ocupado' | 'sem_tempo' | 'cansaco' | 'outro';
export const SKIP_REASONS: { value: SkipReason; label: string }[] = [
  { value: 'dor', label: 'Dor' },
  { value: 'ocupado', label: 'Aparelho ocupado' },
  { value: 'sem_tempo', label: 'Sem tempo' },
  { value: 'cansaco', label: 'Cansaço' },
  { value: 'outro', label: 'Outro' },
];

export type MissingExercise = { exIdx: number; name: string; missing: number; total: number };

/** Exercícios com séries sem registro (sem ✓ e sem parte de método feita), na ordem do treino. */
export function missingByExercise<T extends NudgeSet>(all: Record<number, T[] | undefined>, exercises: Array<unknown>, nameFor: (exIdx: number) => string): MissingExercise[] {
  const out: MissingExercise[] = [];
  exercises.forEach((ex, exIdx) => {
    if (!ex) return;
    const arr = all[exIdx] ?? [];
    if (!arr.length) return;
    const missing = arr.filter((s) => !s?.completed && !s?.subRecords?.some((r) => r.completed)).length;
    if (missing) out.push({ exIdx, name: nameFor(exIdx), missing, total: arr.length });
  });
  return out;
}
