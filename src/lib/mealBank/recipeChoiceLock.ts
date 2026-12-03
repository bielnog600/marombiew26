/**
 * Meals the student swapped for a recipe on this exact date stay exactly as confirmed:
 * the rebalance treats them like weighed meals, so earlier edits of the day never rescale them.
 */
export interface DatedChoiceLike { n: number; data?: string | null; itens?: unknown[] | null }

export const RECIPE_CHOICE_N = 2;

export const recipeLockedMealIndexes = (
  choices: Record<string, DatedChoiceLike | undefined>, groupIndex: number, date: string, mealCount: number,
): number[] => {
  const out: number[] = [];
  for (let mi = 0; mi < mealCount; mi++) {
    const c = choices[`${groupIndex}-${mi}`];
    if (c && c.n === RECIPE_CHOICE_N && Array.isArray(c.itens) && c.itens.length > 0 && c.data === date) out.push(mi);
  }
  return out;
};
