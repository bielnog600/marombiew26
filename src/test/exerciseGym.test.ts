import { describe, expect, it } from 'vitest';
import {
  NO_GYM, canonicalGym, distinctGyms, gymKey, matchesGymFilter, readLastGym, suggestGyms, writeLastGym,
} from '@/lib/exerciseIdentify/gym';

const gyms = ['Lemonfit', 'Mr. Big'];

describe('ginásio do exercício', () => {
  it('compara sem maiúsculas, acento, ponto e espaços', () => {
    expect(gymKey('Mr. Big')).toBe(gymKey('  MR   BIG '));
    expect(gymKey('Ginásio Central')).toBe(gymKey('ginasio central'));
    expect(gymKey('  ')).toBe('');
  });

  it('lista os ginásios usados uma vez só, com a grafia mais usada', () => {
    const rows = [{ ginasio: 'Mr. Big' }, { ginasio: 'MR BIG' }, { ginasio: 'Mr. Big' }, { ginasio: null }, { ginasio: ' ' }, { ginasio: 'Lemonfit' }];
    expect(distinctGyms(rows)).toEqual(['Lemonfit', 'Mr. Big']);
  });

  it('sugere enquanto digita: "mr" mostra Mr. Big, "lemon" mostra Lemonfit', () => {
    expect(suggestGyms('mr', gyms)).toEqual(['Mr. Big']);
    expect(suggestGyms('lemon', gyms)).toEqual(['Lemonfit']);
    expect(suggestGyms('MRBIG', ['Mr. Big Porto', 'Lemonfit'])).toEqual(['Mr. Big Porto']);
    expect(suggestGyms('big', gyms)).toEqual(['Mr. Big']);
    expect(suggestGyms('xyz', gyms)).toEqual([]);
  });

  it('campo vazio mostra todos; ginásio já escolhido não se sugere', () => {
    expect(suggestGyms('', gyms)).toEqual(gyms);
    expect(suggestGyms('mr big', gyms)).toEqual([]);
  });

  it('ao salvar reaproveita a grafia existente e aceita ginásio novo', () => {
    expect(canonicalGym('MR BIG', gyms)).toBe('Mr. Big');
    expect(canonicalGym(' lemonfit ', gyms)).toBe('Lemonfit');
    expect(canonicalGym('  Fitness   Hut ', gyms)).toBe('Fitness Hut');
    expect(canonicalGym('   ', gyms)).toBeNull();
  });

  it('filtro: todos, um ginásio e sem ginásio', () => {
    expect(matchesGymFilter(null, '')).toBe(true);
    expect(matchesGymFilter('MR BIG', 'Mr. Big')).toBe(true);
    expect(matchesGymFilter('Lemonfit', 'Mr. Big')).toBe(false);
    expect(matchesGymFilter(null, 'Mr. Big')).toBe(false);
    expect(matchesGymFilter(null, NO_GYM)).toBe(true);
    expect(matchesGymFilter(' ', NO_GYM)).toBe(true);
    expect(matchesGymFilter('Lemonfit', NO_GYM)).toBe(false);
  });

  it('lembra o último ginásio por usuário e não quebra com armazenamento bloqueado', () => {
    const data = new Map<string, string>();
    const storage = {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => { data.set(k, v); },
      removeItem: (k: string) => { data.delete(k); },
    };
    writeLastGym('u1', 'Mr. Big', storage);
    expect(readLastGym('u1', storage)).toBe('Mr. Big');
    expect(readLastGym('u2', storage)).toBe('');
    writeLastGym('u1', null, storage);
    expect(readLastGym('u1', storage)).toBe('');
    const blocked = {
      getItem: () => { throw new Error('blocked'); },
      setItem: () => { throw new Error('blocked'); },
      removeItem: () => { throw new Error('blocked'); },
    };
    expect(readLastGym('u1', blocked)).toBe('');
    expect(() => writeLastGym('u1', 'X', blocked)).not.toThrow();
  });
});
