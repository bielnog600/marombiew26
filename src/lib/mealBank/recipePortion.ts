import { computeItemMacros, type EngineMacros, type FoodIndex, type FoodRecord } from '@/lib/nutritionEngine';
import { fichaMatchScore, foodViolates, normText, portionRuleFor, sumOptionItems, type MealOptionItem, type StudentMealContext } from './index';
import { foodHasEgg, foodHasLactose, type RecipeFilters, type StudentRecipe } from './studentRecipes';

const BANDS = { kcal: 0.10, p: 0.25, c: 0.30, g: 0.40 } as const;
export const recipeOutsideBands = (totals: EngineMacros, target: EngineMacros): Array<keyof EngineMacros> =>
  (Object.keys(BANDS) as Array<keyof EngineMacros>).filter((key) =>
    !Number.isFinite(totals[key]) || Math.abs(totals[key] - target[key]) > Math.abs(target[key]) * BANDS[key] + 1e-8);

export const recipePortionLabel = (recipe: StudentRecipe): 'fatias' | 'porções' =>
  /\b(bolo|bolos|fatia|fatias)\b/.test(normText([
    recipe.meal.name, recipe.meal.prep, recipe.fit.option.name, ...recipe.fit.option.items.map((item) => item.name),
  ].join(' '))) ? 'fatias' : 'porções';

export const recipeTotalGrams = (recipe: StudentRecipe): number =>
  recipe.fit.option.items.reduce((sum, item) => sum + item.qtyGrams, 0);

/** Detail-only proportional adjustment; initial bank fitting and ordering stay unchanged. */
export const scaleRecipePortion = (recipe: StudentRecipe, factor: number, target: EngineMacros): StudentRecipe => {
  const scale = Number.isFinite(factor) && factor > 0 ? factor : 0;
  const items = recipe.fit.option.items.map((item) => ({
    ...item,
    qtyGrams: item.qtyGrams * scale,
    macros: { kcal: item.macros.kcal * scale, p: item.macros.p * scale, c: item.macros.c * scale, g: item.macros.g * scale },
  }));
  const totals = sumOptionItems(items);
  const issues = recipeOutsideBands(totals, target);
  const ok = scale > 0 && items.length > 0 && issues.length === 0;
  return {
    ...recipe, totals, ok,
    diff: { kcal: totals.kcal - target.kcal, p: totals.p - target.p, c: totals.c - target.c, g: totals.g - target.g },
    fit: { ...recipe.fit, option: { ...recipe.fit.option, items }, ok, issues },
  };
};

export const recipeKcalFactor = (recipe: StudentRecipe, target: EngineMacros): number | null =>
  recipe.totals.kcal > 0 && target.kcal > 0 ? target.kcal / recipe.totals.kcal : null;

/** Rebuild a single registered serving, never the independently fitted list option. */
export const recipeDetailBase = (recipe: StudentRecipe, index: FoodIndex): StudentRecipe => {
  if (!(recipe.traits.receita || /rende|gramas.*1 (fatia|porcao)/.test(normText(recipe.meal.prep)))) return recipe;
  const items = recipe.meal.items.map((item) => {
    const food = index.byId.get(item.foodId);
    return {
      foodId: item.foodId, name: food?.name ?? item.foodId, qtyGrams: item.grams,
      macros: computeItemMacros({ foodId: item.foodId, name: food?.name ?? item.foodId, qtyGrams: item.grams }, index, 'draft', 'strict_id').macros,
    };
  });
  const base = { ...recipe, totals: sumOptionItems(items), fit: { ...recipe.fit, option: { ...recipe.fit.option, items, prep: recipe.meal.prep ?? recipe.fit.option.prep } } };
  return base;
};

export const initialRecipeQuantity = (base: StudentRecipe, target: EngineMacros): number =>
  Math.max(0.5, Math.round((recipeKcalFactor(base, target) ?? 1) * 2) / 2);

export const recipeWithComplement = (base: StudentRecipe, factor: number, target: EngineMacros, side: MealOptionItem | null): StudentRecipe => {
  const scaled = scaleRecipePortion(base, factor, target);
  if (!side) return scaled;
  const items = [...scaled.fit.option.items, side];
  const totals = sumOptionItems(items);
  const issues = recipeOutsideBands(totals, target);
  const ok = factor > 0 && issues.length === 0;
  return { ...scaled, totals, ok, diff: { kcal: totals.kcal - target.kcal, p: totals.p - target.p, c: totals.c - target.c, g: totals.g - target.g }, fit: { ...scaled.fit, ok, issues, sides: [side.name], option: { ...scaled.fit.option, items } } };
};

/** For each practical protein portion, intersect all four bands to solve recipe scale. */
export const adjustRecipeToTarget = (base: StudentRecipe, target: EngineMacros, foods: FoodRecord[], index: FoodIndex, ctx: StudentMealContext, filters: RecipeFilters): { factor: number; side: MealOptionItem | null; explanation: string | null } => {
  const kcalFactor = recipeKcalFactor(base, target) ?? 0;
  const solve = (side: MealOptionItem | null): number | null => {
    let low = 0.01, high = Infinity;
    for (const key of Object.keys(BANDS) as Array<keyof EngineMacros>) {
      const min = target[key] * (1 - BANDS[key]) - (side?.macros[key] ?? 0);
      const max = target[key] * (1 + BANDS[key]) - (side?.macros[key] ?? 0);
      if (base.totals[key] <= 0) { if (min > 1e-8 || max < -1e-8) return null; }
      else { low = Math.max(low, min / base.totals[key]); high = Math.min(high, max / base.totals[key]); }
    }
    if (low > high + 1e-8) return null;
    return Math.max(low, Math.min(high, (target.kcal - (side?.macros.kcal ?? 0)) / base.totals.kcal));
  };
  const alone = solve(null);
  if (alone !== null) return { factor: alone, side: null, explanation: null };
  const priority = (food: FoodRecord): number => {
    const n = normText(food.name);
    if (/whey|proteina.*po|proteina vegana|caseina|albumina/.test(n)) return 0;
    if (/skyr|iogurte.*prote|prote.*iogurte/.test(n)) return 1;
    if (/claras?/.test(n)) return 2;
    return 99;
  };
  const candidates = foods.filter((food) => {
    if (priority(food) === 99 || fichaMatchScore([food.name], ctx.ficha) === 0) return false;
    // Explicit lactose-free products may pass lactose, but not any other restriction.
    const flags = new Set(ctx.restrictions);
    if (/sem lactose|zero lactose/.test(normText(food.name))) flags.delete('lactose');
    if (foodViolates(food.name, flags, ctx.dislikes)) return false;
    if (filters.semOvo && foodHasEgg(food.name)) return false;
    if (filters.semLactose && (foodHasLactose(food.name) || (/whey|caseina/.test(normText(food.name)) && !/sem lactose|zero lactose/.test(normText(food.name))))) return false;
    return true;
  }).sort((a, b) => priority(a) - priority(b) || a.name.localeCompare(b.name, 'pt'));
  for (const food of candidates) {
    const rule = portionRuleFor(food.name);
    const amounts = rule.allowed ?? Array.from({ length: Math.floor((rule.max - rule.min) / rule.step) + 1 }, (_, i) => rule.min + i * rule.step);
    let best: { factor: number; side: MealOptionItem; score: number } | null = null;
    for (const grams of amounts) {
      const side: MealOptionItem = { foodId: food.id, name: food.name, qtyGrams: grams, macros: computeItemMacros({ foodId: food.id, name: food.name, qtyGrams: grams }, index, 'draft', 'strict_id').macros };
      const factor = solve(side);
      if (factor === null || !recipeWithComplement(base, factor, target, side).ok) continue;
      const totals = recipeWithComplement(base, factor, target, side).totals;
      const score = (Object.keys(BANDS) as Array<keyof EngineMacros>).reduce((s, k) => s + Math.abs(totals[k] - target[k]) / Math.max(1, target[k]), 0);
      if (!best || score < best.score) best = { factor, side, score };
    }
    if (best) return { factor: best.factor, side: best.side, explanation: null };
  }
  const scaled = scaleRecipePortion(base, kcalFactor, target);
  const labels = { kcal: 'calorias', p: 'proteína', c: 'carboidratos', g: 'gordura' };
  const gaps = recipeOutsideBands(scaled.totals, target).map((key) => {
    const missing = scaled.totals[key] < target[key];
    const boundary = target[key] * (1 + (missing ? -BANDS[key] : BANDS[key]));
    return `${missing ? 'faltam' : 'sobram'} ${Math.ceil(Math.abs(boundary - scaled.totals[key]))} ${key === 'kcal' ? 'kcal' : 'g'} de ${labels[key]}`;
  });
  return { factor: kcalFactor, side: null, explanation: `Não foi possível bater todas as faixas: ${gaps.join(' · ')}. ${candidates.length ? 'Os acompanhamentos permitidos não fecham a combinação.' : 'Não há acompanhamento proteico compatível nos alimentos da tua ficha e nos filtros atuais.'}` };
};