import { describe, it, expect } from 'vitest';
import { waterGoalMlFor } from '@/hooks/useDailyTracking';
import { pickLatestWeight } from '@/lib/latestWeight';
import { prepMatchesFoods } from '@/lib/studentMealDisplay';

describe('meta de água', () => {
  it('50 ml/kg, +500 ml no treino, múltiplo de 250, mínimo 2 L, sem teto', () => {
    expect(waterGoalMlFor(97, false)).toBe(4750);
    expect(waterGoalMlFor(97, true)).toBe(5250);
    expect(waterGoalMlFor(60, false)).toBe(3000);
    expect(waterGoalMlFor(60, true)).toBe(3500);
    expect(waterGoalMlFor(47, false)).toBe(2250);
    expect(waterGoalMlFor(30, false)).toBe(2000);
    expect(waterGoalMlFor(150, true)).toBe(8000);
  });
  it('casos reais', () => {
    expect(waterGoalMlFor(84, false)).toBe(4250);
    expect(waterGoalMlFor(80.3, false)).toBe(4000);
    expect(waterGoalMlFor(94.4, false)).toBe(4750);
    expect(waterGoalMlFor(54.6, false)).toBe(2750);
  });
  it('peso mais recente entre pesagem e avaliação', () => {
    expect(pickLatestWeight({ kg: 84, date: '2026-11-12' }, null)).toBe(84);
    expect(pickLatestWeight({ kg: 94.4, date: '2026-11-20' }, { kg: 102.4, date: '2026-09-03T10:00:00Z' })).toBe(94.4);
    expect(pickLatestWeight({ kg: 54.6, date: '2026-10-30' }, { kg: 59.8, date: '2026-02-10' })).toBe(54.6);
    expect(pickLatestWeight({ kg: 70, date: '2026-01-01' }, { kg: 72, date: '2026-03-01' })).toBe(72);
    expect(pickLatestWeight(null, null)).toBeNull();
  });
});

describe('Como preparar', () => {
  const bowl = [{ name: 'Quinoa cozida' }, { name: 'Grão-de-bico' }, { name: 'Frango em cubos' }];
  it('mostra quando os alimentos são os da opção', () => {
    expect(prepMatchesFoods(bowl, [{ name: 'quinoa cozida' }, { name: 'Grao-de-bico' }, { name: 'Frango em cubos' }])).toBe(true);
  });
  it('esconde quando o aluno trocou os alimentos', () => {
    expect(prepMatchesFoods(bowl, [{ name: 'Ovo inteiro cozido' }, { name: 'Pepino' }, { name: 'Banana' }])).toBe(false);
  });
});
