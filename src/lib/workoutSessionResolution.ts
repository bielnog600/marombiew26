import { subRecordVolume, type MethodSetEntry } from './workoutExecutionMethods';
/**
 * Resolução automática de sessões de treino "paradas" (stale).
 *
 * Problema: muitos alunos executam o treino, registram séries, mas fecham o app
 * sem clicar em "Finalizar treino". A sessão fica eternamente `in_progress` e a
 * aderência semanal fica incorreta.
 *
 * Regras (todas centralizadas aqui):
 *  - stale = status 'in_progress' e sem atividade real há >= STALE_INACTIVITY_MINUTES
 *  - NUNCA finalizar por tempo total desde started_at
 *  - completed_at = última atividade real (não o momento da detecção)
 *  - classificação por completionScore (execução real x planejado)
 *
 * Fonte de verdade:
 *  - workout_sessions  -> iniciou / concluiu / parcial / abandonou / duração
 *  - exercise_set_logs -> carga, reps, RPE, progressão (nunca alterados aqui,
 *    exceto o flush idempotente das séries concluídas que ficaram só no
 *    session_state porque o aluno não finalizou manualmente)
 */

import { supabase } from '@/integrations/supabase/client';
import { countsTowardWorkoutCompletion } from './exerciseLoadType';
import { normalizeExName } from '@/components/training/TrainerLogSheetUtils';
import { logSetTypeFor } from './setTypes';
import { executedRepsForLog } from './setRepsInput';
import { workoutSessionMetrics } from './workoutSessionCounts';
import { isFilledUnconfirmed } from './filledSetAutoConfirm';

export type WorkoutSessionStatus = 'in_progress' | 'completed' | 'partial' | 'abandoned';
export type CompletionSource = 'manual' | 'automatic' | 'auto' | 'too_short';

/** Minutos sem atividade real para considerar a sessão parada. */
export const STALE_INACTIVITY_MINUTES = 120;

/**
 * Resolução automática em segundo plano (sem perguntar ao aluno). Só atua
 * depois de muito tempo parado, para que um treino em andamento possa ser
 * retomado mesmo com o app fechado por algumas horas.
 */
export const AUTO_RESOLVE_INACTIVITY_MINUTES = 120;

/** Limiares de classificação automática (0..1). */
export const COMPLETION_THRESHOLDS = {
  completed: 0.7,
  partial: 0.25,
} as const;

/** Peso de cada tipo de sessão na aderência ponderada. */
export const SESSION_ADHERENCE_WEIGHTS: Record<WorkoutSessionStatus, number> = {
  completed: 1,
  partial: 0.5,
  abandoned: 0,
  in_progress: 0,
};

/** Séries planejadas assumidas para exercícios nunca abertos pelo aluno. */
const DEFAULT_PLANNED_SETS_PER_EXERCISE = 3;

export interface CompletionInput {
  plannedExercises: number;
  plannedSets: number;
  executedExercises: number;
  executedSets: number;
}

export interface CompletionResult extends CompletionInput {
  exerciseCompletionRate: number;
  setCompletionRate: number;
  completionScore: number;
  status: Exclude<WorkoutSessionStatus, 'in_progress'>;
}

const clamp01 = (n: number) => Math.max(0, Math.min(1, n));

/** completionScore = exerciseCompletionRate * 0.5 + setCompletionRate * 0.5 (0..1) */
export const computeCompletion = (input: CompletionInput): CompletionResult => {
  const exerciseCompletionRate =
    input.plannedExercises > 0 ? clamp01(input.executedExercises / input.plannedExercises) : 0;
  const setCompletionRate =
    input.plannedSets > 0 ? clamp01(input.executedSets / input.plannedSets) : 0;
  const completionScore = clamp01(exerciseCompletionRate * 0.5 + setCompletionRate * 0.5);
  return {
    ...input,
    exerciseCompletionRate,
    setCompletionRate,
    completionScore,
    status: classifyCompletion(completionScore),
  };
};

export const classifyCompletion = (
  score: number,
): Exclude<WorkoutSessionStatus, 'in_progress'> => {
  if (score >= COMPLETION_THRESHOLDS.completed) return 'completed';
  if (score >= COMPLETION_THRESHOLDS.partial) return 'partial';
  return 'abandoned';
};

interface SessionStateSet extends Partial<MethodSetEntry> {
  reps?: string;
  weight?: string;
  rpe?: string;
  /** RIR opcional informado na execução (string vazia = desconhecido). */
  rir?: string;
  /** Medições do "Contar com câmera" (vão para exercise_set_logs.camera_metrics). */
  cameraMetrics?: Record<string, unknown>;
  completed?: boolean;
}

export interface WorkoutSessionState {
  sets?: Record<string | number, SessionStateSet[]>;
  currentIndex?: number;
  /** Nomes dos exercícios na ordem do treino (índice = chave de `sets`). */
  exerciseNames?: string[];
  /** Séries planejadas por exercício, na mesma ordem de `exerciseNames`. */
  plannedSets?: number[];
  /** Tipo estrutural planejado de cada série (recognition | work) por exercício. */
  plannedSetTypes?: (string[] | undefined)[];
  muscleGroups?: (string | null)[];
  exerciseSlotIds?: (string | undefined)[];
  executionMethods?: string[];
}

export interface StaleSessionRow {
  id: string;
  student_id: string;
  status: string;
  started_at: string | null;
  created_at: string;
  last_active_at: string | null;
  completed_at: string | null;
  day_name: string | null;
  phase: string | null;
  total_exercises: number | null;
  session_state: any;
}

/** Último instante de atividade real conhecido da sessão. */
export const getEffectiveLastActivity = (row: {
  last_active_at?: string | null;
  started_at?: string | null;
  created_at?: string;
}): number => {
  for (const value of [row.last_active_at, row.started_at, row.created_at]) {
    const ms = value ? Date.parse(value) : NaN;
    if (Number.isFinite(ms)) return ms;
  }
  return Date.now();
};

export const isSessionStale = (
  row: { last_active_at?: string | null; started_at?: string | null; created_at?: string },
  now: number = Date.now(),
  thresholdMinutes: number = STALE_INACTIVITY_MINUTES,
): boolean => now - getEffectiveLastActivity(row) >= thresholdMinutes * 60 * 1000;

/** Extrai execução real a partir do session_state persistido. */
export const summarizeSessionState = (
  state: WorkoutSessionState | null | undefined,
  totalExercises: number,
): CompletionInput => {
  const sets = state?.sets ?? {};
  const names = state?.exerciseNames ?? [];
  const keys = Object.keys(sets);

  const plannedExercisesRaw = totalExercises || names.length || keys.length;
  // Só preparo/recuperação (mobilidade, alongamento, aquecimento, ativação) sai
  // da conta. Peso corporal (barra fixa, flexão, prancha, abdominal) conta.
  const excluded = names.filter((n) => n && !countsTowardWorkoutCompletion(n)).length;
  const plannedExercises = Math.max(0, plannedExercisesRaw - excluded);

  let executedExercises = 0;
  let executedSets = 0;
  let visitedPlannedSets = 0;
  let visitedCount = 0;

  for (const key of keys) {
    const idx = Number(key);
    const name = names[idx];
    if (name && !countsTowardWorkoutCompletion(name)) continue;
    const arr = Array.isArray(sets[key]) ? sets[key] : [];
    const done = arr.filter((s) => s?.completed).length;
    visitedPlannedSets += arr.length;
    visitedCount += 1;
    if (done > 0) executedExercises += 1;
    executedSets += done;
  }

  const declaredPlanned = (state?.plannedSets ?? []).reduce((acc, n, i) => {
    const name = names[i];
    if (name && !countsTowardWorkoutCompletion(name)) return acc;
    return acc + (Number(n) || 0);
  }, 0);

  let plannedSets = declaredPlanned;
  if (plannedSets <= 0) {
    const avg = visitedCount > 0 ? visitedPlannedSets / visitedCount : DEFAULT_PLANNED_SETS_PER_EXERCISE;
    plannedSets = Math.round(avg * plannedExercises);
  }

  return {
    plannedExercises,
    plannedSets: Math.max(plannedSets, executedSets),
    executedExercises,
    executedSets,
  };
};

/**
 * Monta as linhas de exercise_set_logs a partir das séries concluídas no
 * session_state. Função pura (testável sem rede).
 *
 * IDENTIDADE DA SÉRIE: (session_id, student_id, exercise_name, set_number).
 * O session_state guarda os exercícios por índice de ocorrência, mas o log é
 * gravado por nome normalizado — a mesma identidade usada pela execução ao vivo
 * (TreinoExecucao) e pela planilha do admin (TrainerLogSheet). Se um mesmo
 * exercício aparecesse duas vezes no mesmo dia de treino (bloco A e bloco B),
 * as ocorrências colidiriam nessa chave. Hoje não existe `exercise_instance_id`
 * / `workout_day_exercise_id` no schema (o plano é JSON e a sessão só guarda
 * nomes), então essa garantia é apenas convencional: um exercício não se repete
 * dentro do mesmo dia. Quando um ID estrutural existir, migrar a UNIQUE para
 * (session_id, student_id, exercise_instance_id, set_number).
 */
export const buildSessionStateLogRows = (
  row: Pick<StaleSessionRow, 'id' | 'student_id' | 'phase' | 'day_name'>,
  state: WorkoutSessionState | null,
  performedAtIso: string,
): { rows: any[]; totalSets: number; totalVolumeKg: number } => {
  let totalSets = 0;
  let totalVolumeKg = 0;
  const names = state?.exerciseNames ?? [];
  const sets = state?.sets ?? {};
  const rows: any[] = [];
  if (!names.length) return { rows, totalSets, totalVolumeKg };

  for (const key of Object.keys(sets)) {
    const idx = Number(key);
    const name = names[idx];
    if (!name) continue;
    const arr = Array.isArray(sets[key]) ? sets[key] : [];
    arr.forEach((s, i) => {
      if (!s?.completed && !s?.subRecords?.some(part => part.completed) && !isFilledUnconfirmed(s, name)) return;
      const reps = executedRepsForLog(s.reps) ?? 0;
      const weight = parseFloat(String(s.weight ?? '').replace(',', '.')) || 0;
      const rirRaw = String(s.rir ?? '').trim();
      const rirNum = rirRaw === '' ? null : Number(rirRaw);
      const plannedType = state?.plannedSetTypes?.[idx]?.[i];
      totalSets += 1;
      // Volume total: só séries de trabalho (aquecimento/preparatória/reconhecimento não somam).
      if (logSetTypeFor(plannedType) === 'work') {
        totalVolumeKg += s.subRecords?.length ? subRecordVolume({ ...s, weight: s.weight ?? '', reps: s.reps ?? '' }) : reps * weight;
      }
      rows.push({
        ...(s.subRecords?.length ? { sub_records: s.subRecords, training_method: state?.executionMethods?.[idx] ?? null, exercise_slot_id: state?.exerciseSlotIds?.[idx] ?? null } : {}),
        // Contar com câmera: as medições acompanham a série também na recuperação.
        ...(s.cameraMetrics ? { camera_metrics: { ...s.cameraMetrics, reps_salvas: reps } } : {}),
        student_id: row.student_id,
        session_id: row.id,
        exercise_name: normalizeExName(name),
        muscle_group: state?.muscleGroups?.[idx] ?? null,
        set_number: i + 1,
        reps: reps || null,
        weight_kg: weight || null,
        rpe: null,
        // RIR opcional: ausência = desconhecido (null), nunca preenchido.
        rir: rirNum != null && Number.isFinite(rirNum) ? rirNum : null,
        set_type: logSetTypeFor(plannedType),
        phase: row.phase ?? null,
        day_name: row.day_name ?? null,
        performed_at: performedAtIso,
      });
    });
  }
  return { rows, totalSets, totalVolumeKg };
};

/**
 * Persiste no exercise_set_logs TODAS as séries concluídas do session_state.
 * A idempotência é por série (UNIQUE + upsert ignoreDuplicates), nunca por
 * sessão: uma sessão parcialmente persistida (ex.: 3 de 18 séries já no banco)
 * recebe as 15 faltantes sem duplicar as 3 existentes.
 */
const flushSessionStateLogs = async (
  row: StaleSessionRow,
  state: WorkoutSessionState | null,
  performedAtIso: string,
): Promise<{ totalSets: number; totalVolumeKg: number }> => {
  const { rows, totalSets, totalVolumeKg } = buildSessionStateLogRows(row, state, performedAtIso);

  if (rows.length > 0) {
    const { error } = await supabase
      .from('exercise_set_logs')
      .upsert(rows, {
        onConflict: 'session_id,student_id,exercise_name,set_number',
        ignoreDuplicates: true,


      });
    if (error) throw error;
  }
  return { totalSets, totalVolumeKg };
};

export interface ResolvedSession {
  id: string;
  status: Exclude<WorkoutSessionStatus, 'in_progress'>;
  completionScore: number;
  completedAt: string;
}

/**
 * Resolve todas as sessões `in_progress` paradas de um aluno.
 * Idempotente: sessões já resolvidas não são tocadas (o filtro é feito na
 * própria query por status = 'in_progress').
 */
const SESSION_RESOLUTION_COLUMNS =
  'id, student_id, status, started_at, created_at, last_active_at, completed_at, day_name, phase, total_exercises, session_state';

/**
 * Classifica e fecha UMA sessão em andamento com o que já foi registrado
 * (séries do session_state são gravadas em exercise_set_logs antes).
 */
export const resolveWorkoutSessionRow = async (
  raw: StaleSessionRow,
  source: CompletionSource = 'automatic',
): Promise<ResolvedSession | null> => {
  const state = (raw.session_state ?? null) as WorkoutSessionState | null;
  const completion = computeCompletion(summarizeSessionState(state, raw.total_exercises ?? 0));

  const lastActivityMs = getEffectiveLastActivity(raw);
  const completedAtIso = new Date(lastActivityMs).toISOString();
  await flushSessionStateLogs(raw, state, completedAtIso);
  const { data: logs, error: logsError } = await supabase.from('exercise_set_logs')
    .select('set_type, performed_at, exercise_name, weight_kg, reps, sub_records').eq('session_id', raw.id);
  if (logsError) return null;
  const metrics = workoutSessionMetrics(raw, logs ?? []);
  const finalStatus = metrics.counts ? 'completed' : 'abandoned';

  const { error: updErr } = await supabase
    .from('workout_sessions')
    .update({
      status: finalStatus,
      completion_source: metrics.counts ? (source === 'manual' ? 'manual' : 'auto') : 'too_short',
      completion_score: Number(completion.completionScore.toFixed(4)),
      completed_at: metrics.completedAt ?? completedAtIso,
      duration_minutes: metrics.durationMinutes,
      exercises_completed: metrics.exercisesCompleted,
      total_sets: metrics.totalSets,
      total_volume_kg: metrics.totalVolumeKg,
      session_state: raw.session_state,
    })
    .eq('id', raw.id)
    .in('status', ['in_progress', 'abandoned']);

  if (updErr) return null;
  return {
    id: raw.id,
    status: finalStatus,
    completionScore: completion.completionScore,
    completedAt: metrics.completedAt ?? completedAtIso,
  };
};

/**
 * Resolve todas as sessões `in_progress` paradas de um aluno.
 * Idempotente: sessões já resolvidas não são tocadas (o filtro é feito na
 * própria query por status = 'in_progress').
 */
export const resolveStaleWorkoutSessions = async (
  studentId: string,
  thresholdMinutes: number = AUTO_RESOLVE_INACTIVITY_MINUTES,
): Promise<ResolvedSession[]> => {
  if (!studentId) return [];

  const { data, error } = await supabase
    .from('workout_sessions')
    .select(SESSION_RESOLUTION_COLUMNS)
    .eq('student_id', studentId)
    .in('status', ['in_progress', 'abandoned'])
    .limit(20);

  if (error || !data || data.length === 0) return [];

  const now = Date.now();
  const resolved: ResolvedSession[] = [];
  for (const raw of data as unknown as StaleSessionRow[]) {
    if (!isSessionStale(raw, now, thresholdMinutes)) continue;
    const r = await resolveWorkoutSessionRow(raw, 'automatic');
    if (r) resolved.push(r);
  }
  return resolved;
};

/** Finaliza a sessão com o que já foi registrado (escolha do aluno). */
export const finishWorkoutSessionWithRecorded = async (
  sessionId: string,
): Promise<ResolvedSession | null> => {
  const { data } = await supabase
    .from('workout_sessions')
    .select(SESSION_RESOLUTION_COLUMNS)
    .eq('id', sessionId)
    .eq('status', 'in_progress')
    .maybeSingle();
  if (!data) return null;
  return resolveWorkoutSessionRow(data as unknown as StaleSessionRow, 'manual');
};

/**
 * Cancela a sessão: status 'abandoned' (não conta como treino feito). As
 * séries já concluídas continuam no histórico (exercise_set_logs), inclusive
 * as que estavam só no rascunho da sessão.
 */
export const cancelWorkoutSession = async (sessionId: string): Promise<boolean> => {
  const { data } = await supabase
    .from('workout_sessions')
    .select(SESSION_RESOLUTION_COLUMNS)
    .eq('id', sessionId)
    .maybeSingle();
  if (data) {
    const raw = data as unknown as StaleSessionRow;
    const result = await resolveWorkoutSessionRow(raw, 'auto');
    return result != null;
  }
  return false;
};

/** Marca atividade real na sessão (best-effort, não bloqueia a UI). */
export const touchWorkoutSession = (sessionId: string | null | undefined) => {
  if (!sessionId) return;
  supabase
    .from('workout_sessions')
    .update({ last_active_at: new Date().toISOString() })
    .eq('id', sessionId)
    .eq('status', 'in_progress')
    .then(() => {});
};

/** Evita chamadas repetidas do resolver em navegações rápidas. */
const lastRunByStudent = new Map<string, number>();
const MIN_INTERVAL_MS = 5 * 60 * 1000;

export const resolveStaleWorkoutSessionsThrottled = async (
  studentId: string | null | undefined,
  force = false,
): Promise<ResolvedSession[]> => {
  if (!studentId) return [];
  const last = lastRunByStudent.get(studentId) ?? 0;
  if (!force && Date.now() - last < MIN_INTERVAL_MS) return [];
  lastRunByStudent.set(studentId, Date.now());
  return resolveStaleWorkoutSessions(studentId);
};
