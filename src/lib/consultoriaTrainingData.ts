import type { QueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { readProgressionLogs, PROGRESSION_LOG_COLUMNS } from '@/lib/progressionHistory';
import { readCountedPages } from '@/lib/countedPagination';

export const CONSULTORIA_TRAINING_QUERY_KEY = ['consultoria-training-data'];
/** Consultoria data is heavy and changes slowly: reuse it for 5 min (manual reload invalidates). */
export const CONSULTORIA_STALE_TIME_MS = 5 * 60_000;

/** Shared raw inputs only: each consumer keeps its own plan/phase/session rules. */
export function readConsultoriaTrainingData(queryClient: QueryClient) {
  return queryClient.fetchQuery({
    queryKey: CONSULTORIA_TRAINING_QUERY_KEY,
    staleTime: CONSULTORIA_STALE_TIME_MS,
    queryFn: async () => {
      const { data: students, error } = await supabase.from('students_profile')
        .select('user_id').eq('ativo', true);
      if (error) throw error;
      const ids = (students ?? []).map(s => s.user_id);
      // Review still uses 180 days to retain older reference sessions; do not change calculations.
      const historyStart = new Date(Date.now() - 180 * 86400000).toISOString();
      if (ids.length === 0) return { ids, historyStart, profiles: [], plans: [], logs: [], sessions: [] };

      const [profilesRes, plans, logs, sessions] = await Promise.all([
        supabase.from('profiles').select('user_id, nome, telefone').in('user_id', ids),
        readAllPages(() => supabase.from('ai_plans')
          .select('id, student_id, tipo, conteudo, created_at, fase, fase_inicio_data, cycle_days', { count: 'exact', head: true })
          .eq('is_draft', false).in('student_id', ids), (from, to) => supabase.from('ai_plans')
          .select('id, student_id, tipo, conteudo, created_at, fase, fase_inicio_data, cycle_days')
          .eq('is_draft', false).in('student_id', ids)
          .order('created_at', { ascending: false }).order('id', { ascending: true }).range(from, to)),
        readProgressionLogs(ids, historyStart, PROGRESSION_LOG_COLUMNS),
        readAllPages(() => supabase.from('workout_sessions')
          .select('id, student_id, status, avg_rpe, phase, completed_at, started_at, created_at, plan_id, counts_as_workout, completion_source', { count: 'exact', head: true })
          .in('student_id', ids).or(`created_at.gte.${historyStart},completed_at.gte.${historyStart}`), (from, to) => supabase.from('workout_sessions')
          .select('id, student_id, status, avg_rpe, phase, completed_at, started_at, created_at, plan_id, counts_as_workout, completion_source')
          .in('student_id', ids).or(`created_at.gte.${historyStart},completed_at.gte.${historyStart}`)
          .order('created_at', { ascending: false }).order('id', { ascending: true }).range(from, to)),
      ]);
      if (profilesRes.error) throw profilesRes.error;
      return { ids, historyStart, profiles: profilesRes.data ?? [], plans, logs, sessions };
    },
  });
}

function readAllPages<T>(
  count: () => PromiseLike<{ count: number | null; error: unknown }>,
  read: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>,
): Promise<T[]> {
  return readCountedPages(count, read);
}

export function groupByStudent<T extends { student_id: string }>(rows: T[]) {
  const map = new Map<string, T[]>();
  for (const row of rows) {
    const list = map.get(row.student_id) ?? [];
    list.push(row);
    map.set(row.student_id, list);
  }
  return map;
}