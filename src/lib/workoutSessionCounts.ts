/** One qualification rule: persisted working sets + actual activity, never status. */
export const MIN_WORKOUT_SETS = 3;
export const MIN_WORKOUT_MINUTES = 10;
export const WORKOUT_IDLE_MS = 2 * 60 * 60 * 1000;
export interface WorkoutCountSession {
  started_at?: string | null;
  last_active_at?: string | null;
  completed_at?: string | null;
  completed_at_real?: string | null;
  source?: string | null;
  counts_as_workout?: boolean | null;
  completion_source?: string | null;
  status?: string;
}
export interface WorkoutCountLog {
  set_type?: string | null;
  performed_at?: string | null;
  exercise_name?: string;
  weight_kg?: number | null;
  reps?: number | null;
  sub_records?: unknown;
}
const time = (s?: string | null) => { const n = s ? Date.parse(s) : NaN; return Number.isFinite(n) ? n : null; };
export function workoutSessionMetrics(session: WorkoutCountSession, logs: WorkoutCountLog[]) {
  const times = logs.map(l => time(l.performed_at)).filter((t): t is number => t != null);
  const first = times.length ? Math.min(...times) : null;
  const last = times.length ? Math.max(...times) : null;
  const start = time(session.started_at);
  const ends = [time(session.last_active_at), time(session.completed_at), last].filter((t): t is number => t != null);
  const active = ends.length ? Math.max(...ends) : null;
  const logSpan = first != null && last != null ? Math.max(0, last - first) : 0;
  const activitySpan = start != null && active != null ? Math.max(0, active - start) : 0;
  const work = logs.filter(l => l.set_type == null || l.set_type === 'work');
  return {
    counts: (work.length >= MIN_WORKOUT_SETS && Math.max(logSpan, activitySpan) >= MIN_WORKOUT_MINUTES * 60000)
      || (session.source === 'admin' && session.status === 'completed'
        && (session.completed_at_real != null || (session.completion_source ?? 'manual') === 'manual')),
    workSets: work.length,
    totalSets: logs.length,
    exercisesCompleted: new Set(logs.map(l => l.exercise_name).filter(Boolean)).size,
    durationMinutes: Math.min(240, Math.floor(Math.max(logSpan, activitySpan) / 60000)),
    completedAt: active != null ? new Date(active).toISOString() : session.started_at ?? null,
    totalVolumeKg: work.reduce((v,l) => v + (Array.isArray(l.sub_records) && l.sub_records.length
      ? l.sub_records.reduce((sum, part) => sum + (part?.completed === false ? 0 : (parseFloat(String(part?.weight ?? '').replace(',', '.')) || 0) * (Number(part?.reps) || 0)), 0)
      : (l.weight_kg ?? 0) * (l.reps ?? 0)), 0),
  };
}
export function workoutSessionCounts(session: WorkoutCountSession, logs?: WorkoutCountLog[]) {
  return logs ? workoutSessionMetrics(session, logs).counts : session.counts_as_workout === true;
}
export function shouldAutoCloseWorkout(session: WorkoutCountSession, now: number, startingNew = false) {
  const active = time(session.last_active_at) ?? time(session.started_at);
  return ['in_progress', 'abandoned'].includes(session.status ?? '') && (startingNew || (active != null && now - active >= WORKOUT_IDLE_MS));
}
export function workoutCompletionLabel(session: WorkoutCountSession) {
  if (session.completion_source === 'too_short') return 'curto, não contou';
  if (['auto', 'automatic'].includes(session.completion_source ?? '')) return 'fechado automaticamente';
  return session.status === 'in_progress' ? 'em andamento' : 'finalizado pelo aluno';
}
