/**
 * Editor de corte: leitura do vídeo e geração dos arquivos no navegador (canvas + MediaRecorder).
 * Nada passa por servidor; só o resultado é enviado ao storage.
 */
import Hls from 'hls.js';
import { supabase } from '@/integrations/supabase/client';
import {
  ASPECTS, LOOP_BITRATE, LOOP_FPS, LOOP_WIDTH, MEDIA_BUCKET, STILL_QUALITY, STILL_WIDTH,
  cropToVideoPixels, loopPath, outputSize, pickLoopMime, stillPath, storagePathFromUrl,
  type AspectKey, type CropRect,
} from './core';

export type EditorSource = { kind: 'file'; file: File } | { kind: 'stream'; id: string };

const STREAM_HOST = 'https://customer-vqfal80lir76xyf0.cloudflarestream.com';

/** Liga o vídeo à origem (arquivo local ou vídeo já hospedado) e devolve a limpeza. */
export function attachSource(video: HTMLVideoElement, source: EditorSource): () => void {
  if (source.kind === 'file') {
    const url = URL.createObjectURL(source.file);
    video.src = url;
    return () => { video.removeAttribute('src'); video.load(); URL.revokeObjectURL(url); };
  }
  const manifest = `${STREAM_HOST}/${source.id}/manifest/video.m3u8`;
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

/** Formato em que este navegador consegue gravar o loop; null = não consegue. */
export function loopRecordingMime(): string | null {
  if (typeof MediaRecorder === 'undefined' || typeof HTMLCanvasElement === 'undefined') return null;
  if (typeof HTMLCanvasElement.prototype.captureStream !== 'function') return null;
  return pickLoopMime((m) => MediaRecorder.isTypeSupported(m));
}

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

/** JPG do recorte no quadro em que o vídeo está parado. */
export async function captureStill(video: HTMLVideoElement, rect: CropRect, aspect: AspectKey): Promise<Blob> {
  const { width, height } = outputSize(ASPECTS[aspect], STILL_WIDTH);
  const canvas = document.createElement('canvas');
  canvas.width = width; canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Não consegui gerar a imagem.');
  drawCrop(ctx, video, rect, width, height);
  return canvasBlob(canvas, 'image/jpeg', STILL_QUALITY);
}

/** Grava o trecho recortado, sem som, tocando o vídeo em tempo real para dentro do canvas. */
export async function recordLoop(
  video: HTMLVideoElement, rect: CropRect, aspect: AspectKey, start: number, end: number,
  onProgress?: (fraction: number) => void,
): Promise<{ blob: Blob; mime: string }> {
  const mime = loopRecordingMime();
  if (!mime) throw new Error('Este navegador não grava vídeo.');
  const { width, height } = outputSize(ASPECTS[aspect], LOOP_WIDTH, true);
  const canvas = document.createElement('canvas');
  canvas.width = width; canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Não consegui preparar a gravação.');

  video.pause();
  await seekTo(video, start);
  drawCrop(ctx, video, rect, width, height);

  const stream = canvas.captureStream(LOOP_FPS); // só vídeo: o canvas não tem áudio
  const recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: LOOP_BITRATE });
  const chunks: Blob[] = [];
  recorder.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
  const stopped = new Promise<void>((resolve, reject) => {
    recorder.onstop = () => resolve();
    recorder.onerror = () => reject(new Error('A gravação do loop falhou.'));
  });

  video.muted = true;
  video.playbackRate = 1;
  recorder.start();
  const deadline = performance.now() + (end - start) * 3000 + 8000;
  try {
    await video.play();
    await new Promise<void>((resolve, reject) => {
      const tick = () => {
        drawCrop(ctx, video, rect, width, height);
        onProgress?.(Math.min(1, Math.max(0, (video.currentTime - start) / (end - start))));
        if (video.currentTime >= end || video.ended) return resolve();
        if (performance.now() > deadline) return reject(new Error('O vídeo demorou demais para tocar. Tente de novo.'));
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
  } finally {
    video.pause();
    if (recorder.state !== 'inactive') recorder.stop();
    stream.getTracks().forEach((t) => t.stop());
  }
  await stopped;
  const blob = new Blob(chunks, { type: mime.split(';')[0] });
  if (!blob.size) throw new Error('A gravação do loop saiu vazia.');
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

export interface MediaPatch { imagem_url?: string | null; imagem_loop_url?: string | null }

/** Grava no exercício já existente; exercício novo recebe os valores ao salvar o formulário. */
export async function saveExerciseMedia(exerciseId: string | null | undefined, patch: MediaPatch): Promise<void> {
  if (!exerciseId) return;
  const { error } = await supabase.from('exercises').update(patch).eq('id', exerciseId);
  if (error) throw error;
}
