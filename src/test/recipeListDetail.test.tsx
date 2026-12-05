import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import fixture from './fixtures/recipeListBank.json';
import { buildFoodIndex } from '@/lib/nutritionEngine';
import { buildStudentMealContext, type BankMeal, type MealSlot } from '@/lib/mealBank';
import { defaultRecipeFilters, studentRecipesFor } from '@/lib/mealBank/studentRecipes';
import { recipeDetailBase, recipeEditState, recipeWithComplement } from '@/lib/mealBank/recipePortion';
import MealRecipesSheet from '@/components/diet/MealRecipesSheet';

const bank = fixture.bank as BankMeal[];
const foods = fixture.foods.map(f => ({ ...f, calories: Number(f.calories), protein: Number(f.protein), carbs: Number(f.carbs), fats: Number(f.fats) }));
const index = buildFoodIndex(foods);
const ctx = buildStudentMealContext({ alimentos: fixture.foods.map(f => f.name) });
const filters = { ...defaultRecipeFilters('BR'), countries: [] };
const data = { bank, index, foods, ctx, country: 'BR' as const };
// Saturday's published totals, read-only; no student identifiers or private records in the fixture.
const meals: Array<{ name: string; slot: MealSlot; target: { kcal: number; p: number; c: number; g: number } }> = [
  { name: 'Café', slot: 'cafe_manha', target: { kcal: 764, p: 53.7, c: 71.4, g: 30.5 } },
  { name: 'Almoço', slot: 'almoco', target: { kcal: 809, p: 70.2, c: 84.2, g: 20.3 } },
  { name: 'Lanche', slot: 'lanche_tarde', target: { kcal: 374, p: 32.9, c: 31.8, g: 13.8 } },
  { name: 'Jantar', slot: 'jantar', target: { kcal: 505, p: 49.9, c: 70.6, g: 1.9 } },
];
afterEach(cleanup);

describe('Receitas reais — detalhe reproduz a lista', () => {
  for (const meal of meals) {
    it(`${meal.name}: mesmas gramas e kcal/P/C/G para cada receita, inclusive as que batem`, () => {
      const recipes = studentRecipesFor({ bank, index, ctx, slots: [meal.slot], target: meal.target, filters });
      expect(recipes.length).toBeGreaterThan(0);
      for (const rec of recipes) {
        const base = recipeDetailBase(rec, index);
        const state = recipeEditState(base, rec.fit.option.items);
        expect(state.factor * 4 % 1).toBe(0);
        const detail = recipeWithComplement(base, state.factor, meal.target, state.sides);
        expect(new Set(detail.fit.option.items.map(i => i.foodId)).size).toBe(detail.fit.option.items.length);
        const source = new Map(rec.fit.option.items.map(i => [i.foodId, i.qtyGrams]));
        for (const i of detail.fit.option.items) {
          expect(i.qtyGrams).toBe(source.get(i.foodId) ?? 0);
          expect(Number.isInteger(i.qtyGrams)).toBe(true);
          expect(i.qtyGrams).toBeGreaterThanOrEqual(0);
        }
        for (const key of ['kcal', 'p', 'c', 'g'] as const) expect(Math.abs(detail.totals[key] - rec.totals[key])).toBeLessThanOrEqual(1);
        // Initial status is tested through the sheet below: it retains the list's
        // unrounded fit rather than judging rounded per-item display snapshots again.
      }
    });
  }

  it('abrir um card Bate envia exatamente seus itens/macros e continua Bate na tela', () => {
    let checked = 0;
    for (const meal of meals) {
      const recipes = studentRecipesFor({ bank, index, ctx, slots: [meal.slot], target: meal.target, filters: defaultRecipeFilters('BR') }).filter(r => r.ok);
      for (const rec of recipes) {
        const substitute = vi.fn();
        render(<MealRecipesSheet open onOpenChange={vi.fn()} mealName={meal.name} dayLabel="hoje" isToday target={meal.target} slots={[meal.slot]} excludeCodes={[]} data={data} onSubstitute={substitute} />);
        expect(within(screen.getByTestId(`recipe-${rec.meal.code}`)).getByTestId('recipe-fits')).toBeInTheDocument();
        fireEvent.click(screen.getByTestId(`recipe-${rec.meal.code}`));
        expect(screen.getByTestId('recipe-substitute')).toBeEnabled();
        fireEvent.click(screen.getByTestId('recipe-substitute'));
        const sent = substitute.mock.calls[0][0];
        expect(sent.fit.option.items.map((i: { foodId: string; qtyGrams: number }) => [i.foodId, i.qtyGrams])).toEqual(rec.fit.option.items.map(i => [i.foodId, i.qtyGrams]));
        for (const key of ['kcal', 'p', 'c', 'g'] as const) expect(Math.abs(sent.totals[key] - rec.totals[key])).toBeLessThanOrEqual(1);
        checked++; cleanup();
      }
    }
    expect(checked).toBeGreaterThan(0);
  });
});