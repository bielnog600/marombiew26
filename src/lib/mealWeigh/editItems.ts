/**
 * Pesar refeição — editar e apagar itens já confirmados (durante a pesagem ou
 * numa pesagem já salva no dia). Regras puras: nada aqui chama a IA, o banco
 * ou o navegador. Totais, previsto × pesado e o acumulado da tara continuam
 * derivados da lista de itens, então basta trocar a lista.
 */
import { normalizeFoodName } from '@/lib/nutritionEngine';
import {
  buildWeighedItem, pendingPlanFoods, planFoodToWeighFood, plannedFromMeal, round1,
  type PlannedFood, type PlannedMeal, type UnweighedChoice, type WeighFood, type WeighLogRecord, type WeighedItem,
} from './index';

/**
 * Alimento ("por 100 g") que gerou o item, para recalcular só as gramas:
 * o do plano quando o item é aquele alimento do plano, senão o da base pelo id;
 * sem nenhum dos dois, os próprios macros do item escalados.
 */
export function weighFoodForItem(item: WeighedItem, planned: PlannedMeal, foods: WeighFood[]): WeighFood {
  const idx = item.indice_plano;
  const pf = idx != null ? planned?.alimentos?.[idx] : undefined;
  if (pf && normalizeFoodName(pf.alimento) === normalizeFoodName(item.alimento)) {
    const fromPlan = planFoodToWeighFood(pf, foods);
    if (fromPlan) return fromPlan;
  }
  if (item.food_id) {
    const base = (foods ?? []).find((f) => f.id === item.food_id);
    if (base) return base;
  }
  const grams = Number(item.gramas) || 0;
  const per100 = grams > 0 ? 100 / grams : 0;
  return {
    id: `plano:${normalizeFoodName(item.alimento)}`,
    name: item.alimento,
    calories: (Number(item.kcal) || 0) * per100,
    protein: (Number(item.p) || 0) * per100,
    carbs: (Number(item.c) || 0) * per100,
    fats: (Number(item.g) || 0) * per100,
    portion_size: 100,
  };
}

export interface WeighItemChange {
  food: WeighFood;
  grams: number;
  /** Alimento do plano que o item passa a ser; null = fora do plano. */
  planIndex: number | null;
}

/** Item editado: macros recalculados para o novo alimento/gramas; o que a IA leu fica guardado. */
export function rebuildWeighedItem(item: WeighedItem, change: WeighItemChange): WeighedItem {
  const next = buildWeighedItem(change.food, change.grams, {
    edited: true,
    fotoUrl: item.foto_url ?? null,
    aiName: item.alimento_ia ?? null,
    readGrams: item.gramas_lidas ?? null,
    planIndex: change.planIndex,
  });
  const sameFood = normalizeFoodName(next.alimento) === normalizeFoodName(item.alimento);
  // Estimado pela foto continua estimado: editar as gramas não vira pesagem na balança.
  if (item.origem === 'estimado') {
    next.origem = 'estimado';
    if (item.faixa_gramas) next.faixa_gramas = item.faixa_gramas;
    // A estimativa ORIGINAL da IA fica no item: toda correção compara com ela.
    if (item.estimativa_id) next.estimativa_id = item.estimativa_id;
    if (item.gramas_estimadas != null) next.gramas_estimadas = item.gramas_estimadas;
    if (item.gramas_ajustadas != null) next.gramas_ajustadas = item.gramas_ajustadas;
    if (item.fator_calibracao != null) next.fator_calibracao = item.fator_calibracao;
    if (item.corrigido_por_admin) next.corrigido_por_admin = true;
    if (item.gramas_corrigidas || Math.abs((Number(change.grams) || 0) - (Number(item.gramas) || 0)) > 0.05) next.gramas_corrigidas = true;
  }
  // Escaneado continua escaneado só com o mesmo alimento; trocado ou informado pelo aluno vira 'manual'.
  if (item.origem === 'escaneado') next.origem = sameFood ? 'escaneado' : 'manual';
  if (item.origem === 'manual') next.origem = 'manual';
  // Mesmo alimento: a nota do produto e o selo "novo · criado pela IA" continuam na lista.
  if (sameFood) {
    if (item.nota != null) { next.nota = item.nota; next.nota_label = item.nota_label ?? null; }
    if (item.fonte_gramas) next.fonte_gramas = item.fonte_gramas;
    if (item.novo_ia) { next.novo_ia = true; next.tabela_referencia = item.tabela_referencia ?? null; }
  }
  // Alimento trocado pelo aluno: o que a IA viu fica só como registro, sem valer para casar/repetir.
  if (item.alimento_corrigido || (!sameFood && item.alimento_ia)) next.alimento_corrigido = true;
  // A troca "substituiu X" só continua valendo se o item segue o mesmo alimento fora do plano.
  const sameOutOfPlan = change.planIndex == null && sameFood;
  if (sameOutOfPlan) {
    if (item.substituiu) next.substituiu = item.substituiu;
    if (item.extra) next.extra = item.extra;
  }
  return next;
}

export function editWeighedItem(items: WeighedItem[], index: number, change: WeighItemChange): WeighedItem[] {
  return (items ?? []).map((it, i) => (i === index ? rebuildWeighedItem(it, change) : it));
}

/**
 * Troca inteligente no scanner: um item fora do plano pode virar uma porção
 * calculada ou uma combinação. Todos os novos itens ficam ligados ao mesmo
 * alimento do plano ("no lugar de") e as fotos continuam alinhadas por índice.
 */
export function replaceWeighedItemWithCombination(
  items: WeighedItem[],
  photos: string[],
  index: number,
  changes: WeighItemChange[],
  replaced: { indice_plano: number; alimento: string },
): { items: WeighedItem[]; photos: string[] } {
  const original = items[index];
  if (!original || changes.length === 0) return { items, photos };
  const replacements = changes.map((change, i) => {
    const built = i === 0
      ? rebuildWeighedItem(original, change)
      : { ...buildWeighedItem(change.food, change.grams, { edited: true, planIndex: null }), origem: 'manual' as const };
    return { ...built, substituiu: replaced, extra: false };
  });
  const nextItems = [...items];
  nextItems.splice(index, 1, ...replacements);
  const nextPhotos = [...photos];
  nextPhotos.splice(index, 1, photos[index] ?? '', ...changes.slice(1).map(() => ''));
  return { items: nextItems, photos: nextPhotos };
}

export interface WeighItemRemoval {
  items: WeighedItem[];
  photos: string[];
  choices: Record<number, UnweighedChoice>;
}

/**
 * Apaga o item (e a foto dele). O alimento do plano que deixa de estar pesado
 * entra como "Não comi" — o aluno tirou da refeição, então não volta a contar
 * o previsto; na revisão ele ainda pode trocar para "Comi sem pesar".
 */
export function removeWeighedItem(
  planned: PlannedMeal,
  items: WeighedItem[],
  photos: string[],
  index: number,
  choices: Record<number, UnweighedChoice> = {},
): WeighItemRemoval {
  const before = new Set(pendingPlanFoods(planned, items).map((p) => p.index));
  const nextItems = (items ?? []).filter((_, i) => i !== index);
  const nextPhotos = (photos ?? []).filter((_, i) => i !== index);
  const nextChoices = { ...choices };
  for (const p of pendingPlanFoods(planned, nextItems)) {
    if (!before.has(p.index)) nextChoices[p.index] = 'nao_comeu';
  }
  return { items: nextItems, photos: nextPhotos, choices: nextChoices };
}

/** Índices do plano já ocupados por OUTROS itens (para não casar dois alimentos diferentes no mesmo). */
export function takenPlanIndexes(items: WeighedItem[], exceptIndex: number): Set<number> {
  const out = new Set<number>();
  (items ?? []).forEach((it, i) => {
    if (i !== exceptIndex && typeof it.indice_plano === 'number') out.add(it.indice_plano);
  });
  return out;
}

export interface WeighEditStart {
  planned: PlannedMeal;
  items: WeighedItem[];
  photos: string[];
  choices: Record<number, UnweighedChoice>;
}

/**
 * "Editar pesagem" de uma refeição já salva: parte do registro do dia (o
 * previsto guardado nele, os itens e as escolhas dos não pesados). As fotos
 * não são guardadas, então a lista de fotos fica vazia para cada item.
 */
export function startFromWeighLog(log: WeighLogRecord, fallback: PlannedMeal = plannedFromMeal(null)): WeighEditStart {
  const snap = log.planned;
  const alimentos: PlannedFood[] = Array.isArray(snap?.alimentos) && snap!.alimentos!.length > 0 ? snap!.alimentos! : fallback.alimentos;
  const sum = alimentos.reduce((a, f) => ({
    kcal: a.kcal + (Number(f.kcal) || 0), p: a.p + (Number(f.p) || 0), c: a.c + (Number(f.c) || 0), g: a.g + (Number(f.g) || 0),
  }), { kcal: 0, p: 0, c: 0, g: 0 });
  const planned: PlannedMeal = {
    nome: String(snap?.nome ?? fallback.nome ?? ''),
    horario: (snap?.horario ?? fallback.horario ?? null) as string | null,
    alimentos,
    kcal: Math.round(sum.kcal), p: round1(sum.p), c: round1(sum.c), g: round1(sum.g),
  };
  const items = Array.isArray(log.items) ? log.items.map((it) => ({ ...it })) : [];
  const choices: Record<number, UnweighedChoice> = {};
  for (const u of log.unweighed ?? []) {
    if (typeof u?.indice_plano === 'number' && (u.escolha === 'nao_comeu' || u.escolha === 'comeu_sem_pesar')) choices[u.indice_plano] = u.escolha;
  }
  return { planned, items, photos: items.map(() => ''), choices };
}

/* ---------- Refeição já pesada: pesagem incremental ---------- */

/**
 * O que fazer ao tocar em pesar numa refeição do dia:
 * - ainda não pesada → pesagem nova;
 * - já pesada, pela refeição → perguntar (Adicionar alimento / Refazer do zero);
 * - já pesada, pelo ícone da balança num alimento → só atualizar/adicionar aquele item.
 */
export type WeighEntry = { kind: 'fresh' } | { kind: 'ask' } | { kind: 'add_food'; food: number };

export function weighEntry(alreadyWeighed: boolean, food?: number | null): WeighEntry {
  if (!alreadyWeighed) return { kind: 'fresh' };
  if (typeof food === 'number' && food >= 0) return { kind: 'add_food', food };
  return { kind: 'ask' };
}

/**
 * Entra um item pesado na lista, sem perder os outros: um alimento do plano
 * (indice_plano) substitui só o item daquele mesmo alimento; o resto é somado.
 * Um alimento que estava "Comi sem pesar"/"Não comi" passa a pesado porque
 * deixa de estar pendente (os não pesados vêm sempre dos pendentes).
 */
export function upsertWeighedItem(
  items: WeighedItem[],
  photos: string[],
  item: WeighedItem,
  photo: string,
): { items: WeighedItem[]; photos: string[] } {
  const idx = item.indice_plano;
  const keep = (items ?? [])
    .map((it, i) => ({ it, photo: photos?.[i] ?? '' }))
    .filter(({ it }) => typeof idx !== 'number' || it.indice_plano !== idx);
  return { items: [...keep.map((k) => k.it), item], photos: [...keep.map((k) => k.photo), photo] };
}

/**
 * "Concluir refeição": a pergunta sobre os não pesados só aparece quando falta
 * resposta. Numa pesagem incremental as respostas da pesagem salva continuam
 * valendo, então vai direto ao resumo (o "Voltar" ainda leva à pergunta).
 */
export function finishPhase(
  planned: PlannedMeal,
  items: WeighedItem[],
  choices: Record<number, UnweighedChoice | undefined>,
  incremental: boolean,
): 'review' | 'summary' {
  const pending = pendingPlanFoods(planned, items);
  if (pending.length === 0) return 'summary';
  if (!incremental) return 'review';
  return pending.every((p) => choices?.[p.index] != null) ? 'summary' : 'review';
}

/**
 * Prato composto separado em ingredientes (pizza, sanduíche…): o item vira um item por ingrediente,
 * cada um editável/apagável. Fica fora do plano; a troca "no lugar de" passa para o primeiro.
 */
export function splitWeighedItem(
  items: WeighedItem[],
  photos: string[],
  index: number,
  parts: { food: WeighFood; grams: number }[],
): { items: WeighedItem[]; photos: string[] } {
  const dish = items?.[index];
  if (!dish || parts.length === 0) return { items: items ?? [], photos: photos ?? [] };
  const built = parts.map((part, k) => {
    const it = buildWeighedItem(part.food, part.grams, { edited: true, fotoUrl: dish.foto_url ?? null, planIndex: null });
    it.origem = dish.origem === 'estimado' ? 'estimado' : 'manual';
    if (k === 0 && dish.substituiu) it.substituiu = dish.substituiu;
    if (dish.extra) it.extra = dish.extra;
    return it;
  });
  const photo = photos?.[index] ?? '';
  return {
    items: [...items.slice(0, index), ...built, ...items.slice(index + 1)],
    photos: [...(photos ?? []).slice(0, index), ...built.map(() => photo), ...(photos ?? []).slice(index + 1)],
  };
}

/** Alimento adicionado à mão no resumo/edição da pesagem. */
export function addManualWeighedItem(items: WeighedItem[], photos: string[], change: WeighItemChange) {
  const it = buildWeighedItem(change.food, change.grams, { edited: true, planIndex: change.planIndex });
  it.origem = 'manual';
  return { items: [...(items ?? []), it], photos: [...(photos ?? []), ''] };
}
