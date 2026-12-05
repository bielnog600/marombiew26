import { computeItemMacros, type EngineMacros, type FoodIndex, type FoodRecord } from '@/lib/nutritionEngine';
import { KCAL_OPTION_TOLERANCE, MACRO_OPTION_FLOOR, MACRO_OPTION_TOLERANCE, fichaMatchScore, foodViolates, normText, portionRuleFor, sumOptionItems, type MealOptionItem, type MealSlot, type StudentMealContext } from './index';
import { foodHasEgg, foodHasLactose, type RecipeFilters, type StudentRecipe } from './studentRecipes';

const BANDS = { kcal: KCAL_OPTION_TOLERANCE, ...MACRO_OPTION_TOLERANCE } as const;
const KEYS = Object.keys(BANDS) as Array<keyof EngineMacros>;
/** Exactly the list/Opção 2 rule: percentage bands with the same absolute gram floors at every target. */
export const recipeTolerance = (key: keyof EngineMacros, target: number): number =>
  Math.max(Math.abs(target) * BANDS[key], key === 'kcal' ? 0 : MACRO_OPTION_FLOOR[key]);
export const recipeOutsideBands = (totals: EngineMacros, target: EngineMacros): Array<keyof EngineMacros> =>
  KEYS.filter((key) =>
    !Number.isFinite(totals[key]) || Math.abs(totals[key] - target[key]) > recipeTolerance(key, target[key]) + 1e-8);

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

/** Signed ingredient correction; ordinary sides and persisted items remain nonnegative. */
export const resizeRecipeCorrection = (item: MealOptionItem, grams: number): MealOptionItem => {
  const g = Number.isFinite(grams) ? Math.round(grams) : 0;
  const k = item.qtyGrams !== 0 ? g / item.qtyGrams : 0;
  return { ...item, qtyGrams: g, macros: KEYS.reduce((m, key) => ({ ...m, [key]: item.macros[key] * k }), {} as EngineMacros) };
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
  const items = mergeSidesByFood(recipe.fit.option.items).map((item) => resizeRecipeItem(item, item.qtyGrams * scale, true));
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
  const merged = mergeSidesByFood(items);
  return { ...recipe, totals: sumOptionItems(merged), fit: { ...recipe.fit, sides: [], option: { ...recipe.fit.option, items: merged, prep: recipe.meal.prep ?? recipe.fit.option.prep } } };
};

/** Sides fitBankMeal added to the list option, each kept with its own whole grams. */
export const recipeDetailSides = (recipe: StudentRecipe, slots: MealSlot[] = []): MealOptionItem[] => {
  const own = new Set(recipe.meal.items.map((item) => item.foodId));
  // Lunch/dinner and savory dishes drop dairy sides (no "pizza + iogurte").
  const noDairy = slots.some((s) => s === 'almoco' || s === 'jantar') || isSavoryPlate([recipe.meal?.name, recipe.fit.option.name].filter(Boolean).join(' '));
  return recipe.fit.option.items
    .filter((item) => item.foodId && !own.has(item.foodId) && item.qtyGrams > 0 && !(noDairy && isDairyComplement(item.name)))
    .map((item) => resizeRecipeItem(item, item.qtyGrams));
};

export const initialRecipeQuantity = (base: StudentRecipe, target: EngineMacros, sides: MealOptionItem[] = []): number => {
  const kcal = target.kcal - sides.reduce((s, item) => s + item.macros.kcal, 0);
  const factor = base.totals.kcal > 0 && kcal > 0 ? kcal / base.totals.kcal : 1;
  return Math.max(0.5, Math.round(factor * 2) / 2);
};

/** One entry per foodId: same-food items are summed (grams and macros). */
export const mergeSidesByFood = (items: MealOptionItem[]): MealOptionItem[] => {
  const out: MealOptionItem[] = [];
  for (const item of items) {
    const at = item.foodId ? out.findIndex((o) => o.foodId === item.foodId) : -1;
    if (at < 0) { out.push({ ...item, macros: { ...item.macros } }); continue; }
    const o = out[at];
    out[at] = { ...o, qtyGrams: o.qtyGrams + item.qtyGrams, macros: KEYS.reduce((m, k) => ({ ...m, [k]: o.macros[k] + item.macros[k] }), {} as EngineMacros) };
  }
  return out;
};

export const recipeWithComplement = (base: StudentRecipe, factor: number, target: EngineMacros, extra: MealOptionItem | MealOptionItem[] | null): StudentRecipe => {
  const scaled = scaleRecipePortion(base, factor, target);
  const ownIds = new Set(scaled.fit.option.items.map((item) => item.foodId).filter(Boolean));
  const all = mergeSidesByFood(Array.isArray(extra) ? extra : extra ? [extra] : [])
    .filter((item) => item.qtyGrams > 0 || (item.qtyGrams < 0 && item.foodId && ownIds.has(item.foodId)));
  if (!all.length) return scaled;
  // A side with a recipe ingredient's food is extra grams of that ingredient ("frango 80 → 140 g").
  const own = new Set(scaled.fit.option.items.map((item) => item.foodId).filter(Boolean));
  const boosts = all.filter((item) => item.foodId && own.has(item.foodId));
  const sides = all.filter((item) => !boosts.includes(item));
  const items = scaled.fit.option.items.map((item) => {
    const add = boosts.filter((b) => b.foodId === item.foodId);
    if (!add.length) return item;
    const grams = item.qtyGrams + add.reduce((s, b) => s + b.qtyGrams, 0);
    const m = KEYS.reduce((o, k) => ({ ...o, [k]: item.macros[k] + add.reduce((s, b) => s + b.macros[k], 0) }), {} as EngineMacros);
    return grams > 0 ? { ...item, qtyGrams: grams, macros: m } : resizeRecipeItem(item, 0);
  });
  return finish(scaled, [...items, ...sides], target, Number.isFinite(factor) && factor > 0, sides.map((item) => item.name));
};

/** Dairy/shake proteins: never a complement on lunch/dinner, at most one per snack meal. */
export const isDairyComplement = (name: string): boolean =>
  /whey|proteina.*po|proteina vegana|caseina|albumina|skyr|iogurte|\bleite\b|queijo|requeijao|cottage|kefir|coalhada|mussarela|mucarela|parmesao|ricota/.test(normText(name));
/** Savory plate recipes (pizza, wrap, omelete, sandwich…): proteins come from the dish, never dairy. */
export const isSavoryPlate = (name: string): boolean =>
  /pizza|wrap|rap ?10|omelete|omelet|sanduiche|sandes|tosta|hamburguer|burger|quesadilla|burrito|taco|crepioca|panqueca salgada|tapioca (de|com) (frango|carne|atum|ovo)|torta salgada|quiche|escondidinho/.test(normText(name));
const PLATE_PROTEIN = /frango|carne|patinho|alcatra|file|peixe|tilapia|salmao|pescada|bacalhau|atum|sardinha|camarao|ovo|clara|peru|lombo|porco|carne moida|hamburguer caseiro/;
const isPlateProtein = (name: string): boolean => PLATE_PROTEIN.test(normText(name)) && !isDairyComplement(name);

export interface RecipeAdjustment {
  /** Recipe portions/slices, in 0.5 steps (0.25 only when 0.5 cannot fit). */
  factor: number;
  /** Sides kept (with adjusted grams) plus any complement, all whole grams. */
  sides: MealOptionItem[];
  /** The complement added from the student's foods, if any. */
  side: MealOptionItem | null;
  explanation: string | null;
  /** True when nothing fits and this is only the closest combination ("Usar mesmo assim"). */
  closest: boolean;
}

const LABELS = { kcal: 'calorias', p: 'proteína', c: 'carboidratos', g: 'gordura' };
const SHORT = { kcal: 'calorias', p: 'proteína', c: 'carbo', g: 'gordura' };

/** "proteína 8 g abaixo · gordura 3 g acima": only what stays outside the bands, against the meal. */
export const recipeShortfallText = (totals: EngineMacros, target: EngineMacros): string =>
  recipeOutsideBands(totals, target).map((k) => {
    const d = Math.round(totals[k] - target[k]);
    return `${SHORT[k]} ${Math.abs(d)}${k === 'kcal' ? ' kcal' : ' g'} ${d < 0 ? 'abaixo' : 'acima'}`;
  }).join(' · ');

/** Keeps at most n values (ends included), so wide portion ranges stay cheap to enumerate. */
const sample = (values: number[], n: number): number[] => {
  if (values.length <= n) return values;
  const out = new Set<number>();
  for (let i = 0; i < n; i++) out.add(values[Math.round((i * (values.length - 1)) / (n - 1))]);
  return [...out];
};

/**
 * Solves recipe portions and side grams together inside the bands: 0.5 portion steps first,
 * 0.25 only when 0.5 cannot fit; sides may shrink or go; complements come from every food of the
 * ficha (protein, carb or fat, one then two). Without a fit, returns the closest combination.
 */
export const adjustRecipeToTarget = (
  base: StudentRecipe, target: EngineMacros, foods: FoodRecord[], index: FoodIndex, ctx: StudentMealContext,
  filters: RecipeFilters, sides: MealOptionItem[] = [], slots: MealSlot[] = [],
): RecipeAdjustment => {
  {
    // Extras of the recipe's own ingredients are rebuilt by the boosts below; keeping them would count them twice.
    const ownIds = new Set(base.fit.option.items.map((item) => item.foodId).filter(Boolean));
    sides = mergeSidesByFood(sides.filter((item) => !(item.foodId && ownIds.has(item.foodId))));
    const main = slots.some((s) => s === 'almoco' || s === 'jantar') || isSavoryPlate([base.meal?.name, base.fit.option.name].filter(Boolean).join(' '));
    let dairy = base.fit.option.items.some((item) => isDairyComplement(item.name));
    sides = sides.filter((item) => {
      if (!isDairyComplement(item.name)) return true;
      if (main || dairy) return false;
      dairy = true; return true;
    });
  }
  const center = initialRecipeQuantity(base, target, sides);
  const maxPortions = base.totals.kcal > 0 ? Math.min(12, Math.max(1, Math.ceil((target.kcal * 1.1 / base.totals.kcal) * 2) / 2)) : 1;
  const amountsFor = (name: string): number[] => {
    const rule = portionRuleFor(name);
    return (rule.allowed ?? Array.from({ length: Math.floor((rule.max - rule.min) / rule.step) + 1 }, (_, i) => rule.min + i * rule.step)).map(Math.round);
  };
  type Best = { p: number; grams: number[]; totals: EngineMacros; score: number; miss: number; ok: boolean };
  const better = (a: Best, b: Best | null) => !b || (a.ok && !b.ok) || (a.ok === b.ok && (a.ok ? a.score < b.score : a.miss < b.miss - 1e-9 || (Math.abs(a.miss - b.miss) < 1e-9 && a.score < b.score)));
  const evaluate = (p: number, m: EngineMacros, acc: number[], grams: number[]): Best => {
    const totals = { kcal: m.kcal + acc[0], p: m.p + acc[1], c: m.c + acc[2], g: m.g + acc[3] };
    const miss = KEYS.reduce((s, k) => s + Math.max(0, Math.abs(totals[k] - target[k]) - recipeTolerance(k, target[k])) / Math.max(1, target[k]), 0);
    const score = 0.3 * KEYS.reduce((s, k) => s + Math.abs(totals[k] - target[k]) / Math.max(1, target[k]), 0)
      + (p % 0.5 ? 0.3 : p % 1 ? 0.15 : 0) + 0.02 * Math.abs(p - center) + 0.1 * Math.abs(p - 1) + grams.filter((g) => g === 0).length * 0.05;
    return { p, grams: [...grams], totals, score, miss, ok: recipeOutsideBands(totals, target).length === 0 };
  };

  const solve = (step: number) => {
    const portions: Array<{ p: number; m: EngineMacros }> = [];
    for (let p = step; p <= maxPortions + 1e-9; p += step) portions.push({ p: Math.round(p * 100) / 100, m: scaleRecipePortion(base, p, target).totals });
    const search = (list: MealOptionItem[], optional: boolean[], width: number, grids: Array<number[] | null> = []): Best | null => {
      const fine = list.map((item, i) => {
        const amounts = grids[i] ? [...grids[i]!] : amountsFor(item.name);
        if (item.qtyGrams > 0 && !amounts.includes(item.qtyGrams)) amounts.push(item.qtyGrams);
        amounts.sort((a, b) => a - b);
        return optional[i] ? [0, ...amounts] : amounts;
      });
      const coarse = fine.map((a) => sample(a, width));
      const per = list.map((item) => KEYS.map((k) => (item.qtyGrams > 0 ? item.macros[k] / item.qtyGrams : 0)));
      const accOf = (grams: number[]) => KEYS.map((_, k) => grams.reduce((s, g, i) => s + per[i][k] * g, 0));
      let best: Best | null = null;
      const grams = new Array(list.length).fill(0);
      const visit = (i: number) => {
        if (i === list.length) {
          const acc = accOf(grams);
          for (const { p, m } of portions) { const b = evaluate(p, m, acc, grams); if (better(b, best)) best = b; }
          return;
        }
        for (const g of coarse[i]) { grams[i] = g; visit(i + 1); }
      };
      visit(0);
      // Refine each item on its full grid around the coarse answer (whole grams, real portions).
      for (let round = 0; round < 2 && best; round++) {
        for (let i = 0; i < list.length; i++) {
          const cur: Best = best;
          for (const g of fine[i]) {
            const next = [...cur.grams]; next[i] = g;
            const acc = accOf(next);
            for (const { p, m } of portions) { const b = evaluate(p, m, acc, next); if (better(b, best)) best = b; }
          }
        }
      }
      return best;
    };
    return search;
  };

  const mainMeal = slots.some((s) => s === 'almoco' || s === 'jantar');
  const savory = isSavoryPlate([base.meal?.name, base.fit.option.name].filter(Boolean).join(' '));
  // Lunch/dinner and savory dishes never get dairy/shake complements; snacks at most one dairy.
  const noDairy = mainMeal || savory;
  const dairyInRecipe = base.fit.option.items.some((item) => isDairyComplement(item.name));
  const present = new Set(sides.map((item) => item.foodId).concat(base.fit.option.items.map((item) => item.foodId)));
  const kindOf = (food: FoodRecord): Array<keyof EngineMacros> => {
    const n = normText(food.name);
    const kind = portionRuleFor(food.name).kind;
    const out: Array<keyof EngineMacros> = [];
    if (noDairy ? isPlateProtein(food.name) && (kind === 'meat' || kind === 'egg' || kind === 'eggWhite' || /ovo|clara/.test(n))
      : kind === 'whey' || kind === 'eggWhite' || /proteina.*po|proteina vegana|skyr|iogurte.*(prote|grego|natural)|prote.*iogurte/.test(n)) out.push('p');
    // Snacks/shakes: fruit, bread, oats, tapioca, rice cakes — never rice/potato on the side.
    const snackCarb = (['fruit', 'bread', 'oat'] as string[]).includes(kind) || /tapioca|biscoito de arroz|bolacha de (arroz|milho)/.test(n);
    if (mainMeal ? kind === 'carb' || kind === 'legume' : snackCarb) out.push('c');
    if (kind === 'oil' || kind === 'avocado' || kind === 'nut' || /pasta de amendoim/.test(n)) out.push('g');
    return out;
  };
  const priority = (food: FoodRecord): number => {
    const n = normText(food.name);
    if (noDairy) return /frango|peito/.test(n) ? 0 : /carne|patinho|peixe|tilapia|atum/.test(n) ? 1 : /ovo|clara/.test(n) ? 2 : 3;
    if (/whey|proteina.*po|proteina vegana|caseina|albumina/.test(n)) return 0;
    if (/skyr|iogurte.*prote|prote.*iogurte/.test(n)) return 1;
    if (/claras?/.test(n)) return 2;
    return 3;
  };
  const allowed = (foods ?? []).filter((food) => {
    if (/\bcru[ao]?s?\b/.test(normText(food.name))) return false;
    if (isDairyComplement(food.name) && (noDairy || dairyInRecipe)) return false;
    if (present.has(food.id) || !kindOf(food).length || fichaMatchScore([food.name], ctx.ficha) === 0) return false;
    // Explicit lactose-free products may pass lactose, but not any other restriction.
    const flags = new Set(ctx.restrictions);
    if (/sem lactose|zero lactose/.test(normText(food.name))) flags.delete('lactose');
    if (foodViolates(food.name, flags, ctx.dislikes)) return false;
    if (filters.semOvo && foodHasEgg(food.name)) return false;
    if (filters.semLactose && (foodHasLactose(food.name) || (/whey|caseina/.test(normText(food.name)) && !/sem lactose|zero lactose/.test(normText(food.name))))) return false;
    return true;
  }).sort((a, b) => priority(a) - priority(b) || a.name.localeCompare(b.name, 'pt'));
  // One food per name: the table often has the same food twice.
  const seen = new Set<string>();
  const candidates = allowed.filter((f) => { const k = normText(f.name); if (seen.has(k)) return false; seen.add(k); return true; });

  const sideTotals = sumOptionItems(sides);
  const exact = base.totals.kcal > 0 ? Math.max(0, target.kcal - sideTotals.kcal) / base.totals.kcal : 0;
  const ref = KEYS.reduce((o, k) => ({ ...o, [k]: base.totals[k] * exact + sideTotals[k] }), {} as EngineMacros);
  const missing = KEYS.filter((k) => k !== 'kcal' && ref[k] < target[k] - recipeTolerance(k, target[k]))
    .sort((a, b) => (ref[a] / Math.max(1, target[a])) - (ref[b] / Math.max(1, target[b])));
  const ref100 = (food: FoodRecord): MealOptionItem => ({ foodId: food.id, name: food.name, qtyGrams: 100, macros: computeItemMacros({ foodId: food.id, name: food.name, qtyGrams: 100 }, index, 'draft', 'strict_id').macros });

  type Found = { best: Best; list: MealOptionItem[]; extras: number };
  let closest: Found | null = null;
  const keep = (f: Found | null) => { if (f && better(f.best, closest?.best ?? null)) closest = f; return f; };
  const result = (f: Found): RecipeAdjustment => {
    const built = f.list.map((item, i) => resizeRecipeItem(item, f.best.grams[i]));
    const extra = f.extras ? built[built.length - f.extras] : null;
    return { factor: f.best.p, sides: mergeSidesByFood(built.filter((item) => item.qtyGrams > 0)), side: extra && extra.qtyGrams > 0 ? extra : null, explanation: null, closest: false };
  };
  const rank = (f: FoodRecord) => (kindOf(f).some((k) => missing.includes(k)) ? 0 : 1);
  const ordered = [...candidates].sort((a, b) => rank(a) - rank(b));
  // The recipe's own ingredients first: extra grams outside the proportional block.
  const dominant = (item: MealOptionItem): Array<keyof EngineMacros> => {
    const kcal = item.macros.kcal;
    if (!(kcal > 0) || !item.foodId) return [];
    const out: Array<keyof EngineMacros> = [];
    if ((item.macros.p * 4) / kcal >= 0.5 && (!noDairy || !isDairyComplement(item.name))) out.push('p');
    if ((item.macros.c * 4) / kcal >= 0.6) out.push('c');
    if ((item.macros.g * 9) / kcal >= 0.6) out.push('g');
    return out;
  };
  const seenBoost = new Set<string>();
  const boosts = base.fit.option.items
    .filter((item) => dominant(item).some((k) => !missing.length || missing.includes(k)) && !seenBoost.has(item.foodId!) && seenBoost.add(item.foodId!))
    .map((item) => resizeRecipeItem(item, 100));
  const BOOST_GRID = Array.from({ length: 16 }, (_, i) => (i + 1) * 10);

  for (const step of [0.5, 0.25]) {
    const search = solve(step);
    const tryWith = (boost: MealOptionItem[], extra: FoodRecord[], width: number): Found | null => {
      const add = [...boost, ...extra.map(ref100)];
      const list = [...sides, ...add];
      const grids = [...sides.map(() => null), ...boost.map(() => BOOST_GRID), ...extra.map(() => null)];
      const best = search(list, [...sides.map(() => true), ...add.map(() => false)], width, grids);
      return best ? keep({ best, list, extras: add.length }) : null;
    };
    const alone = tryWith([], [], 24);
    if (alone?.best.ok) return result(alone);
    let found: Found | null = null;
    for (const b of boosts) {
      const hit = tryWith([b], [], 16);
      if (hit?.best.ok && better(hit.best, found?.best ?? null)) found = hit;
    }
    for (let i = 0; !found && i < boosts.length; i++) {
      for (let j = i + 1; j < boosts.length; j++) {
        const hit = tryWith([boosts[i], boosts[j]], [], 10);
        if (hit?.best.ok && better(hit.best, found?.best ?? null)) found = hit;
      }
    }
    if (found) return result(found);
    const singles: Array<{ boost: MealOptionItem[]; food: FoodRecord[]; miss: number }> = [];
    for (const food of ordered) {
      const hit = tryWith([], [food], 12);
      if (!hit) continue;
      singles.push({ boost: [], food: [food], miss: hit.best.miss });
      if (hit.best.ok && better(hit.best, found?.best ?? null)) found = hit;
    }
    if (found) return result(found);
    // Pairs: own ingredient + one food, or two foods (never two dairies).
    for (const b of boosts) {
      for (const s1 of singles.sort((a, b2) => a.miss - b2.miss).slice(0, 6)) {
        const hit = tryWith([b], s1.food, 8);
        if (hit?.best.ok && better(hit.best, found?.best ?? null)) found = hit;
      }
    }
    if (found) return result(found);
    const top = singles.sort((a, b) => a.miss - b.miss).slice(0, 6).map((x) => x.food[0]);
    for (let i = 0; i < top.length; i++) {
      for (let j = i + 1; j < top.length; j++) {
        if (isDairyComplement(top[i].name) && isDairyComplement(top[j].name)) continue;
        const hit = tryWith([], [top[i], top[j]], 8);
        if (hit?.best.ok && better(hit.best, found?.best ?? null)) found = hit;
      }
    }
    if (found) return result(found);
  }

  const near: Found = closest ?? { best: evaluate(center, scaleRecipePortion(base, center, target).totals, [0, 0, 0, 0], []), list: [], extras: 0 };
  const out = result(near);
  const needed = missing.length ? missing.map((k) => LABELS[k]).join(', ') : null;
  const reason = needed && !candidates.some((f) => missing.some((k) => kindOf(f).includes(k)))
    ? `Não há acompanhamento compatível (${needed}) nos alimentos da tua ficha e nos filtros atuais.`
    : 'Os alimentos da tua ficha não fecham todas as faixas.';
  return { ...out, closest: true, explanation: `Combinação mais próxima: ${recipeShortfallText(near.best.totals, target)}. ${reason}` };
};

/**
 * Open fitted or saved items exactly: nearest quarter portion plus signed ingredient
 * corrections and independent sides. Keep the bank serving immutable.
 */
export const recipeEditState = (base: StudentRecipe, saved: MealOptionItem[]): { factor: number; sides: MealOptionItem[] } => {
  const own = mergeSidesByFood(base.fit.option.items);
  saved = mergeSidesByFood(saved);
  const ownIds = new Set(own.map((item) => item.foodId).filter(Boolean));
  const savedOwn = saved.filter((item) => item.foodId && ownIds.has(item.foodId));
  const ratios = own
    .filter((item) => item.qtyGrams >= 10)
    .map((item) => {
      const grams = savedOwn.filter((s) => s.foodId === item.foodId).reduce((sum, s) => sum + s.qtyGrams, 0);
      return grams / item.qtyGrams;
    })
    .filter((x) => x > 0);
  const savedGrams = savedOwn.reduce((sum, s) => sum + s.qtyGrams, 0);
  const baseGrams = recipeTotalGrams(base);
  const raw = ratios.length ? Math.min(...ratios) : baseGrams > 0 ? savedGrams / baseGrams : 1;
  const factor = Math.max(0.25, Math.round(raw * 4) / 4);
  const sides: MealOptionItem[] = [];
  const done = new Set<string>();
  for (const item of own) {
    if (!item.foodId || done.has(item.foodId)) continue;
    done.add(item.foodId);
    const scaled = resizeRecipeItem(item, item.qtyGrams * factor, true);
    const recipeGrams = scaled.qtyGrams;
    const grams = savedOwn.filter((s) => s.foodId === item.foodId).reduce((sum, s) => sum + s.qtyGrams, 0);
    const extra = Math.round(grams - recipeGrams);
    const ref = savedOwn.find((s) => s.foodId === item.foodId);
    if (extra !== 0) sides.push({ ...item, qtyGrams: extra, macros: KEYS.reduce((m, key) => ({ ...m, [key]: (ref?.macros[key] ?? 0) - scaled.macros[key] }), {} as EngineMacros) });
  }
  for (const item of saved) if (!(item.foodId && ownIds.has(item.foodId)) && item.qtyGrams > 0) sides.push(resizeRecipeItem(item, item.qtyGrams));
  return { factor, sides: mergeSidesByFood(sides) };
};
