import { describe, it, expect } from 'vitest';
import { canShowFreeMeal, discountEuros, discountFor, levelForXp, nextLevel } from '@/lib/xpLevels';

describe('níveis do mês', () => {
  it('limiares', () => {
    expect(levelForXp(0).key).toBe('bronze');
    expect(levelForXp(199).key).toBe('bronze');
    expect(levelForXp(200).key).toBe('prata');
    expect(levelForXp(350).key).toBe('ouro');
    expect(levelForXp(450).key).toBe('platina');
    expect(levelForXp(520).key).toBe('diamante');
  });
  it('faltam XP para o próximo', () => {
    expect(nextLevel(270)?.missing).toBe(80);
    expect(nextLevel(270)?.level.key).toBe('ouro');
    expect(nextLevel(600)).toBeNull();
  });
  it('desconto com teto', () => {
    expect(discountEuros('platina', 360)).toBe(18);
    expect(discountEuros('diamante', 360)).toBe(25);
    expect(discountEuros('platina', 60)).toBe(3);
    expect(discountEuros('diamante', 60)).toBe(6);
    expect(discountEuros('platina', 1000)).toBe(20);
    expect(discountEuros('ouro', 360)).toBe(0);
  });
  it('refeição livre só no fim de semana, com nível e sem bloqueio', () => {
    const sat = new Date(2026, 11, 12), sun = new Date(2026, 11, 13), mon = new Date(2026, 11, 14);
    expect(canShowFreeMeal({ benefitLevel: 'ouro', date: sat })).toBe(true);
    expect(canShowFreeMeal({ benefitLevel: 'diamante', date: sun })).toBe(true);
    expect(canShowFreeMeal({ benefitLevel: 'ouro', date: mon })).toBe(false);
    expect(canShowFreeMeal({ benefitLevel: 'prata', date: sat })).toBe(false);
    expect(canShowFreeMeal({ benefitLevel: 'ouro', blocked: true, date: sat })).toBe(false);
    expect(canShowFreeMeal({ benefitLevel: 'ouro', usedThisWeek: true, date: sun })).toBe(false);
  });
  it('bônus de constância a partir de 3 meses seguidos em Platina+', () => {
    expect(discountFor('platina', 2).pct).toBe(5);
    expect(discountFor('platina', 3)).toEqual({ pct: 8, cap: 25, boosted: true });
    expect(discountFor('diamante', 4)).toEqual({ pct: 12, cap: 30, boosted: true });
    expect(discountEuros('platina', 360, 3)).toBe(25);
    expect(discountEuros('diamante', 360, 3)).toBe(30);
    expect(discountEuros('diamante', 100, 3)).toBe(12);
    expect(discountEuros('platina', 360, 0)).toBe(18);
    expect(discountFor('ouro', 5).pct).toBe(0);
  });
});
