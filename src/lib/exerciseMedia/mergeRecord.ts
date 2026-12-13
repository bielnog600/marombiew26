/**
 * "Juntar vídeos": gravação no navegador. Toca cada clipe em sequência para dentro de um canvas
 * (canvas.captureStream + MediaRecorder), sem som e com corte seco. Leva o tempo real do vídeo final.
 */
import { cropToVideoPixels, loopExt, type CropRect } from './core';
import { loopRecordingMime, seekTo } from './capture';
import { MERGE_BITRATE, MERGE_FORMATS, MERGE_FPS, mergeProgress, type MergeFormat, type MergeSegment } from './merge';

export interface MergeInput { video: HTMLVideoElement; crop: CropRect; segment: MergeSegment }

/** Rótulo pequeno no canto superior esquerdo do quadro. */
export function drawMergeLabel(ctx: CanvasRenderingContext2D, label: string, width: number) {
  if (!label) return;
  const size = Math.round(width * 0.034);
  const pad = Math.round(size * 0.55);
  const margin = Math.round(width * 0.035);
  ctx.save();
  ctx.font = `700 ${size}px Inter, Arial, sans-serif`;
  ctx.textBaseline = 'middle';
  const w = Math.ceil(ctx.measureText(label).width) + pad * 2;
  const h = size + pad * 1.2;
  ctx.fillStyle = 'rgba(11,13,16,.72)';
  ctx.fillRect(margin, margin, w, h);
  ctx.fillStyle = '#F5C400';
  ctx.fillRect(margin, margin, Math.max(3, Math.round(size * 0.14)), h);
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText(label, margin + pad, margin + h / 2 + 1);
  ctx.restore();
}

export function drawMergeFrame(ctx: CanvasRenderingContext2D, video: HTMLVideoElement, crop: CropRect, label: string, width: number, height: number) {
  if (!video.videoWidth) return;
  const { sx, sy, sw, sh } = cropToVideoPixels(crop, video.videoWidth, video.videoHeight);
  ctx.drawImage(video, sx, sy, sw, sh, 0, 0, width, height);
  drawMergeLabel(ctx, label, width);
}

export async function recordMerged(
  inputs: MergeInput[], format: MergeFormat, onProgress?: (fraction: number) => void, signal?: { cancelled: boolean },
): Promise<{ blob: Blob; mime: string; ext: string }> {
  const mime = loopRecordingMime();
  if (!mime) throw new Error('Este navegador não grava vídeo.');
  const { width, height } = MERGE_FORMATS[format];
  const canvas = document.createElement('canvas');
  canvas.width = width; canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Não consegui preparar a gravação.');
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, width, height);

  const segments = inputs.map((i) => i.segment);
  for (const { video, segment } of inputs) { video.pause(); video.muted = true; video.playbackRate = 1; await seekTo(video, segment.start); }
  drawMergeFrame(ctx, inputs[0].video, inputs[0].crop, segments[0].label, width, height);

  const stream = canvas.captureStream(MERGE_FPS); // só vídeo: o canvas não tem áudio
  const recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: MERGE_BITRATE });
  const chunks: Blob[] = [];
  recorder.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
  const stopped = new Promise<void>((resolve, reject) => {
    recorder.onstop = () => resolve();
    recorder.onerror = () => reject(new Error('A gravação falhou.'));
  });
  const canPause = typeof recorder.pause === 'function' && typeof recorder.resume === 'function';

  recorder.start();
  try {
    for (let i = 0; i < inputs.length; i++) {
      const { video, crop, segment } = inputs[i];
      if (i > 0) {
        // Corte seco: a gravação espera o próximo clipe estar no ponto, sem congelar o quadro anterior.
        if (canPause && recorder.state === 'recording') recorder.pause();
        await seekTo(video, segment.start);
        drawMergeFrame(ctx, video, crop, segment.label, width, height);
        if (canPause && recorder.state === 'paused') recorder.resume();
      }
      const length = segment.end - segment.start;
      const deadline = performance.now() + length * 3000 + 8000;
      await video.play();
      // iPhone: o primeiro play pode recomeçar do 0, ignorando o salto. Volta pro início do trecho
      // com a gravação pausada, para não entrar nada de antes do corte.
      if (video.currentTime < segment.start - 0.3) {
        if (canPause && recorder.state === 'recording') recorder.pause();
        await seekTo(video, segment.start);
        if (video.paused) await video.play();
        if (canPause && recorder.state === 'paused') recorder.resume();
      }
      let behindSince: number | null = null;
      await new Promise<void>((resolve, reject) => {
        const tick = () => {
          if (signal?.cancelled) return reject(new Error('Cancelado.'));
          if (video.currentTime < segment.start - 0.3) {
            // ainda antes do trecho: não desenha; pede o salto de novo (1x por segundo, até 5 s)
            const nowMs = performance.now();
            if (behindSince == null || nowMs - behindSince > 1000) { if (behindSince == null) behindSince = nowMs; if (!video.seeking) video.currentTime = segment.start; }
            if (nowMs - behindSince > 5000) return reject(new Error('Não consegui ir para o início do trecho. Tente de novo.'));
            requestAnimationFrame(tick);
            return;
          }
          behindSince = null;
          drawMergeFrame(ctx, video, crop, segment.label, width, height);
          onProgress?.(mergeProgress(segments, i, video.currentTime));
          if (video.currentTime >= segment.end || video.ended) return resolve();
          if (performance.now() > deadline) return reject(new Error('O vídeo demorou demais para tocar. Deixe esta aba aberta e tente de novo.'));
          requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      });
      video.pause();
    }
  } finally {
    inputs.forEach((i) => i.video.pause());
    if (recorder.state !== 'inactive') recorder.stop();
    stream.getTracks().forEach((t) => t.stop());
  }
  await stopped;
  const blob = new Blob(chunks, { type: mime.split(';')[0] });
  if (!blob.size) throw new Error('O vídeo saiu vazio. Tente de novo.');
  onProgress?.(1);
  return { blob, mime, ext: loopExt(mime) };
}
