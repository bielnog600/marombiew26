import { describe, it, expect } from 'vitest';
import { applyPlanDecisions, allPlanFoodsDecided, foodGroupOf, isSwappedWeighLog, suggestPlanDecisions } from './planFoodDecisions';
import { replaceMealWithScan } from './scanApply';
import { adminMealLogView } from '@/lib/adminActivityMeals';
import { dayMealFoodsFromLog, type PlannedMeal, type WeighedItem } from './index';

// Jantar real da Mara Silva (05/12).
const pf = (alimento: string, gramas: number, kcal: number, p: number, c: number, g: number) => ({ alimento, gramas, qty: `${gramas} g`, kcal, p, c, g });
const planned: PlannedMeal = {
  nome: 'Jantar', horario: '20:30', kcal: 597, p: 0, c: 0, g: 0,
  alimentos: [pf('Alcatra de novilho grelhada (PT)', 150, 269, 45, 0, 9.8), pf('Batata-doce assada', 120, 108, 2.4, 24.8, 0.2), pf('Alface', 60, 8, 0.5, 1.8, 0.1), pf('Abobrinha refogada', 100, 17, 1.2, 3.1, 0.3), pf('Abacate', 100, 160, 2, 8.5, 14.7), pf('Beringela assada', 100, 35, 1, 8, 0.2)],
};
const est = (alimento: string, gramas: number, kcal: number, p: number, c: number, g: number): WeighedItem => ({ alimento, food_id: null, gramas, kcal, p, c, g, foto_url: null, editado_pelo_aluno: false, origem: 'estimado' });
const scanned = [est('Ovo', 110, 160, 13.8, 1, 11), est('Sardinha assada', 60, 130, 15, 0, 7.5), est('Linguiça', 50, 150, 7, 1, 13), est('Uva-passa', 8, 24, 0.2, 6.3, 0)];

describe('E os alimentos do plano?', () => {
  const items = replaceMealWithScan(planned, scanned).items;

  it('sugere "Troquei por" no mesmo grupo e não decide o resto', () => {
    expect(foodGroupOf('Linguiça')).toBe('proteina');
    const s = suggestPlanDecisions(planned, items);
    expect(s[0]).toEqual({ kind: 'troquei', itemIndex: 0 }); // Alcatra ← Ovo
    expect(s[1]).toEqual({ kind: 'troquei', itemIndex: 3 }); // Batata-doce ← Uva-passa
    expect(s[2]).toBeUndefined();
    expect(allPlanFoodsDecided(planned, items, s)).toBe(false);
  });

  it('aplica Comi / Troquei / Não comi e recalcula o total', () => {
    const r = applyPlanDecisions(planned, items, {
      0: { kind: 'troquei', itemIndex: 0 }, 1: { kind: 'comi' }, 2: { kind: 'comi' }, 3: { kind: 'nao_comi' }, 4: { kind: 'nao_comi' }, 5: { kind: 'nao_comi' },
    });
    expect(r.choices).toEqual({ 0: 'nao_comeu', 1: 'comeu_sem_pesar', 2: 'comeu_sem_pesar', 3: 'nao_comeu', 4: 'nao_comeu', 5: 'nao_comeu' });
    expect(r.items[0].substituiu).toEqual({ indice_plano: 0, alimento: 'Alcatra de novilho grelhada (PT)' });
    expect(r.items[1].extra).toBe(true);
    expect(r.totals.kcal).toBe(160 + 130 + 150 + 24 + 108 + 8);
  });
});

describe('admin: registro com "não comeu"', () => {
  const r = replaceMealWithScan(planned, scanned);
  const log = { id: 'x', log_date: '2026-12-05', meal_index: 3, items: r.items, unweighed: Object.keys(r.choices).map((k) => ({ ...planned.alimentos[+k], indice_plano: +k, escolha: 'nao_comeu' as const })), planned, created_at: '' };

  it('marca não comeu, mantém extras como "A mais" e avisa refeição trocada', () => {
    const foods = dayMealFoodsFromLog(log);
    const view = adminMealLogView(planned.alimentos.map((a) => ({ food: a.alimento, qty: a.qty, kcal: String(a.kcal) })), foods);
    expect(view.rows.filter((x) => x.notEaten)).toHaveLength(6);
    expect(view.changes.map((c) => c.kind)).toEqual(['added', 'added', 'added', 'added']);
    expect(view.swapped).toBe(true);
    expect(isSwappedWeighLog(log)).toBe(true);
  });

  it('sem trocas não há aviso', () => {
    const foods = dayMealFoodsFromLog({ ...log, items: [], unweighed: [] });
    expect(adminMealLogView([], foods).swapped).toBe(false);
  });
});
