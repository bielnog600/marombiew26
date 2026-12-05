import { describe, expect, it } from 'vitest';
import type { StudentRecipe } from '@/lib/mealBank/studentRecipes';
import { buildFoodIndex } from '@/lib/nutritionEngine';
import { buildStudentMealContext } from '@/lib/mealBank';
import { adjustRecipeToTarget, isDairyComplement, recipeDetailBase, recipeDetailSides, recipeWithComplement } from '@/lib/mealBank/recipePortion';
import { recipeLockedMealIndexes } from '@/lib/mealBank/recipeChoiceLock';
import { rebalanceFutureMeals } from '@/lib/dailyDietRebalance';

const filters = { semOvo: false, semLactose: false, doce: false, salgado: false, pratico: false, countries: [] };
const foods = [
  { id: 'tort', name: 'Tortilha integral', calories: 263, protein: 9.6, carbs: 55.8, fats: 1.3 },
  { id: 'molho', name: 'Molho de tomate caseiro', calories: 40, protein: 1.5, carbs: 7, fats: 0.8 },
  { id: 'frango', name: 'Frango desfiado', calories: 148, protein: 29, carbs: 0, fats: 3.7 },
  { id: 'mussa', name: 'Mussarela', calories: 330, protein: 22.6, carbs: 3, fats: 25.2 },
  { id: 'tomate', name: 'Tomate', calories: 18, protein: 0.88, carbs: 3.92, fats: 0.2 },
  { id: 'iog', name: 'Iogurte tipo Grego Natural Light', calories: 58, protein: 5.8, carbs: 4.2, fats: 2 },
  { id: 'whey', name: 'Whey Protein Concentrado', calories: 400, protein: 75, carbs: 10, fats: 6 },
];
const idx = buildFoodIndex(foods);
const grams = [40, 40, 80, 25, 40];
const items = grams.map((g, i) => {
  const f = foods[i];
  return { foodId: f.id, name: f.name, qtyGrams: g, macros: { kcal: f.calories * g / 100, p: f.protein * g / 100, c: f.carbs * g / 100, g: f.fats * g / 100 } };
});
const yogurtSide = { foodId: 'iog', name: foods[5].name, qtyGrams: 115, macros: { kcal: 66.7, p: 6.67, c: 4.83, g: 2.3 } };
const pizza = {
  meal: { id: 'rc031', code: 'RC031', name: 'Pizza de Rap10', slot: 'jantar', origin: 'BR', tags: [], prep: 'Air fryer.', active: true, items: grams.map((g, ordem) => ({ foodId: foods[ordem].id, grams: g, ordem })) },
  fit: { ok: true, issues: [], sides: ['Iogurte tipo Grego Natural Light'], option: { source: 'bank', name: 'Pizza de Rap10 + iogurte', prep: 'Air fryer.', items: [...items, yogurtSide] } },
  traits: { ovo: false, lactose: true, doce: false, salgado: true, pratico: true, receita: true },
  ok: true, totals: { kcal: 0, p: 0, c: 0, g: 0 }, diff: { kcal: 0, p: 0, c: 0, g: 0 },
} as unknown as StudentRecipe;
const jantar = { kcal: 395, p: 44, c: 30, g: 13 };
const ctx = buildStudentMealContext({ alimentos: { alimentos: foods.map((f) => f.name) } });

describe('Ajustar para bater no jantar: nada de laticínio, aumenta a proteína da receita', () => {
  it('pizza no jantar não leva iogurte e sobe o frango da própria receita, batendo', () => {
    const base = recipeDetailBase(pizza, idx);
    const sides = recipeDetailSides(pizza, ['jantar']);
    expect(sides.some((s) => s.foodId === 'iog')).toBe(false);
    const adj = adjustRecipeToTarget(base, jantar, foods, idx, ctx, filters, sides, ['jantar']);
    const chosen = recipeWithComplement(base, adj.factor, jantar, adj.sides);
    expect(chosen.ok).toBe(true);
    const finalItems = chosen.fit.option.items;
    expect(finalItems.some((i) => i.foodId === 'iog' || i.foodId === 'whey')).toBe(false);
    expect(finalItems.filter((i) => isDairyComplement(i.name)).map((i) => i.foodId)).toEqual(['mussa']);
    expect(finalItems.find((i) => i.foodId === 'frango')!.qtyGrams).toBeGreaterThan(80 * adj.factor);
    finalItems.forEach((i) => expect(Number.isInteger(i.qtyGrams)).toBe(true));
  });
});

describe('Substituir por receita: a refeição fica exatamente como confirmada', () => {
  const food = (name: string, qty: string, kcal: number, p: number, c: number, g: number) => ({ food: name, qty, kcal: String(kcal), p: String(p), c: String(c), g: String(g) });
  const confirmed = [food('Tortilha integral', '40 g', 105, 3.8, 22.3, 0.5), food('Frango desfiado', '120 g', 178, 34.8, 0, 4.4), food('Mussarela', '25 g', 83, 5.7, 0.8, 6.3)];
  // Persisted choices (also what a reload reads back from the backend).
  const choices = JSON.parse(JSON.stringify({ '3-2': { n: 2, data: '2026-12-03', itens: [{}] }, '3-1': { n: 1 }, '2-2': { n: 2, data: '2026-12-02', itens: [{}] } }));
  it('só a receita do dia selecionado fica travada', () => {
    expect(recipeLockedMealIndexes(choices, 3, '2026-12-03', 4)).toEqual([2]);
    expect(recipeLockedMealIndexes(choices, 3, '2026-12-04', 4)).toEqual([]);
  });
  it('edições em outra refeição não reescalam a receita confirmada', () => {
    const meals: any[] = [
      { name: 'Café', foods: [food('Ovos', '200 g', 600, 50, 10, 40)] }, // aluna comeu a mais
      { name: 'Almoço', foods: [food('Arroz', '150 g', 300, 6, 65, 1)] },
      { name: 'Jantar', foods: confirmed },
      { name: 'Ceia', foods: [food('Frango', '100 g', 150, 29, 0, 4)] },
    ];
    const locked = recipeLockedMealIndexes(choices, 3, '2026-12-03', meals.length);
    const out = rebalanceFutureMeals({ meals, completedIndexes: locked, currentIndex: 0, dailyTarget: { kcal: 1200, p: 100, c: 100, g: 40 } });
    expect(out.meals[2].foods.map((f: any) => [f.food, f.qty])).toEqual(confirmed.map((f) => [f.food, f.qty]));
  });
});

describe('Extra do próprio ingrediente nunca entra duas vezes', () => {
  const saved = items.map((i) => (i.foodId === 'frango' ? { ...i, qtyGrams: 120, macros: { kcal: 177.6, p: 34.8, c: 0, g: 4.44 } } : i));
  it('reabrir com frango 80 → 120 dá um único extra de 40, e o ajuste não duplica o frango', async () => {
    const { recipeEditState } = await import('@/lib/mealBank/recipePortion');
    const base = recipeDetailBase(pizza, idx);
    const st = recipeEditState(base, saved);
    expect(st.factor).toBe(1);
    const extras = st.sides.filter((s) => s.foodId === 'frango');
    expect(extras.map((s) => s.qtyGrams)).toEqual([40]);
    const reopened = recipeWithComplement(base, st.factor, jantar, st.sides);
    expect(reopened.fit.option.items.find((i) => i.foodId === 'frango')!.qtyGrams).toBe(120);

    const run = (sides: typeof st.sides) => adjustRecipeToTarget(base, jantar, foods, idx, ctx, filters, sides, ['jantar']);
    const a1 = run(st.sides);
    const ids = a1.sides.map((s) => s.foodId);
    expect(new Set(ids).size).toBe(ids.length);
    const c1 = recipeWithComplement(base, a1.factor, jantar, a1.sides);
    const frango = c1.fit.option.items.find((i) => i.foodId === 'frango')!.qtyGrams;
    const extra = a1.sides.find((s) => s.foodId === 'frango')?.qtyGrams ?? 0;
    expect(frango).toBe(Math.max(1, Math.round(80 * a1.factor)) + extra);
    expect(frango).toBeLessThan(160);
    const a2 = run(a1.sides);
    expect(a2.factor).toBe(a1.factor);
    expect(a2.sides.map((s) => [s.foodId, s.qtyGrams])).toEqual(a1.sides.map((s) => [s.foodId, s.qtyGrams]));
  });
});
