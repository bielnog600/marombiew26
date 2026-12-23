import { describe, expect, it } from 'vitest';
import { applyKeypadKey } from '@/lib/assessmentKeypad';

describe('teclado da avaliação', () => {
  it('digita número com vírgula virando ponto', () => {
    let v = '';
    for (const k of ['1', '2', ',', '5'] as const) v = applyKeypadKey(v, k);
    expect(v).toBe('12.5');
    expect(applyKeypadKey(v, ',')).toBe('12.5');
    expect(applyKeypadKey(v, 'back')).toBe('12.');
    expect(applyKeypadKey(v, 'clear')).toBe('');
    expect(applyKeypadKey('', ',')).toBe('0.');
    expect(applyKeypadKey('0', '7')).toBe('7');
    expect(applyKeypadKey('12,3', '4')).toBe('12.34');
  });
});
