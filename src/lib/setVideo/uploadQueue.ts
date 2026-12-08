/**
 * Fila dos vídeos das séries: o vídeo fica guardado no aparelho e sobe em segundo plano.
 * Guardar e enviar nunca lançam erro para quem chamou — o treino segue mesmo se falhar.
 */
import { openDB, type IDBPDatabase } from 'idb';

export interface SetVideoRow {
  id: string;
  student_id: string;
  session_id: string | null;
  exercise_name: string;
  exercise_key: string;
  set_number: number;
  set_type: string | null;
  load_kg: number | null;
  reps: number | null;
  video_path: string;
  duration_s: number | null;
  mime: string;
  size_bytes: number;
  rep_marks: unknown;
}
export interface QueuedSetVideo { id: string; blob: Blob; row: SetVideoRow; attempts: number; createdAt: number; uploaded: boolean }
export type SetVideoPatch = { reps?: number | null; load_kg?: number | null };

export interface VideoStore {
  put(item: QueuedSetVideo): Promise<void>;
  get(id: string): Promise<QueuedSetVideo | undefined>;
  all(): Promise<QueuedSetVideo[]>;
  remove(id: string): Promise<void>;
}
export interface VideoTransport {
  upload(path: string, blob: Blob, mime: string): Promise<void>;
  /** Cria a linha do vídeo; repetir o mesmo id não pode duplicar. */
  insertRow(row: SetVideoRow): Promise<void>;
  patchRow(id: string, patch: SetVideoPatch): Promise<void>;
}

export const MAX_VIDEO_ATTEMPTS = 12;
export type SetVideoQueueState = { pending: number; sending: boolean; lastSentAt: number | null };

export function memoryVideoStore(): VideoStore {
  const map = new Map<string, QueuedSetVideo>();
  return {
    put: async (item) => { map.set(item.id, item); },
    get: async (id) => map.get(id),
    all: async () => [...map.values()].sort((a, b) => a.createdAt - b.createdAt),
    remove: async (id) => { map.delete(id); },
  };
}

export function idbVideoStore(): VideoStore {
  let db: Promise<IDBPDatabase> | null = null;
  const open = () => (db ??= openDB('marombiew-set-videos', 1, { upgrade(d) { if (!d.objectStoreNames.contains('videos')) d.createObjectStore('videos', { keyPath: 'id' }); } }));
  return {
    put: async (item) => { await (await open()).put('videos', item); },
    get: async (id) => (await open()).get('videos', id),
    all: async () => ((await (await open()).getAll('videos')) as QueuedSetVideo[]).sort((a, b) => a.createdAt - b.createdAt),
    remove: async (id) => { await (await open()).delete('videos', id); },
  };
}

export function createSetVideoQueue(deps: { store: VideoStore; transport: VideoTransport; isOnline: () => boolean; now?: () => number }) {
  const { store, transport, isOnline } = deps;
  const now = deps.now ?? (() => Date.now());
  const listeners = new Set<() => void>();
  let state: SetVideoQueueState = { pending: 0, sending: false, lastSentAt: null };
  let running: Promise<{ sent: number; remaining: number }> | null = null;
  /** Último acerto de reps/carga por vídeo: vale mesmo se chegar no meio do envio. */
  const latest = new Map<string, SetVideoPatch>();

  const emit = (patch: Partial<SetVideoQueueState>) => { state = { ...state, ...patch }; listeners.forEach((cb) => { try { cb(); } catch { /* ignore */ } }); };
  const count = async () => { try { return (await store.all()).length; } catch { return 0; } };

  async function run() {
    let sent = 0;
    let items: QueuedSetVideo[] = [];
    try { items = await store.all(); } catch { return { sent, remaining: 0 }; }
    emit({ pending: items.length, sending: items.length > 0 });
    for (const item of items) {
      if (!isOnline()) break;
      try {
        if (!item.uploaded) {
          await transport.upload(item.row.video_path, item.blob, item.row.mime);
          item.uploaded = true;
          await store.put({ ...((await store.get(item.id)) ?? item), uploaded: true });
        }
        // Reps/carga podem ter sido acertadas enquanto o arquivo subia: vale o último acerto.
        const rowSent = { ...item.row, ...latest.get(item.id) };
        await transport.insertRow(rowSent);
        await store.remove(item.id);
        // Acerto que chegou enquanto a linha era criada.
        const late = latest.get(item.id);
        if (late && (late.reps !== rowSent.reps || late.load_kg !== rowSent.load_kg)) await transport.patchRow(item.id, late).catch(() => {});
        sent += 1;
        emit({ pending: Math.max(0, state.pending - 1), lastSentAt: now() });
      } catch {
        item.attempts += 1;
        try {
          // Sem internet a tentativa não conta; erro que se repete muitas vezes sai da fila.
          if (isOnline() && item.attempts >= MAX_VIDEO_ATTEMPTS) await store.remove(item.id);
          else await store.put(item);
        } catch { /* ignore */ }
      }
    }
    const remaining = await count();
    emit({ pending: remaining, sending: false });
    return { sent, remaining };
  }

  const flush = () => (running ??= run().finally(() => { running = null; }));

  return {
    /** Guarda no aparelho e tenta enviar; devolve false só se nem deu para guardar. */
    async enqueue(item: { id: string; blob: Blob; row: SetVideoRow }): Promise<boolean> {
      try {
        await store.put({ ...item, attempts: 0, createdAt: now(), uploaded: false });
      } catch { return false; }
      emit({ pending: state.pending + 1 });
      if (isOnline()) void flush().catch(() => {});
      return true;
    },
    flush: async () => { try { return await flush(); } catch { return { sent: 0, remaining: await count() }; } },
    /** Acerta reps/carga do vídeo (série corrigida depois de gravar). */
    async patch(id: string, patch: SetVideoPatch): Promise<void> {
      try {
        latest.set(id, { ...latest.get(id), ...patch });
        const item = await store.get(id);
        if (item) { await store.put({ ...item, row: { ...item.row, ...patch } }); return; }
        if (isOnline()) await transport.patchRow(id, patch);
      } catch { /* nunca bloqueia */ }
    },
    refresh: async () => { emit({ pending: await count() }); },
    state: () => state,
    subscribe(cb: () => void) { listeners.add(cb); return () => { listeners.delete(cb); }; },
  };
}
export type SetVideoQueue = ReturnType<typeof createSetVideoQueue>;
