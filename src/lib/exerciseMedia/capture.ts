/**
 * Editor de corte: leitura do vídeo e geração dos arquivos no navegador (canvas + MediaRecorder).
 * Nada passa por servidor; só o resultado é enviado ao storage.
 */
import Hls from 'hls.js';
import { supabase } from '@/integrations/supabase/client';
import {
  ASPECTS, LOOP_BITRATE, LOOP_FPS, LOOP_WIDTH, MEDIA_BUCKET, STILL_QUALITY, STILL_WIDTH, STREAM_HOST,
  cropToVideoPixels, loopPath, outputSize, pickLoopMime, stillPath, storagePathFromUrl, watchPlayback,
  type AspectKey, type CropRect,
} from './core';

export type EditorSource = { kind: 'file'; file: File } | { kind: 'stream'; id: string };

/** Safari (HLS nativo) não deixa o canvas ler o HLS: ali o editor pede o MP4 do Stream. */
export function prefersMp4Source(): boolean {
  if (!Hls.isSupported()) return true;
  try { return !!document.createElement('video').canPlayType('application/vnd.apple.mpegurl'); } catch { return false; }
}

function attachHls(video: HTMLVideoElement, id: string): () => void {
  const manifest = `${STREAM_HOST}/${id}/manifest/video.m3u8`;
  if (Hls.isSupported()) {
    const hls = new Hls({ enableWorker: true, capLevelToPlayerSize: false });
    hls.on(Hls.Events.MANIFEST_PARSED, () => {
      // Melhor qualidade disponível: o recorte sai deste quadro.
      const levels = hls.levels ?? [];
      let best = 0;
      levels.forEach((l, i) => { if ((l.height ?? 0) >= (levels[best]?.height ?? 0)) best = i; });
      hls.currentLevel = best;
    });
    hls.loadSource(manifest);
    hls.attachMedia(video);
    return () => hls.destroy();
  }
  video.crossOrigin = 'anonymous';
  video.src = manifest;
  return () => { video.removeAttribute('src'); video.load(); };
}

/**
 * Liga o vídeo à origem (arquivo local ou vídeo já hospedado) e devolve a limpeza.
 * Vídeo hospedado: com `mp4Url` (MP4 do Stream, que o canvas consegue ler também no Safari) ele vem
 * primeiro; se não abrir, cai no HLS sem mostrar erro.
 */
export function attachSource(video: HTMLVideoElement, source: EditorSource, mp4Url?: string | null): () => void {
  if (source.kind === 'file') {
    const url = URL.createObjectURL(source.file);
    video.src = url;
    return () => { video.removeAttribute('src'); video.load(); URL.revokeObjectURL(url); };
  }
  if (!mp4Url) return attachHls(video, source.id);
  let detach = () => { video.removeAttribute('src'); video.load(); };
  let cancelled = false;
  const onError = (e: Event) => {
    video.removeEventListener('error', onError);
    e.stopImmediatePropagation();
    if (cancelled) return;
    video.removeAttribute('src');
    detach = attachHls(video, source.id);
  };
  video.addEventListener('error', onError);
  video.crossOrigin = 'anonymous';
  video.src = mp4Url;
  return () => { cancelled = true; video.removeEventListener('error', onError); detach(); };
}

/** Formato em que este navegador consegue gravar o loop; null = não consegue. */
export function loopRecordingMime(): string | null {
  if (typeof MediaRecorder === 'undefined' || typeof HTMLCanvasElement === 'undefined') return null;
  if (typeof HTMLCanvasElement.prototype.captureStream !== 'function') return null;
  return pickLoopMime((m) => MediaRecorder.isTypeSupported(m));
}

/** O Safari às vezes não avisa que a gravação terminou: não esperar mais que isto. */
const LOOP_STOP_MS = 5000;
const LOOP_EMPTY_MESSAGE = "A gravação do trecho saiu vazia neste navegador. No iPhone use 'Vídeo como imagem'.";

export function seekTo(video: HTMLVideoElement, t: number): Promise<void> {
  return new Promise((resolve) => {
    if (Math.abs(video.currentTime - t) < 0.002 && video.readyState >= 2 && !video.seeking) return resolve();
    let done = false;
    const finish = () => { if (done) return; done = true; video.removeEventListener('seeked', finish); clearTimeout(timer); resolve(); };
    const timer = setTimeout(finish, 5000);
    video.addEventListener('seeked', finish);
    video.currentTime = t;
  });
}

function drawCrop(ctx: CanvasRenderingContext2D, video: HTMLVideoElement, rect: CropRect, width: number, height: number) {
  const { sx, sy, sw, sh } = cropToVideoPixels(rect, video.videoWidth, video.videoHeight);
  ctx.drawImage(video, sx, sy, sw, sh, 0, 0, width, height);
}

/** Desenha o recorte atual num canvas já dimensionado (prévias). */
export function paintCrop(canvas: HTMLCanvasElement, video: HTMLVideoElement, rect: CropRect) {
  if (!video.videoWidth) return;
  const ctx = canvas.getContext('2d');
  if (ctx) drawCrop(ctx, video, rect, canvas.width, canvas.height);
}

const canvasBlob = (canvas: HTMLCanvasElement, type: string, quality?: number) =>
  new Promise<Blob>((resolve, reject) => {
    try {
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Não consegui gerar a imagem.'))), type, quality);
    } catch (e) { reject(e); }
  });

/** Quadro todo preto (ou canvas que o navegador não deixa ler): não serve de capa. */
function isBlank(canvas: HTMLCanvasElement): boolean {
  const probe = document.createElement('canvas');
  probe.width = 16; probe.height = 16;
  const ctx = probe.getContext('2d');
  if (!ctx) return false;
  ctx.drawImage(canvas, 0, 0, 16, 16);
  const { data } = ctx.getImageData(0, 0, 16, 16); // lança SecurityError se o canvas estiver bloqueado
  for (let i = 0; i < data.length; i += 4) if (data[i] > 14 || data[i + 1] > 14 || data[i + 2] > 14) return false;
  return true;
}

/** JPG do recorte no quadro em que o vídeo está parado. `aspect` aceita o formato ou a proporção direta. */
export async function captureStill(video: HTMLVideoElement, rect: CropRect, aspect: AspectKey | number, rejectBlank = false): Promise<Blob> {
  const { width, height } = outputSize(typeof aspect === 'number' ? aspect : ASPECTS[aspect], STILL_WIDTH);
  const canvas = document.createElement('canvas');
  canvas.width = width; canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Não consegui gerar a imagem.');
  drawCrop(ctx, video, rect, width, height);
  if (rejectBlank && isBlank(canvas)) throw new Error('O quadro saiu em branco.');
  return canvasBlob(canvas, 'image/jpeg', STILL_QUALITY);
}

/**
 * Grava o trecho recortado, sem som, com o vídeo tocando em tempo real para dentro do canvas.
 * Quem chama já pôs o vídeo no início do trecho e deu play DENTRO do toque do botão (o iPhone só
 * toca assim); aqui nada espera antes de acompanhar o vídeo, e vídeo parado por 5 s vira erro.
 */
export async function recordLoop(
  video: HTMLVideoElement, rect: CropRect, aspect: AspectKey, start: number, end: number,
  onProgress?: (fraction: number) => void, playing?: Promise<void> | void,
): Promise<{ blob: Blob; mime: string }> {
  const mime = loopRecordingMime();
  if (!mime) throw new Error('Este navegador não grava vídeo.');
  const { width, height } = outputSize(ASPECTS[aspect], LOOP_WIDTH, true);
  const canvas = document.createElement('canvas');
  canvas.width = width; canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Não consegui preparar a gravação.');
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, width, height);

  const stream = canvas.captureStream(LOOP_FPS); // só vídeo: o canvas não tem áudio
  const recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: LOOP_BITRATE });
  const chunks: Blob[] = [];
  recorder.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
  let recorderError: Error | null = null;
  const stopped = new Promise<void>((resolve) => {
    recorder.onstop = () => resolve();
    recorder.onerror = () => { recorderError = new Error('A gravação do loop falhou.'); resolve(); };
  });

  let playError: unknown = null;
  if (video.paused && !playing) { video.muted = true; playing = video.play(); }
  Promise.resolve(playing).catch((e) => { playError = e; });
  let started = false;
  try {
    await watchPlayback({
      position: () => (started ? video.currentTime : start),
      start, end,
      ended: () => started && video.ended,
      now: () => performance.now(),
      schedule: (cb) => { requestAnimationFrame(cb); },
      onFrame: (fraction) => {
        // Só começa a gravar com o vídeo já tocando no início do trecho (sem o quadro antigo).
        if (!started && !video.seeking && !video.paused && video.readyState >= 2 && video.currentTime >= start - 0.05 && video.currentTime < end) {
          started = true;
          recorder.start();
        }
        if (started) { drawCrop(ctx, video, rect, width, height); onProgress?.(fraction); }
      },
    });
  } catch (e) {
    if (playError) console.warn('recordLoop play', playError);
    throw e;
  } finally {
    video.pause();
    if (recorder.state !== 'inactive') recorder.stop();
    else stream.getTracks().forEach((t) => t.stop());
  }
  await Promise.race([stopped, new Promise<void>((resolve) => setTimeout(resolve, LOOP_STOP_MS))]);
  stream.getTracks().forEach((t) => t.stop());
  if (recorderError) throw recorderError;
  const blob = new Blob(chunks, { type: mime.split(';')[0] });
  if (!blob.size) throw new Error(LOOP_EMPTY_MESSAGE);
  return { blob, mime };
}

async function uploadPublic(path: string, blob: Blob, contentType: string): Promise<string> {
  const { error } = await supabase.storage.from(MEDIA_BUCKET).upload(path, blob, { contentType, upsert: false, cacheControl: '31536000' });
  if (error) throw error;
  return supabase.storage.from(MEDIA_BUCKET).getPublicUrl(path).data.publicUrl;
}

export const uploadStill = (blob: Blob) => uploadPublic(stillPath(crypto.randomUUID()), blob, 'image/jpeg');
export const uploadLoop = (blob: Blob, mime: string) => uploadPublic(loopPath(crypto.randomUUID(), mime), blob, mime.split(';')[0]);

/** Apaga o arquivo de um loop antigo (só mexe na pasta loops/ deste bucket). */
export async function deleteLoopFile(url: string | null | undefined): Promise<void> {
  const path = storagePathFromUrl(url);
  if (!path || !path.startsWith('loops/')) return;
  const { error } = await supabase.storage.from(MEDIA_BUCKET).remove([path]);
  if (error) throw error;
}

export interface MediaPatch { imagem_url?: string | null; imagem_loop_url?: string | null; video_embed?: string | null }

/** Grava no exercício já existente; exercício novo recebe os valores ao salvar o formulário. */
export async function saveExerciseMedia(exerciseId: string | null | undefined, patch: MediaPatch): Promise<void> {
  if (!exerciseId) return;
  const { error } = await supabase.from('exercises').update(patch).eq('id', exerciseId);
  if (error) throw error;
}
