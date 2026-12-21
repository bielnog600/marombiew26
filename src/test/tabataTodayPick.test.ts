import { describe, it, expect } from 'vitest';
import { pickTabataForToday } from '@/lib/tabataRules';

const p = (id: string, titulo: string, created_at: string) => ({ id, titulo, created_at });
// 2026-12-21 é segunda; 23 quarta; 26 sábado.
const plans = [
  p('seg', 'Segunda — TABATA Pernas', '2026-12-10T10:00:00Z'),
  p('qua', 'Quarta — TABATA Superior', '2026-12-11T10:00:00Z'),
  p('sex', 'Sexta — TABATA Full', '2026-12-12T10:00:00Z'),
];

describe('TABATA do dia por dia da semana', () => {
  it('pega o TABATA marcado para hoje', () => {
    expect(pickTabataForToday(plans, new Date(2026, 11, 21, 9))?.id).toBe('seg');
    expect(pickTabataForToday(plans, new Date(2026, 11, 23, 9))?.id).toBe('qua');
  });
  it('dia sem TABATA: nenhum, a não ser que exista um plano sem dia', () => {
    expect(pickTabataForToday(plans, new Date(2026, 11, 26, 9))).toBeNull();
    const withUndated = [...plans, p('geral', 'TABATA — Fôlego', '2026-12-01T10:00:00Z')];
    expect(pickTabataForToday(withUndated, new Date(2026, 11, 26, 9))?.id).toBe('geral');
  });
  it('dois do mesmo dia: o mais novo', () => {
    const two = [...plans, p('seg2', 'Segunda — TABATA Novo', '2026-12-20T10:00:00Z')];
    expect(pickTabataForToday(two, new Date(2026, 11, 21, 9))?.id).toBe('seg2');
  });
});

import { tabataChoiceOptions } from '@/lib/tabataRules';

describe('Escolher o TABATA (igual ao cardio)', () => {
  it('hoje primeiro, depois os próximos dias, depois os sem dia (um por nome)', () => {
    const list = [
      ...plans,
      p('a', 'TABATA — Fôlego', '2026-12-01T10:00:00Z'),
      p('a-old', 'TABATA — Fôlego', '2026-11-01T10:00:00Z'),
      p('b', 'TABATA 2 — Pernas', '2026-12-02T10:00:00Z'),
    ];
    const opts = tabataChoiceOptions(list, new Date(2026, 11, 23, 9)); // quarta
    expect(opts.map((o) => o.plan.id)).toEqual(['qua', 'sex', 'seg', 'b', 'a']);
    expect(opts[0]).toMatchObject({ day: 'Quarta', isToday: true });
    expect(opts[3]).toMatchObject({ day: null, isToday: false });
  });
});
