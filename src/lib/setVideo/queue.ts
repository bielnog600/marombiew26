/** A fila real (IndexedDB + storage do app) e o envio em segundo plano. */
import { supabase } from '@/integrations/supabase/client';
import { SET_VIDEO_BUCKET, exerciseKey, parseKg, parseRepsInt, setVideoPath } from './core';
import { createSetVideoQueue, idbVideoStore, type SetVideoQueue, type SetVideoRow } from './uploadQueue';
import type { RecordedVideo } from './recorder';

let queue: SetVideoQueue | null = null;
export function getSetVideoQueue(): SetVideoQueue {
  return (queue ??= createSetVideoQueue({
    store: idbVideoStore(),
    isOnline: () => (typeof navigator === 'undefined' ? true : navigator.onLine),
    transport: {
      upload: async (path, blob, mime) => {
        const { error } = await supabase.storage.from(SET_VIDEO_BUCKET).upload(path, blob, { contentType: mime, upsert: true, cacheControl: '3600' });
        if (error) throw error;
      },
      insertRow: async (row) => {
        const { error } = await supabase.from('set_video_reviews').insert(row as any);
        // Mesma linha já criada numa tentativa anterior: está enviado.
        if (error && (error as any).code !== '23505') throw error;
      },
      patchRow: async (id, patch) => {
        const { error } = await supabase.from('set_video_reviews').update(patch).eq('id', id).eq('status', 'pendente');
        if (error) throw error;
      },
    },
  }));
}

let started = false;
/** Tenta enviar ao abrir o app, quando a internet volta e ao voltar para o app. */
export function startSetVideoSync() {
  if (started || typeof window === 'undefined') return;
  started = true;
  const q = getSetVideoQueue();
  const go = () => { if (navigator.onLine) void q.flush(); };
  window.addEventListener('online', go);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') go(); });
  window.setInterval(() => { if (q.state().pending > 0) go(); }, 60_000);
  void q.refresh().then(go);
}

export interface SetVideoMeta {
  studentId: string;
  sessionId: string | null;
  exerciseName: string;
  setNumber: number;
  setType: string | null;
  weight: string | null | undefined;
  reps: string | number | null | undefined;
  repMarks: unknown;
}

/** Vídeo pronto → fila. Devolve o id do vídeo (ou null se não deu para guardar); nunca lança. */
export async function queueSetVideo(video: RecordedVideo, meta: SetVideoMeta): Promise<string | null> {
  try {
    const id = crypto.randomUUID();
    const row: SetVideoRow = {
      id,
      student_id: meta.studentId,
      session_id: meta.sessionId,
      exercise_name: meta.exerciseName,
      exercise_key: exerciseKey(meta.exerciseName),
      set_number: meta.setNumber,
      set_type: meta.setType,
      load_kg: parseKg(meta.weight),
      reps: parseRepsInt(meta.reps),
      video_path: setVideoPath(meta.studentId, meta.sessionId, id, video.mime),
      duration_s: video.durationS,
      mime: video.mime,
      size_bytes: video.blob.size,
      rep_marks: meta.repMarks ?? {},
    };
    startSetVideoSync();
    return (await getSetVideoQueue().enqueue({ id, blob: video.blob, row })) ? id : null;
  } catch {
    return null;
  }
}
