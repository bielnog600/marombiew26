import { parseTrainingSections, type ParsedTrainingDay } from '@/lib/trainingResultParser';
import { sortTrainingDays } from '@/lib/trainingDayOrder';
import { normalizeWorkoutPlan, workoutPlanToParsedDays } from '@/lib/workoutSchema';

/** Dias de um plano de treino (ai_plans) para o Modo Treino: JSON v2 primeiro, markdown como reserva. */
export function trainerPlanDays(plan: { conteudo_json?: unknown; conteudo?: unknown } | null | undefined): ParsedTrainingDay[] {
  if (!plan) return [];
  const json = normalizeWorkoutPlan(plan.conteudo_json as any);
  if (json && json.days.length > 0) return workoutPlanToParsedDays(json);
  return sortTrainingDays(
    parseTrainingSections(typeof plan.conteudo === 'string' ? plan.conteudo : '').flatMap((s) => s.days || []),
  );
}
