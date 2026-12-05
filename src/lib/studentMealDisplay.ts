import type { ParsedFood, ParsedMeal } from './dietResultParser';
import { mealMacros, parseNumeric, type Macros } from './dailyDietRebalance';
import { KCAL_TOLERANCE } from './studentMealGuard';

export const mealSummaryFoods = (meal: ParsedMeal): string[] => (meal.foods ?? []).slice(0, 3).map(f => f.food);

/** All student summaries read the exact food rows shown by the meal card. */
export const displayedMealMacros = (meal: ParsedMeal): Macros => {
  const totals = mealMacros(meal);
  return { kcal: Math.round(totals.kcal), p: Math.round(totals.p * 10) / 10,
    c: Math.round(totals.c * 10) / 10, g: Math.round(totals.g * 10) / 10 };
};

export const displayedDayMacros = (meals: ParsedMeal[]): Macros => meals.reduce((sum, meal) => {
  const m = displayedMealMacros(meal);
  return { kcal: sum.kcal + m.kcal, p: sum.p + m.p, c: sum.c + m.c, g: sum.g + m.g };
}, { kcal: 0, p: 0, c: 0, g: 0 });

export const displayedDayDifference = (meals: ParsedMeal[], targetKcal: number): number | null => {
  const difference = displayedDayMacros(meals).kcal - targetKcal;
  return Math.abs(difference) > KCAL_TOLERANCE ? difference : null;
};

export const recipeCurrentMacros = (meal: ParsedMeal, target: Macros, edited: boolean): Macros | null => {
  const current = displayedMealMacros(meal);
  return edited && Math.abs(current.kcal - target.kcal) > 1 ? current : null;
};

export const displayedGrams = (qty: string): string => String(qty ?? '').replace(
  /([\d.,]+)\s*(g|gr|gramas?)\b/gi,
  (_, n: string, unit: string) => `${Math.round(parseNumeric(n))} ${unit}`,
);

/** Normalize only new student writes, leaving existing rows and non-gram units untouched. */
export const integerFoodGrams = (food: ParsedFood): ParsedFood => {
  if (!/^\s*[\d.,]+\s*(g|gr|gramas?)\b/i.test(food.qty ?? '')) return food;
  const grams = parseNumeric(food.qty);
  const rounded = Math.round(grams);
  if (grams <= 0 || rounded === grams) return food;
  const ratio = rounded / grams;
  return { ...food, qty: displayedGrams(food.qty),
    kcal: String(parseNumeric(food.kcal) * ratio), p: String(parseNumeric(food.p) * ratio),
    c: String(parseNumeric(food.c) * ratio), g: String(parseNumeric(food.g) * ratio) };
};
const normFoodName = (n: unknown) => String(n ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

/** "Como preparar" só vale quando os alimentos atuais são os da opção/receita (gramas podem mudar). */
export function prepMatchesFoods(optionFoods: Array<{ name?: unknown }> | null | undefined, currentFoods: Array<{ name?: unknown }> | null | undefined): boolean {
  const opt = new Set((optionFoods ?? []).map((f) => normFoodName(f?.name)).filter(Boolean));
  const cur = (currentFoods ?? []).map((f) => normFoodName(f?.name)).filter(Boolean);
  if (!opt.size || !cur.length) return true;
  return cur.every((n) => opt.has(n));
}
