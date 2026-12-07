import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';

export interface XpStatus {
  month: string;
  xp: number;
  level: string;
  plan_days: number | null;
  breakdown: Record<string, { count: number; xp: number }>;
  benefit_level: string;
  free_meal_blocked: boolean;
  free_meal_this_week: { used_on: string; meal_index: number | null; meal_name: string } | null;
  plat_streak: number;
  level_streak: number;
  level_streak_level: string | null;
  history: { month: string; xp: number; level: string }[];
}

export function xpStatusKey(studentId?: string | null) {
  return ['xp-status', studentId ?? 'me'];
}

export function useXpStatus(studentId?: string | null, enabled = true) {
  return useQuery({
    queryKey: xpStatusKey(studentId),
    enabled,
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await (supabase.rpc as any)('student_xp_status', studentId ? { _student: studentId } : {});
      if (error) throw error;
      return data as XpStatus;
    },
  });
}

/** Monthly fee the student pays: active recurring plan, else latest active package. */
export function useStudentMonthlyFee(studentId: string | undefined) {
  return useQuery({
    queryKey: ['student-monthly-fee', studentId],
    enabled: !!studentId,
    queryFn: async () => {
      const { data: plan } = await supabase.from('student_billing_plans').select('amount')
        .eq('student_id', studentId!).eq('status', 'active').order('start_date', { ascending: false }).limit(1).maybeSingle();
      if (plan?.amount) return Number(plan.amount);
      const { data: pkg } = await supabase.from('class_packages').select('total_amount')
        .eq('student_id', studentId!).eq('status', 'ativo').order('start_date', { ascending: false }).limit(1).maybeSingle();
      return pkg?.total_amount ? Number(pkg.total_amount) : null;
    },
  });
}
