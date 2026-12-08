import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildSessionStateLogRows } from '@/lib/workoutSessionResolution';

const METRICS = {
  reps_detectadas: 9, reps_salvas: 9, tempos: [{ ida: 1.1, volta: 1.8 }], amplitudes: [1],
  queda_velocidade: 0.4, rir_estimado: '1–2', exercicio_config: 'row',
};
const mock = vi.hoisted(() => ({
  user: { id: 'camera-student' },
  exercises: [
    { id: 'slot-0', exercise: 'REMADA BAIXA', series: '3', reps: '8-10', pause: '90s' },
    { id: 'slot-1', exercise: 'LEG PRESS', series: '3', reps: '10' },
  ],
  updates: [] as any[],
  local: vi.fn(),
  noop: vi.fn(),
  sets: { 0: [{ weight: '40', reps: '10', completed: true }, { weight: '', reps: '', completed: false }, { weight: '', reps: '', completed: false }] } as Record<number, any[]>,
  currentIndex: 0,
  screenProps: null as any,
}));
vi.mock('react-router-dom', () => ({
  useNavigate: () => mock.noop,
  useLocation: () => ({ key: 'camera-test', state: { exercises: mock.exercises, dayName: 'SEGUNDA-FEIRA', phase: 'semana_2' } }),
}));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: mock.user }) }));
vi.mock('@/hooks/useDailyTracking', () => ({ useDailyTracking: () => ({ completeWorkout: mock.noop }) }));
vi.mock('@/hooks/useActiveWorkoutSession', () => ({ useActiveWorkoutSession: () => ({ session: null, refresh: mock.noop, clear: mock.noop, setLocal: mock.local }) }));
vi.mock('@/hooks/useSessionProgression', () => ({ useSessionProgression: () => ({ snapshot: null }) }));
vi.mock('@/hooks/useStudentPlanRealtime', () => ({ useStudentPlanRealtime: () => {} }));
vi.mock('@/lib/offlineCache', () => ({
  fetchWithCache: async (_key: string, fetcher: () => Promise<unknown>) => ({ data: await fetcher(), fromCache: false }),
  getCached: async () => null, setCache: async () => {},
}));
vi.mock('@/lib/workoutSessionResolution', async importOriginal => ({
  ...await importOriginal<typeof import('@/lib/workoutSessionResolution')>(),
  resolveStaleWorkoutSessionsThrottled: async () => {},
}));
// A tela da câmera não roda no jsdom: o substituto só devolve o que a câmera conferiu.
vi.mock('@/components/repCounter/RepCounterScreen', () => ({
  default: (props: any) => {
    mock.screenProps = props;
    return <button type="button" onClick={() => props.onSave({ reps: 9, weight: '42,5', rir: 1, metrics: METRICS })}>stub salvar série</button>;
  },
}));
vi.mock('@/integrations/supabase/client', () => ({ supabase: {
  from: (table: string) => {
    let operation = 'select';
    const result = () => {
      if (table === 'workout_sessions' && operation === 'select') return { data: {
        id: 'df07c002-ca46-4cbc-b3fe-6f49f85e71c8', started_at: new Date().toISOString(), last_active_at: new Date().toISOString(),
        day_name: 'SEGUNDA-FEIRA', phase: 'semana_2', status: 'in_progress',
        session_state: { currentIndex: mock.currentIndex, sets: mock.sets },
      }, error: null };
      if (table === 'exercises') return { data: mock.exercises.map(ex => ({ id: ex.exercise, nome: ex.exercise, imagem_url: null, video_embed: null, grupo_muscular: 'COSTAS' })), error: null };
      return { data: operation === 'select' ? [] : null, error: null };
    };
    const q: any = {};
    for (const method of ['select', 'eq', 'neq', 'ilike', 'order', 'limit', 'lt', 'gte', 'in', 'range']) q[method] = () => q;
    q.update = (value: any) => { operation = 'update'; if (table === 'workout_sessions') mock.updates.push(value); return q; };
    q.upsert = () => { operation = 'upsert'; return q; };
    q.insert = () => { operation = 'insert'; return q; };
    q.maybeSingle = q.single = async () => result();
    q.then = (resolve: any) => Promise.resolve(result()).then(resolve);
    return q;
  },
} }));

import TreinoExecucao from '@/pages/TreinoExecucao';

const withCamera = (on: boolean) => {
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: on ? { getUserMedia: vi.fn() } : undefined });
};
const lastSets = () => [...mock.updates].reverse().find((u) => u.session_state?.sets?.[0]?.[1]?.completed)?.session_state;

beforeEach(() => { HTMLElement.prototype.scrollIntoView = vi.fn(); withCamera(true); mock.currentIndex = 0; mock.screenProps = null; });
afterEach(() => { cleanup(); localStorage.clear(); mock.updates.length = 0; });

describe('Contar com câmera — salvar série', () => {
  it('"Salvar série" segue o mesmo caminho do ✓ manual (sessão, descanso e próxima série)', async () => {
    // Registro manual.
    const manual = render(<TreinoExecucao />);
    await screen.findByRole('heading', { name: 'REMADA BAIXA' });
    await waitFor(() => expect(mock.local).toHaveBeenCalled());
    fireEvent.change(screen.getByLabelText('Série 2 repetições'), { target: { value: '9' } });
    mock.updates.length = 0;
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar série 2' }));
    const manualState = lastSets();
    expect(manualState.sets[0][1]).toMatchObject({ reps: '9', completed: true });
    // O ✓ manual inicia o descanso dentro do card da série 2, com 1:30 do plano.
    const restOf = async () => { const el = await screen.findByTestId('inline-rest'); return { set: el.closest('[data-workout-set]')!.getAttribute('data-workout-set'), time: el.querySelector('[role="timer"]')!.textContent }; };
    const manualRest = await restOf();
    expect(manualRest).toEqual({ set: '0:1', time: '1:30' });
    const manualKeys = Object.keys(manualState).sort();
    manual.unmount(); cleanup(); localStorage.clear(); mock.updates.length = 0;

    // Mesma série pela câmera.
    render(<TreinoExecucao />);
    await screen.findByRole('heading', { name: 'REMADA BAIXA' });
    await waitFor(() => expect(mock.local.mock.calls.length).toBeGreaterThan(1));
    fireEvent.click(screen.getByRole('button', { name: 'Contar série 2 com câmera' }));
    fireEvent.click(await screen.findByRole('button', { name: 'stub salvar série' }));
    expect(mock.screenProps).toMatchObject({ setNumber: 2, totalSets: 3, targetLabel: '8-10', restSeconds: 90 });
    const state = lastSets();
    const saved = state.sets[0][1];
    expect(saved).toMatchObject({ reps: '9', weight: '42,5', completed: true, rir: '1', cameraMetrics: METRICS });
    // Mesmas chaves de sessão e o mesmo descanso do registro manual.
    expect(Object.keys(state).sort()).toEqual(manualKeys);
    expect(await restOf()).toEqual(manualRest);
    expect(state.sets[0][0]).toEqual(manualState.sets[0][0]);
    // A tela da câmera fecha e a série aparece confirmada.
    await waitFor(() => expect(screen.queryByRole('button', { name: 'stub salvar série' })).toBeNull());
    expect(screen.queryByRole('button', { name: 'Contar série 2 com câmera' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Contar série 3 com câmera' })).toBeInTheDocument();
    // As medições seguem para o registro da série.
    const { rows } = buildSessionStateLogRows({ id: 's', student_id: mock.user.id, phase: null, day_name: 'SEGUNDA-FEIRA' }, { ...state, exerciseNames: ['REMADA BAIXA', 'LEG PRESS'] }, '2026-12-08T21:00:00Z');
    expect(rows[1]).toMatchObject({ set_number: 2, reps: 9, weight_kg: 42.5, rir: 1, camera_metrics: { ...METRICS, reps_salvas: 9 } });
    expect(rows[0].camera_metrics).toBeUndefined();
  });

  it('botão só aparece em exercício suportado e com câmera disponível', async () => {
    withCamera(false);
    const first = render(<TreinoExecucao />);
    await screen.findByRole('heading', { name: 'REMADA BAIXA' });
    expect(screen.queryByTestId('rep-camera-button')).toBeNull();
    first.unmount(); cleanup(); localStorage.clear();

    withCamera(true);
    mock.currentIndex = 1;
    render(<TreinoExecucao />);
    await screen.findByRole('heading', { name: 'LEG PRESS' });
    expect(screen.queryByTestId('rep-camera-button')).toBeNull();
  });
});
