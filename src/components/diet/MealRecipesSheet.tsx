/**
 * Folha "Receitas para o <refeição>": receitas do banco do mesmo horário com as
 * gramas já ajustadas à refeição. Só leitura até o aluno tocar em "Substituir".
 */
import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, BookOpen, Check, Minus, Plus, Search, X } from 'lucide-react';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { adjustRecipeToTarget, recipeDetailBase, resizeRecipeItem, resizeRecipeCorrection, recipeKcalFactor, recipeOutsideBands, recipePortionLabel, recipeShortfallText, recipeTotalGrams, recipeWithComplement, recipeEditState, mergeSidesByFood } from '@/lib/mealBank/recipePortion';
import { computeItemMacros, type EngineMacros } from '@/lib/nutritionEngine';
import type { MealOptionItem, MealSlot } from '@/lib/mealBank';
import {
  defaultRecipeFilters,
  mealArticle,
  RECIPE_SORT_OPTIONS,
  searchRecipes,
  studentRecipesFor,
  type RecipeFilters,
  type RecipeSort,
  type StudentRecipe,
} from '@/lib/mealBank/studentRecipes';
import type { StudentRecipeData } from '@/hooks/useStudentRecipeData';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mealName: string;
  /** "hoje" ou o dia escolhido ("Ter"). */
  dayLabel: string;
  isToday: boolean;
  target: EngineMacros;
  slots: MealSlot[];
  excludeCodes: string[];
  data: StudentRecipeData;
  /** Receita já escolhida neste dia. */
  currentCode?: string | null;
  displayText?: (text: string) => string;
  onSubstitute: (recipe: StudentRecipe) => void;
  /** Refeição pesada/alterada: o que o aluno tem agora (permite bater com isso em vez do plano). */
  currentMacros?: EngineMacros | null;
  /** Receita já trocada hoje: abre direto no detalhe com a quantidade e acompanhamentos salvos. */
  editRecipe?: { code: string; items: MealOptionItem[] } | null;
}

const r = (n: number) => Math.round(Number.isFinite(n) ? n : 0);
const signed = (n: number, unit = '') => `${r(n) > 0 ? '+' : ''}${r(n)}${unit}`;
const ORIGIN_FLAG: Record<string, string> = { PT: '🇵🇹', BR: '🇧🇷', 'BR/PT': '🇧🇷🇵🇹' };

const Chip: React.FC<{ active: boolean; onClick: () => void; children: React.ReactNode }> = ({ active, onClick, children }) => (
  <button
    type="button"
    aria-pressed={active}
    onClick={onClick}
    className={`shrink-0 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors ${
      active ? 'border-primary bg-primary/15 text-primary' : 'border-border/60 bg-background/40 text-muted-foreground'
    }`}
  >
    {children}
  </button>
);

const MealRecipesSheet: React.FC<Props> = ({
  open, onOpenChange, mealName, dayLabel, isToday, target, slots, excludeCodes, data, currentCode, displayText, onSubstitute, currentMacros, editRecipe,
}) => {
  const show = displayText ?? ((t: string) => t);
  const [filters, setFilters] = useState<RecipeFilters>(() => defaultRecipeFilters(data.country));
  const [detail, setDetail] = useState<StudentRecipe | null>(null);
  /** The list's authoritative fit uses unrounded food macros; retain it until an edit. */
  const [openingFit, setOpeningFit] = useState<{ target: EngineMacros; ok: boolean } | null>(null);
  const [portionMode, setPortionMode] = useState<'portions' | 'grams'>('portions');
  const [quantity, setQuantity] = useState('1');
  /** Acompanhamentos com gramas próprias: referência + texto digitado. */
  const [sideRefs, setSideRefs] = useState<MealOptionItem[]>([]);
  const [sideText, setSideText] = useState<string[]>([]);
  const [adjustmentNote, setAdjustmentNote] = useState<string | null>(null);
  /** "Ajustar para bater" já tentou e não fechou: libera "Usar mesmo assim". */
  const [triedAdjust, setTriedAdjust] = useState(false);
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<RecipeSort>('default');
  /** Meta usada para "bate": a do plano (padrão) ou o que o aluno tem agora. */
  const [targetMode, setTargetMode] = useState<'plan' | 'now'>('plan');
  const planTarget = target;
  const nowTarget = currentMacros && Math.abs(currentMacros.kcal - target.kcal) > 1 ? currentMacros : null;
  const activeTarget = useMemo(
    () => (targetMode === 'now' && nowTarget ? nowTarget : planTarget),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [targetMode, nowTarget?.kcal, nowTarget?.p, nowTarget?.c, nowTarget?.g, planTarget],
  );
  const openDetail = (rec: StudentRecipe, saved?: MealOptionItem[]) => {
    const base = recipeDetailBase(rec, data.index);
    const st = recipeEditState(base, saved ?? rec.fit.option.items);
    setDetail(base); setQuantity(String(st.factor)); setSides(st.sides);
    const savedTotals = saved?.reduce((totals, item) => {
      const macros = computeItemMacros(item, data.index, 'draft', 'strict_id').macros;
      return { kcal: totals.kcal + macros.kcal, p: totals.p + macros.p, c: totals.c + macros.c, g: totals.g + macros.g };
    }, { kcal: 0, p: 0, c: 0, g: 0 });
    setOpeningFit({ target: activeTarget, ok: savedTotals ? recipeOutsideBands(savedTotals, activeTarget).length === 0 : rec.ok });
    setPortionMode('portions'); setAdjustmentNote(null); setTriedAdjust(false);
  };
  useEffect(() => {
    if (!open) return;
    setDetail(null); setFilters(defaultRecipeFilters(data.country)); setQuery(''); setSort('default'); setTargetMode('plan');
    if (editRecipe?.code) {
      const rec = studentRecipesFor({
        bank: data.bank, index: data.index, ctx: data.ctx, slots, target,
        filters: { ...defaultRecipeFilters(data.country), countries: [] }, excludeCodes: [],
      }).find((x) => x.meal.code === editRecipe.code);
      if (rec) openDetail(rec, editRecipe.items);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, data.country]);

  const recipes = useMemo(
    () => (open ? studentRecipesFor({ bank: data.bank, index: data.index, ctx: data.ctx, slots, target: activeTarget, filters, excludeCodes }) : []),
    [open, data, slots, activeTarget, filters, excludeCodes],
  );
  const okCount = recipes.filter((x) => x.ok).length;
  /** O que a lista mostra: busca pelo nome + ordenação, sem tocar em quais receitas batem. */
  const visible = useMemo(
    () => searchRecipes(recipes, {
      query,
      sort,
      nameOf: (rec) => (displayText ? displayText(rec.fit.option.name) : rec.fit.option.name),
    }),
    [recipes, query, sort, displayText],
  );
  const toggle = (key: keyof Omit<RecipeFilters, 'countries'>) => setFilters((f) => ({ ...f, [key]: !f[key] }));
  const toggleCountry = (c: 'PT' | 'BR') =>
    setFilters((f) => ({ ...f, countries: f.countries.includes(c) ? f.countries.filter((x) => x !== c) : [...f.countries, c] }));
  const art = mealArticle(mealName);
  const shownName = show(mealName);

  const macroRow = (m: EngineMacros) => `${r(m.kcal)} kcal · P ${r(m.p)} · C ${r(m.c)} · G ${r(m.g)}`;
  const baseGrams = detail ? recipeTotalGrams(detail) : 0;
  const amount = Number(quantity.replace(',', '.'));
  const validAmount = quantity.trim() !== '' && Number.isFinite(amount) && amount > 0;
  const factor = validAmount ? (portionMode === 'grams' ? (baseGrams > 0 ? amount / baseGrams : 0) : amount) : 0;
  const sideItems = sideRefs.map((ref, i) => {
    const grams = Number((sideText[i] ?? '').replace(',', '.'));
    return ref.qtyGrams < 0 ? resizeRecipeCorrection(ref, -Math.abs(grams)) : resizeRecipeItem(ref, grams);
  });
  const computed = detail ? recipeWithComplement(detail, factor, activeTarget, sideItems) : null;
  const retainListFit = openingFit && (['kcal', 'p', 'c', 'g'] as const).every(key => openingFit.target[key] === activeTarget[key]);
  const chosen = computed && retainListFit ? { ...computed, ok: openingFit.ok, fit: { ...computed.fit, ok: openingFit.ok } } : computed;
  const recipeCount = detail ? detail.fit.option.items.length : 0;
  const setSides = (raw: MealOptionItem[]) => { const items = mergeSidesByFood(raw); setSideRefs(items); setSideText(items.map((i) => String(Math.abs(i.qtyGrams)))); };
  const portionLabel = detail ? recipePortionLabel(detail) : 'porções';
  const step = portionMode === 'grams' ? 5 : 0.5;
  const quantityText = (value: number) => String(Number(value.toFixed(6)));
  const changeQuantity = (value: string) => {
    // After a manual quantity change return to block scaling, retaining only independent sides.
    setSides(sideItems.filter((item) => !detail?.fit.option.items.some((own) => own.foodId && own.foodId === item.foodId)));
    setQuantity(value); setAdjustmentNote(null); setOpeningFit(null);
  };
  const changeMode = (mode: 'portions' | 'grams') => {
    if (mode === portionMode) return;
    setQuantity(quantityText(mode === 'grams' ? Math.round(factor * baseGrams) : Math.round(factor * 4) / 4));
    setPortionMode(mode);
  };
  const outside = chosen ? recipeOutsideBands(chosen.totals, activeTarget) : [];
  const targetChips = nowTarget ? (
    <div className="mt-2 flex gap-2" role="group" aria-label="Bater com">
      <Chip active={targetMode === 'plan'} onClick={() => setTargetMode('plan')}>Bater com o plano</Chip>
      <Chip active={targetMode === 'now'} onClick={() => setTargetMode('now')}>Bater com o que tenho agora</Chip>
    </div>
  ) : null;
  const editing = !!(detail && editRecipe?.code && detail.meal.code === editRecipe.code);
  const macroNames = { kcal: 'kcal', p: 'proteína', c: 'carbo', g: 'gordura' };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" className="max-h-[88vh] overflow-y-auto rounded-t-2xl border-border/60 bg-card px-4 pb-[calc(env(safe-area-inset-bottom)+1rem)] pt-5" data-testid="recipes-sheet">
        {!detail ? (
          <>
            <SheetHeader className="text-left">
              <SheetTitle className="flex items-center gap-2 text-base">
                <BookOpen className="h-4 w-4 text-primary" /> Receitas para {art} {shownName}
              </SheetTitle>
              <SheetDescription className="text-xs">
                Gramas já ajustadas para as calorias e macros desta refeição.
              </SheetDescription>
            </SheetHeader>
            <div className="mt-3 rounded-xl border border-primary/30 bg-primary/5 px-3 py-2" data-testid="recipes-target">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Meta da refeição</p>
              {nowTarget ? (
                <>
                  <p className="text-xs text-foreground" data-testid="recipes-target-plan">Meta do plano: <strong>{macroRow(planTarget)}</strong></p>
                  <p className="text-xs text-foreground" data-testid="recipes-target-now">O que você tem agora: <strong>{macroRow(nowTarget)}</strong></p>
                </>
              ) : <p className="text-sm font-bold text-foreground">{macroRow(activeTarget)}</p>}
            </div>
            {nowTarget && targetChips}
            <div className="-mx-4 mt-3 flex gap-2 overflow-x-auto px-4 pb-1" data-testid="recipes-filters">
              <Chip active={filters.semOvo} onClick={() => toggle('semOvo')}>Sem ovo</Chip>
              <Chip active={filters.semLactose} onClick={() => toggle('semLactose')}>Sem lactose</Chip>
              <Chip active={filters.doce} onClick={() => toggle('doce')}>Doce</Chip>
              <Chip active={filters.salgado} onClick={() => toggle('salgado')}>Salgado</Chip>
              <Chip active={filters.pratico} onClick={() => toggle('pratico')}>Prático</Chip>
              <Chip active={filters.countries.includes('PT')} onClick={() => toggleCountry('PT')}>🇵🇹 PT</Chip>
              <Chip active={filters.countries.includes('BR')} onClick={() => toggleCountry('BR')}>🇧🇷 BR</Chip>
            </div>
            <div className="mt-3" data-testid="recipes-search">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Buscar receita pelo nome"
                  aria-label="Buscar receita pelo nome"
                  className="h-11 w-full appearance-none rounded-xl border border-border/60 bg-background/40 pl-9 pr-9 text-base text-foreground placeholder:text-muted-foreground focus:border-primary/50 focus:outline-none [&::-webkit-search-cancel-button]:hidden"
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => setQuery('')}
                    aria-label="Limpar busca"
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-full p-2 text-muted-foreground"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>
              <label className="mt-2 flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Ordenar
                <select
                  value={sort}
                  onChange={(e) => setSort(e.target.value as RecipeSort)}
                  aria-label="Ordenar receitas"
                  className="h-9 min-w-0 flex-1 rounded-lg border border-border/60 bg-background/40 px-2 text-xs font-semibold normal-case tracking-normal text-foreground focus:border-primary/50 focus:outline-none"
                >
                  {RECIPE_SORT_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>{o.label}</option>
                  ))}
                </select>
              </label>
            </div>
            <p className="mt-2 text-[11px] text-muted-foreground" data-testid="recipes-count">
              {okCount === 1 ? '1 receita bate' : `${okCount} receitas batem`} com a refeição
            </p>
            <div className="mt-2 space-y-2">
              {recipes.length === 0 && (
                <p className="rounded-xl bg-background/40 px-3 py-6 text-center text-xs text-muted-foreground">
                  Nenhuma receita com estes filtros.
                </p>
              )}
              {recipes.length > 0 && visible.length === 0 && (
                <p className="rounded-xl bg-background/40 px-3 py-6 text-center text-xs text-muted-foreground" data-testid="recipes-empty">
                  Nenhuma receita encontrada
                </p>
              )}
              {visible.map((rec) => (
                <button
                  key={rec.meal.code}
                  type="button"
                  onClick={() => openDetail(rec)}
                  aria-label={`Receita ${rec.fit.option.name}`}
                  data-testid={`recipe-${rec.meal.code}`}
                  className={`w-full rounded-xl border p-3 text-left transition-colors ${
                    rec.ok ? 'border-border/60 bg-background/40 hover:border-primary/40' : 'border-border/30 bg-background/20 opacity-70 hover:border-primary/40'
                  } ${currentCode === rec.meal.code ? 'border-primary' : ''}`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-sm font-semibold leading-tight text-foreground">{show(rec.fit.option.name)}</p>
                    <span className="shrink-0 text-xs">{ORIGIN_FLAG[rec.meal.origin] ?? ''}</span>
                  </div>
                  <p className="mt-1 text-[11px] text-muted-foreground">{macroRow(rec.totals)}</p>
                  <p className="mt-0.5 line-clamp-1 text-[11px] text-muted-foreground">
                    {rec.fit.option.items.map((i) => `${show(i.name)} ${r(i.qtyGrams)} g`).join(' · ')}
                  </p>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {rec.ok ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-green-500/15 px-2 py-0.5 text-[10px] font-semibold text-green-500" data-testid="recipe-fits">
                        <Check className="h-3 w-3" /> Bate com a refeição
                      </span>
                    ) : (
                      <span className="rounded-full bg-secondary/60 px-2 py-0.5 text-[10px] font-semibold text-muted-foreground">Não bate com a refeição</span>
                    )}
                    {rec.traits.receita && (
                      <span className="rounded-full border border-border/60 px-2 py-0.5 text-[10px] font-semibold text-muted-foreground">📖 receita</span>
                    )}
                    {currentCode === rec.meal.code && (
                      <span className="rounded-full bg-primary px-2 py-0.5 text-[10px] font-bold text-primary-foreground">Escolhida</span>
                    )}
                  </div>
                </button>
              ))}
            </div>
          </>
        ) : chosen && (
          <div data-testid="recipe-detail">
            <button type="button" onClick={() => setDetail(null)} className="mb-2 inline-flex items-center gap-1 text-xs font-semibold text-muted-foreground">
              <ArrowLeft className="h-3.5 w-3.5" /> Receitas
            </button>
            <SheetHeader className="text-left">
              <SheetTitle className="text-base">{show(detail.fit.option.name)}</SheetTitle>
              <SheetDescription className="text-xs">
                {ORIGIN_FLAG[detail.meal.origin] ?? ''} Gramas ajustadas para {art} {shownName}.
              </SheetDescription>
            </SheetHeader>
            {targetChips}
            <div className="mt-3 space-y-2">
              <div className="flex gap-2" aria-label="Unidade da quantidade">
                <Button size="sm" variant={portionMode === 'portions' ? 'default' : 'outline'} aria-pressed={portionMode === 'portions'} onClick={() => changeMode('portions')}>{portionLabel === 'fatias' ? 'Fatias' : 'Porções'}</Button>
                <Button size="sm" variant={portionMode === 'grams' ? 'default' : 'outline'} aria-pressed={portionMode === 'grams'} onClick={() => changeMode('grams')}>Gramas totais</Button>
              </div>
              <label htmlFor="recipe-quantity" className="block text-xs font-semibold">Quantidade em {portionMode === 'grams' ? 'gramas' : portionLabel}</label>
              <div className="flex items-center gap-2">
                <Button size="icon" variant="outline" aria-label="Diminuir quantidade" disabled={!validAmount || amount <= step} onClick={() => changeQuantity(quantityText(Math.max(step, amount - step)))}><Minus className="h-4 w-4" /></Button>
                <Input id="recipe-quantity" type="text" inputMode="decimal" className="min-w-0 flex-1 text-base md:text-base" value={quantity} onChange={(event) => changeQuantity(event.target.value)} />
                <Button size="icon" variant="outline" aria-label="Aumentar quantidade" onClick={() => changeQuantity(quantityText((validAmount ? amount : 0) + step))}><Plus className="h-4 w-4" /></Button>
              </div>
              <p className="text-[11px] text-muted-foreground">1 {portionLabel === 'fatias' ? 'fatia' : 'porção'} = {r(baseGrams)} g · Receita: {r(chosen.fit.option.items.slice(0, recipeCount).reduce((sum, i) => sum + i.qtyGrams, 0))} g{sideRefs.length ? ' + acompanhamentos' : ''}</p>
              <Button variant="outline" className="w-full" disabled={recipeKcalFactor(detail, activeTarget) === null} onClick={() => {
                const adjusted = adjustRecipeToTarget(detail, activeTarget, data.foods, data.index, data.ctx, filters, sideItems.filter((i) => i.qtyGrams > 0), slots);
                setQuantity(quantityText(portionMode === 'grams' ? Math.round(adjusted.factor * baseGrams) : adjusted.factor));
                setSides(adjusted.sides); setAdjustmentNote(adjusted.explanation); setTriedAdjust(true);
                setOpeningFit(null);
              }}>Ajustar para bater</Button>
              {adjustmentNote && <p className="text-xs text-muted-foreground" role="status">{adjustmentNote}</p>}
              <p role="status" className={`text-xs ${chosen.ok ? 'text-primary' : 'text-muted-foreground'}`} data-testid="recipe-fit-status">
                {!validAmount ? 'Escolhe uma quantidade maior que zero.' : chosen.ok ? 'Bate com esta refeição nesta quantidade.' : `Não bate: ${outside.map((key) => `${macroNames[key]} ${r(chosen.totals[key])}${key === 'kcal' ? ' kcal' : ' g'} (refeição ${r(activeTarget[key])}${key === 'kcal' ? ' kcal' : ' g'})`).join(' · ')}`}
              </p>
            </div>
            <table className="mt-3 w-full text-xs" data-testid="recipe-compare">
              <thead>
                <tr className="text-[10px] uppercase tracking-wider text-muted-foreground">
                  <th className="py-1 text-left font-semibold" />
                  <th className="py-1 text-right font-semibold">Meta</th>
                  <th className="py-1 text-right font-semibold">Esta receita</th>
                  <th className="py-1 text-right font-semibold">Diferença</th>
                </tr>
              </thead>
              <tbody>
                {([['kcal', 'Kcal', ''], ['p', 'Proteína', ' g'], ['c', 'Carbo', ' g'], ['g', 'Gordura', ' g']] as const).map(([k, label, unit]) => (
                  <tr key={k} className="border-t border-border/40">
                    <td className="py-1.5 font-semibold text-foreground">{label}</td>
                    <td className="py-1.5 text-right text-muted-foreground">{r(activeTarget[k])}{unit}</td>
                    <td className="py-1.5 text-right font-semibold text-foreground">{r(chosen.totals[k])}{unit}</td>
                    <td className="py-1.5 text-right text-muted-foreground">{signed(chosen.totals[k] - activeTarget[k], unit)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-4 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Ingredientes</p>
            <ul className="mt-1 space-y-1 text-xs" data-testid="recipe-ingredients">
              {(() => {
                const isBoost = (ref: MealOptionItem) => !!ref.foodId && detail.fit.option.items.some((i) => i.foodId === ref.foodId);
                const sideInput = (ref: MealOptionItem, k: number) => (
                    <Input type="text" inputMode="numeric" pattern="[0-9]*" aria-label={`Gramas de ${ref.name}`} className="h-9 w-16 px-2 text-right text-base md:text-base" value={sideText[k] ?? ''}
                      onChange={(event) => { const next = [...sideText]; next[k] = event.target.value; setSideText(next); setAdjustmentNote(null); setOpeningFit(null); }} />
                );
                const sideRemove = (ref: MealOptionItem, k: number) => (
                    <Button size="icon" variant="ghost" aria-label={`Remover ${ref.name}`} onClick={() => {
                      setSideRefs(sideRefs.filter((_, j) => j !== k)); setSideText(sideText.filter((_, j) => j !== k)); setAdjustmentNote(null); setOpeningFit(null);
                    }}><X className="h-4 w-4" /></Button>
                );
                return (
                  <>
                    {chosen.fit.option.items.slice(0, recipeCount).map((i, k) => {
                      const boostIdx = i.foodId ? sideRefs.findIndex((ref) => ref.foodId === i.foodId) : -1;
                      const extra = boostIdx >= 0 ? (sideItems[boostIdx]?.qtyGrams ?? 0) : 0;
                      return (
                        <li key={`${i.foodId ?? i.name}-${k}`} className="border-b border-border/30 pb-1" data-testid={boostIdx >= 0 ? 'recipe-boost' : undefined}>
                          <div className="flex justify-between gap-2">
                            <span className="min-w-0 text-foreground">{show(i.name)}</span>
                            <span className="shrink-0 whitespace-nowrap text-muted-foreground">{r(i.qtyGrams)} g · {r(i.macros.kcal)} kcal</span>
                          </div>
                          {boostIdx >= 0 && (
                            <div className="mt-1 flex flex-wrap items-center gap-1 text-[11px] text-muted-foreground">
                              <span>{r(Math.max(0, i.qtyGrams - extra))} g da receita {extra < 0 ? '−' : '+'}</span>
                              {sideInput(sideRefs[boostIdx], boostIdx)}
                              <span>{sideRefs[boostIdx].qtyGrams < 0 ? 'g a menos' : 'g a mais para bater a meta'}</span>
                              {sideRemove(sideRefs[boostIdx], boostIdx)}
                            </div>
                          )}
                        </li>
                      );
                    })}
                    {sideRefs.map((ref, k) => isBoost(ref) ? null : (
                      <li key={`side-${ref.foodId ?? ref.name}`} className="flex items-center justify-between gap-2 border-b border-border/30 pb-1" data-testid="recipe-side">
                        <span className="min-w-0 font-semibold text-foreground">+ {show(ref.name)}</span>
                        <span className="flex shrink-0 items-center gap-1 whitespace-nowrap text-muted-foreground">
                          {sideInput(ref, k)}
                          g · {r(sideItems[k]?.macros.kcal ?? 0)} kcal
                          {sideRemove(ref, k)}
                        </span>
                      </li>
                    ))}
                  </>
                );
              })()}
            </ul>
            {detail.fit.option.prep && (
              <>
                <p className="mt-4 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Modo de preparo</p>
                <p className="mt-1 whitespace-pre-line text-xs text-foreground" data-testid="recipe-prep">{show(detail.fit.option.prep)}</p>
              </>
            )}
            <Button className="mt-5 w-full" disabled={!chosen.ok} onClick={() => { if (chosen.ok) onSubstitute(chosen); }} data-testid="recipe-substitute">
              {!chosen.ok ? 'Não bate com esta refeição'
                : editing ? `Atualizar receita ${isToday ? 'de hoje' : `de ${dayLabel}`}`
                  : `Substituir ${art} ${shownName} ${isToday ? 'de hoje' : `de ${dayLabel}`}`}
            </Button>
            {!chosen.ok && triedAdjust && validAmount && chosen.fit.option.items.length > 0 && (
              <>
                <Button variant="outline" className="mt-2 w-full" onClick={() => onSubstitute(chosen)} data-testid="recipe-substitute-anyway">
                  Usar mesmo assim
                </Button>
                <p className="mt-1 text-center text-[11px] text-muted-foreground" data-testid="recipe-anyway-note">
                  Fica fora: {recipeShortfallText(chosen.totals, activeTarget)}.
                </p>
              </>
            )}
            <p className="mt-2 text-center text-[11px] text-muted-foreground">
              {isToday ? 'Troca só hoje.' : `Troca só neste dia (${dayLabel}).`} A tua dieta continua igual nos outros dias.
            </p>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
};

export default MealRecipesSheet;
