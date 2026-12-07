import { describe, it, expect } from 'vitest';
import { canPreviewRecap, isRecapWindow, recapCardVisible, recapSlides, strongestMonth, type YearRecap } from '@/lib/yearRecap';

const base: YearRecap = {
  ano: 2026, nome: 'Ana',
  treinos: { total: 0, por_mes: Array(12).fill(0), toneladas: 0, favorito: null },
  forca: [], estilo: { grupos: [], periodo: null, dia: null, horas: 0 },
  cardio: { sessoes: 0, horas: null, modalidade: null }, dieta: { dias: 0, refeicoes: 0, sequencia: 0 },
  corpo: null, constancia: { dias_ativos: 0, datas: [], sequencia: 0, pesagens: 0, fotos: 0 },
  niveis: { melhor: null, meses: {}, sequencia: 0, xp_ano: 0, ranking: null, total_alunos: null, top_pct: null },
};

describe('retrospectiva', () => {
  it('janela 07/12/2026 a 15/01/2027', () => {
    expect(isRecapWindow(new Date(2026, 11, 6))).toBe(false);
    expect(isRecapWindow(new Date(2026, 11, 7))).toBe(true);
    expect(isRecapWindow(new Date(2027, 0, 15, 23))).toBe(true);
    expect(isRecapWindow(new Date(2027, 0, 16))).toBe(false);
  });
  it('aluno sem dados vê só abertura e final', () => {
    expect(recapSlides(base)).toEqual(['abertura', 'final']);
  });
  it('admin pode pré-visualizar na home antes da janela abrir', () => {
    expect(canPreviewRecap(new Date(2026, 10, 20), true)).toBe(true);
  });
  it('aluno vê o card de 07/12 a 15/01', () => {
    expect(canPreviewRecap(new Date(2026, 11, 6), false)).toBe(false);
    expect(canPreviewRecap(new Date(2026, 11, 7), false)).toBe(true);
    expect(canPreviewRecap(new Date(2027, 0, 15), false)).toBe(true);
    expect(canPreviewRecap(new Date(2027, 0, 16), false)).toBe(false);
  });
  it('aluno sem treino válido no ano não vê o card; admin pode pré-visualizar', () => {
    expect(recapCardVisible(base, false)).toBe(false);
    expect(recapCardVisible(base, true)).toBe(true);
    expect(recapCardVisible({ ...base, treinos: { ...base.treinos, total: 1 } }, false)).toBe(true);
  });
  it('oculta Níveis para histórico inteiro Bronze, mesmo com ranking', () => {
    const r = { ...base, niveis: { ...base.niveis, melhor: 'bronze', meses: { bronze: 7 }, ranking: 45, top_pct: 98 } };
    expect(recapSlides(r)).toEqual(['abertura', 'final']);
  });
  it('mantém Níveis quando ao menos um mês fechado está acima de Bronze', () => {
    const r = { ...base, niveis: { ...base.niveis, melhor: 'prata', meses: { bronze: 6, prata: 1 } } };
    expect(recapSlides(r)).toEqual(['abertura', 'niveis', 'final']);
  });
  it('telas aparecem só com dados', () => {
    const r = { ...base, treinos: { ...base.treinos, total: 18 }, cardio: { sessoes: 3, horas: 1, modalidade: 'Bike' } };
    expect(recapSlides(r)).toEqual(['abertura', 'treinos', 'estilo', 'cardio', 'final']);
  });
  it('mês mais forte', () => {
    expect(strongestMonth([0, 0, 0, 2, 0, 0, 0, 0, 1, 3, 11, 1])).toBe(10);
  });
});
