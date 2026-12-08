import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { normalizeCardioIntervals } from '@/lib/cardioIntervals';
import { buildEquipment } from '@/lib/officeWizard/cardioWizard';
import type { CardioProtocol } from '@/lib/cardioParser';

const voiceSpy = vi.fn();
vi.mock('@/lib/tabataVoicePlayer', () => ({ createTabataVoice: (...a: unknown[]) => { voiceSpy(...a); throw new Error('sem voz no cardio'); } }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'aluno-1' }, role: 'aluno', isAdmin: false }) }));

const writes: { table: string; op: string; row: any }[] = [];
vi.mock('@/integrations/supabase/client', () => {
  const builder = (table: string) => {
    let single = false;
    const b: any = {
      select: () => b, eq: () => b, order: () => b, limit: () => b, not: () => b, in: () => b, is: () => b, neq: () => b,
      maybeSingle: () => { single = true; return b; },
      insert: async (row: any) => { writes.push({ table, op: 'insert', row }); return { error: null }; },
      upsert: async (row: any) => { writes.push({ table, op: 'upsert', row }); return { error: null }; },
      update: (row: any) => { writes.push({ table, op: 'update', row }); return b; },
      then: (res: any, rej: any) => Promise.resolve({ data: single ? null : [], error: null }).then(res, rej),
    };
    return b;
  };
  return {
    supabase: {
      from: builder,
      rpc: async () => ({ data: [], error: null }),
      storage: { from: () => ({ download: async () => ({ data: null, error: new Error('x') }) }) },
      auth: { getUser: async () => ({ data: { user: { id: 'aluno-1' } } }) },
    },
  };
});

import CardioExecucao from '@/pages/CardioExecucao';

// HIIT 2:00 a 6 km/h / 1:00 a 4 km/h × 8, como sai do cardio-agent depois do ajuste
const base: CardioProtocol = {
  title: 'HIIT Esteira', modality: 'passadeira', objective: 'Condicionamento', level: 'intermediario', intensity: 'intensa',
  structure: 'hiit', totalDurationMin: 32, frequencyPerWeek: 3,
  blocks: [
    { name: 'Aquecimento', type: 'aquecimento', durationSec: 300, intensityLabel: 'leve', targetZone: 'Z1', speedKmh: 4 },
    { name: 'Tiro', type: 'pico', durationSec: 60, intensityLabel: 'forte' },
    { name: 'Trote', type: 'recuperacao', durationSec: 60, intensityLabel: 'leve' },
    { name: 'Desaceleração', type: 'desaceleracao', durationSec: 180, intensityLabel: 'leve', targetZone: 'Z1', speedKmh: 4 },
  ],
};
const protocol = normalizeCardioIntervals(base, {
  style: 'hiit', equipment: buildEquipment({ tSpeedHard: '6', tSpeedEasy: '4', tWorkSec: '120', tRestSec: '60', rounds: '8' }),
}).payload;

const open = () => render(
  <MemoryRouter initialEntries={['/', { pathname: '/cardio-execucao', state: { protocol, planId: 'plan-c' } }]} initialIndex={1}>
    <Routes>
      <Route path="/" element={<p>home</p>} />
      <Route path="/cardio-execucao" element={<CardioExecucao />} />
    </Routes>
  </MemoryRouter>,
);
const click = (name: RegExp) => fireEvent.click(screen.getByRole('button', { name }));

beforeEach(() => { writes.length = 0; localStorage.clear(); voiceSpy.mockClear(); });

describe('Execução do cardio — tela cheia', () => {
  it('INICIAR CARDIO da tela Cardio começa direto no Prepare-se, sem a tela inicial, com o título curto', async () => {
    render(
      <MemoryRouter initialEntries={['/', { pathname: '/cardio-execucao', state: { protocol, planId: 'plan-c', protocolIndex: 1, autoStart: true } }]} initialIndex={1}>
        <Routes>
          <Route path="/" element={<p>home</p>} />
          <Route path="/cardio-execucao" element={<CardioExecucao />} />
        </Routes>
      </MemoryRouter>,
    );
    await act(async () => {});
    expect(screen.queryByTestId('cardio-pre-screen')).toBeNull();
    expect(screen.getByTestId('cardio-phase-count')).toHaveTextContent('Prepare-se');
    expect(screen.getByTestId('cardio-player')).toHaveTextContent('HIIT na Passadeira');
    expect(screen.getByTestId('cardio-next-card')).toHaveTextContent('Próximo: Aquecimento');
  });

  it('Executar do admin (pré-visualização) continua abrindo na tela inicial', async () => {
    open();
    await act(async () => {});
    expect(screen.getByTestId('cardio-pre-screen')).toBeInTheDocument();
  });

  it('mostra as 18 fases, o pico com 6 km/h e a recuperação a seguir', async () => {
    open();
    await act(async () => {});
    expect(screen.getByTestId('cardio-pre-screen')).toHaveTextContent('Pico forte');
    click(/Iniciar/);
    expect(screen.getByTestId('cardio-next-card')).toHaveTextContent('Próximo: Aquecimento');
    click(/Próxima fase/); // → aquecimento
    expect(screen.getByTestId('cardio-phase-count')).toHaveTextContent('Fase 1 de 18');
    click(/Próxima fase/); // → pico 1
    expect(screen.getByTestId('cardio-phase-name')).toHaveTextContent('Pico forte');
    expect(screen.getByTestId('cardio-intensity-tag')).toHaveTextContent('Alta');
    expect(screen.getByTestId('cardio-ring-time')).toHaveTextContent('2:00');
    expect(screen.getByTestId('cardio-params')).toHaveTextContent('6');
    expect(screen.getByTestId('cardio-params')).toHaveTextContent('km/h');
    expect(screen.getByTestId('cardio-segments').children).toHaveLength(18);
    click(/Fase anterior/);
    expect(screen.getByTestId('cardio-phase-name')).toHaveTextContent('Aquecimento');
  });

  it('cardio não usa as falas gravadas do Fabiew (só bipes)', async () => {
    open();
    await act(async () => {});
    click(/Iniciar/); click(/Próxima fase/); click(/Próxima fase/);
    expect(voiceSpy).not.toHaveBeenCalled();
  });

  it('Finalizar sessão abre a tela final e o Concluir salva Como foi?, estrelas e modalidade', async () => {
    open();
    await act(async () => {});
    click(/Iniciar/);
    click(/Próxima fase/); click(/Próxima fase/); click(/Próxima fase/); // aquecimento + pico 1 feitos
    fireEvent.click(screen.getByText(/Finalizar sessão/));
    click(/^Finalizar$/);
    expect(screen.getByTestId('cardio-finish')).toHaveTextContent('Boa! Sessão concluída!');
    expect(screen.getByTestId('cardio-finish-duration')).toHaveTextContent('2 fases de 18');
    expect(screen.getByRole('radio', { name: 'Esteira' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByTestId('cardio-kcal-estimate')).toHaveTextContent(/~\d+ kcal estimado/);

    fireEvent.click(screen.getByRole('radio', { name: 'Moderado' }));
    expect(screen.getByTestId('cardio-effort-label')).toHaveTextContent('Moderado');
    fireEvent.click(screen.getByRole('radio', { name: '4 estrelas' }));
    fireEvent.click(screen.getByRole('radio', { name: 'Bike' }));
    click(/Concluir cardio/);

    // Depois de salvo: resumo com "Compartilhar resultado"; Fechar volta para a tela anterior.
    await waitFor(() => expect(screen.getByTestId('cardio-share')).toBeInTheDocument());
    expect(screen.getByRole('button', { name: /Compartilhar resultado/ })).toBeInTheDocument();
    expect(screen.getByTestId('cardio-share-card')).toHaveTextContent('BIKE');
    expect(screen.getByTestId('cardio-share-card')).toHaveTextContent('@marombiew');
    fireEvent.click(screen.getByRole('button', { name: /^Fechar$/ }));
    await waitFor(() => expect(screen.getByText('home')).toBeInTheDocument());
    const saved = writes.filter(w => w.table === 'cardio_sessions' && w.op === 'upsert').pop()!.row;
    expect(saved).toMatchObject({ status: 'completed', rpe: 3, rating: 4, modality: 'bike', completed_blocks: 2, total_blocks: 18, plan_id: 'plan-c', student_id: 'aluno-1' });
  });

  it('faixa de cadência só aparece na bike com cadência no bloco atual (esteira não muda)', async () => {
    const bike: CardioProtocol = {
      ...base, title: 'Bike', modality: 'bike',
      blocks: [
        { name: 'Aquecimento', type: 'aquecimento', durationSec: 120, intensityLabel: 'leve', resistanceLevel: 4 },
        { name: 'Pico', type: 'pico', durationSec: 60, intensityLabel: 'forte', cadenceRpm: 90, resistanceLevel: 10 },
      ],
    };
    const view = render(
      <MemoryRouter initialEntries={['/', { pathname: '/cardio-execucao', state: { protocol: bike, planId: 'plan-b' } }]} initialIndex={1}>
        <Routes><Route path="/" element={<p>home</p>} /><Route path="/cardio-execucao" element={<CardioExecucao />} /></Routes>
      </MemoryRouter>,
    );
    click(/Iniciar/);
    expect(screen.queryByTestId('cadence-band')).toBeNull(); // Prepare-se
    click(/Próxima fase/); // aquecimento sem cadência
    expect(screen.queryByTestId('cadence-band')).toBeNull();
    click(/Próxima fase/); // pico 90 rpm
    expect(screen.getByTestId('cadence-band')).toHaveAttribute('data-rpm', '90');
    expect(screen.getByTestId('cadence-rpm')).toHaveTextContent('90');
    view.unmount();

    open(); // esteira
    click(/Iniciar/); click(/Próxima fase/); click(/Próxima fase/);
    expect(screen.queryByTestId('cadence-band')).toBeNull();
  });
});

// ───────────── Cardio com o app minimizado / fechado (o tempo nunca para) ─────────────

let visibility: DocumentVisibilityState = 'visible';
Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => visibility });
const setVisible = (v: DocumentVisibilityState) => {
  visibility = v;
  act(() => { document.dispatchEvent(new Event('visibilitychange')); });
};
const flush = () => act(async () => { await vi.advanceTimersByTimeAsync(20); });
const advance = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const KEY = 'marombiew:cardio_active_session';
const localSnap = () => JSON.parse(localStorage.getItem(KEY) || 'null');

describe('Cardio em segundo plano — tempo pelo relógio real', () => {
  beforeEach(() => { vi.useFakeTimers({ shouldAdvanceTime: false }); visibility = 'visible'; });
  afterEach(() => { vi.useRealTimers(); });

  const d = protocol.blocks.map(b => b.durationSec);

  it('minimizar 2 min não pausa: guarda o ponto como rodando e, ao voltar, tempo e fase estão certos', async () => {
    open();
    await flush();
    click(/Iniciar/);
    await advance(10_300); // Prepare-se → fase 1
    expect(screen.getByTestId('cardio-phase-count')).toHaveTextContent('Fase 1 de');
    setVisible('hidden');
    expect(localSnap()).toMatchObject({ phase: 'block', blockIndex: 0, running: true });
    expect(writes.some(w => w.op === 'upsert' && w.row.status === 'paused')).toBe(false);
    // App suspenso pelo iPhone: nenhum timer roda; passa o resto da fase 1 + 30 s da fase 2.
    vi.setSystemTime(Date.now() + d[0] * 1000 + 30_000 - 300);
    setVisible('visible');
    await flush();
    expect(screen.queryByTestId('cardio-resume-offer')).toBeNull();
    expect(screen.queryByTestId('cardio-resume-countdown')).toBeNull();
    expect(screen.getByRole('button', { name: /^Pausar$/ })).toBeInTheDocument();
    expect(screen.getByTestId('cardio-phase-count')).toHaveTextContent('Fase 2 de');
    expect(screen.getByTestId('cardio-ring-time')).toHaveTextContent(`${Math.floor((d[1] - 30) / 60)}:${String((d[1] - 30) % 60).padStart(2, '0')}`);
  });

  it('pausar pelo botão é a única coisa que para o tempo', async () => {
    open();
    await flush();
    click(/Iniciar/);
    await advance(10_300);
    click(/^Pausar$/);
    const before = screen.getByTestId('cardio-ring-time').textContent;
    setVisible('hidden');
    expect(localSnap().running).toBeUndefined();
    vi.setSystemTime(Date.now() + 120_000);
    setVisible('visible');
    await flush();
    expect(screen.getByTestId('cardio-ring-time').textContent).toBe(before);
    expect(screen.getByRole('button', { name: /^Retomar$/ })).toBeInTheDocument();
  });

  it('app fechado e reaberto: continua pelo relógio na fase de agora, sem contagem', async () => {
    const first = open();
    await flush();
    click(/Iniciar/);
    await advance(10_300);
    setVisible('hidden');
    const running = localStorage.getItem(KEY)!;
    first.unmount();
    localStorage.setItem(KEY, running); // app morto: ficou o retrato "rodando"
    setVisible('visible');
    vi.setSystemTime(Date.now() + d[0] * 1000 + d[1] * 1000 + 20_000 - 300);
    open();
    await flush();
    const offer = screen.getByTestId('cardio-resume-offer');
    expect(offer).toHaveTextContent('Fase 3 de');
    expect(offer).toHaveTextContent('rodando');
    fireEvent.click(screen.getByRole('button', { name: /Continuar/ }));
    await flush();
    expect(screen.queryByTestId('cardio-resume-countdown')).toBeNull();
    await advance(300);
    expect(screen.getByTestId('cardio-phase-count')).toHaveTextContent('Fase 3 de');
    expect(screen.getByRole('button', { name: /^Pausar$/ })).toBeInTheDocument();
  });

  it('ficou fora até depois do fim: abre o Finalizar com a duração do cardio (não o tempo fora)', async () => {
    open();
    await flush();
    click(/Iniciar/);
    await advance(10_300);
    setVisible('hidden');
    const total = d.reduce((a, b) => a + b, 0);
    vi.setSystemTime(Date.now() + total * 1000 + 3 * 60 * 60 * 1000);
    setVisible('visible');
    await flush();
    await flush();
    expect(screen.queryByTestId('cardio-player')).toBeNull();
    const done = writes.filter(w => w.table === 'cardio_sessions' && w.op === 'upsert' && w.row.status === 'completed').pop()!.row;
    expect(done.duration_seconds).toBeGreaterThanOrEqual(total + 9);
    expect(done.duration_seconds).toBeLessThanOrEqual(total + 11);
    expect(done.completed_blocks).toBe(d.length);
  });

  it('interruptor "Bipes com o app minimizado" aparece ligado e lembra quando desligado', async () => {
    open();
    await flush();
    const sw = screen.getByRole('switch', { name: 'Bipes com o app minimizado' });
    expect(sw).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByTestId('bg-beeps-switch')).toHaveTextContent('No iPhone pode abaixar a música enquanto toca.');
    fireEvent.click(sw);
    expect(localStorage.getItem('marombiew:bg-beeps')).toBe('off');
    expect(screen.getByRole('switch', { name: 'Bipes com o app minimizado' })).toHaveAttribute('aria-checked', 'false');
  });
});
