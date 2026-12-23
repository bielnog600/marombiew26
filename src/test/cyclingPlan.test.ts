import { describe, expect, it } from 'vitest';
import { ftpFrom20, ftpFromRamp, vo2FromRamp, zoneOf, zoneTable, wattsRange } from '@/lib/cycling/zones';
import { loadSeries, tssOf, tssFromRide } from '@/lib/cycling/load';
import { currentWeek, generateCyclingPlan, nextEvent, todaySession } from '@/lib/cycling/periodize';
import { cyclingSessionToProtocol } from '@/lib/cycling/protocol';
import type { CyclingAthlete } from '@/lib/cycling/types';

const athlete: CyclingAthlete = {
  modality: 'mtb_xco', level: 'amador', ftp: 205, weightKg: 60, hrMax: 186, lthr: 168, metric: 'potencia', smartTrainer: true,
  hoursPerWeek: 7, rideDays: [1, 2, 3, 5, 6], longDay: 6, strengthPerWeek: 2,
};

describe('ciclismo: zonas e testes', () => {
  it('zonas de Coggan e testes de FTP', () => {
    expect(zoneOf(0.7).short).toBe('Z2');
    expect(zoneOf(1.0).short).toBe('Z4');
    expect(zoneOf(1.6).short).toBe('Z7');
    expect(wattsRange(205, 0.91, 1.05)).toBe('187–215 W');
    expect(zoneTable(205, 168)[3].hr).toBe('158–166 bpm');
    expect(ftpFrom20(216)).toBe(205);
    expect(ftpFromRamp(275)).toBe(206);
    expect(vo2FromRamp(275, 60)).toBe(57);
  });

  it('TSS e forma', () => {
    expect(tssOf([{ name: 'x', min: 60, lo: 1, hi: 1 }])).toBe(100);
    expect(tssFromRide(3600, 205, 205)).toBe(100);
    const s = loadSeries(Array(42).fill(100));
    expect(s[41].ctl).toBeGreaterThan(60);
    expect(s[41].atl).toBeGreaterThan(s[41].ctl);
  });
});

describe('ciclismo: periodização', () => {
  const plan = generateCyclingPlan({
    athlete,
    events: [
      { name: 'Regional XCO', date: '2027-03-14', priority: 'A' },
      { name: 'Copa etapa 1', date: '2027-02-14', priority: 'B' },
    ],
    model: { type: 'polarizado', loadWeeks: 3, taperDays: 10 },
    startDate: '2026-12-07',
  });

  it('vai até a semana da prova A com fases na ordem e polimento no fim', () => {
    expect(plan.weeks.length).toBe(14);
    expect(plan.weeks[0].phase).toBe('base');
    expect(plan.weeks[3].phase).toBe('descarga');
    expect(plan.weeks[13].phase).toBe('polimento');
    const order = plan.weeks.map((w) => w.phase).filter((p) => p !== 'descarga');
    const firstBuild = order.indexOf('construcao'), lastBase = order.lastIndexOf('base');
    expect(firstBuild).toBeGreaterThan(lastBase);
    expect(plan.weeks[13].sessions.some((s) => s.kind === 'prova')).toBe(true);
    expect(plan.weeks[13].sessions.find((s) => s.kind === 'prova')!.day).toBe(6);
  });

  it('descarga tem menos volume e teste de FTP; prova B tem abre pernas na véspera', () => {
    expect(plan.weeks[3].tss).toBeLessThan(plan.weeks[2].tss);
    expect(plan.weeks[3].sessions.some((s) => s.kind === 'teste_ftp')).toBe(true);
    const wB = plan.weeks.find((w) => w.event?.priority === 'B')!;
    const prova = wB.sessions.find((s) => s.kind === 'prova')!;
    expect(wB.sessions.find((s) => s.day === prova.day - 1)!.kind).toBe('ativacao');
  });

  it('semana atual, treino do dia e contagem para a prova', () => {
    const now = new Date(2026, 11, 13); // domingo da semana 1 (pedal longo)
    expect(currentWeek(plan, now)!.index).toBe(1);
    expect(todaySession(currentWeek(plan, now), now)!.kind).toBe('longo');
    expect(nextEvent(plan, now)!.days).toBe(91);
  });

  it('converte a sessão para o player de cardio com as repetições abertas', () => {
    const vo2 = plan.weeks.flatMap((w) => w.sessions).find((s) => s.kind === 'vo2')!;
    const p = cyclingSessionToProtocol(vo2, athlete);
    expect(p.modality).toBe('bike');
    expect(p.blocks.filter((b) => b.type === 'pico')).toHaveLength(5);
    expect(p.blocks.find((b) => b.type === 'pico')!.targetZone).toContain('W');
    expect(p.structure).toBe('hiit');
  });
});
