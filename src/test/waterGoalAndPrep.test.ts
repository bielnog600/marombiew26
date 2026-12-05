import { describe, it, expect } from 'vitest';
import { waterGoalMlFor } from '@/hooks/useDailyTracking';
import { prepMatchesFoods } from '@/lib/studentMealDisplay';

describe('meta de água', () => {
  it('35 ml/kg, +500 ml no treino, múltiplo de 250, 2–4,5 L', () => {
    expect(waterGoalMlFor(97, false)).toBe(3500);
    expect(waterGoalMlFor(97, true)).toBe(4000);
    expect(waterGoalMlFor(60, false)).toBe(2000);
    expect(waterGoalMlFor(60, true)).toBe(2500);
    expect(waterGoalMlFor(40, false)).toBe(2000);
    expect(waterGoalMlFor(150, true)).toBe(4500);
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
