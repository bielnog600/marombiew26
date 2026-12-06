import { describe, expect, it } from 'vitest';
import { getEffectiveLastActivity } from '@/lib/workoutSessionResolution';
import { workoutSessionMetrics, workoutSessionCounts, shouldAutoCloseWorkout } from '@/lib/workoutSessionCounts';
const logs = (count: number, at: string, set_type: string | null = 'work') => Array.from({length:count}, () => ({ set_type, performed_at:at, exercise_name:'SUPINO', reps:8, weight_kg:50 }));
describe('treino feito pelas séries reais e duração — Henrique', () => {
  it('30/11: partial com 9 séries de trabalho em lote e 50 minutos conta', () => {
    expect(workoutSessionCounts({status:'partial',started_at:'2026-11-30T12:30:57.653Z',last_active_at:'2026-11-30T13:20:32.949Z'}, [...logs(9,'2026-11-30T13:20:32.949Z'),...logs(4,'2026-11-30T13:20:32.949Z','preparatory')])).toBe(true);
  });
  it('02/12: abandoned com 10 séries de trabalho conta pela atividade real, não pelo flush no dia seguinte', () => {
    const m=workoutSessionMetrics({status:'abandoned',started_at:'2026-12-02T11:57:46.475Z',last_active_at:'2026-12-02T12:47:13.919Z'}, [...logs(10,'2026-12-03T12:27:26.058Z'),...logs(3,'2026-12-03T12:27:26.058Z','warmup')]);
    expect(m.counts).toBe(true); expect(m.durationMinutes).toBe(240); expect(m.totalSets).toBe(13);
  });
  it('03/12: 20 minutos e zero séries não conta', () => {
    expect(workoutSessionCounts({status:'abandoned',started_at:'2026-12-03T12:27:33.296Z',last_active_at:'2026-12-03T12:47:40.432Z'},[])).toBe(false);
  });
  it('séries em lote no final com completed_at de 50 minutos contam sem last_active_at', () => {
    const m = workoutSessionMetrics({started_at:'2026-12-05T12:00:00Z',completed_at:'2026-12-05T12:50:00Z'},logs(3,'2026-12-05T12:50:00Z'));
    expect(m.counts).toBe(true); expect(m.durationMinutes).toBe(50);
  });
  it('intervalo curto entre séries não substitui 50 minutos desde o início', () => {
    const rows = logs(3,'2026-12-05T12:49:00Z'); rows[2].performed_at='2026-12-05T12:50:00Z';
    const m = workoutSessionMetrics({started_at:'2026-12-05T12:00:00Z',last_active_at:'2026-12-05T12:45:00Z'},rows);
    expect(m.counts).toBe(true); expect(m.durationMinutes).toBe(50); expect(m.completedAt).toBe('2026-12-05T12:50:00.000Z');
  });
  it('completed_at posterior à última série mantém o tempo real', () => {
    expect(workoutSessionMetrics({started_at:'2026-12-05T12:00:00Z',completed_at:'2026-12-05T12:50:00Z'},logs(3,'2026-12-05T12:01:00Z')).durationMinutes).toBe(50);
  });
  it('conclusão presencial do treinador permanece concluída, sem transformar abandono admin em treino', () => {
    expect(workoutSessionCounts({source:'admin',status:'completed',completion_source:'manual'},[])).toBe(true);
    expect(workoutSessionCounts({source:'admin',status:'abandoned',completion_source:'too_short'},[])).toBe(false);
    expect(workoutSessionCounts({source:'student',status:'completed',completion_source:'manual'},[])).toBe(false);
  });
  it('04/12: in_progress de 4 minutos sem séries não conta', () => {
    expect(workoutSessionCounts({status:'in_progress',started_at:'2026-12-04T12:31:27.309Z',last_active_at:'2026-12-04T12:35:32.808Z'},[])).toBe(false);
  });
  it('16/11: abrir e finalizar em 2 segundos não conta mesmo completed', () => {
    expect(workoutSessionCounts({status:'completed',started_at:'2026-11-16T21:00:17.008Z',last_active_at:'2026-11-16T21:00:18.877Z'},[])).toBe(false);
  });
  it.each(['completed','partial','abandoned','in_progress'])('%s: exatamente 3 séries e 10 minutos conta', status => {
    const rows=logs(3,'2026-12-05T12:00:00Z'); rows[2].performed_at='2026-12-05T12:10:00Z';
    expect(workoutSessionCounts({status},rows)).toBe(true);
  });
  it('2 séries, só preparatórias ou duração menor que 10 minutos não contam', () => {
    const s={started_at:'2026-12-05T12:00:00Z',last_active_at:'2026-12-05T12:10:00Z'};
    expect(workoutSessionCounts(s,logs(2,s.last_active_at))).toBe(false);
    expect(workoutSessionCounts(s,logs(3,s.last_active_at,'preparatory'))).toBe(false);
    expect(workoutSessionCounts({...s,last_active_at:'2026-12-05T12:09:59.999Z'},logs(3,'2026-12-05T12:00:00Z'))).toBe(false);
  });
  it('legado sem tipo conta como trabalho', () => {
    expect(workoutSessionCounts({started_at:'2026-12-05T12:00:00Z',last_active_at:'2026-12-05T12:10:00Z'},logs(3,'2026-12-05T12:10:00Z',null))).toBe(true);
  });
  it('só fecha automaticamente após 2 horas sem atividade, ou ao iniciar novo', () => {
    const s={status:'in_progress',started_at:'2026-12-05T12:00:00Z',last_active_at:'2026-12-05T13:00:00Z'};
    expect(shouldAutoCloseWorkout(s,Date.parse('2026-12-05T14:59:59Z'))).toBe(false);
    expect(shouldAutoCloseWorkout(s,Date.parse('2026-12-05T15:00:00Z'))).toBe(true);
    expect(shouldAutoCloseWorkout(s,Date.parse('2026-12-05T13:01:00Z'),true)).toBe(true);
    expect(shouldAutoCloseWorkout({...s,status:'completed'},Date.parse('2026-12-05T18:00:00Z'),true)).toBe(false);
  });
  it('não infere qualificação do status ao ler uma sessão', () => {
    expect(workoutSessionCounts({status:'completed',counts_as_workout:false})).toBe(false);
    expect(workoutSessionCounts({status:'in_progress',counts_as_workout:true})).toBe(true);
  });
});

it('last_active_at vence created_at de um registro inserido depois do treino', () => { expect(getEffectiveLastActivity({ started_at: '2026-12-05T18:00:00Z', last_active_at: '2026-12-05T18:20:00Z', created_at: '2026-12-05T23:00:00Z' })).toBe(Date.parse('2026-12-05T18:20:00Z')); });
