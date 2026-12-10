import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

const calls: string[] = [];
const identifyExercise = vi.fn();
const prepareStreamMp4 = vi.fn();
const uploadStill = vi.fn();
const captureStill = vi.fn();
const saveExerciseMedia = vi.fn();
const thumbnailBlob = vi.fn();
const clipStreamVideo = vi.fn();
let videoTime = 0;

vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));
vi.mock('sonner', () => ({ toast: { error: vi.fn(), info: vi.fn(), success: vi.fn() } }));
vi.mock('@/lib/exerciseMedia/capture', () => ({
  attachSource: () => () => {},
  captureStill: (...a: unknown[]) => captureStill(...a),
  deleteLoopFile: async () => {},
  loopRecordingMime: () => null,
  paintCrop: () => {},
  prefersMp4Source: () => false,
  recordLoop: vi.fn(),
  saveExerciseMedia: (...a: unknown[]) => saveExerciseMedia(...a),
  seekTo: async () => {},
  uploadLoop: vi.fn(),
  uploadStill: (...a: unknown[]) => uploadStill(...a),
}));
vi.mock('@/lib/exerciseMedia/videoAsImage', () => ({
  prepareStreamMp4: (...a: unknown[]) => prepareStreamMp4(...a),
  thumbnailBlob: (...a: unknown[]) => thumbnailBlob(...a),
  clipStreamVideo: (...a: unknown[]) => clipStreamVideo(...a),
}));
vi.mock('@/lib/exerciseMedia/streamUpload', () => ({ uploadExerciseVideo: vi.fn() }));
vi.mock('@/lib/exerciseIdentify/client', () => ({
  compressImage: async (b: Blob) => `data:image/jpeg;base64,${b.size}`,
  identifyExercise: (...a: unknown[]) => identifyExercise(...a),
}));
import { ExerciseMediaEditor } from '@/components/admin/exerciseMedia/ExerciseMediaEditor';

const ID = '0c9d0d80da0d793ba764cd48ae9f3cbd';
const MP4 = `https://customer-vqfal80lir76xyf0.cloudflarestream.com/${ID}/downloads/default.mp4`;
const CLIP = 'ab12cd34ef56ab12cd34ef56ab12cd34';
const CLIP_EMBED = `<iframe src="https://iframe.videodelivery.net/${CLIP}?muted=true&preload=true&loop=true&autoplay=true"></iframe>`;
const RESULT = {
  nome_maquina: 'Hack', marca: '', nome_exercicio: 'HACK MACHINE', variacoes: [], grupo_muscular: 'Quadríceps',
  grupos_secundarios: [], musculos: 'quadríceps', confianca: 'alta', observacao: '', sugestoes: [],
};

beforeEach(() => {
  calls.length = 0;
  for (const m of [identifyExercise, prepareStreamMp4, uploadStill, captureStill, saveExerciseMedia, thumbnailBlob, clipStreamVideo]) m.mockReset();
  videoTime = 0;
  clipStreamVideo.mockImplementation(async (_id: string, start: number, end: number) => { calls.push('corte'); return { clipId: CLIP, embed: CLIP_EMBED, start, end, duration: end - start }; });
  Object.defineProperty(HTMLMediaElement.prototype, 'currentTime', { configurable: true, get: () => videoTime, set: (v: number) => { videoTime = v; } });
  captureStill.mockImplementation(async () => { calls.push('capa'); return new Blob(['CAPA!']); });
  uploadStill.mockImplementation(async () => { calls.push('upload-capa'); return 'https://x/exercises/capa.jpg'; });
  saveExerciseMedia.mockImplementation(async () => {});
  prepareStreamMp4.mockImplementation(async () => { calls.push('mp4'); return { url: MP4, bytes: 5_000_000, duration: 20, directUrl: null }; });
  identifyExercise.mockImplementation(async () => { calls.push('ia'); return RESULT; });
  Object.defineProperty(HTMLVideoElement.prototype, 'videoWidth', { configurable: true, get: () => 1280 });
  Object.defineProperty(HTMLVideoElement.prototype, 'videoHeight', { configurable: true, get: () => 720 });
  Object.defineProperty(HTMLMediaElement.prototype, 'duration', { configurable: true, get: () => 20 });
  HTMLMediaElement.prototype.pause = () => {};
  HTMLMediaElement.prototype.load = () => {};
  HTMLCanvasElement.prototype.getContext = (() => null) as never;
  Element.prototype.scrollTo = (() => {}) as never;
});
afterEach(cleanup);

function open(extra: Record<string, unknown> = {}) {
  const onFinished = vi.fn();
  const onClose = vi.fn();
  const onChange = vi.fn();
  render(
    <ExerciseMediaEditor
      open onClose={onClose} exerciseId="ex-1" exerciseName="Hack" source={{ kind: 'stream', id: ID }}
      groups={['Quadríceps']} onChange={onChange} onFinished={onFinished} {...extra}
    />,
  );
  document.querySelectorAll('video').forEach((v) => fireEvent(v, new Event('loadedmetadata')));
  return { onFinished, onClose, onChange };
}

describe('Editor de mídia: FINALIZAR', () => {
  it('modo vídeo (padrão): salva a capa, prepara o MP4 e chama a IA com a capa, sem pedir foto; fecha sozinho', async () => {
    const { onFinished, onClose, onChange } = open();
    expect(screen.getByRole('radio', { name: /VÍDEO NO LUGAR DA IMAGEM/ }).getAttribute('aria-checked')).toBe('true');
    fireEvent.click(await screen.findByRole('button', { name: 'FINALIZAR' }));
    expect(screen.getByTestId('finalize-progress')).toBeTruthy();
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(calls).toEqual(['capa', 'upload-capa', 'mp4', 'ia']);
    // Vídeo inteiro (sem corte): o clip do Cloudflare não é chamado.
    expect(clipStreamVideo).not.toHaveBeenCalled();
    // A imagem da IA é a capa capturada (5 bytes), uma só, sem nenhuma foto anexada.
    expect(identifyExercise).toHaveBeenCalledWith(['data:image/jpeg;base64,5'], ['Quadríceps']);
    expect(document.querySelector('input[type="file"][accept^="image"]')).toBeNull();
    expect(onFinished).toHaveBeenCalledWith({ exerciseId: 'ex-1', mode: 'video', ai: RESULT });
    expect(onChange).toHaveBeenCalledWith({ imagem_url: 'https://x/exercises/capa.jpg' });
    expect(onChange).toHaveBeenCalledWith({ imagem_loop_url: MP4 });
  });

  it('modo imagem parada não chama o MP4', async () => {
    const { onFinished } = open();
    fireEvent.click(await screen.findByRole('radio', { name: /SÓ IMAGEM PARADA/ }));
    fireEvent.click(screen.getByRole('button', { name: 'FINALIZAR' }));
    await waitFor(() => expect(onFinished).toHaveBeenCalled());
    expect(prepareStreamMp4).not.toHaveBeenCalled();
    expect(calls).toEqual(['capa', 'upload-capa', 'ia']);
    expect(onFinished.mock.calls[0][0].mode).toBe('still');
  });

  it('falha num passo: mostra "Tentar de novo" e não repete o que já foi feito', async () => {
    prepareStreamMp4.mockImplementationOnce(async () => { calls.push('mp4'); throw new Error('O Cloudflare ainda está preparando o vídeo.'); });
    const { onFinished, onClose } = open();
    fireEvent.click(await screen.findByRole('button', { name: 'FINALIZAR' }));
    const retry = await screen.findByRole('button', { name: /Tentar de novo/ });
    expect(screen.getByText('O Cloudflare ainda está preparando o vídeo.')).toBeTruthy();
    expect(document.querySelector('[data-step="cover"]')?.getAttribute('data-status')).toBe('done');
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(retry);
    await waitFor(() => expect(onFinished).toHaveBeenCalled());
    expect(calls).toEqual(['capa', 'upload-capa', 'mp4', 'mp4', 'ia']);
    expect(uploadStill).toHaveBeenCalledTimes(1);
  });

  it('Safari não deixa capturar o quadro: a capa e a imagem da IA vêm da miniatura do Cloudflare', async () => {
    captureStill.mockImplementation(async () => { throw new Error('SecurityError'); });
    thumbnailBlob.mockImplementation(async () => new Blob(['MINIATURA']));
    const { onFinished } = open();
    fireEvent.click(await screen.findByRole('button', { name: 'FINALIZAR' }));
    await waitFor(() => expect(onFinished).toHaveBeenCalled());
    expect(thumbnailBlob.mock.calls[0][0]).toBe(ID);
    expect(identifyExercise).toHaveBeenCalledWith(['data:image/jpeg;base64,9'], ['Quadríceps']);
  });

  it('vídeo cortado: chama o clip antes da capa e do MP4, grava o novo video_embed e o MP4 sai do clipe', async () => {
    const { onFinished, onChange } = open();
    await screen.findByRole('button', { name: 'FINALIZAR' });
    expect(screen.getByRole('slider', { name: 'Início do corte' }).getAttribute('aria-valuenow')).toBe('0');
    expect(screen.getByRole('slider', { name: 'Fim do corte' }).getAttribute('aria-valuenow')).toBe('20');
    videoTime = 4;
    fireEvent.click(screen.getByRole('button', { name: 'Marcar início aqui' }));
    videoTime = 16;
    fireEvent.click(screen.getByRole('button', { name: 'Marcar fim aqui' }));
    expect(screen.getByRole('slider', { name: 'Início do corte' }).getAttribute('aria-valuenow')).toBe('4');
    expect(screen.getByRole('slider', { name: 'Fim do corte' }).getAttribute('aria-valuenow')).toBe('16');
    // Capa fora do trecho é puxada para dentro dele.
    videoTime = 19;
    fireEvent.click(screen.getByRole('button', { name: 'Escolher este quadro' }));
    expect(screen.getByTestId('cover-time').textContent).toContain('00:16,0');
    fireEvent.click(screen.getByRole('button', { name: 'FINALIZAR' }));
    await waitFor(() => expect(onFinished).toHaveBeenCalled());
    expect(calls).toEqual(['corte', 'capa', 'upload-capa', 'mp4', 'ia']);
    expect(clipStreamVideo.mock.calls[0].slice(0, 3)).toEqual([ID, 4, 16]);
    expect(saveExerciseMedia).toHaveBeenCalledWith('ex-1', { video_embed: expect.stringContaining(CLIP) });
    expect(onChange).toHaveBeenCalledWith({ video_embed: expect.stringContaining(CLIP) });
    expect(prepareStreamMp4.mock.calls[0][0]).toBe(CLIP);
    expect(document.querySelector('[data-step="clip"]')?.getAttribute('data-status')).toBe('done');
  });

  it('vídeo cortado: falha depois do corte e "Tentar de novo" não corta de novo; a miniatura usa o tempo dentro do clipe', async () => {
    captureStill.mockImplementation(async () => { throw new Error('SecurityError'); });
    thumbnailBlob.mockImplementation(async () => new Blob(['MINIATURA']));
    prepareStreamMp4.mockImplementationOnce(async () => { calls.push('mp4'); throw new Error('Ainda preparando.'); });
    const { onFinished } = open();
    await screen.findByRole('button', { name: 'FINALIZAR' });
    videoTime = 6;
    fireEvent.click(screen.getByRole('button', { name: 'Marcar início aqui' }));
    fireEvent.click(screen.getByRole('button', { name: 'FINALIZAR' }));
    fireEvent.click(await screen.findByRole('button', { name: /Tentar de novo/ }));
    await waitFor(() => expect(onFinished).toHaveBeenCalled());
    expect(clipStreamVideo).toHaveBeenCalledTimes(1);
    expect(document.querySelector('[data-step="clip"]')?.getAttribute('data-status')).toBe('done');
    // Capa = meio do trecho 6–20 s (13 s) → 7 s dentro do clipe, pedida ao clipe e não ao vídeo original.
    expect(thumbnailBlob.mock.calls[0].slice(0, 2)).toEqual([CLIP, 7]);
  });
});
