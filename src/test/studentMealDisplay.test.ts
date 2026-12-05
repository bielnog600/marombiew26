import { describe, expect, it } from 'vitest';
import { displayedMealMacros, displayedDayMacros, displayedDayDifference, recipeCurrentMacros, integerFoodGrams, displayedGrams, mealSummaryFoods } from '@/lib/studentMealDisplay';

const f = (food: string, kcal: number, p = 0, c = 0, g = 0, qty = '100 g') =>
  ({ food, qty, kcal: String(kcal), p: String(p), c: String(c), g: String(g) });
const breakfast = { name: 'Café', foods: [f('Ovo', 233), f('Clara', 26), f('Mamão', 69, 1, 17.4), f('Morango', 19), f('Chia', 73)] };

describe('Números atuais da dieta do aluno', () => {
  it('o resumo seleciona os alimentos atuais, não os nomes da opção original', () => {
    const current = { name: 'Almoço', foods: [f('Peito de frango grelhado', 223), f('Arroz basmati', 145), f('Feijão carioca', 38), f('Salada', 26), f('Azeite', 44)],
      options: [{ name: 'Frango desfiado, Arroz branco cozido e Legumes cozidos variados' }] };
    expect(mealSummaryFoods(current)).toEqual(['Peito de frango grelhado', 'Arroz basmati', 'Feijão carioca']);
    expect(displayedMealMacros(current).kcal).toBe(476);
  });
  it('soma os cinco itens do café, incluindo as 69 kcal do mamão', () => {
    expect(displayedMealMacros(breakfast).kcal).toBe(420);
    expect(displayedMealMacros(breakfast).c).toBe(17.4);
    expect(recipeCurrentMacros(breakfast, { kcal: 420, p: 29, c: 30, g: 22 }, false)).toBeNull();
  });
  it('só compara uma refeição editada/pesada se a diferença ultrapassa 1 kcal', () => {
    const target = { kcal: 451, p: 41, c: 45, g: 12.5 };
    const edited = { name: 'Almoço', foods: [f('Frango', 200), f('Arroz', 184)] };
    expect(recipeCurrentMacros(edited, target, false)).toBeNull();
    expect(recipeCurrentMacros(edited, target, true)?.kcal).toBe(384);
    expect(recipeCurrentMacros({ name: 'Almoço', foods: [f('Frango', 450)] }, target, true)).toBeNull();
  });
  it('diferença diária é a soma dos mesmos valores dos cards: 1685 − 1690 = −5', () => {
    const meals = [420, 189, 476, 279, 321].map(kcal => ({ name: 'Refeição', foods: [f('Alimento', kcal + 0.1)] }));
    expect(displayedDayMacros(meals).kcal).toBe(1685);
    expect(displayedDayMacros(meals).kcal - 1690).toBe(-5);
    expect(displayedDayDifference(meals, 1690)).toBeNull();
    expect(displayedDayDifference(meals, 1735)).toBeNull();
    expect(displayedDayDifference(meals, 1736)).toBe(-51);
  });
  it('quantidades fracionárias são exibidas e gravadas em gramas inteiras sem mudar unidades', () => {
    expect(displayedGrams('53.9 g')).toBe('54 g');
    expect(integerFoodGrams(f('Banana', 48, 0, 0, 0, '53.9 g')).qty).toBe('54 g');
    expect(integerFoodGrams(f('Pão', 60, 0, 0, 0, '23,3 g')).qty).toBe('23 g');
    expect(integerFoodGrams(f('Ovo', 60, 0, 0, 0, '0,5 unidade')).qty).toBe('0,5 unidade');
    expect(displayedMealMacros({ name: 'Receita', foods: [f('Aveia', 140.8, 5.84, 23.36, 2.49)] })).toEqual({ kcal: 141, p: 5.8, c: 23.4, g: 2.5 });
  });
});