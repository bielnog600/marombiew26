import { describe, expect, it } from 'vitest';
import {
  buildProvisionalItems, buildProvisionalPayload, dayTag, endOfLocalDay, formatExpiresIn,
  provisionalDayName, readActiveProvisional, sanitizeGroups,
} from '@/lib/provisionalWorkout';
import type { ParsedExercise, ParsedTrainingDay } from '@/lib/trainingResultParser';

const ex = (exercise: string, reps = '10-12', extra: Partial<ParsedExercise> = {}): ParsedExercise => ({
  exercise, series: '3', series2: '', reps, rir: '', pause: '60s', description: '', variation: '', ...extra,
});

const seg: ParsedTrainingDay = {
  day: 'SEGUNDA-FEIRA',
  exercises: [
    ex('MOBILIDADE QUADRIL 6', '15s'), ex('HACK MACHINE', '12-15 / 10 / 6-8 / 6-8'), ex('BÚLGARO', '10 / 6-8 / 6-8'),
    ex('CADEIRA EXTENSORA UNIL.'), ex('CADEIRA FLEXORA'), ex('ELEVAÇÃO PÉLVICA 2', '10 / 6-8 / 6-8'), ex('GEMEOS SMITH'),
  ],
};
const ter: ParsedTrainingDay = {
  day: 'TERÇA-FEIRA',
  exercises: [
    ex('MOBILIDADE OMBRO 3', '15s'), ex('SUPINO RETO HALTERES', '12-15 / 10 / 6-8 / 6-8'), ex('PUXADA ALTA ABERTA', '10 / 6-8 / 6-8'),
    ex('REMADA UNIL. ART.', '10 / 6-8 / 6-8'), ex('DESENV. HALTERES', '10 / 6-8 / 6-8'), ex('BICEPS BARRA W'), ex('TRÍCEPS POLIA UNIL.'),
  ],
};

describe('treino provisório', () => {
  it('resumido: compostos intercalados, sem mobilidade, até 8', () => {
    const items = buildProvisionalItems([seg, ter], 'resumido');
    expect(items.map((i) => i.exercise.exercise)).toEqual([
      'HACK MACHINE', 'SUPINO RETO HALTERES', 'BÚLGARO', 'PUXADA ALTA ABERTA', 'ELEVAÇÃO PÉLVICA 2',
      'REMADA UNIL. ART.', 'DESENV. HALTERES', 'CADEIRA EXTENSORA UNIL.',
    ]);
    expect(items.map((i) => dayTag(i.fromDay))).toEqual(['SEG', 'TER', 'SEG', 'TER', 'SEG', 'TER', 'TER', 'SEG']);
  });

  it('completo: todos, dia a dia', () => {
    const items = buildProvisionalItems([seg, ter], 'completo');
    expect(items).toHaveLength(14);
    expect(items[0].exercise.exercise).toBe('MOBILIDADE QUADRIL 6');
    expect(items[7].exercise.exercise).toBe('MOBILIDADE OMBRO 3');
  });

  it('bi-set entra inteiro e grupo sem par perde o agrupamento', () => {
    const day: ParsedTrainingDay = {
      day: 'QUARTA-FEIRA',
      exercises: [ex('A', '10', { grupo_id: 'g', tipo_grupo: 'biset', ordem_grupo: 'A' }), ex('B', '10', { grupo_id: 'g', tipo_grupo: 'biset', ordem_grupo: 'B' })],
    };
    const items = buildProvisionalItems([day], 'resumido');
    expect(items.map((i) => i.exercise.exercise)).toEqual(['A', 'B']);
    const alone = sanitizeGroups([items[0]]);
    expect(alone[0].exercise.grupo_id).toBeUndefined();
  });

  it('nome do dia, payload e expiração à meia-noite', () => {
    expect(provisionalDayName(['SEGUNDA-FEIRA', 'TERÇA-FEIRA'])).toBe('SEGUNDA + TERÇA');
    const now = new Date(2026, 11, 22, 20, 35);
    const payload = buildProvisionalPayload({ items: buildProvisionalItems([seg, ter], 'resumido'), sourceDays: [seg.day, ter.day], sourcePlanId: 'p1', mode: 'resumido', now });
    expect(payload.day).toBe('SEGUNDA + TERÇA');
    expect(new Date(payload.provisional.expires_at).getTime()).toBe(endOfLocalDay(now).getTime());
    const row = { id: 'x', conteudo_json: payload };
    expect(readActiveProvisional(row, now)?.exercises).toHaveLength(8);
    expect(readActiveProvisional(row, new Date(2026, 11, 23, 0, 0, 1))).toBeNull();
    expect(formatExpiresIn(endOfLocalDay(now), now)).toBe('3h25');
  });
});

describe('expiração no fuso do aluno', () => {
  it('usa a meia-noite da data no relógio de quem lê', () => {
    const row = { id: 'x', conteudo_json: { day: 'SEG + TER', exercises: [ex('HACK MACHINE')], provisional: { valid_date: '2026-12-22', expires_at: '2026-12-22T00:00:00.000Z', origins: [] } } };
    const before = new Date(2026, 11, 22, 23, 50);
    const active = readActiveProvisional(row as any, before);
    expect(active?.expiresAt.getTime()).toBe(new Date(2026, 11, 22, 23, 59, 59, 999).getTime());
    expect(readActiveProvisional(row as any, new Date(2026, 11, 23, 0, 1))).toBeNull();
    expect(readActiveProvisional(row as any, new Date(2026, 11, 23, 4, 0), 6)).not.toBeNull();
  });
});
