/**
 * Registro das regras da Correção ao vivo. A ordem importa: as mais específicas primeiro,
 * para "AGACHAMENTO BÚLGARO" virar búlgaro e não agachamento.
 */
import { benchPressRule } from './benchPress';
import { chestPressRule } from './chestPress';
import { hackRule } from './hack';
import { sumoDeadliftRule } from './sumoDeadlift';
import { sumoSquatRule } from './sumoSquat';
import { bulgaroRule, lungeAutoFinishRepCount } from './bulgaro';
import { curlRule } from './curl';
import { hipThrustRule } from './hipThrust';
import { lateralRaiseRule } from './lateralRaise';
import { legPressRule } from './legPress';
import { plankRule } from './plank';
import { shoulderPressRule } from './shoulderPress';
import { TEMPO_ERROR, TEMPO_MESSAGE, nameHasKeyword, normalizeExerciseName } from './common';
import { squatRule } from './squat';
import { stiffRule } from './stiff';
import { tricepsFrenchRule } from './tricepsFrench';
import { tricepsPushdownRule, tricepsSkullRule } from './tricepsCable';
import { legExtensionRule } from './legExtension';
import { legCurlRule } from './legCurl';
import { rowRule } from './row';
import { pulldownRule } from './pulldown';
import { frontRaiseRule } from './frontRaise';
import { pushUpRule } from './pushUp';
import type { ExerciseRule, ExerciseRuleId, LiveRep } from './types';

export const EXERCISE_RULES: ExerciseRule[] = [
  // "SUMÔ TERRA" é levantamento terra; os demais sumôs são agachamento de frente (antes do agachamento de lado).
  sumoDeadliftRule, sumoSquatRule,
  // "AGACHAMENTO HACK" é hack (costas apoiadas), não agachamento livre.
  hackRule,
  bulgaroRule, stiffRule, lateralRaiseRule, frontRaiseRule, hipThrustRule, squatRule,
  // "ROSCA FRANCESA" é tríceps: o francês vem antes da rosca e dos outros tríceps ("TRÍCEPS FRANCÊS POLIA" é francês).
  tricepsFrenchRule, tricepsSkullRule, tricepsPushdownRule, curlRule, shoulderPressRule,
  // Supino vertical (máquina sentada) antes do supino deitado.
  chestPressRule, benchPressRule, legPressRule, legExtensionRule, legCurlRule,
  rowRule, pulldownRule, pushUpRule, plankRule,
];
/** Ordem do seletor de teste do admin. */
export const EXERCISE_RULE_ORDER: ExerciseRuleId[] = [
  'squat', 'stiff', 'bulgaro', 'lateral_raise', 'hip_thrust', 'curl', 'triceps_french', 'shoulder_press',
  'bench_press', 'leg_press', 'plank',
  'hack', 'chest_press', 'sumo_squat', 'sumo_deadlift',
  'leg_extension', 'leg_curl', 'row', 'pulldown', 'triceps_pushdown', 'triceps_skull', 'front_raise', 'push_up',
];
export const DEFAULT_EXERCISE_RULE: ExerciseRuleId = 'squat';

export function getExerciseRule(id: unknown): ExerciseRule {
  return EXERCISE_RULES.find((r) => r.id === id) ?? squatRule;
}

export function isExerciseRuleId(v: unknown): v is ExerciseRuleId {
  return EXERCISE_RULES.some((r) => r.id === v);
}

/** Regra que casa com o nome do exercício (sem diferenciar acento/maiúsculas); null = sem correção ao vivo. */
export function matchExerciseRule(name: string | null | undefined): ExerciseRule | null {
  const n = normalizeExerciseName(name);
  if (!n) return null;
  return EXERCISE_RULES.find((r) =>
    r.keywords.some((k) => nameHasKeyword(n, k)) && !r.excludeKeywords?.some((k) => nameHasKeyword(n, k)),
  ) ?? null;
}

/** Todas as mensagens de erro/aviso, para mostrar sessões salvas de qualquer regra. */
export const ALL_ERROR_MESSAGES: Record<string, string> = Object.assign(
  {},
  ...EXERCISE_RULES.map((r) => r.messages),
  { [TEMPO_ERROR]: TEMPO_MESSAGE },
);

/** Reps que valem para o fim automático (búlgaro só depois das duas pernas). */
export function autoFinishRepCount(rule: ExerciseRule, reps: LiveRep[]): number {
  return rule.needsFrontLeg ? lungeAutoFinishRepCount(reps) : reps.length;
}

export * from './types';
export * from './common';
export { squatRule } from './squat';
export * from './stiff';
export * from './bulgaro';
export * from './lateralRaise';
export * from './hipThrust';
export * from './arms';
export * from './curl';
export * from './tricepsFrench';
export * from './shoulderPress';
export * from './benchPress';
export * from './legPress';
export * from './plank';
export * from './hack';
export * from './chestPress';
export * from './frontLegs';
export * from './sumoSquat';
export * from './sumoDeadlift';
export * from './angleRule';
export * from './legExtension';
export * from './legCurl';
export * from './row';
export * from './pulldown';
export * from './tricepsCable';
export * from './frontRaise';
export * from './pushUp';
