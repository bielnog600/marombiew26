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
    { id: 'slot-1', exercise: 'CROSS OVER', series: '3', reps: '10' },
  ],
  updates: [] as any[],
  local: vi.fn(),
  noop: vi.fn(),
  sets: { 0: [{ weight: '40', reps: '10', completed: true }, { weight: '', reps: '', completed: false }, { weight: '', reps: '', completed: false }] } as Record<number, any[]>,
  currentIndex: 0,
  screenProps: null as any,
  videoRequests: [] as any[],
  queueState: { pending: 0, sending: false, lastSentAt: null },
  queueVideo: vi.fn(async (..._args: any[]): Promise<string | null> => 'video-1'),
  patchVideo: vi.fn(async (..._args: any[]) => {}),
}));
const VIDEO = { blob: new Blob(['v'], { type: 'video/mp4' }), mime: 'video/mp4', durationS: 31.2, truncated: false };
const MARKS = { reps: [{ n: 1, t: 3.2, ida: 1.1, volta: 1.8, amplitude: 1, lenta: false, curta: false }], rir_estimado: '1–2', queda_velocidade: 0.4, exercicio_config: 'row' };
// A fila real usa IndexedDB e o storage: aqui só importa o que o treino pede a ela.
vi.mock('@/lib/setVideo/queue', () => ({
  startSetVideoSync: () => {},
  getSetVideoQueue: () => ({ subscribe: () => () => {}, state: () => mock.queueState, patch: mock.patchVideo }),
  queueSetVideo: (...args: any[]) => mock.queueVideo(...args),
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
    return (
      <div>
        <button type="button" onClick={() => props.onSave(1, { reps: 9, weight: '42,5', rir: 1, metrics: METRICS })}>stub salvar série</button>
        <button type="button" onClick={() => props.onWeightChange(2, '47,5')}>stub mudar carga</button>
        <button type="button" onClick={() => props.onSave(2, { reps: 7, weight: props.sets[2].weight, rir: null, metrics: METRICS })}>stub salvar série 3</button>
        <button type="button" onClick={() => props.onCorrect(1, { reps: 8, weight: '40', metrics: { ...METRICS, reps_salvas: 8 } })}>stub corrigir</button>
        <button type="button" onClick={() => props.record?.onVideo(1, VIDEO, MARKS)}>stub vídeo pronto</button>
      </div>
    );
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
      if (table === 'video_requests') return { data: mock.videoRequests, error: null };
      if (table === 'exercises') return { data: mock.exercises.map(ex => ({ id: ex.exercise, nome: ex.exercise, imagem_url: null, video_embed: null, grupo_muscular: 'COSTAS' })), error: null };
      return { data: operation === 'select' ? [] : null, error: null };
    };
    const q: any = {};
    for (const method of ['select', 'eq', 'neq', 'ilike', 'order', 'limit', 'lt', 'gte', 'in', 'range', 'is']) q[method] = () => q;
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
afterEach(() => {
  cleanup(); localStorage.clear(); mock.updates.length = 0; mock.videoRequests = [];
  mock.queueVideo.mockReset(); mock.queueVideo.mockResolvedValue('video-1'); mock.patchVideo.mockClear();
  delete (window as any).MediaRecorder;
});
/** Aparelho que consegue gravar (o jsdom não tem MediaRecorder). */
const withRecorder = () => { (window as any).MediaRecorder = Object.assign(function MediaRecorder() {}, { isTypeSupported: (m: string) => m === 'video/mp4' }); };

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
    await screen.findByRole('button', { name: 'stub salvar série' });
    // A câmera recebe as séries do treino: a 2ª é a próxima pendente, com meta e descanso do plano.
    expect(mock.screenProps.sets).toHaveLength(3);
    expect(mock.screenProps.sets[0]).toMatchObject({ completed: true, weight: '40' });
    expect(mock.screenProps.sets[1]).toMatchObject({ completed: false, countable: true, targetLabel: '8-10', restSeconds: 90 });
    expect(mock.screenProps.nextExercise).toEqual({ name: 'CROSS OVER', camera: false });
    fireEvent.click(screen.getByRole('button', { name: 'stub salvar série' }));
    const state = lastSets();
    const saved = state.sets[0][1];
    expect(saved).toMatchObject({ reps: '9', weight: '42,5', completed: true, rir: '1', cameraMetrics: METRICS });
    // Mesmas chaves de sessão e o mesmo descanso do registro manual.
    expect(Object.keys(state).sort()).toEqual(manualKeys);
    expect(await restOf()).toEqual(manualRest);
    expect(state.sets[0][0]).toEqual(manualState.sets[0][0]);
    // A câmera continua aberta, com a série confirmada e o descanso do app rodando nela.
    await waitFor(() => expect(mock.screenProps.sets[1]).toMatchObject({ completed: true, reps: '9', weight: '42,5' }));
    expect(screen.getByRole('button', { name: 'stub salvar série' })).toBeInTheDocument();
    expect(mock.screenProps.rest).toMatchObject({ setIndex: 1, total: 90 });
    expect(screen.queryByRole('button', { name: 'Contar série 2 com câmera' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Contar série 3 com câmera' })).toBeInTheDocument();
    // As medições seguem para o registro da série.
    const { rows } = buildSessionStateLogRows({ id: 's', student_id: mock.user.id, phase: null, day_name: 'SEGUNDA-FEIRA' }, { ...state, exerciseNames: ['REMADA BAIXA', 'CROSS OVER'] }, '2026-12-08T21:00:00Z');
    expect(rows[1]).toMatchObject({ set_number: 2, reps: 9, weight_kg: 42.5, rir: 1, camera_metrics: { ...METRICS, reps_salvas: 9 } });
    expect(rows[0].camera_metrics).toBeUndefined();

    // "Corrigir" regrava a MESMA série: sem série nova, sem desmarcar e sem reiniciar o descanso.
    const restBefore = mock.screenProps.rest;
    fireEvent.click(screen.getByRole('button', { name: 'stub corrigir' }));
    await waitFor(() => expect(mock.screenProps.sets[1]).toMatchObject({ completed: true, reps: '8', weight: '40' }));
    const fixed = lastSets();
    expect(fixed.sets[0]).toHaveLength(3);
    expect(fixed.sets[0][1]).toMatchObject({ reps: '8', weight: '40', completed: true, rir: '1' });
    expect(fixed.sets[0][2].completed).toBe(false);
    expect(mock.screenProps.rest).toMatchObject({ setIndex: restBefore.setIndex, total: restBefore.total });
    const fixedRows = buildSessionStateLogRows({ id: 's', student_id: mock.user.id, phase: null, day_name: 'SEGUNDA-FEIRA' }, { ...fixed, exerciseNames: ['REMADA BAIXA', 'CROSS OVER'] }, '2026-12-08T21:00:00Z').rows;
    expect(fixedRows.filter((r: any) => r.set_number === 2)).toHaveLength(1);
    expect(fixedRows[1]).toMatchObject({ set_number: 2, reps: 8, weight_kg: 40, camera_metrics: { reps_detectadas: 9, reps_salvas: 8 } });
    expect(fixedRows).toHaveLength(2);

    // Carga mudada na câmera: vai para a mesma linha da lista e para a série salva.
    expect(mock.screenProps.sets[2]).toMatchObject({ completed: false, typeLabel: 'Trabalho', targetLabel: '8-10' });
    fireEvent.click(screen.getByRole('button', { name: 'stub mudar carga' }));
    await waitFor(() => expect(mock.screenProps.sets[2].weight).toBe('47,5'));
    expect(screen.getByRole('button', { name: 'Série 3 diminuir carga' }).parentElement!.querySelector('input')!.value).toBe('47,5');
    fireEvent.click(screen.getByRole('button', { name: 'stub salvar série 3' }));
    await waitFor(() => expect(mock.screenProps.sets[2]).toMatchObject({ completed: true, reps: '7', weight: '47,5' }));
    // Série já confirmada não muda mais pela carga da câmera (só pelo "Corrigir").
    fireEvent.click(screen.getByRole('button', { name: 'stub mudar carga' }));
    expect(mock.screenProps.sets[2].weight).toBe('47,5');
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
    await screen.findByRole('heading', { name: 'CROSS OVER' });
    expect(screen.queryByTestId('rep-camera-button')).toBeNull();
  });

  it('vídeo da série entra na fila sem bloquear o salvar; falha no vídeo não desfaz a série', async () => {
    withRecorder();
    // O envio nunca termina: a série tem de ficar salva do mesmo jeito.
    mock.queueVideo.mockImplementation(() => new Promise(() => {}));
    render(<TreinoExecucao />);
    await screen.findByRole('heading', { name: 'REMADA BAIXA' });
    await waitFor(() => expect(mock.local).toHaveBeenCalled());
    fireEvent.click(screen.getByRole('button', { name: 'Contar série 2 com câmera' }));
    await screen.findByRole('button', { name: 'stub salvar série' });
    // Sem pedido do coach a chave vem desligada.
    expect(mock.screenProps.record.requested).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'stub salvar série' }));
    await waitFor(() => expect(mock.screenProps.sets[1]).toMatchObject({ completed: true, reps: '9', weight: '42,5' }));
    fireEvent.click(screen.getByRole('button', { name: 'stub vídeo pronto' }));
    expect(mock.queueVideo).toHaveBeenCalledTimes(1);
    expect(mock.queueVideo.mock.calls[0][0]).toBe(VIDEO);
    expect(mock.queueVideo.mock.calls[0][1]).toMatchObject({
      studentId: 'camera-student', sessionId: 'df07c002-ca46-4cbc-b3fe-6f49f85e71c8', exerciseName: 'REMADA BAIXA',
      setNumber: 2, setType: 'work', reps: '9', weight: '42,5', repMarks: MARKS,
    });
    expect(lastSets().sets[0][1]).toMatchObject({ completed: true, reps: '9', weight: '42,5' });
    expect(await screen.findByTestId('inline-rest')).toBeInTheDocument();

    // Aparelho não conseguiu guardar o vídeo (null): a próxima série salva normalmente.
    mock.queueVideo.mockResolvedValue(null);
    fireEvent.click(screen.getByRole('button', { name: 'stub salvar série 3' }));
    await waitFor(() => expect(mock.screenProps.sets[2]).toMatchObject({ completed: true, reps: '7' }));
    fireEvent.click(screen.getByRole('button', { name: 'stub vídeo pronto' }));
    await waitFor(() => expect(mock.queueVideo).toHaveBeenCalledTimes(2));
    expect(lastSets().sets[0][2]).toMatchObject({ completed: true, reps: '7' });
  });

  it('série corrigida depois de gravar acerta reps e carga do vídeo enviado', async () => {
    withRecorder();
    render(<TreinoExecucao />);
    await screen.findByRole('heading', { name: 'REMADA BAIXA' });
    await waitFor(() => expect(mock.local).toHaveBeenCalled());
    fireEvent.click(screen.getByRole('button', { name: 'Contar série 2 com câmera' }));
    fireEvent.click(await screen.findByRole('button', { name: 'stub salvar série' }));
    await waitFor(() => expect(mock.screenProps.sets[1].completed).toBe(true));
    fireEvent.click(screen.getByRole('button', { name: 'stub vídeo pronto' }));
    await waitFor(() => expect(mock.queueVideo).toHaveBeenCalledTimes(1));
    await Promise.resolve();
    expect(mock.patchVideo).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'stub corrigir' }));
    await waitFor(() => expect(mock.patchVideo).toHaveBeenCalledWith('video-1', { reps: 8, load_kg: 40 }));
  });

  it('pedido de vídeo do coach liga a chave e mostra o selo só naquele exercício', async () => {
    withRecorder();
    mock.videoRequests = [{ id: 'r1', student_id: 'camera-student', exercise_name: 'Remada baixa', exercise_key: 'remada baixa', note: null, fulfilled_at: null }];
    const first = render(<TreinoExecucao />);
    await screen.findByRole('heading', { name: 'REMADA BAIXA' });
    expect(await screen.findByTestId('coach-requested-badge')).toHaveTextContent('Coach pediu vídeo');
    fireEvent.click(screen.getByRole('button', { name: 'Contar série 2 com câmera' }));
    await screen.findByRole('button', { name: 'stub salvar série' });
    expect(mock.screenProps.record.requested).toBe(true);
    // Vídeo gravado atende o pedido: o selo some.
    fireEvent.click(screen.getByRole('button', { name: 'stub salvar série' }));
    fireEvent.click(screen.getByRole('button', { name: 'stub vídeo pronto' }));
    await waitFor(() => expect(screen.queryByTestId('coach-requested-badge')).toBeNull());
    first.unmount(); cleanup(); mock.updates.length = 0;

    // Outro exercício (sem contagem pela câmera): sem selo, com o botão só de gravar na série atual.
    mock.currentIndex = 1;
    render(<TreinoExecucao />);
    await screen.findByRole('heading', { name: 'CROSS OVER' });
    expect(await screen.findByTestId('set-video-button')).toHaveTextContent('Gravar para o coach');
    expect(screen.queryByTestId('coach-requested-badge')).toBeNull();
    expect(screen.queryByTestId('rep-camera-button')).toBeNull();
  });

  it('sem suporte a gravação no aparelho, nada de vídeo aparece', async () => {
    mock.currentIndex = 1;
    render(<TreinoExecucao />);
    await screen.findByRole('heading', { name: 'CROSS OVER' });
    expect(screen.queryByTestId('set-video-button')).toBeNull();
  });
});
