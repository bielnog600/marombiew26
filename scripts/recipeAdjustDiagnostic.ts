/**
 * Diagnóstico só leitura: para cada refeição, roda a lista de Receitas e o "Ajustar para bater"
 * com dados reais exportados (bank.json, foods.json, ctx.json em DIR) e conta quantas batem.
 * Uso: bun scripts/recipeAdjustDiagnostic.ts /tmp/bianca
 */
import { readFileSync } from 'node:fs';
import { buildFoodIndex, foodRecordFromRow } from '@/lib/nutritionEngine';
import { buildStudentMealContext, countryFromPhone, mealSlotsFor, type BankMeal } from '@/lib/mealBank';
import { defaultRecipeFilters, studentRecipesFor } from '@/lib/mealBank/studentRecipes';
import { isDairyComplement, adjustRecipeToTarget, recipeDetailBase, recipeDetailSides, recipeOutsideBands, recipeWithComplement } from '@/lib/mealBank/recipePortion';

const dir = process.argv[2] ?? '/tmp/bianca';
const read = (f: string) => JSON.parse(readFileSync(`${dir}/${f}`, 'utf8'));
const bank: BankMeal[] = read('bank.json').map((row: any) => ({
  id: row.id, code: row.code, slot: row.slot, name: row.name, origin: row.origin, tags: row.tags ?? [], prep: row.prep ?? null,
  active: row.active !== false,
  items: (row.meal_bank_items ?? []).map((i: any) => ({ foodId: String(i.food_id), grams: Number(i.grams) || 0, ordem: Number(i.ordem) || 0 }))
    .sort((a: any, b: any) => a.ordem - b.ordem),
}));
const foods = read('foods.json').map((row: any) => foodRecordFromRow(row));
const raw = read('ctx.json');
const q = raw.questionario ?? {};
const index = buildFoodIndex(foods);
const ctx = buildStudentMealContext({ phone: raw.telefone, restricoes: [raw.restricoes, q.restricoes_alimentares], preferencias: [q.preferencias_alimentares], alimentos: q.alimentos_por_refeicao });
const filters = defaultRecipeFilters(countryFromPhone(raw.telefone));
const meals = [
  ['Café da Manhã', 472, 33, 47, 18], ['Pós-treino', 189, 17, 30, 0.5], ['Almoço', 437, 52, 36, 10],
  ['Lanche', 250, 16, 21.5, 12], ['Jantar', 395, 44, 30, 13],
] as const;
let dairyAll = 0, dairyMain = 0, boostAll = 0;
let okAll = 0, totalAll = 0, nearAll = 0, quarter = 0, withExtra = 0;
const samples: string[] = [];
for (const [name, kcal, p, c, g] of meals) {
  const target = { kcal, p, c, g };
  const slots = mealSlotsFor(name);
  const list = studentRecipesFor({ bank, index, ctx, slots, target, filters, excludeCodes: [] });
  const reasons = new Map<string, number>();
  let ok = 0, near = 0;
  for (const rec of list) {
    const base = recipeDetailBase(rec, index);
    const adj = adjustRecipeToTarget(base, target, foods, index, ctx, filters, recipeDetailSides(rec, slots), slots);
    const chosen = recipeWithComplement(base, adj.factor, target, adj.sides);
    const out = recipeOutsideBands(chosen.totals, target);
    if (adj.factor % 0.5) quarter++;
    if (adj.side) withExtra++;
    const own = new Set(base.fit.option.items.map((i) => i.foodId));
    if (adj.sides.some((i) => own.has(i.foodId))) boostAll++;
    const finalItems = chosen.fit.option.items;
    if (finalItems.some((i, k) => (k >= base.fit.option.items.length || !own.has(i.foodId)) && isDairyComplement(i.name))) { dairyAll++; if (name === 'Almoço' || name === 'Jantar') dairyMain++; }
    if (samples.length < 6 && name === 'Pós-treino') samples.push(`${rec.meal.name}: ${adj.factor} porção + ${adj.sides.map((s) => `${s.name} ${s.qtyGrams} g`).join(', ')} → ${Math.round(chosen.totals.kcal)}/${Math.round(chosen.totals.p)}/${Math.round(chosen.totals.c)}/${Math.round(chosen.totals.g)}`);
    if (!out.length) ok++;
    else {
      if (adj.closest) near++;
      const key = out.map((k) => `${k}${chosen.totals[k] < target[k] ? '↓' : '↑'}`).join('+');
      reasons.set(key, (reasons.get(key) ?? 0) + 1);
    }
  }
  okAll += ok; totalAll += list.length; nearAll += near;
  console.log(`${name} (${kcal}/${p}/${c}/${g}): ${ok}/${list.length} batem · lista inicial ${list.filter((x) => x.ok).length} · falhas:`, Object.fromEntries([...reasons].sort((a, b) => b[1] - a[1]).slice(0, 6)));
}
console.log(samples.join('\n'));
console.log(`laticínio como complemento/acompanhamento: ${dairyAll} (almoço/jantar ${dairyMain}) · ingrediente da receita aumentado: ${boostAll}`);
console.log(`passo 0,25: ${quarter} · com complemento: ${withExtra}`);
console.log(`TOTAL: ${okAll}/${totalAll} batem (${totalAll ? Math.round((okAll / totalAll) * 100) : 0}%) · ${nearAll} com "Usar mesmo assim"`);
