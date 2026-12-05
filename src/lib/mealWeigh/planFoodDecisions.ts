/**
 * "E os alimentos do plano?": depois de uma estimativa que trouxe alimentos
 * fora do plano, o aluno decide cada item do plano não identificado (Comi /
 * Troquei por… / Não comi). Nada vira "não comi" sem escolha; a sugestão
 * automática só marca "Troquei por" quando o estimado é do mesmo grupo.
 */
import {
  buildUnweighedEntries, mealConsumedTotals, outOfPlanItemIndexes, pendingPlanFoods,
  type PlannedMeal, type UnweighedChoice, type WeighedItem,
} from './index';

export type FoodGroup = 'proteina' | 'carbo' | 'gordura' | 'legume';
export type PlanFoodDecision = { kind: 'comi' } | { kind: 'troquei'; itemIndex: number } | { kind: 'nao_comi' };

const norm = (s: string) => (s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const KEYWORDS: Array<[FoodGroup, RegExp]> = [
  ['legume', /\b(alface|abobrinha|beringela|berinjela|brocolis|salada|tomate|cenoura|couve|espinafre|pepino|legume|rucula|agriao|pimento|pimentao|cebola|repolho|vagem|cogumelo|chuchu|quiabo|aspargo|espargo)/],
  ['gordura', /\b(azeite|abacate|castanha|noz|nozes|amendoim|manteiga|oleo|amendoa|avela|pistache|semente|chia|linhaca|coco)/],
  ['proteina', /\b(carne|frango|peito|peixe|sardinha|atum|ovo|ovos|clara|linguica|salsicha|alcatra|patinho|picanha|bife|porco|lombo|salmao|bacalhau|pescada|peru|fiambre|presunto|tofu|camarao|polvo|lula|hamburguer|whey|skyr|novilho|vitela|cavala|tilapia)/],
  ['carbo', /\b(arroz|batata|pao|massa|macarrao|aveia|tapioca|cuscuz|quinoa|feijao|grao|lentilha|milho|mandioca|inhame|banana|maca|uva|fruta|laranja|pera|manga|mamao|morango|kiwi|ananas|abacaxi|melancia|melao|bolacha|tortilha|wrap|granola|mel|cereal|passa)/],
];

/** Grupo do alimento: nome primeiro (linguiça é proteína), depois o macro dominante. */
export function foodGroupOf(name: string, m?: { kcal?: number; p?: number; c?: number; g?: number; gramas?: number | null }): FoodGroup | null {
  const n = norm(name);
  for (const [g, re] of KEYWORDS) if (re.test(n)) return g;
  if (!m) return null;
  const p = (m.p || 0) * 4, c = (m.c || 0) * 4, g = (m.g || 0) * 9;
  const total = p + c + g;
  if (!total) return null;
  if (m.gramas && (m.kcal || total) / m.gramas < 0.4) return 'legume';
  return p >= c && p >= g ? 'proteina' : g >= c ? 'gordura' : 'carbo';
}

/** Sugestões: cada item do plano pendente recebe um estimado livre do mesmo grupo. */
export function suggestPlanDecisions(planned: PlannedMeal, items: WeighedItem[]): Record<number, PlanFoodDecision> {
  const free = outOfPlanItemIndexes(planned, items);
  const used = new Set<number>();
  const out: Record<number, PlanFoodDecision> = {};
  for (const { index, food } of pendingPlanFoods(planned, items)) {
    const group = foodGroupOf(food.alimento, food);
    if (!group) continue;
    const hit = free.find((ii) => !used.has(ii) && foodGroupOf(items[ii].alimento, items[ii]) === group);
    if (hit == null) continue;
    used.add(hit);
    out[index] = { kind: 'troquei', itemIndex: hit };
  }
  return out;
}

/** Todos os itens do plano pendentes têm escolha. */
export const allPlanFoodsDecided = (planned: PlannedMeal, items: WeighedItem[], decisions: Record<number, PlanFoodDecision | undefined>) =>
  pendingPlanFoods(planned, items).every((p) => !!decisions[p.index]);

/** Aplica as escolhas: troca grava `substituiu` no estimado; o resto fora do plano fica extra. */
export function applyPlanDecisions(planned: PlannedMeal, items: WeighedItem[], decisions: Record<number, PlanFoodDecision | undefined>) {
  const pending = pendingPlanFoods(planned, items);
  const outOfPlan = new Set(outOfPlanItemIndexes(planned, items));
  const choices: Record<number, UnweighedChoice> = {};
  const subs = new Map<number, { indice_plano: number; alimento: string }>();
  for (const { index, food } of pending) {
    const d = decisions[index];
    if (!d) continue;
    choices[index] = d.kind === 'comi' ? 'comeu_sem_pesar' : 'nao_comeu';
    if (d.kind === 'troquei' && outOfPlan.has(d.itemIndex) && !subs.has(d.itemIndex)) subs.set(d.itemIndex, { indice_plano: index, alimento: food.alimento });
  }
  const next = items.map((it, i) => {
    if (!outOfPlan.has(i)) return it;
    const sub = subs.get(i);
    return sub ? { ...it, substituiu: sub, extra: false } : { ...it, substituiu: null, extra: true };
  });
  const totals = mealConsumedTotals(next, buildUnweighedEntries(pendingPlanFoods(planned, next), choices));
  return { items: next, choices, totals };
}

/** Registro com mais da metade do plano "não comeu" e extras estimados: conferir com o aluno. */
export function isSwappedWeighLog(log: { items?: WeighedItem[] | null; unweighed?: Array<{ escolha?: string }> | null; planned?: { alimentos?: unknown[] } | null }): boolean {
  const total = log.planned?.alimentos?.length ?? 0;
  const notEaten = (log.unweighed ?? []).filter((u) => u.escolha === 'nao_comeu').length;
  return total > 0 && notEaten > total / 2 && (log.items ?? []).some((it) => it.origem === 'estimado' && (it.extra || !!it.substituiu));
}
