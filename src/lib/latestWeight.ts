import { supabase } from '@/integrations/supabase/client';

export interface WeightCandidate { kg: number | null | undefined; date: string | null | undefined }

/** Peso mais recente entre pesagens e avaliação: vence a data mais nova (empate: pesagem). */
export function pickLatestWeight(log: WeightCandidate | null, assessment: WeightCandidate | null): number | null {
  const valid = (c: WeightCandidate | null) => (c && Number(c.kg) > 0 ? c : null);
  const l = valid(log); const a = valid(assessment);
  if (!l && !a) return null;
  if (!l) return Number(a!.kg);
  if (!a) return Number(l.kg);
  const ld = String(l.date ?? '').slice(0, 10); const ad = String(a.date ?? '').slice(0, 10);
  return Number(ad > ld ? a.kg : l.kg);
}

/** Lê a última pesagem (weight_logs) e o peso da última avaliação do aluno. */
export async function fetchLatestWeightKg(studentId: string): Promise<number | null> {
  const [{ data: log }, { data: assess }] = await Promise.all([
    supabase.from('weight_logs').select('peso, data').eq('student_id', studentId)
      .order('data', { ascending: false }).order('created_at', { ascending: false }).limit(1).maybeSingle(),
    supabase.from('assessments').select('id, created_at').eq('student_id', studentId)
      .order('created_at', { ascending: false }).limit(1).maybeSingle(),
  ]);
  let assessment: WeightCandidate | null = null;
  if (assess?.id) {
    const { data: a } = await supabase.from('anthropometrics').select('peso').eq('assessment_id', assess.id).maybeSingle();
    assessment = { kg: a?.peso != null ? Number(a.peso) : null, date: assess.created_at };
  }
  return pickLatestWeight(log ? { kg: Number(log.peso), date: log.data } : null, assessment);
}
