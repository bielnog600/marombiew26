import { describe, it, expect } from 'vitest';
import { XP_LEVELS, canShowFreeMeal, discountEuros, discountFor, levelForXp, nextLevel } from '@/lib/xpLevels';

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
    expect(discountEuros('platina', 360)).toBe(10.8);
    expect(discountEuros('diamante', 360)).toBe(18);
    expect(discountEuros('platina', 60)).toBe(1.8);
    expect(discountEuros('diamante', 60)).toBe(3);
    expect(discountEuros('platina', 1000)).toBe(20);
    expect(discountEuros('diamante', 1000)).toBe(25);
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
    expect(discountFor('platina', 2).pct).toBe(3);
    expect(discountFor('platina', 3)).toEqual({ pct: 4, cap: 25, boosted: true });
    expect(discountEuros('platina', 360, 3)).toBe(14.4);
    expect(discountEuros('platina', 1000, 3)).toBe(25);
    expect(discountEuros('platina', 360, 0)).toBe(10.8);
    expect(discountFor('ouro', 5).pct).toBe(0);
  });
  it('Platina tem desconto base de 3%', () => {
    expect(levelForXp(450).discountPct).toBe(3);
    expect(discountFor('platina').pct).toBe(3);
  });
  it('Diamante tem 5%, mesmo com 3 ou mais meses de constância', () => {
    expect(levelForXp(520).discountPct).toBe(5);
    expect(discountFor('diamante', 2)).toEqual({ pct: 5, cap: 25, boosted: false });
    expect(discountFor('diamante', 3)).toEqual({ pct: 5, cap: 30, boosted: true });
    expect(discountEuros('diamante', 360, 3)).toBe(18);
    expect(discountEuros('diamante', 1000, 3)).toBe(30);
  });
  it('nenhum nível ou sequência pode ultrapassar 5%', () => {
    for (const level of XP_LEVELS) {
      for (const streak of [0, 1, 2, 3, 4, 12, 120]) {
        expect(discountFor(level.key, streak).pct).toBeLessThanOrEqual(5);
      }
    }
    expect(discountFor('desconhecido', 120).pct).toBe(0);
  });
});
