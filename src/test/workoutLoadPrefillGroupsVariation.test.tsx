import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mock = vi.hoisted(() => ({
  user: { id: 'prefill-student' },
  exercises: [
    { id: 'slot-0', exercise: 'SUPINO RETO', series: '2', reps: '8-10', grupo_id: 'g1', tipo_grupo: 'biset', ordem_grupo: 'A' },
    { id: 'slot-1', exercise: 'CRUCIFIXO', series: '2', reps: '10-12', grupo_id: 'g1', tipo_grupo: 'biset', ordem_grupo: 'B' },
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
  useLocation: () => ({ key: 'prefill-test', state: { exercises: mock.exercises, dayName: 'SEGUNDA-FEIRA', phase: 'semana_2' } }),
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
afterEach(() => { cleanup(); localStorage.clear(); mock.updates.length = 0; mock.currentIndex = 0; mock.premiumCamera = false; mock.sessionSets = {}; mock.ageMinutes = 0; mock.logWrites = []; mock.completedWorkout.mockClear(); });

const weights = () => Array.from(document.querySelectorAll<HTMLInputElement>('input[inputmode="decimal"]')).map((el) => el.value);

describe('student load prefill — bi-set and variation', () => {
  it('prefills each exercise of a bi-set with its own last work load', async () => {
    render(<TreinoExecucao />);
    await screen.findByText('SUPINO RETO', { selector: 'h1' });
    await waitFor(() => expect(weights()).toEqual(['40', '40']));
    fireEvent.click(screen.getAllByText(/CRUCIFIXO/)[0]);
    await screen.findByText('CRUCIFIXO', { selector: 'h1' });
    await waitFor(() => expect(weights()).toEqual(['14', '14']));
  });

  it('variation uses its own history (never the plan target), and the original comes back on return', async () => {
    mock.currentIndex = 2;
    render(<TreinoExecucao />);
    await screen.findByText('HACK MACHINE', { selector: 'h1' });
    await waitFor(() => expect(weights()).toEqual(['120', '120']));
    fireEvent.click(screen.getByText('Variação', { selector: 'button' }));
    await screen.findByText('AGACHAMENTO LIVRE', { selector: 'h1' });
    await waitFor(() => expect(weights()).toEqual(['60', '60']));
    fireEvent.click(screen.getByText('Original', { selector: 'button' }));
    await screen.findByText('HACK MACHINE', { selector: 'h1' });
    await waitFor(() => expect(weights()).toEqual(['120', '120']));
  });

  it('variation without history stays empty instead of reusing the original load', async () => {
    mock.currentIndex = 3;
    render(<TreinoExecucao />);
    await screen.findByText('LEG PRESS', { selector: 'h1' });
    await waitFor(() => expect(weights()).toEqual(['200', '200']));
    fireEvent.click(screen.getByText('Variação', { selector: 'button' }));
    await screen.findByText('LEG PRESS HORIZONTAL', { selector: 'h1' });
    await waitFor(() => expect(weights()).toEqual(['', '']));
  });
});

describe('student executed reps', () => {
  it('starts empty with the plan target as placeholder, keeps load prefilled and requires typed reps', async () => {
    render(<TreinoExecucao />);
    await screen.findByText('SUPINO RETO', { selector: 'h1' });
    await waitFor(() => expect(weights()).toEqual(['40', '40']));
    const reps = screen.getByLabelText('Série 1 repetições') as HTMLInputElement;
    const confirm = screen.getByLabelText('Confirmar série 1') as HTMLButtonElement;
    expect(reps.value).toBe('');
    expect(reps.placeholder).toBe('8-10');
    expect(confirm.disabled).toBe(true);
    fireEvent.change(reps, { target: { value: '8-10' } });
    expect(reps.value).toBe('');
    fireEvent.change(reps, { target: { value: '9' } });
    expect(confirm.disabled).toBe(false);
    fireEvent.click(confirm);
    await waitFor(() => expect(mock.updates.some(update => update.session_state?.sets?.[0]?.[0]?.reps === '9')).toBe(true));
    const saved = mock.updates.map(update => update.session_state?.sets?.[0]?.[0]).find(row => row?.completed);
    expect(saved).toMatchObject({ reps: '9', weight: '40', completed: true });
  });

  it('time-based exercise still confirms without requiring reps', async () => {
    mock.currentIndex = 5;
    render(<TreinoExecucao />);
    await screen.findByText('PRANCHA', { selector: 'h1' });
    const reps = screen.getByLabelText('Série 1 repetições') as HTMLInputElement;
    expect(reps.value).toBe('');
    expect(reps.placeholder).toBe('45s');
    const confirm = screen.getByLabelText('Confirmar série 1') as HTMLButtonElement;
    expect(confirm.disabled).toBe(false);
    fireEvent.click(confirm);
    await waitFor(() => expect(mock.updates.some(update => update.session_state?.sets?.[5]?.[0]?.completed)).toBe(true));
  });
});

describe('student rest by set type', () => {
  it('Aquecimento 60s, Preparatória 120s and Trabalho 120s, showing which rest is running', async () => {
    mock.currentIndex = 4;
    render(<TreinoExecucao />);
    await screen.findByText('AGACHAMENTO SMITH', { selector: 'h1' });
    fireEvent.change(screen.getByLabelText('Série 1 repetições'), { target: { value: '15' } });
    fireEvent.click(screen.getByLabelText('Confirmar série 1'));
    await screen.findByText(/Descanso · Aquecimento 1 min/);
    expect(document.querySelector('[data-testid="inline-rest"] [role="timer"]')?.textContent).toBe('1:00');
    fireEvent.change(screen.getByLabelText('Série 2 repetições'), { target: { value: '10' } });
    fireEvent.click(screen.getByLabelText('Confirmar série 2'));
    await screen.findByText(/Descanso · Preparatória 2 min/);
    expect(document.querySelector('[data-testid="inline-rest"] [role="timer"]')?.textContent).toBe('2:00');
    fireEvent.change(screen.getByLabelText('Série 3 repetições'), { target: { value: '8' } });
    fireEvent.click(screen.getByLabelText('Confirmar série 3'));
    await screen.findByText(/Descanso · Trabalho 2 min/);
    expect(document.querySelector('[data-testid="inline-rest"] [role="timer"]')?.textContent).toBe('2:00');
  });

  it('exercise without set types keeps the plan pause, with no type label', async () => {
    mock.currentIndex = 3;
    render(<TreinoExecucao />);
    await screen.findByText('LEG PRESS', { selector: 'h1' });
    fireEvent.change(screen.getByLabelText('Série 1 repetições'), { target: { value: '10' } });
    fireEvent.click(screen.getByLabelText('Confirmar série 1'));
    await screen.findByText('DESCANSO');
    expect(document.querySelector('[data-testid="inline-rest"] [role="timer"]')?.textContent).toBe('1:00');
    expect(screen.queryByText(/Descanso · /)).toBeNull();
  });
});

describe('Botão antigo "Correção ao vivo" (ao lado de Dor)', () => {
  it('não aparece mais, com ou sem Premium: a câmera fica só no botão ao lado das reps', async () => {
    mock.currentIndex = 4;
    render(<TreinoExecucao />);
    await screen.findByText('AGACHAMENTO SMITH', { selector: 'h1' });
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByTestId('live-correction-button')).toBeNull();
    expect(screen.queryByText('Correção ao vivo')).toBeNull();
    cleanup();
    mock.premiumCamera = true;
    render(<TreinoExecucao />);
    await screen.findByText('AGACHAMENTO SMITH', { selector: 'h1' });
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByTestId('live-correction-button')).toBeNull();
    expect(screen.queryByText('Correção ao vivo')).toBeNull();
  });
});


describe('finalização com contagem real', () => {
  // Exercício aberto sem séries confirmadas abre "Faltou registrar séries": marca um motivo e segue.
  const passMissing = async () => {
    const dialog = await screen.findByText('Faltou registrar séries').catch(() => null);
    if (!dialog) return;
    for (const b of screen.queryAllByRole('button', { name: 'Sem tempo' })) fireEvent.click(b);
    fireEvent.click(screen.getByRole('button', { name: 'Finalizar treino' }));
  };
  it('Henrique: sessão vazia curta permite continuar e sair sem marcar o dia', async () => {
    mock.currentIndex = 5;
    render(<TreinoExecucao />);
    await screen.findByRole('heading', { name: 'PRANCHA' });
    fireEvent.click(screen.getByRole('button', { name: 'Finalizar' }));
    await passMissing();
    fireEvent.click(await screen.findByRole('button', { name: 'Continuar treinando' }));
    expect(mock.updates.some(row => row.completion_source === 'too_short')).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Finalizar' }));
    await passMissing();
    fireEvent.click(await screen.findByRole('button', { name: 'Sair sem contar' }));
    await waitFor(() => expect(mock.updates.some(row => row.status === 'abandoned' && row.completion_source === 'too_short')).toBe(true));
    expect(mock.completedWorkout).not.toHaveBeenCalled();
    expect(mock.logWrites.flat()).toHaveLength(0);
  });
  it('salva todas as três séries preenchidas sem ✓ no fim; carga isolada fica fora', async () => {
    mock.ageMinutes = 15; mock.currentIndex = 5;
    mock.sessionSets = {
      0: [{weight:'40',reps:'10',completed:false},{weight:'40',reps:'9',completed:false}],
      1: [{weight:'14',reps:'10',completed:false},{weight:'14',reps:'',completed:false}],
    };
    render(<TreinoExecucao />);
    await screen.findByRole('heading', { name: 'PRANCHA' });
    fireEvent.click(screen.getByRole('button', { name: 'Finalizar' }));
    await passMissing();
    fireEvent.click(await screen.findByRole('button', { name: 'Pular' }));
    await waitFor(() => expect(mock.completedWorkout).toHaveBeenCalledTimes(1));
    expect(mock.logWrites.flat()).toHaveLength(3);
    expect(mock.logWrites.flat().map(row => row.reps)).toEqual([10,9,10]);
    expect(mock.updates.some(row => row.status === 'completed' && row.completion_source === 'manual')).toBe(true);
  });
});
