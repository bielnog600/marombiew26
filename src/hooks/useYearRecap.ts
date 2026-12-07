import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { RECAP_YEAR, type YearRecap } from '@/lib/yearRecap';

export function useYearRecap(studentId?: string | null, enabled = true, year = RECAP_YEAR) {
  return useQuery({
    queryKey: ['year-recap', studentId ?? 'me', year],
    enabled,
    staleTime: 10 * 60_000,
    queryFn: async () => {
      const { data, error } = await (supabase.rpc as any)('student_year_recap', { _student: studentId ?? null, _year: year });
      if (error) throw error;
      return data as YearRecap;
    },
  });
}
