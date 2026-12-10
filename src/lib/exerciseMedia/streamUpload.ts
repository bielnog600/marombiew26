/** Envio do vídeo do exercício para o Cloudflare Stream (o mesmo fluxo do cadastro). */
import { supabase } from '@/integrations/supabase/client';
import { normalizeVideoEmbed } from '@/lib/exerciseVideoSrc';

export const MAX_EXERCISE_VIDEO_BYTES = 500 * 1024 * 1024;

/** Devolve o embed pronto para `exercises.video_embed`. */
export async function uploadExerciseVideo(file: Blob, name: string, onProgress?: (percent: number) => void): Promise<string> {
  // 1) URL de envio de uso único
  const { data, error } = await supabase.functions.invoke('cloudflare-stream-upload', {
    body: { name, maxDurationSeconds: 600 },
  });
  if (error) throw error;
  if (data?.error) throw new Error(data.error);
  const { uploadURL, embed } = (data ?? {}) as { uploadURL?: string; embed?: string };
  if (!uploadURL || !embed) throw new Error('Resposta inválida do servidor.');

  // 2) Envio direto para o Cloudflare Stream, com progresso
  await new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', uploadURL, true);
    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable) onProgress?.(Math.round((ev.loaded / ev.total) * 100));
    };
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error(`Upload falhou (HTTP ${xhr.status})`)));
    xhr.onerror = () => reject(new Error('Erro de rede no upload'));
    const fd = new FormData();
    fd.append('file', file, (file as File).name || name);
    xhr.send(fd);
  });
  return normalizeVideoEmbed(embed);
}
