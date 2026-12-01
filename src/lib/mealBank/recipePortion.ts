import type { EngineMacros } from '@/lib/nutritionEngine';
import { normText, sumOptionItems } from './index';
import type { StudentRecipe } from './studentRecipes';

const BANDS = { kcal: 0.10, p: 0.25, c: 0.30, g: 0.40 } as const;
export const recipeOutsideBands = (totals: EngineMacros, target: EngineMacros): Array<keyof EngineMacros> =>
  (Object.keys(BANDS) as Array<keyof EngineMacros>).filter((key) =>
    !Number.isFinite(totals[key]) || Math.abs(totals[key] - target[key]) > Math.abs(target[key]) * BANDS[key] + 1e-8);

export const recipePortionLabel = (recipe: StudentRecipe): 'fatias' | 'porções' =>
  /\b(bolo|bolos|fatia|fatias)\b/.test(normText([
    recipe.meal.name, recipe.fit.option.name, ...recipe.fit.option.items.map((item) => item.name),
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