import { isFilledUnconfirmed } from './filledSetAutoConfirm';

export function activitySetDisplay(set: { completed?: boolean; weight?: unknown; reps?: unknown; rpe?: unknown; rir?: unknown } | undefined, target: unknown, exerciseName = '') {
  const done = set?.completed === true;
  // Preenchida sem ✓: o treinador vê os valores antes de finalizar.
  const filled = !done && isFilledUnconfirmed(set as any, exerciseName, target == null ? '' : String(target));
  const show = done || filled;
  return {
    done,
    filled,
    weight: show && set.weight != null && set.weight !== '' ? `${String(set.weight).replace('.', ',')} kg` : '—',
    reps: show && set.reps != null && set.reps !== '' ? String(set.reps) : '—',
    target: !show && target != null && target !== '' ? String(target) : null,
    effort: done ? set.rpe ? `RPE ${set.rpe}` : set.rir != null && set.rir !== '' ? `RIR ${set.rir}` : '' : '',
  };
}

export const activityRepLabel = (reps: unknown) => /(?:\d\s*s\b|seg|min|:)/i.test(String(reps)) ? String(reps) : `${reps} reps`;