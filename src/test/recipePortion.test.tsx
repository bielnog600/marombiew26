import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { StudentRecipe } from '@/lib/mealBank/studentRecipes';
import { recipeKcalFactor, recipeOutsideBands, recipePortionLabel, recipeTotalGrams, scaleRecipePortion } from '@/lib/mealBank/recipePortion';

const recipe: StudentRecipe = {
  meal: { id: 'bolo', code: 'LT99', name: 'Bolo de aveia', slot: 'lanche_tarde', origin: 'BR', tags: [], prep: 'Assar.', active: true, items: [] },
  fit: { ok: false, issues: ['kcal'], sides: [], option: { source: 'bank', name: 'Bolo de aveia', prep: 'Assar.', items: [
    { foodId: 'a', name: 'Aveia', qtyGrams: 100, macros: { kcal: 200, p: 20, c: 30, g: 5 } },
  ] } },
  traits: { ovo: false, lactose: false, doce: true, salgado: false, pratico: false, receita: true },
  ok: false, totals: { kcal: 200, p: 20, c: 30, g: 5 }, diff: { kcal: -200, p: -20, c: -30, g: -5 },
};
const target = { kcal: 400, p: 40, c: 60, g: 10 };
vi.mock('@/lib/mealBank/studentRecipes', async (original) => ({
  ...await original<typeof import('@/lib/mealBank/studentRecipes')>(), studentRecipesFor: () => [recipe],
}));
import MealRecipesSheet from '@/components/diet/MealRecipesSheet';
afterEach(cleanup);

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
    render(<MealRecipesSheet open onOpenChange={vi.fn()} mealName="Lanche" dayLabel="hoje" isToday target={target} slots={['lanche_tarde']} excludeCodes={[]} data={{ country: 'BR' } as any} onSubstitute={onSubstitute} />);
    fireEvent.click(screen.getByRole('button', { name: 'Receita Bolo de aveia' }));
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