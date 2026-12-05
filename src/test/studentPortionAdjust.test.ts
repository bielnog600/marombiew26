import { describe, it, expect } from 'vitest';
import { adjustStudentPortions } from '@/lib/studentPortionAdjust';
import { carbDayTargetSanityIssues } from '@/lib/carbCycling';

const f = (name: string, qty: string, kcal: number, p: number, c: number, g: number) =>
  ({ food: name, qty, kcal: String(kcal), p: String(p), c: String(c), g: String(g) }) as any;

describe('Ajustar Dieta do aluno', () => {
  const meals = [
    { name: 'Café', time: '07:00', foods: [f('Ovo', '2 unidades', 140, 12, 1, 10)] },
    { name: 'Almoço', time: '12:00', foods: [f('Frango', '100 g', 165, 31, 0, 4), f('Arroz', '100 g', 130, 3, 28, 0)] },
  ] as any;

  it('mantém alimentos, respeita refeição concluída, arredonda e limita', () => {
    const r = adjustStudentPortions({ meals, lockedMealIndexes: [0], target: { kcal: 600, p: 55, c: 50, g: 14 } });
    expect(r.meals[0]).toBe(meals[0]);
    expect(r.meals[1].foods.map((x: any) => x.food)).toEqual(['Frango', 'Arroz']);
    r.meals[1].foods.forEach((x: any) => {
      const n = parseInt(x.qty);
      expect(n % 5).toBe(0);
      expect(n).toBeGreaterThanOrEqual(50);
      expect(n).toBeLessThanOrEqual(200);
    });
  });

  it('avisa e sugere troca quando não fecha', () => {
    const choc = [{ name: 'Lanche', foods: [f('Chocolate', '30 g', 160, 2, 17, 9)] }] as any;
    const r = adjustStudentPortions({ meals: choc, lockedMealIndexes: [], target: { kcal: 300, p: 40, c: 20, g: 5 } });
    expect(r.ok).toBe(false);
    expect(r.suggestions.join(' ')).toMatch(/Chocolate/);
  });
});

describe('sanidade do ciclo de carbo', () => {
  it('bloqueia gordura absurda', () => {
    expect(carbDayTargetSanityIssues({ kcal: 3203, p: 176, c: 132, g: 219 }, 88, 3310).join()).toMatch(/Gordura/);
  });
});

describe('Ajustar Dieta — limites de porção', () => {
  const meal = (name: string, foods: Array<[string, string, number, number, number, number]>) => ({
    name, foods: foods.map(([food, qty, kcal, p, c, g]) => ({ food, qty, kcal: String(kcal), p: String(p), c: String(c), g: String(g) })),
  }) as any;
  const meals = [
    meal('Café', [
      ['Whey Protein Isolado', '30 g', 114, 27, 1, 0.5],
      ['Ovos mexidos', '164.2 g', 245, 20, 2, 17],
      ['Café', '150 g', 3, 0.2, 0, 0],
      ['Bebida de aveia', '300 ml', 135, 1, 22, 4],
    ]),
  ];

  it('nunca passa de 1,5× nem do teto (whey 40 g) e não mexe no café', () => {
    const r = adjustStudentPortions({ meals, lockedMealIndexes: [], target: { kcal: 1200, p: 120, c: 80, g: 40 } });
    const q = (n: string) => Number(String(r.meals[0].foods.find((f: any) => f.food === n)!.qty).match(/[\d.]+/)![0]);
    expect(q('Whey Protein Isolado')).toBeLessThanOrEqual(40);
    expect(q('Bebida de aveia')).toBeLessThanOrEqual(450);
    expect(q('Ovos mexidos')).toBeLessThanOrEqual(164.2 * 1.5);
    expect(r.meals[0].foods[2].qty).toBe('150 g');
    expect(r.changes.some((c) => c.foodName === 'Café')).toBe(false);
  });

  it('whey já acima do teto pode reduzir, nunca aumentar', () => {
    const m = [meal('Lanche', [['Whey Protein Isolado', '73 g', 277, 66, 2, 1]])];
    const r = adjustStudentPortions({ meals: m, lockedMealIndexes: [], target: { kcal: 600, p: 140, c: 5, g: 2 } });
    expect(Number(String(r.meals[0].foods[0].qty).match(/[\d.]+/)![0])).toBeLessThanOrEqual(73);
  });

  it('preview com gramas inteiras', () => {
    const r = adjustStudentPortions({ meals, lockedMealIndexes: [], target: { kcal: 400, p: 40, c: 20, g: 10 } });
    r.changes.forEach((c) => { expect(c.before).not.toMatch(/\d\.\d/); expect(c.after).not.toMatch(/\d\.\d/); });
  });
});
