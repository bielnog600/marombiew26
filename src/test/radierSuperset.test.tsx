import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mock = vi.hoisted(() => ({
  user: { id: 'radier-student' },
  exercises: [
    { id: 'slot-0', exercise: 'FLY MACHINE', variation: 'PECK DECK', series: '2', reps: '10-12', pause: '60s', method: { slug: 'drop_set' } },
    { id: 'ex-41', exercise: 'BÍCEPS MARTELO', variation: 'MARTELO ALTERNANDO', series: '3', reps: '10-12', rir: '1-2', pause: '10s', restSeconds: 10, targetLoadKg: 20, targetLoadNote: 'Semana 14/12', grupo_id: 'rd-g2', tipo_grupo: 'superset', ordem_grupo: 'A', pausa_grupo_s: 0 },
    { id: '9f70', exercise: 'TRÍCEPS BARRA', variation: 'TRÍCEPS CORDA', series: '3', reps: '10-12', rir: '1-2', pause: '60s', restSeconds: 60, grupo_id: 'rd-g2', tipo_grupo: 'superset', ordem_grupo: 'B', pausa_grupo_s: 0 },
    { id: 'slot-9', exercise: 'ELEVAÇÃO PÉLVICA', series: '2', reps: '10' },
    { id: 'slot-2', exercise: 'HACK MACHINE', variation: 'AGACHAMENTO LIVRE', series: '2', reps: '8-12', targetLoadKg: 120 },
    { id: 'slot-3', exercise: 'LEG PRESS', variation: 'LEG PRESS HORIZONTAL', series: '2', reps: '10' },
    { id: 'slot-4', exercise: 'AGACHAMENTO SMITH', series: '3', reps: '6-8', pause: '90s', setScheme: { mode: 'per_set', sets: [
      { set_number: 1, set_type: 'warmup', target_reps: '12-15' },
      { set_number: 2, set_type: 'preparatory', target_reps: '10' },
      { set_number: 3, set_type: 'work', target_reps: '6-8' },
    ] } },
    { id: 'slot-5', exercise: 'PRANCHA', series: '1', reps: '45s', pause: '30s' },
  ] as any[],
  history: {
    'SUPINO RETO': 40, CRUCIFIXO: 14, 'HACK MACHINE': 100, 'AGACHAMENTO LIVRE': 60, 'LEG PRESS': 200, 'AGACHAMENTO SMITH': 100,
  } as Record<string, number>,
  currentIndex: 0,
  completedWorkout: vi.fn(),
  sessionSets: {} as Record<number, any[]>,
  ageMinutes: 0,
  logWrites: [] as any[],
  premiumCamera: false,
  updates: [] as any[],
  noop: vi.fn(),
}));
vi.mock('react-router-dom', () => ({
  useNavigate: () => mock.noop,
  useLocation: () => ({ key: 'radier-test', state: { exercises: mock.exercises, dayName: 'SEGUNDA-FEIRA', phase: 'semana_2' } }),
}));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: mock.user }) }));
vi.mock('@/hooks/useDailyTracking', () => ({ useDailyTracking: () => ({ completeWorkout: mock.completedWorkout }) }));
vi.mock('@/hooks/useActiveWorkoutSession', () => ({ useActiveWorkoutSession: () => ({ session: null, refresh: mock.noop, clear: mock.noop, setLocal: mock.noop }) }));
vi.mock('@/hooks/useSessionProgression', () => ({ useSessionProgression: () => ({ snapshot: null }) }));
vi.mock('@/lib/offlineCache', () => ({
  fetchWithCache: async (_key: string, fetcher: () => Promise<unknown>) => ({ data: await fetcher(), fromCache: false }),
  getCached: async () => null, setCache: async () => {},
}));
vi.mock('@/lib/workoutSessionResolution', async importOriginal => ({
  ...await importOriginal<typeof import('@/lib/workoutSessionResolution')>(),
  resolveStaleWorkoutSessionsThrottled: async () => {},
}));
// Atualização do plano em tempo real não é o assunto destes testes.
vi.mock('@/hooks/useStudentPlanRealtime', () => ({ useStudentPlanRealtime: () => {} }));
vi.mock('@/lib/groupIntroSeen', () => ({ hasSeenGroupIntro: () => true, markGroupIntroSeen: () => {} }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: {
  from: (table: string) => {
    let operation = 'select'; let name = ''; let selected = '';
    const result = () => {
      if (table === 'workout_sessions' && operation === 'select') return { data: {
        id: 'b1d5e4b2-1111-4cbc-b3fe-6f49f85e71c8', started_at: new Date(Date.now() - mock.ageMinutes * 60000).toISOString(), last_active_at: new Date().toISOString(),
        day_name: 'SEGUNDA-FEIRA', phase: 'semana_2', status: 'in_progress',
        session_state: { currentIndex: mock.currentIndex, sets: mock.sessionSets },
      }, error: null };
      if (table === 'exercises') return { data: mock.exercises.flatMap(ex => [ex.exercise, ex.variation].filter(Boolean).map((nome: string) => ({
        id: nome, nome, imagem_url: null, video_embed: null, grupo_muscular: 'GERAL',
      }))), error: null };
      if (table === 'students_profile') return { data: { premium_camera: mock.premiumCamera }, error: null };
      if (table === 'workout_progression_logs') {
        const rowsFor = (n: string, kg: number) => [
          { session_id: `prev-${n}`, exercise_name: n, set_number: 2, reps: 9, weight_kg: kg, set_type: null, performed_at: '2026-11-01T10:05:00Z' },
          { session_id: `prev-${n}`, exercise_name: n, set_number: 1, reps: 10, weight_kg: kg, set_type: null, performed_at: '2026-11-01T10:00:00Z' },
        ];
        // Busca do dia inteiro (sem filtro de nome): todas as séries recentes.
        if (!name) return { data: Object.entries(mock.history as Record<string, number>).flatMap(([n, kg]) => rowsFor(n, kg)), error: null };
        const kg = mock.history[name];
        if (kg == null) return { data: [], error: null };
        if (selected.startsWith('session_id') && !selected.includes('set_number')) return { data: [{ session_id: `prev-${name}`, performed_at: '2026-11-01T10:00:00Z' }], error: null };
        return { data: rowsFor(name, kg), error: null };
      }
      return { data: [], error: null };
    };
    const q: any = {};
    for (const method of ['eq', 'neq', 'order', 'limit', 'lt', 'lte', 'gte', 'in', 'range']) q[method] = () => q;
    q.select = (cols: string) => { selected = String(cols ?? ''); return q; };
    q.ilike = (_col: string, value: string) => { name = value; return q; };
    q.update = (value: any) => { operation = 'update'; mock.updates.push(value); return q; };
    q.upsert = (value: any) => { operation = 'upsert'; if (table === 'exercise_set_logs') mock.logWrites.push(value); return q; };
    q.insert = () => { operation = 'insert'; return q; };
    q.maybeSingle = q.single = async () => result();
    q.then = (resolve: any) => Promise.resolve(result()).then(resolve);
    return q;
  },
} }));


import TreinoExecucao from '@/pages/TreinoExecucao';
beforeEach(() => { HTMLElement.prototype.scrollIntoView = vi.fn(); });
afterEach(() => { cleanup(); localStorage.clear(); mock.updates.length = 0; mock.currentIndex = 1; mock.sessionSets = {}; mock.logWrites = []; });

const title = () => document.querySelector('h1')?.textContent ?? '';
const snap = () => `h1=${title()} | overlay=${document.body.textContent?.match(/(Descanso do superset|Agora: [AB][^|]{0,40}|Superset concluído)/)?.[0] ?? '-'} | confirms=${Array.from(document.querySelectorAll('button[aria-label^="Confirmar série"]')).map(b => (b as HTMLButtonElement).disabled ? 'D' : 'ok').join(',')}`;
const doSet = async (n: number, reps: string) => {
  const inp = await screen.findByLabelText(`Série ${n} repetições`);
  fireEvent.change(inp, { target: { value: reps } });
  const c = screen.getByLabelText(`Confirmar série ${n}`) as HTMLButtonElement;
  expect(c.disabled, 'confirm disabled: ' + snap()).toBe(false);
  fireEvent.click(c);
};
const skipRest = async () => {
  const b = await screen.findByRole('button', { name: /pular/i }).catch(() => null);
  if (b) fireEvent.click(b);
};

describe('Radier: superset martelo + tríceps (sexta)', () => {
  it('completa as 3 voltas do superset', async () => {
    mock.currentIndex = 1;
    render(<TreinoExecucao />);
    await screen.findByText('BÍCEPS MARTELO', { selector: 'h1' });
    for (let s = 1; s <= 3; s++) {
      await doSet(s, '12');
      await waitFor(() => expect(title(), 'após A' + s + ': ' + snap()).toBe('TRÍCEPS BARRA'), { timeout: 3000 });
      await doSet(s, '10');
      if (s < 3) {
        await skipRest();
        await waitFor(() => expect(title(), 'após B' + s + ': ' + snap()).toBe('BÍCEPS MARTELO'), { timeout: 3000 });
      }
    }
    await waitFor(() => expect(title(), 'fim: ' + snap()).toBe('ELEVAÇÃO PÉLVICA'), { timeout: 5000 });
  }, 20000);

  it('voltar para o A pela aba depois da troca', async () => {
    mock.currentIndex = 1;
    render(<TreinoExecucao />);
    await screen.findByText('BÍCEPS MARTELO', { selector: 'h1' });
    await doSet(1, '12');
    await waitFor(() => expect(title(), snap()).toBe('TRÍCEPS BARRA'), { timeout: 3000 });
    fireEvent.click(screen.getAllByText('BÍCEPS MARTELO')[0].closest('button')!);
    await waitFor(() => expect(title(), 'voltar A: ' + snap()).toBe('BÍCEPS MARTELO'), { timeout: 3000 });
    await new Promise(r => setTimeout(r, 600));
    expect(title(), 'ficou no A: ' + snap()).toBe('BÍCEPS MARTELO');
    // Faz a 2ª do A antes da 1ª do B: está fazendo separado, não puxa de novo para o B.
    await doSet(2, '12');
    await new Promise(r => setTimeout(r, 600));
    expect(title(), 'não puxa: ' + snap()).toBe('BÍCEPS MARTELO');
    await doSet(3, '12');
    fireEvent.click(screen.getAllByText('TRÍCEPS BARRA')[0].closest('button')!);
    await screen.findByText('TRÍCEPS BARRA', { selector: 'h1' });
    for (let s = 1; s <= 3; s++) {
      await doSet(s, '10');
      if (s < 3) { await skipRest(); await waitFor(() => expect(title(), 'segue no B ' + s + ': ' + snap()).toBe('TRÍCEPS BARRA'), { timeout: 3000 }); }
    }
    await waitFor(() => expect(title(), 'fim separado: ' + snap()).toBe('ELEVAÇÃO PÉLVICA'), { timeout: 5000 });
  }, 20000);

  it('"Fazer separado" desfaz o superset na sessão', async () => {
    mock.currentIndex = 1;
    render(<TreinoExecucao />);
    await screen.findByText('BÍCEPS MARTELO', { selector: 'h1' });
    fireEvent.click(screen.getByTestId('group-split'));
    await waitFor(() => expect(screen.queryByTestId('workout-group')).toBeNull());
    for (let s = 1; s <= 3; s++) {
      await doSet(s, '12');
      await new Promise(r => setTimeout(r, 100));
      expect(title(), 'separado A' + s + ': ' + snap()).toBe('BÍCEPS MARTELO');
    }
    await waitFor(() => expect(mock.updates.some(u => u.session_state?.splitGroups?.includes('rd-g2'))).toBe(true));
  }, 20000);

  it('com a variação ativa no B (tríceps corda)', async () => {
    mock.currentIndex = 2;
    render(<TreinoExecucao />);
    await screen.findByText('TRÍCEPS BARRA', { selector: 'h1' });
    fireEvent.click(screen.getByText('Variação', { selector: 'button' }));
    await screen.findByText('TRÍCEPS CORDA', { selector: 'h1' });
    fireEvent.click(screen.getAllByText(/BÍCEPS MARTELO/)[0].closest('button')!);
    await screen.findByText('BÍCEPS MARTELO', { selector: 'h1' });
    for (let s = 1; s <= 2; s++) {
      await doSet(s, '12');
      await waitFor(() => expect(title(), 'var após A' + s + ': ' + snap()).toBe('TRÍCEPS CORDA'), { timeout: 3000 });
      await doSet(s, '10');
      await skipRest();
      await waitFor(() => expect(title(), 'var após B' + s + ': ' + snap()).toBe('BÍCEPS MARTELO'), { timeout: 3000 });
    }
  }, 20000);
});
