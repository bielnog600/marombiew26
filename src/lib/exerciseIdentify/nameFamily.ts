/**
 * Nome de exercício já cadastrado enquanto o coach digita (puro): família do mesmo nome com ou sem
 * número no fim ("PUXADA ALTA ART", "PUXADA ALTA ART. 2") e o próximo número livre.
 */
import { normalizeExerciseName, type ExistingExercise } from './core';

/** A partir de quantas letras o aviso começa a procurar. */
export const NAME_CHECK_MIN_CHARS = 3;
/**
 * Número no fim só é "número de série" até este valor: acima disso faz parte do nome
 * (LEG 180, LEG PRESS 45, ROSCA 21), e a família é contada pelo nome inteiro.
 */
export const MAX_SERIAL_NUMBER = 20;
export const FAMILY_LIMIT = 6;
export const SIMILAR_LIMIT = 4;

export interface NameParts { key: string; base: string; number: number | null }

/** Separa o nome normalizado em base + número de série do FIM (um número no meio fica na base). */
export function splitSerial(name: unknown): NameParts {
  const key = normalizeExerciseName(name);
  const m = /^(.*\S) (\d{1,2})$/.exec(key);
  if (m) {
    const n = Number(m[2]);
    if (n >= 1 && n <= MAX_SERIAL_NUMBER) return { key, base: m[1], number: n };
  }
  return { key, base: key, number: null };
}

export interface NameCheck<T extends ExistingExercise = ExistingExercise> {
  /** Cadastrado com exatamente este nome (sem contar acento, ponto e espaços). */
  exact: T | null;
  /** Mesma base, com ou sem número no fim, em ordem de número (até 6). */
  family: T[];
  /** Quantos existem na família no total (a lista mostra até 6). */
  familyTotal: number;
  /** Sem família: nomes que contêm o que foi digitado (até 4). */
  similar: T[];
  /** Próximo nome livre da família, no formato que os existentes usam; null sem família. */
  next: string | null;
}

const empty = <T extends ExistingExercise>(): NameCheck<T> => ({ exact: null, family: [], familyTotal: 0, similar: [], next: null });

/** Próximo nome: maior número da família + 1, escrito como o existente de maior número (com ou sem ponto). */
export function nextFamilyName(family: readonly ExistingExercise[]): string | null {
  let top: { nome: string; number: number | null } | null = null;
  for (const ex of family) {
    const { number } = splitSerial(ex.nome);
    if (!top || (number ?? 1) > (top.number ?? 1)) top = { nome: ex.nome.trim(), number };
  }
  if (!top) return null;
  if (top.number == null) return `${top.nome} 2`;
  return top.nome.replace(/\d+(\D*)$/, (_all, tail: string) => `${top!.number! + 1}${tail}`);
}

/** Confere o nome digitado contra os exercícios cadastrados; `ignoreId` é o exercício em edição. */
export function checkExerciseName<T extends ExistingExercise>(
  typed: string, exercises: readonly T[], ignoreId?: string | null,
): NameCheck<T> {
  const parts = splitSerial(typed);
  if (parts.key.replace(/ /g, '').length < NAME_CHECK_MIN_CHARS) return empty<T>();
  const others = exercises.filter((e) => e.id !== ignoreId);
  const indexed = others.map((ex) => ({ ex, p: splitSerial(ex.nome) }));

  const exact = indexed.find((i) => i.p.key === parts.key)?.ex ?? null;
  const members = indexed
    .filter((i) => i.p.base === parts.base)
    .sort((a, b) => (a.p.number ?? 0) - (b.p.number ?? 0) || a.ex.nome.localeCompare(b.ex.nome));
  const family = members.map((i) => i.ex);

  let next = nextFamilyName(family);
  // Digitou um número da família que ainda está livre: não há o que sugerir.
  if (next && !exact && normalizeExerciseName(next) === parts.key) next = null;
  if (next && !exact && parts.number != null && !members.some((i) => (i.p.number ?? 1) >= parts.number!)) next = null;

  const similar = family.length
    ? []
    : indexed
      .filter((i) => i.p.key.includes(parts.base))
      .sort((a, b) => a.p.key.length - b.p.key.length || a.ex.nome.localeCompare(b.ex.nome))
      .slice(0, SIMILAR_LIMIT)
      .map((i) => i.ex);

  return { exact, family: family.slice(0, FAMILY_LIMIT), familyTotal: family.length, similar, next };
}

export const nameCheckHasNotice = (c: NameCheck): boolean => !!c.exact || c.family.length > 0 || c.similar.length > 0;
