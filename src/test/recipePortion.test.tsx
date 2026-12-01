import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { StudentRecipe } from '@/lib/mealBank/studentRecipes';
import { buildFoodIndex } from '@/lib/nutritionEngine';
import { buildStudentMealContext } from '@/lib/mealBank';
import { adjustRecipeToTarget, initialRecipeQuantity, recipeDetailBase, recipeKcalFactor, recipeOutsideBands, recipePortionLabel, recipeTotalGrams, recipeWithComplement, scaleRecipePortion } from '@/lib/mealBank/recipePortion';

const recipe: StudentRecipe = {
  meal: { id: 'bolo', code: 'LT99', name: 'Bolo de aveia', slot: 'lanche_tarde', origin: 'BR', tags: [], prep: 'Assar.', active: true, items: [{ foodId: 'a', grams: 100, ordem: 0 }] },
  fit: { ok: false, issues: ['kcal'], sides: [], option: { source: 'bank', name: 'Bolo de aveia', prep: 'Assar.', items: [
    { foodId: 'a', name: 'Aveia', qtyGrams: 100, macros: { kcal: 200, p: 20, c: 30, g: 5 } },
  ] } },
  traits: { ovo: false, lactose: false, doce: true, salgado: false, pratico: false, receita: true },
  ok: false, totals: { kcal: 200, p: 20, c: 30, g: 5 }, diff: { kcal: -200, p: -20, c: -30, g: -5 },
};
const target = { kcal: 400, p: 40, c: 60, g: 10 };
const index = buildFoodIndex([{ id: 'a', name: 'Aveia', calories: 200, protein: 20, carbs: 30, fats: 5 }]);
let listedRecipe = recipe;
vi.mock('@/lib/mealBank/studentRecipes', async (original) => ({
  ...await original<typeof import('@/lib/mealBank/studentRecipes')>(), studentRecipesFor: () => [listedRecipe],
}));
import MealRecipesSheet from '@/components/diet/MealRecipesSheet';
afterEach(() => { cleanup(); listedRecipe = recipe; });

describe('Quantidade da receita no detalhe', () => {
  for (const [key, band] of [['kcal', 0.10], ['p', 0.25], ['c', 0.30], ['g', 0.40]] as const) {
    it(`${key}: aceita a faixa ${band * 100}% inclusive e rejeita fora`, () => {
      expect(recipeOutsideBands({ ...target, [key]: target[key] * (1 + band) }, target)).toEqual([]);
      expect(recipeOutsideBands({ ...target, [key]: target[key] * (1 - band) }, target)).toEqual([]);
      expect(recipeOutsideBands({ ...target, [key]: target[key] * (1 + band) + 0.01 }, target)).toEqual([key]);
      expect(recipeOutsideBands({ ...target, [key]: target[key] * (1 - band) - 0.01 }, target)).toEqual([key]);
    });
  }
  it('lista somente nutrientes fora das faixas, inclusive quando a meta é zero', () => {
    expect(recipeOutsideBands({ kcal: 400, p: 14, c: 62, g: 10 }, { ...target, p: 35, c: 40 })).toEqual(['p', 'c']);
    expect(recipeOutsideBands({ ...target, g: 1 }, { ...target, g: 0 })).toEqual(['g']);
  });
  it('escala proporcionalmente gramas/macros sem modificar a receita original', () => {
    const scaled = scaleRecipePortion(recipe, 1.5, target);
    expect(scaled.fit.option.items[0]).toMatchObject({ qtyGrams: 150, macros: { kcal: 300, p: 30, c: 45, g: 7.5 } });
    expect(recipeTotalGrams(scaled)).toBe(150);
    expect(recipe.fit.option.items[0].qtyGrams).toBe(100);
  });
  it('ajusta às kcal exatas mas não força aprovação dos macros', () => {
    const factor = recipeKcalFactor(recipe, target);
    expect(factor).toBe(2);
    expect(scaleRecipePortion(recipe, factor ?? 0, target).ok).toBe(true);
    expect(scaleRecipePortion(recipe, factor ?? 0, { ...target, p: 100 }).ok).toBe(false);
    expect(recipeKcalFactor({ ...recipe, totals: { ...recipe.totals, kcal: 0 } }, target)).toBeNull();
  });
  it('bolo e item 1 fatia usam fatias; demais usam porções', () => {
    expect(recipePortionLabel(recipe)).toBe('fatias');
    const other = { ...recipe, meal: { ...recipe.meal, name: 'Lanche' }, fit: { ...recipe.fit, option: { ...recipe.fit.option, name: 'Lanche' } } };
    expect(recipePortionLabel(other)).toBe('porções');
    expect(recipePortionLabel({ ...other, fit: { ...other.fit, option: { ...other.fit.option, items: [{ ...recipe.fit.option.items[0], name: 'Pão — 1 fatia' }] } } })).toBe('fatias');
  });
  it('quantidade inválida nunca habilita substituição', () => {
    for (const factor of [0, -1, NaN, Infinity]) expect(scaleRecipePortion(recipe, factor, target).ok).toBe(false);
  });
  it('abre receita incompatível, alterna unidade sem perder quantidade e envia as gramas escolhidas', () => {
    const onSubstitute = vi.fn();
    render(<MealRecipesSheet open onOpenChange={vi.fn()} mealName="Lanche" dayLabel="hoje" isToday target={target} slots={['lanche_tarde']} excludeCodes={[]} data={{ country: 'BR', index } as any} onSubstitute={onSubstitute} />);
    fireEvent.click(screen.getByRole('button', { name: 'Receita Bolo de aveia' }));
    expect(screen.getByLabelText('Quantidade em fatias')).toHaveValue('2');
    fireEvent.change(screen.getByLabelText('Quantidade em fatias'), { target: { value: '1' } });
    expect(screen.getByTestId('recipe-substitute')).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Aumentar quantidade' }));
    expect(screen.getByLabelText('Quantidade em fatias')).toHaveValue('1.5');
    fireEvent.click(screen.getByRole('button', { name: 'Gramas totais' }));
    expect(screen.getByLabelText('Quantidade em gramas')).toHaveValue('150');
    fireEvent.change(screen.getByLabelText('Quantidade em gramas'), { target: { value: '200,0' } });
    expect(screen.getByTestId('recipe-substitute')).toBeEnabled();
    fireEvent.click(screen.getByTestId('recipe-substitute'));
    expect(onSubstitute.mock.calls[0][0].fit.option.items[0].qtyGrams).toBe(200);
    expect(onSubstitute.mock.calls[0][0].totals).toEqual(target);
    fireEvent.click(screen.getByRole('button', { name: 'Fatias' }));
    fireEvent.change(screen.getByLabelText('Quantidade em fatias'), { target: { value: '1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Ajustar para bater' }));
    expect(screen.getByLabelText('Quantidade em fatias')).toHaveValue('2');
    expect(screen.getByTestId('recipe-substitute')).toBeEnabled();
  });
});

const rcFoods = [
  // Valores da tabela de alimentos da RC382, conferidos somente em leitura.
  { id: 'ovo', name: 'Ovo', calories: 143, protein: 12, carbs: 1, fats: 9 },
  { id: 'banana', name: 'Banana', calories: 89, protein: 1.1, carbs: 23, fats: 0.3 },
  { id: 'aveia', name: 'Aveia em flocos', calories: 352, protein: 14.53, carbs: 57.01, fats: 7.87 },
  { id: 'tamara', name: 'Tâmara seca', calories: 282, protein: 2.5, carbs: 75, fats: 0.4 },
  { id: 'canela', name: 'Canela em pó', calories: 261, protein: 4, carbs: 80, fats: 1 },
  { id: 'fermento', name: 'Fermento químico', calories: 0, protein: 0, carbs: 0, fats: 0 },
  { id: 'whey', name: 'Whey Protein Concentrado', calories: 400, protein: 75, carbs: 10, fats: 6 },
  { id: 'skyr', name: 'Skyr sem lactose', calories: 65, protein: 11, carbs: 4, fats: 0.2 },
];
const rcIndex = buildFoodIndex(rcFoods);
const rcTarget = { kcal: 431, p: 34, c: 45, g: 14 };
const rcRecipe: StudentRecipe = { ...recipe, meal: { ...recipe.meal, code: 'RC382', name: 'Bolo de banana com aveia e tâmaras', prep: 'Rende 8 fatias. Os gramas aqui são de 1 fatia.', items: [25, 67, 15, 7, 1, 1].map((grams, ordem) => ({ foodId: rcFoods[ordem].id, grams, ordem })) } };
const rcBase = recipeDetailBase(rcRecipe, rcIndex);
const rcFilters = { semOvo: false, semLactose: false, doce: false, salgado: false, pratico: false, countries: [] };

describe('RC382 — receita original e complemento', () => {
  it('1 fatia tem exatamente 116 g, ignorando a opção ajustada da lista', () => {
    expect(recipeTotalGrams(rcBase)).toBe(116);
    expect(rcBase.fit.option.items.map(i => i.qtyGrams)).toEqual([25, 67, 15, 7, 1, 1]);
    expect(rcBase.totals.kcal).toBeCloseTo(170.53);
    expect(initialRecipeQuantity(rcBase, rcTarget)).toBe(2.5);
  });
  it('3 fatias escalam todos os ingredientes no mesmo fator', () => {
    const scaled = scaleRecipePortion(rcBase, 3, rcTarget);
    expect(scaled.fit.option.items.map(i => i.qtyGrams)).toEqual([75, 201, 45, 21, 3, 3]);
    expect(recipeTotalGrams(scaled)).toBe(348);
    expect(scaled.totals.p).toBeCloseTo(rcBase.totals.p * 3);
  });
  it('350 g usa fator 350/116 na receita original', () => {
    const scaled = scaleRecipePortion(rcBase, 350 / 116, rcTarget);
    expect(recipeTotalGrams(scaled)).toBeCloseTo(350);
    scaled.fit.option.items.forEach((i, k) => expect(i.qtyGrams / rcBase.fit.option.items[k].qtyGrams).toBeCloseTo(350 / 116));
  });
  it('Ajustar com whey da ficha resulta em Bate e inclui acompanhamento na substituição', () => {
    const ctx = buildStudentMealContext({ alimentos: ['Whey', 'Skyr sem lactose'] });
    const result = adjustRecipeToTarget(rcBase, rcTarget, rcFoods, rcIndex, ctx, rcFilters);
    expect(result.side?.foodId).toBe('whey');
    expect(result.side?.qtyGrams).toBe(30);
    const chosen = recipeWithComplement(rcBase, result.factor, rcTarget, result.side);
    expect(chosen.ok).toBe(true);
    expect(recipeOutsideBands(chosen.totals, rcTarget)).toEqual([]);
    expect(chosen.fit.option.items.at(-1)).toEqual(result.side);
    expect(recipeWithComplement(rcBase, result.factor, rcTarget, null).ok).toBe(false);
  });
  it('sem lactose exclui whey comum e usa skyr sem lactose permitido', () => {
    const ctx = buildStudentMealContext({ alimentos: ['Whey', 'Skyr sem lactose'], restricoes: ['Intolerância à lactose'] });
    const lactoseTarget = { ...rcTarget, g: 10 };
    const result = adjustRecipeToTarget(rcBase, lactoseTarget, rcFoods, rcIndex, ctx, { ...rcFilters, semLactose: true });
    expect(result.side?.foodId).toBe('skyr');
    expect(recipeWithComplement(rcBase, result.factor, lactoseTarget, result.side).ok).toBe(true);
  });
  it('não adiciona alimentos fora da ficha; explica a proteína faltante', () => {
    const result = adjustRecipeToTarget(rcBase, rcTarget, rcFoods, rcIndex, buildStudentMealContext({ alimentos: ['Banana'] }), rcFilters);
    expect(result.side).toBeNull();
    expect(result.explanation).toContain('proteína');
    expect(result.explanation).toContain('Não há acompanhamento');
    expect(scaleRecipePortion(rcBase, result.factor, rcTarget).ok).toBe(false);
  });
  it('no detalhe, ajuste inclui whey no envio e remover recalcula aprovação/gramas', () => {
    listedRecipe = rcRecipe;
    const substitute = vi.fn();
    render(<MealRecipesSheet open onOpenChange={vi.fn()} mealName="Lanche da Tarde" dayLabel="hoje" isToday target={rcTarget} slots={['lanche_tarde']} excludeCodes={[]} data={{ country: 'BR', foods: rcFoods, index: rcIndex, ctx: buildStudentMealContext({ alimentos: ['Whey'] }) } as any} onSubstitute={substitute} />);
    fireEvent.click(screen.getByTestId('recipe-RC382'));
    expect(screen.getByLabelText('Quantidade em fatias')).toHaveValue('2.5');
    fireEvent.click(screen.getByRole('button', { name: 'Ajustar para bater' }));
    expect(screen.getByTestId('recipe-substitute')).toBeEnabled();
    expect(screen.getByTestId('recipe-ingredients')).toHaveTextContent('+ Whey');
    fireEvent.click(screen.getByTestId('recipe-substitute'));
    expect(substitute.mock.calls[0][0].fit.option.items.at(-1).foodId).toBe('whey');
    fireEvent.click(screen.getByRole('button', { name: 'Gramas totais' }));
    const total = Number((screen.getByLabelText('Quantidade em gramas') as HTMLInputElement).value);
    expect(total).toBeCloseTo(recipeTotalGrams(substitute.mock.calls[0][0]));
    fireEvent.click(screen.getByRole('button', { name: 'Remover acompanhamento' }));
    expect(screen.getByTestId('recipe-substitute')).toBeDisabled();
    expect(screen.getByTestId('recipe-ingredients')).not.toHaveTextContent('Whey');
  });
  it('digitação livre aceita vazio, vírgula e ponto e recalcula a cada tecla', () => {
    listedRecipe = rcRecipe;
    render(<MealRecipesSheet open onOpenChange={vi.fn()} mealName="Lanche" dayLabel="hoje" isToday target={rcTarget} slots={['lanche_tarde']} excludeCodes={[]} data={{ country: 'BR', index: rcIndex } as any} onSubstitute={vi.fn()} />);
    fireEvent.click(screen.getByTestId('recipe-RC382'));
    fireEvent.click(screen.getByRole('button', { name: 'Gramas totais' }));
    const input = screen.getByLabelText('Quantidade em gramas');
    for (const value of ['', '3', '35', '350', '350,', '350,5', '350.5']) {
      fireEvent.change(input, { target: { value } });
      expect(input).toHaveValue(value);
      const grams = Number(value.replace(',', '.'));
      const expectedKcal = Math.round(rcBase.totals.kcal * grams / 116);
      expect(screen.getByTestId('recipe-compare')).toHaveTextContent(String(expectedKcal));
      if (!value) expect(screen.getByTestId('recipe-substitute')).toBeDisabled();
    }
  });
});