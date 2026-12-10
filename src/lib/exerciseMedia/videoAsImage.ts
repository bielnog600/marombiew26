/** "Vídeo como imagem": pede ao servidor o MP4 do vídeo no Cloudflare Stream e acompanha até ficar pronto. */
import { supabase } from '@/integrations/supabase/client';
import { streamThumbUrl } from './core';
import { uploadStill } from './capture';

export interface Mp4Status { status: 'processing' | 'preparing' | 'ready' | 'error'; percent: number; url?: string; bytes?: number | null; duration?: number | null; directUrl?: string | null; error?: string }
export interface Mp4Ready { url: string; bytes: number | null; duration: number | null; /** Endereço que o editor consegue ler no canvas (não é gravado). */ directUrl: string | null }

/** Tempo máximo esperando o Cloudflare (vídeo recém-enviado ainda converte antes de gerar o MP4). */
export const MP4_WAIT_MS = 6 * 60_000;
export const MP4_SLOW_MESSAGE = 'O Cloudflare ainda está preparando o vídeo. Tente de novo daqui a 1 minuto.';

type Invoke = (body: { videoId: string; exerciseId: string | null }) => Promise<Mp4Status>;

const invokeFunction: Invoke = async (body) => {
  const { data, error } = await supabase.functions.invoke('exercise-video-mp4', { body });
  if (error) {
    let message = '';
    try { message = (await (error as { context?: Response }).context?.json())?.error ?? ''; } catch { /* sem corpo */ }
    throw new Error(message || 'Não consegui preparar o vídeo. Tente de novo.');
  }
  return data as Mp4Status;
};

/**
 * Habilita o MP4 e espera ficar pronto. Com `exerciseId`, o servidor já grava a URL em
 * `exercises.imagem_loop_url`; sem ele (exercício novo) a URL volta para o formulário.
 */
export async function prepareStreamMp4(
  videoId: string, exerciseId: string | null | undefined, onStatus?: (s: Mp4Status) => void,
  invoke: Invoke = invokeFunction, now: () => number = () => Date.now(), waitMs = MP4_WAIT_MS,
): Promise<Mp4Ready> {
  const deadline = now() + waitMs;
  for (;;) {
    const status = await invoke({ videoId, exerciseId: exerciseId ?? null });
    if (status?.status === 'ready' && status.url) return { url: status.url, bytes: status.bytes ?? null, duration: status.duration ?? null, directUrl: status.directUrl ?? null };
    if (!status || status.status === 'error') throw new Error(status?.error || 'Não consegui preparar o vídeo. Tente de novo.');
    onStatus?.(status);
    if (now() >= deadline) throw new Error(MP4_SLOW_MESSAGE);
  }
}

/** Capa de reserva: a miniatura do Stream vai para o storage; se nem isso der, usa o endereço dela. */
export async function coverFromThumbnail(videoId: string, t: number): Promise<string> {
  const url = streamThumbUrl(videoId, t);
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error(String(res.status));
    const blob = await res.blob();
    if (!blob.size) throw new Error('vazia');
    return await uploadStill(blob);
  } catch {
    return url;
  }
}
