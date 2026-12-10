import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

const identifyExercise = vi.fn();
const compressImage = vi.fn();
vi.mock('@/lib/exerciseIdentify/client', () => ({
  identifyExercise: (...a: unknown[]) => identifyExercise(...a),
  compressImage: (...a: unknown[]) => compressImage(...a),
}));
vi.mock('sonner', () => ({ toast: { error: vi.fn(), info: vi.fn(), success: vi.fn() } }));
import { IdentifyExerciseDialog } from '@/components/admin/exerciseMedia/IdentifyExerciseDialog';

const RESULT = {
  nome_maquina: 'Hack', marca: '', nome_exercicio: 'HACK MACHINE', variacoes: [], grupo_muscular: 'Quadríceps',
  grupos_secundarios: ['Glúteos', 'Posterior'], musculos: 'quadríceps', confianca: 'alta', observacao: '', sugestoes: [],
};
const base = { open: true, onClose: () => {}, groups: ['Quadríceps'], exercises: [], onOpenExisting: () => {} };

beforeEach(() => {
  identifyExercise.mockReset();
  compressImage.mockReset();
  compressImage.mockImplementation(async (b: Blob) => `data:image/jpeg;base64,${b.size}`);
});
afterEach(cleanup);

describe('Identificar com IA aberto pelo editor de mídia', () => {
  it('entra com a imagem do vídeo e identifica na hora, sem toque; nada é usado sem "USAR"', async () => {
    let finish: (r: unknown) => void = () => {};
    identifyExercise.mockImplementation(() => new Promise((res) => { finish = res; }));
    const grabFrame = vi.fn(async () => new Blob(['QUADRO']));
    const onUse = vi.fn();
    render(<IdentifyExerciseDialog {...base} grabFrame={grabFrame} onUse={onUse} />);

    await waitFor(() => expect(identifyExercise).toHaveBeenCalledTimes(1));
    expect(grabFrame).toHaveBeenCalledTimes(1);
    expect(identifyExercise.mock.calls[0][0]).toEqual(['data:image/jpeg;base64,6']);
    expect(screen.getByText('IDENTIFICANDO…')).toBeTruthy();
    expect(screen.getByAltText('Imagem 1')).toBeTruthy();

    finish(RESULT);
    await waitFor(() => expect(screen.getByTestId('identify-result')).toBeTruthy());
    expect(onUse).not.toHaveBeenCalled();
    // Pode juntar mais fotos e pedir de novo.
    expect((screen.getByText('Enviar foto').closest('button') as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(screen.getByText('IDENTIFICAR DE NOVO'));
    await waitFor(() => expect(identifyExercise).toHaveBeenCalledTimes(2));
    expect(grabFrame).toHaveBeenCalledTimes(1);
  });

  it('aberto pelo formulário (sem vídeo) continua como estava: nada dispara sozinho', async () => {
    render(<IdentifyExerciseDialog {...base} grabFrame={null} onUse={() => {}} />);
    expect(screen.getByText('Tirar foto')).toBeTruthy();
    expect(screen.getByText('IDENTIFICAR')).toBeTruthy();
    expect(screen.queryByText('Usar quadro do vídeo')).toBeNull();
    await new Promise((r) => setTimeout(r, 30));
    expect(identifyExercise).not.toHaveBeenCalled();
    expect(compressImage).not.toHaveBeenCalled();
  });

  it('Usar aplica somente Quadríceps, mesmo com Glúteos e Posterior nos secundários', async () => {
    identifyExercise.mockResolvedValue(RESULT);
    const onUse = vi.fn();
    render(<IdentifyExerciseDialog {...base} grabFrame={async () => new Blob(['QUADRO'])} onUse={onUse} />);
    await waitFor(() => expect(screen.getByTestId('identify-result')).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: /^USAR$/ }));
    expect(onUse).toHaveBeenCalledWith(expect.objectContaining({ nome: 'HACK MACHINE', grupos: ['Quadríceps'] }));
  });

  it('se a captura falhar, não chama a IA e deixa enviar foto', async () => {
    render(<IdentifyExerciseDialog {...base} grabFrame={async () => { throw new Error('O vídeo ainda está carregando.'); }} onUse={() => {}} />);
    await waitFor(() => expect((screen.getByText('Enviar foto').closest('button') as HTMLButtonElement).disabled).toBe(false));
    expect(identifyExercise).not.toHaveBeenCalled();
  });
});
