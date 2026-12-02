import { computeItemMacros, type EngineMacros, type FoodIndex, type FoodRecord } from '@/lib/nutritionEngine';
import { fichaMatchScore, foodViolates, normText, portionRuleFor, sumOptionItems, type MealOptionItem, type MealSlot, type StudentMealContext } from './index';
import { foodHasEgg, foodHasLactose, type RecipeFilters, type StudentRecipe } from './studentRecipes';

const BANDS = { kcal: 0.10, p: 0.25, c: 0.30, g: 0.40 } as const;
const KEYS = Object.keys(BANDS) as Array<keyof EngineMacros>;
export const recipeOutsideBands = (totals: EngineMacros, target: EngineMacros): Array<keyof EngineMacros> =>
  KEYS.filter((key) =>
    !Number.isFinite(totals[key]) || Math.abs(totals[key] - target[key]) > Math.abs(target[key]) * BANDS[key] + 1e-8);

export const recipePortionLabel = (recipe: StudentRecipe): 'fatias' | 'porções' =>
  /\b(bolo|bolos|fatia|fatias)\b/.test(normText([
    recipe.meal.name, recipe.meal.prep, recipe.fit.option.name, ...recipe.fit.option.items.map((item) => item.name),
  ].join(' '))) ? 'fatias' : 'porções';

export const recipeTotalGrams = (recipe: StudentRecipe): number =>
  recipe.fit.option.items.reduce((sum, item) => sum + item.qtyGrams, 0);

/** Same food at whole grams; macros stay proportional to the reference item. */
export const resizeRecipeItem = (item: MealOptionItem, grams: number, minOne = false): MealOptionItem => {
  const raw = Number.isFinite(grams) && grams > 0 ? Math.round(grams) : 0;
  const g = minOne && grams > 0 && item.qtyGrams > 0 ? Math.max(1, raw) : raw;
  const k = item.qtyGrams > 0 ? g / item.qtyGrams : 0;
  return { ...item, qtyGrams: g, macros: { kcal: item.macros.kcal * k, p: item.macros.p * k, c: item.macros.c * k, g: item.macros.g * k } };
};

/** Saved name follows the sides actually kept, like fitBankMeal's "Receita + arroz e azeite". */
const optionName = (recipe: StudentRecipe, sides: string[]) => {
  const own = recipe.meal?.name ?? recipe.fit.option.name;
  return sides.length ? `${own} + ${sides.map((s) => s.toLowerCase()).join(' e ')}` : own;
};

const finish = (recipe: StudentRecipe, items: MealOptionItem[], target: EngineMacros, valid: boolean, sides: string[]): StudentRecipe => {
  const totals = sumOptionItems(items);
  const issues = recipeOutsideBands(totals, target);
  const ok = valid && items.length > 0 && issues.length === 0;
  return {
    ...recipe, totals, ok,
    diff: { kcal: totals.kcal - target.kcal, p: totals.p - target.p, c: totals.c - target.c, g: totals.g - target.g },
    fit: { ...recipe.fit, ok, issues, sides, option: { ...recipe.fit.option, items, name: optionName(recipe, sides) } },
  };
};

/** Detail-only block scaling: every recipe ingredient uses one factor, rounded to whole grams. */
export const scaleRecipePortion = (recipe: StudentRecipe, factor: number, target: EngineMacros): StudentRecipe => {
  const scale = Number.isFinite(factor) && factor > 0 ? factor : 0;
  const items = recipe.fit.option.items.map((item) => resizeRecipeItem(item, item.qtyGrams * scale, true));
  return finish(recipe, items, target, scale > 0, []);
};

export const recipeKcalFactor = (recipe: StudentRecipe, target: EngineMacros): number | null =>
  recipe.totals.kcal > 0 && target.kcal > 0 ? target.kcal / recipe.totals.kcal : null;

const isRegisteredRecipe = (recipe: StudentRecipe) =>
  recipe.traits.receita || /rende|gramas.*1 (fatia|porcao)/.test(normText(recipe.meal.prep));

/** One registered serving (recipe only), never the fitted list option nor its sides. */
export const recipeDetailBase = (recipe: StudentRecipe, index: FoodIndex): StudentRecipe => {
  const own = new Set(recipe.meal.items.map((item) => item.foodId));
  const items = isRegisteredRecipe(recipe)
    ? recipe.meal.items.map((item) => {
      const food = index.byId.get(item.foodId);
      return {
        foodId: item.foodId, name: food?.name ?? item.foodId, qtyGrams: item.grams,
        macros: computeItemMacros({ foodId: item.foodId, name: food?.name ?? item.foodId, qtyGrams: item.grams }, index, 'draft', 'strict_id').macros,
      };
    })
    : recipe.fit.option.items.filter((item) => !item.foodId || own.has(item.foodId));
  return { ...recipe, totals: sumOptionItems(items), fit: { ...recipe.fit, sides: [], option: { ...recipe.fit.option, items, prep: recipe.meal.prep ?? recipe.fit.option.prep } } };
};

/** Sides fitBankMeal added to the list option, each kept with its own whole grams. */
export const recipeDetailSides = (recipe: StudentRecipe): MealOptionItem[] => {
  const own = new Set(recipe.meal.items.map((item) => item.foodId));
  return recipe.fit.option.items
    .filter((item) => item.foodId && !own.has(item.foodId) && item.qtyGrams > 0)
    .map((item) => resizeRecipeItem(item, item.qtyGrams));
};

export const initialRecipeQuantity = (base: StudentRecipe, target: EngineMacros, sides: MealOptionItem[] = []): number => {
  const kcal = target.kcal - sides.reduce((s, item) => s + item.macros.kcal, 0);
  const factor = base.totals.kcal > 0 && kcal > 0 ? kcal / base.totals.kcal : 1;
  return Math.max(0.5, Math.round(factor * 2) / 2);
};

export const recipeWithComplement = (base: StudentRecipe, factor: number, target: EngineMacros, extra: MealOptionItem | MealOptionItem[] | null): StudentRecipe => {
  const scaled = scaleRecipePortion(base, factor, target);
  const sides = (Array.isArray(extra) ? extra : extra ? [extra] : []).filter((item) => item.qtyGrams > 0);
  if (!sides.length) return scaled;
  return finish(scaled, [...scaled.fit.option.items, ...sides], target, Number.isFinite(factor) && factor > 0, sides.map((item) => item.name));
};

export interface RecipeAdjustment {
  /** Recipe portions/slices, always in 0.5 steps. */
  factor: number;
  /** Sides kept (with adjusted grams) plus any complement, all whole grams. */
  sides: MealOptionItem[];
  /** The complement added from the student's foods, if any. */
  side: MealOptionItem | null;
  explanation: string | null;
}

const LABELS = { kcal: 'calorias', p: 'proteína', c: 'carboidratos', g: 'gordura' };

/**
 * Solves recipe portions (0.5 steps) and side grams together inside the four bands; when a macro
 * is still short, adds one complement from the student's ficha for that macro.
 */
export const adjustRecipeToTarget = (
  base: StudentRecipe, target: EngineMacros, foods: FoodRecord[], index: FoodIndex, ctx: StudentMealContext,
  filters: RecipeFilters, sides: MealOptionItem[] = [], slots: MealSlot[] = [],
): RecipeAdjustment => {
  const center = initialRecipeQuantity(base, target, sides);
  const maxPortions = base.totals.kcal > 0 ? Math.min(12, Math.max(1, Math.ceil((target.kcal * 1.1 / base.totals.kcal) * 2) / 2)) : 1;
  const portions: Array<{ p: number; m: EngineMacros }> = [];
  for (let p = 0.5; p <= maxPortions + 1e-9; p += 0.5) portions.push({ p, m: scaleRecipePortion(base, p, target).totals });
  const amountsFor = (name: string): number[] => {
    const rule = portionRuleFor(name);
    return (rule.allowed ?? Array.from({ length: Math.floor((rule.max - rule.min) / rule.step) + 1 }, (_, i) => rule.min + i * rule.step)).map(Math.round);
  };
  type Best = { p: number; grams: number[]; totals: EngineMacros; score: number; ok: boolean };
  const search = (list: MealOptionItem[], optional: boolean[]): Best | null => {
    const options = list.map((item, i) => {
      const amounts = amountsFor(item.name);
      if (item.qtyGrams > 0 && !amounts.includes(item.qtyGrams)) amounts.push(item.qtyGrams);
      return optional[i] ? [0, ...amounts] : amounts;
    });
    const per = list.map((item) => KEYS.map((k) => (item.qtyGrams > 0 ? item.macros[k] / item.qtyGrams : 0)));
    let best: Best | null = null;
    const grams = new Array(list.length).fill(0);
    const visit = (i: number, acc: number[]) => {
      if (i === list.length) {
        for (const { p, m } of portions) {
          const totals = { kcal: m.kcal + acc[0], p: m.p + acc[1], c: m.c + acc[2], g: m.g + acc[3] };
          const ok = recipeOutsideBands(totals, target).length === 0;
          const score = 0.3 * KEYS.reduce((s, k) => s + Math.abs(totals[k] - target[k]) / Math.max(1, target[k]), 0)
            + (p % 1 ? 0.15 : 0) + 0.02 * Math.abs(p - center) + 0.1 * Math.abs(p - 1) + grams.filter((g) => g === 0).length * 0.05;
          if (!best || (ok && !best.ok) || (ok === best.ok && score < best.score)) best = { p, grams: [...grams], totals, score, ok };
        }
        return;
      }
      for (const g of options[i]) { grams[i] = g; visit(i + 1, acc.map((v, k) => v + per[i][k] * g)); }
    };
    visit(0, [0, 0, 0, 0]);
    return best;
  };
  const build = (best: Best, list: MealOptionItem[]) => list.map((item, i) => resizeRecipeItem(item, best.grams[i])).filter((item) => item.qtyGrams > 0);

  const alone = search(sides, sides.map(() => true));
  if (alone?.ok) return { factor: alone.p, sides: build(alone, sides), side: null, explanation: null };

  const mainMeal = slots.some((s) => s === 'almoco' || s === 'jantar');
  const present = new Set(sides.map((item) => item.foodId).concat(base.fit.option.items.map((item) => item.foodId)));
  const kindOf = (food: FoodRecord): Array<keyof EngineMacros> => {
    const n = normText(food.name);
    const kind = portionRuleFor(food.name).kind;
    const out: Array<keyof EngineMacros> = [];
    if (/whey|proteina.*po|proteina vegana|caseina|albumina|skyr|iogurte.*prote|prote.*iogurte|^claras?/.test(n)) out.push('p');
    if (mainMeal ? /^(arroz|batata)/.test(n) : kind === 'fruit' || kind === 'bread') out.push('c');
    if (/^azeite|^abacate|pasta de amendoim/.test(n)) out.push('g');
    return out;
  };
  const priority = (food: FoodRecord): number => {
    const n = normText(food.name);
    if (/whey|proteina.*po|proteina vegana|caseina|albumina/.test(n)) return 0;
    if (/skyr|iogurte.*prote|prote.*iogurte/.test(n)) return 1;
    if (/claras?/.test(n)) return 2;
    return 3;
  };
  const allowed = foods.filter((food) => {
    if (present.has(food.id) || !kindOf(food).length || fichaMatchScore([food.name], ctx.ficha) === 0) return false;
    // Explicit lactose-free products may pass lactose, but not any other restriction.
    const flags = new Set(ctx.restrictions);
    if (/sem lactose|zero lactose/.test(normText(food.name))) flags.delete('lactose');
    if (foodViolates(food.name, flags, ctx.dislikes)) return false;
    if (filters.semOvo && foodHasEgg(food.name)) return false;
    if (filters.semLactose && (foodHasLactose(food.name) || (/whey|caseina/.test(normText(food.name)) && !/sem lactose|zero lactose/.test(normText(food.name))))) return false;
    return true;
  }).sort((a, b) => priority(a) - priority(b) || a.name.localeCompare(b.name, 'pt'));

  // Which macro is short once kcal match: exact recipe scale with the current sides.
  const sideTotals = sumOptionItems(sides);
  const exact = base.totals.kcal > 0 ? Math.max(0, target.kcal - sideTotals.kcal) / base.totals.kcal : 0;
  const ref = { totals: KEYS.reduce((o, k) => ({ ...o, [k]: base.totals[k] * exact + sideTotals[k] }), {} as EngineMacros) };
  const missing = KEYS.filter((k) => k !== 'kcal' && ref.totals[k] < target[k] * (1 - BANDS[k]))
    .sort((a, b) => (ref.totals[a] / Math.max(1, target[a])) - (ref.totals[b] / Math.max(1, target[b])));
  const ref100 = (food: FoodRecord): MealOptionItem => ({ foodId: food.id, name: food.name, qtyGrams: 100, macros: computeItemMacros({ foodId: food.id, name: food.name, qtyGrams: 100 }, index, 'draft', 'strict_id').macros });
  const tryWith = (extra: FoodRecord[]) => {
    const list = [...sides, ...extra.map(ref100)];
    const best = search(list, [...sides.map(() => true), ...extra.map(() => false)]);
    return best?.ok ? { best, list } : null;
  };
  const pick = (found: { best: Best; list: MealOptionItem[] }, extras: number): RecipeAdjustment => {
    const built = found.list.map((item, i) => resizeRecipeItem(item, found.best.grams[i]));
    return { factor: found.best.p, sides: built.filter((item) => item.qtyGrams > 0), side: built[built.length - extras], explanation: null };
  };
  const byMacro = (macro: keyof EngineMacros) => allowed.filter((f) => kindOf(f).includes(macro)).slice(0, 3);
  // Fewer items first: one complement for the short macro, then a second one for any macro.
  for (const macro of missing) {
    let found: { best: Best; list: MealOptionItem[] } | null = null;
    for (const food of byMacro(macro)) {
      const hit = tryWith([food]);
      if (hit && (!found || hit.best.score < found.best.score)) found = hit;
    }
    if (found) return pick(found, 1);
  }
  for (const macro of missing) {
    let found: { best: Best; list: MealOptionItem[] } | null = null;
    for (const first of byMacro(macro).slice(0, 2)) {
      for (const other of (['p', 'c', 'g'] as const).filter((k) => k !== macro).flatMap((k) => byMacro(k).slice(0, 2))) {
        if (other.id === first.id) continue;
        const hit = tryWith([first, other]);
        if (hit && (!found || hit.best.score < found.best.score)) found = hit;
      }
    }
    if (found) return pick(found, 2);
  }

  const fallback = alone ?? ({ p: center, grams: sides.map((s) => s.qtyGrams), totals: ref.totals } as Best);
  const gaps = recipeOutsideBands(fallback.totals, target).map((key) => {
    const short = fallback.totals[key] < target[key];
    const boundary = target[key] * (1 + (short ? -BANDS[key] : BANDS[key]));
    return `${short ? 'faltam' : 'sobram'} ${Math.ceil(Math.abs(boundary - fallback.totals[key]))} ${key === 'kcal' ? 'kcal' : 'g'} de ${LABELS[key]}`;
  });
  const needed = missing.length ? missing.map((k) => LABELS[k]).join(', ') : null;
  const reason = needed && !allowed.some((f) => missing.some((k) => kindOf(f).includes(k)))
    ? `Não há acompanhamento compatível (${needed}) nos alimentos da tua ficha e nos filtros atuais.`
    : 'Os acompanhamentos permitidos não fecham a combinação.';
  return { factor: fallback.p, sides: build(fallback, sides), side: null, explanation: `Não foi possível bater todas as faixas: ${gaps.join(' · ')}. ${reason}` };
};
