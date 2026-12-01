import { describe, expect, it } from 'vitest';
import {
  recipeNameMatches,
  RECIPE_SORT_OPTIONS,
  searchRecipes,
  type RecipeSort,
} from '@/lib/mealBank/studentRecipes';

/**
 * Busca e ordenação da folha "Receitas para o <refeição>": só nome, sem tocar
 * em quais receitas batem com a refeição.
 */

const rec = (name: string) => ({ name });
const nameOf = (r: { name: string }) => r.name;
const order = (list: Array<{ name: string }>, query = '', sort: RecipeSort = 'default') =>
  searchRecipes(list, { query, sort, nameOf }).map((x) => x.name);

describe('recipeNameMatches', () => {
  it('ignora acentos e maiúsculas: "tamara" acha "Tâmaras"', () => {
    expect(recipeNameMatches('Tâmaras com aveia', 'tamara')).toBe(true);
    expect(recipeNameMatches('Tâmaras com aveia', 'TÂMARA')).toBe(true);
    expect(recipeNameMatches('Pão integral', 'pao')).toBe(true);
  });

  it('aceita mais de uma palavra em qualquer ordem', () => {
    expect(recipeNameMatches('Banana amassada com aveia', 'aveia banana')).toBe(true);
    expect(recipeNameMatches('Banana amassada com aveia', 'banana pao')).toBe(false);
  });

  it('consulta vazia deixa tudo passar', () => {
    expect(recipeNameMatches('Banana', '')).toBe(true);
    expect(recipeNameMatches('Banana', '   ')).toBe(true);
  });
});

describe('searchRecipes', () => {
  const list = [rec('Banana amassada com aveia'), rec('Panqueca de banana'), rec('Abacaxi com aveia'), rec('Tâmaras com aveia')];

  it('ordem atual é a padrão e não muda nada', () => {
    expect(order(list)).toEqual(['Banana amassada com aveia', 'Panqueca de banana', 'Abacaxi com aveia', 'Tâmaras com aveia']);
    expect(RECIPE_SORT_OPTIONS[0]).toMatchObject({ value: 'default' });
  });

  it('A–Z ordena pelo nome com localeCompare pt, acentos incluídos', () => {
    expect(order(list, '', 'alpha')).toEqual([
      'Abacaxi com aveia', 'Banana amassada com aveia', 'Panqueca de banana', 'Tâmaras com aveia',
    ]);
  });

  it('filtra pelo nome e mantém a ordenação pedida', () => {
    expect(order(list, 'aveia', 'alpha')).toEqual(['Abacaxi com aveia', 'Banana amassada com aveia', 'Tâmaras com aveia']);
    expect(order(list, 'sorvete')).toEqual([]);
  });

  it('não altera a lista recebida', () => {
    const before = list.map((x) => x.name);
    searchRecipes(list, { query: 'aveia', sort: 'alpha', nameOf });
    expect(list.map((x) => x.name)).toEqual(before);
  });
});
