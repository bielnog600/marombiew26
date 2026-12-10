import { describe, expect, it } from 'vitest';
import { checkExerciseName, nextFamilyName, splitSerial } from '@/lib/exerciseIdentify/nameFamily';

const list = (...names: string[]) => names.map((nome, i) => ({ id: `e${i}`, nome }));

describe('nome do exercício: normalização e número de série', () => {
  it('ignora acento, maiúsculas, ponto e espaços a mais', () => {
    expect(splitSerial('puxada  alta art 2').key).toBe(splitSerial('PUXADA ALTA ART. 2').key);
    expect(splitSerial('REMADA NEUTRA MAQ.2')).toEqual({ key: 'REMADA NEUTRA MAQ 2', base: 'REMADA NEUTRA MAQ', number: 2 });
    expect(splitSerial('Elevação Pélvica 2').base).toBe('ELEVACAO PELVICA');
  });
  it('só o número do fim é série; número no meio ou grande faz parte do nome', () => {
    expect(splitSerial('LEG PRESS 45 ART')).toEqual({ key: 'LEG PRESS 45 ART', base: 'LEG PRESS 45 ART', number: null });
    expect(splitSerial('LEG 180')).toEqual({ key: 'LEG 180', base: 'LEG 180', number: null });
    expect(splitSerial('2').number).toBeNull();
  });
});

describe('próximo número da família', () => {
  it('MOBILIDADE QUADRIL 3..9 → 10', () => {
    const ex = list(...[3, 4, 5, 6, 7, 8, 9].map((n) => `MOBILIDADE QUADRIL ${n}`));
    expect(nextFamilyName(ex)).toBe('MOBILIDADE QUADRIL 10');
    expect(checkExerciseName('mobilidade quadril', ex).next).toBe('MOBILIDADE QUADRIL 10');
  });
  it('AFUNDO SMITH 2 e 3 + base AFUNDO SMITH → 4', () => {
    const c = checkExerciseName('AFUNDO SMITH', list('AFUNDO SMITH 2', 'AFUNDO SMITH 3'));
    expect(c.exact).toBeNull();
    expect(c.family.map((f) => f.nome)).toEqual(['AFUNDO SMITH 2', 'AFUNDO SMITH 3']);
    expect(c.next).toBe('AFUNDO SMITH 4');
  });
  it('só a base sem número → BASE 2', () => {
    const c = checkExerciseName('prancha', list('PRANCHA'));
    expect(c.exact?.nome).toBe('PRANCHA');
    expect(c.next).toBe('PRANCHA 2');
  });
  it('mantém o formato dos existentes (com ponto) e trata "ART 2" = "ART. 2"', () => {
    const ex = list('PUXADA ALTA ART', 'PUXADA ALTA ART. 2');
    for (const typed of ['PUXADA ALTA ART', 'PUXADA ALTA ART 2', 'puxada alta art. 2']) {
      const c = checkExerciseName(typed, ex);
      expect(c.exact).not.toBeNull();
      expect(c.family.map((f) => f.nome)).toEqual(['PUXADA ALTA ART', 'PUXADA ALTA ART. 2']);
      expect(c.next).toBe('PUXADA ALTA ART. 3');
    }
    expect(nextFamilyName(list('REMADA NEUTRA MAQ.2'))).toBe('REMADA NEUTRA MAQ.3');
  });
  it('número livre digitado não recebe sugestão, mas a família aparece', () => {
    const c = checkExerciseName('PUXADA ALTA ART. 3', list('PUXADA ALTA ART', 'PUXADA ALTA ART. 2'));
    expect(c.exact).toBeNull();
    expect(c.family).toHaveLength(2);
    expect(c.next).toBeNull();
  });
  it('"LEG 180" não é família numerada de "LEG"; só o nome exato sugere "LEG 180 2"', () => {
    const ex = list('LEG 180', 'LEG 180 UNIL.', 'LEG PRESS 45 ART');
    const leg = checkExerciseName('LEG', ex);
    expect(leg.family).toEqual([]);
    expect(leg.next).toBeNull();
    expect(leg.similar.map((s) => s.nome)).toEqual(['LEG 180', 'LEG 180 UNIL.', 'LEG PRESS 45 ART']);
    const exact = checkExerciseName('leg 180', ex);
    expect(exact.exact?.nome).toBe('LEG 180');
    expect(exact.next).toBe('LEG 180 2');
    expect(checkExerciseName('LEG PRESS 45', ex).next).toBeNull();
  });
  it('o exercício em edição não conta; menos de 3 letras não procura; listas limitadas', () => {
    const ex = list('PRANCHA', 'PRANCHA 2');
    expect(checkExerciseName('PRANCHA', ex, 'e0').exact).toBeNull();
    expect(checkExerciseName('PRANCHA', ex, 'e0').next).toBe('PRANCHA 3');
    expect(checkExerciseName('PR', ex).similar).toEqual([]);
    const many = list(...Array.from({ length: 9 }, (_, i) => `SUPINO RETO ${i + 2}`));
    const c = checkExerciseName('SUPINO RETO', many);
    expect(c.family).toHaveLength(6);
    expect(c.familyTotal).toBe(9);
    expect(c.next).toBe('SUPINO RETO 11');
    expect(checkExerciseName('SUPINO', many).similar).toHaveLength(4);
  });
});
