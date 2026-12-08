import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const mock = vi.hoisted(() => ({ rows: [] as any[], inserted: [] as any[], deleted: [] as string[] }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'coach-1' } }) }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: {
  from: () => {
    let op = 'select';
    const q: any = {};
    for (const m of ['select', 'eq', 'is']) q[m] = () => q;
    q.insert = (row: any) => { op = 'insert'; mock.inserted.push(row); mock.rows.push({ id: 'req-1', fulfilled_at: null, ...row }); return q; };
    q.delete = () => { op = 'delete'; return q; };
    const eq = q.eq;
    q.eq = (col: string, value: string) => { if (op === 'delete' && col === 'id') { mock.deleted.push(value); mock.rows = mock.rows.filter((r) => r.id !== value); } return eq(); };
    q.then = (resolve: any) => Promise.resolve({ data: op === 'select' ? mock.rows : null, error: null }).then(resolve);
    return q;
  },
} }));

import { VideoRequestButton, VideoRequestProvider } from '@/components/setVideo/admin/VideoRequestControl';

afterEach(() => { cleanup(); mock.rows = []; mock.inserted = []; mock.deleted = []; });

describe('Pedir vídeo no editor de treino', () => {
  it('cria o pedido para aquele exercício do aluno e permite cancelar', async () => {
    render(
      <VideoRequestProvider studentId="aluno-1">
        <VideoRequestButton exerciseName="Elevação Pélvica" />
        <VideoRequestButton exerciseName="Agachamento livre" />
      </VideoRequestProvider>,
    );
    const [pelvica, agachamento] = screen.getAllByTestId('video-request-button');
    expect(pelvica).toHaveTextContent('Pedir vídeo');
    fireEvent.click(pelvica);
    await waitFor(() => expect(pelvica).toHaveTextContent('Vídeo pedido · cancelar'));
    expect(mock.inserted).toEqual([{ student_id: 'aluno-1', exercise_name: 'Elevação Pélvica', exercise_key: 'elevacao pelvica', note: null, requested_by: 'coach-1' }]);
    // Só o exercício pedido fica marcado.
    expect(agachamento).toHaveTextContent('Pedir vídeo');
    expect(agachamento).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(pelvica);
    await waitFor(() => expect(pelvica).toHaveTextContent('Pedir vídeo'));
    expect(mock.deleted).toEqual(['req-1']);
  });

  it('fora da ficha de um aluno o botão não aparece', () => {
    render(<VideoRequestButton exerciseName="Agachamento livre" />);
    expect(screen.queryByTestId('video-request-button')).toBeNull();
  });
});
