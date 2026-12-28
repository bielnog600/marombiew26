import { describe, expect, it } from 'vitest';
import { externalKcal, kindFromPrint, paceText, parseKm, parseMinutes } from '@/lib/cardioExternal';
import { cardioFinishRow } from '@/lib/cardioSessionApi';

describe('cardio feito fora do app', () => {
  it('lê minutos e km digitados de qualquer jeito', () => {
    expect(parseMinutes('27')).toBe(27);
    expect(parseMinutes('22:02')).toBeCloseTo(22.03, 2);
    expect(parseMinutes('1:05:30')).toBeCloseTo(65.5, 1);
    expect(parseMinutes('1h05')).toBe(65);
    expect(parseMinutes('')).toBeNull();
    expect(parseKm('4,42')).toBe(4.42);
    expect(parseKm('5.6 km')).toBe(5.6);
  });

  it('calorias pela velocidade quando tem distância, senão pelo esforço', () => {
    const bike = externalKcal({ kind: 'bike_rua', minutes: 22, distanceKm: 4.42, effort: 'moderado', weightKg: 60 });
    expect(bike).toBe(Math.round(4.0 * 60 * (22 / 60)));
    const run = externalKcal({ kind: 'corrida', minutes: 35, distanceKm: 5.6, effort: 'leve', weightKg: 70 });
    expect(run).toBeGreaterThan(350);
    const noDist = externalKcal({ kind: 'corrida', minutes: 30, distanceKm: null, effort: 'forte', weightKg: 70 });
    expect(noDist).toBe(Math.round(10 * 70 * 0.5));
    expect(paceText('corrida', 35, 5.6)).toBe('6:15/km');
    expect(paceText('bike_rua', 22, 4.42)).toBe('12,1 km/h');
  });

  it('modalidade do print e gravação como cardio concluído', () => {
    expect(kindFromPrint('Bicicleta')).toBe('bike_rua');
    expect(kindFromPrint('Corrida ao ar livre')).toBe('corrida');
    expect(kindFromPrint('Bike indoor')).toBe('bike_ginasio');
    const row = cardioFinishRow({
      planId: null, name: 'Bike na rua · 22 min', startedAt: new Date('2026-12-28T09:30:00Z'), durationSeconds: 1322,
      pauseMs: 0, completedBlocks: 0, totalBlocks: 0, modality: 'bike', kcal: 168, rpe: 3, distanceKm: 4.42,
      external: { kind: 'bike_rua', source: 'print', elevationM: 45, effort: 'moderado' },
    });
    expect(row.status).toBe('completed');
    expect(row.distance_km).toBe(4.42);
    expect((row.session_state as any).external.source).toBe('print');
  });
});
