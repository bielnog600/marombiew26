import { describe, it, expect } from 'vitest';
import { painRegionsFor, painAlerts, scheduledDateThisWeek, splitWeeklyMisses, healthMissesThisWeek } from '@/lib/painAndMissed';
import { translateText } from '@/i18n';

describe('regiões de dor por grupo muscular', () => {
  it('superiores', () => expect(painRegionsFor('PEITORAL')).toEqual(['Ombro', 'Cotovelo', 'Punho', 'Peito', 'Pescoço', 'Lombar', 'Outro']));
  it('inferiores', () => expect(painRegionsFor('QUADRÍCEPS')).toEqual(['Joelho', 'Quadril', 'Lombar', 'Tornozelo', 'Virilha', 'Outro']));
  it('core', () => expect(painRegionsFor('ABDOMEN')).toEqual(['Lombar', 'Pescoço', 'Quadril', 'Outro']));
  it('nunca mais de 8', () => expect(painRegionsFor('CARDIO').length).toBeLessThanOrEqual(8));
});

describe('avisos de dor (14 dias)', () => {
  const now = new Date('2026-12-01T12:00:00Z');
  const row = (d: string, intensity = 'leve', region = 'Ombro', ex = 'SUPINO') => ({ student_id: 's', exercise_name: ex, region, intensity, created_at: d });
  it('forte gera aviso', () => expect(painAlerts([row('2026-11-30T10:00:00Z', 'forte')], now)[0].kind).toBe('forte'));
  it('mesma região no mesmo exercício 2x gera aviso', () => {
    const a = painAlerts([row('2026-11-25T10:00:00Z'), row('2026-11-30T10:00:00Z')], now);
    expect(a).toHaveLength(1); expect(a[0].count).toBe(2);
  });
  it('leve única ou fora da janela não gera', () => {
    expect(painAlerts([row('2026-11-30T10:00:00Z')], now)).toHaveLength(0);
    expect(painAlerts([row('2026-11-01T10:00:00Z'), row('2026-11-30T10:00:00Z')], now)).toHaveLength(0);
    expect(painAlerts([row('2026-11-29T10:00:00Z', 'leve', 'Ombro'), row('2026-11-30T10:00:00Z', 'leve', 'Punho')], now)).toHaveLength(0);
  });
});

describe('"Não vou treinar" só em dias de hoje ou passados da semana', () => {
  const tue = new Date(2026, 11, 1, 10); // terça 01/12/2026
  it('segunda e terça aparecem, quarta não', () => {
    expect(scheduledDateThisWeek('SEGUNDA-FEIRA', tue)).toBe('2026-11-30');
    expect(scheduledDateThisWeek('TERÇA', tue)).toBe('2026-12-01');
    expect(scheduledDateThisWeek('QUARTA-FEIRA', tue)).toBeNull();
    expect(scheduledDateThisWeek('TREINO A', tue)).toBeNull();
  });
});

describe('relatório semanal', () => {
  it('separa falta justificada de não fez', () => expect(splitWeeklyMisses(4, 1, 2)).toEqual({ justified: 2, notDone: 1 }));
  it('justificadas não passam do que faltou', () => expect(splitWeeklyMisses(3, 3, 1)).toEqual({ justified: 0, notDone: 0 }));
  it('aviso só conta doença e dor da semana', () => {
    const rows = [{ student_id: 'a', reason: 'doente', scheduled_date: '2026-11-30' }, { student_id: 'a', reason: 'viagem', scheduled_date: '2026-12-01' }, { student_id: 'a', reason: 'dor_lesao', scheduled_date: '2026-11-20' }];
    expect(healthMissesThisWeek(rows, new Date(2026, 11, 1))).toHaveLength(1);
  });
});

describe('traduções', () => {
  it('textos novos em inglês', () => {
    expect(translateText('Não vou treinar', 'en')).toBe("I won't train");
    expect(translateText('Doente', 'en')).toBe('Sick');
    expect(translateText('O Fabiew recebe e ajusta o exercício pra ti.', 'en')).toBe('Fabiew gets it and adjusts the exercise for you.');
  });
});
