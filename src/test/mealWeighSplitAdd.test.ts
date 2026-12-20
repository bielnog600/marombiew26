import { describe, it, expect } from 'vitest';
import { addManualWeighedItem, splitWeighedItem } from '@/lib/mealWeigh/editItems';
import type { WeighFood, WeighedItem } from '@/lib/mealWeigh';

const food = (name: string, kcal: number, p: number, c: number, g: number): WeighFood => ({ id: `id-${name}`, name, calories: kcal, protein: p, carbs: c, fats: g, portion_size: 100 } as WeighFood);

describe('Editar pesagem: separar prato e adicionar alimento', () => {
  const pizza = { alimento: 'Pizza de bresaola', food_id: 'pz', gramas: 480, kcal: 1200, p: 68, c: 128, g: 42, origem: 'estimado', substituiu: { alimento: 'Atum em água', indice_plano: 0 } } as WeighedItem;
  const arroz = { alimento: 'Arroz', food_id: 'ar', gramas: 100, kcal: 130, p: 2.5, c: 28, g: 0.3, origem: 'manual' } as WeighedItem;

  it('prato vira um item por ingrediente, no mesmo lugar, com fotos alinhadas', () => {
    const out = splitWeighedItem([arroz, pizza], ['a', 'foto-pizza'], 1, [
      { food: food('Massa de pizza assada', 270, 9, 50, 3), grams: 270 },
      { food: food('Bresaola', 151, 32, 0.5, 2.6), grams: 70 },
    ]);
    expect(out.items.map((i) => i.alimento)).toEqual(['Arroz', 'Massa de pizza assada', 'Bresaola']);
    expect(out.photos).toEqual(['a', 'foto-pizza', 'foto-pizza']);
    expect(out.items[1]).toMatchObject({ gramas: 270, origem: 'estimado', substituiu: { alimento: 'Atum em água' } });
    expect(out.items[2].substituiu).toBeUndefined();
    expect(out.items[2].p).toBeCloseTo(22.4, 1);
  });

  it('adicionar alimento à mão entra no fim, como informado', () => {
    const out = addManualWeighedItem([arroz], ['a'], { food: food('Mozzarella', 280, 22, 2, 20), grams: 50, planIndex: null });
    expect(out.items).toHaveLength(2);
    expect(out.items[1]).toMatchObject({ alimento: 'Mozzarella', gramas: 50, origem: 'manual', kcal: 140 });
    expect(out.photos).toEqual(['a', '']);
  });
});
