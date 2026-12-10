/**
 * Editor de corte do vídeo do exercício: regras puras (sem DOM, canvas ou rede).
 * Moldura de recorte em coordenadas normalizadas do vídeo (0..1), trecho do loop e nomes de arquivo.
 */
export type AspectKey = '4:3' | '1:1' | '16:9';
export const ASPECT_KEYS: AspectKey[] = ['4:3', '1:1', '16:9'];
export const ASPECTS: Record<AspectKey, number> = { '4:3': 4 / 3, '1:1': 1, '16:9': 16 / 9 };
export const DEFAULT_ASPECT: AspectKey = '4:3';

/** Retângulo em frações do quadro do vídeo (x, y = canto superior esquerdo). */
export interface CropRect { x: number; y: number; w: number; h: number }
export type Corner = 'nw' | 'ne' | 'sw' | 'se';

/** A moldura nunca fica menor que esta fração do maior recorte possível. */
export const MIN_CROP_SCALE = 0.2;
export const STILL_WIDTH = 1200;
export const STILL_QUALITY = 0.85;
export const LOOP_WIDTH = 720;
export const LOOP_BITRATE = 1_500_000;
export const LOOP_FPS = 30;
export const FRAME_S = 1 / 30;
export const MIN_LOOP_S = 1;
export const MAX_LOOP_S = 60;

export const MEDIA_BUCKET = 'exercise-images';
const PUBLIC_PREFIX = `/storage/v1/object/public/${MEDIA_BUCKET}/`;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Maior moldura do formato que cabe no vídeo. */
export function maxCropSize(videoW: number, videoH: number, aspect: number): { w: number; h: number } {
  const videoAspect = videoW / videoH;
  return aspect <= videoAspect ? { w: aspect / videoAspect, h: 1 } : { w: 1, h: videoAspect / aspect };
}

/** Moldura inicial: a maior possível, centralizada. */
export function defaultCrop(videoW: number, videoH: number, aspect: number): CropRect {
  const { w, h } = maxCropSize(videoW, videoH, aspect);
  return { x: (1 - w) / 2, y: (1 - h) / 2, w, h };
}

/** Arrastar a moldura: só muda a posição e nunca sai do vídeo. */
export function moveCrop(rect: CropRect, dx: number, dy: number): CropRect {
  return { ...rect, x: clamp(rect.x + dx, 0, 1 - rect.w), y: clamp(rect.y + dy, 0, 1 - rect.h) };
}

/** Arrastar um canto até (px, py): o canto oposto fica parado e o formato é mantido. */
export function resizeCrop(rect: CropRect, corner: Corner, px: number, py: number, videoW: number, videoH: number, aspect: number): CropRect {
  const k = (videoW / videoH) / aspect; // h = w * k
  const east = corner === 'ne' || corner === 'se';
  const south = corner === 'sw' || corner === 'se';
  const ax = east ? rect.x : rect.x + rect.w;
  const ay = south ? rect.y : rect.y + rect.h;
  const wanted = Math.max(Math.abs(px - ax), Math.abs(py - ay) / k);
  const roomW = east ? 1 - ax : ax;
  const roomH = south ? 1 - ay : ay;
  const maxW = Math.min(roomW, roomH / k);
  const minW = Math.min(maxW, maxCropSize(videoW, videoH, aspect).w * MIN_CROP_SCALE);
  const w = clamp(wanted, minW, maxW);
  const h = w * k;
  return { x: east ? ax : ax - w, y: south ? ay : ay - h, w, h };
}

/** Pinça: `factor` > 1 aproxima (moldura menor), mantendo o centro e o formato. */
export function zoomCrop(rect: CropRect, factor: number, videoW: number, videoH: number, aspect: number): CropRect {
  const max = maxCropSize(videoW, videoH, aspect);
  const w = clamp(rect.w / factor, max.w * MIN_CROP_SCALE, max.w);
  const h = w * ((videoW / videoH) / aspect);
  const cx = rect.x + rect.w / 2;
  const cy = rect.y + rect.h / 2;
  return { x: clamp(cx - w / 2, 0, 1 - w), y: clamp(cy - h / 2, 0, 1 - h), w, h };
}

export interface PixelRect { sx: number; sy: number; sw: number; sh: number }

/** Moldura → pixels do vídeo de origem (o que o canvas recorta). */
export function cropToVideoPixels(rect: CropRect, videoW: number, videoH: number): PixelRect {
  const sw = clamp(Math.round(rect.w * videoW), 1, videoW);
  const sh = clamp(Math.round(rect.h * videoH), 1, videoH);
  return { sx: clamp(Math.round(rect.x * videoW), 0, videoW - sw), sy: clamp(Math.round(rect.y * videoH), 0, videoH - sh), sw, sh };
}

/** Tamanho do arquivo gerado; `even` = dimensões pares (exigência do H.264). */
export function outputSize(aspect: number, width: number, even = false): { width: number; height: number } {
  const height = Math.round(width / aspect);
  return even ? { width: width - (width % 2), height: height - (height % 2) } : { width, height };
}

export interface Trim { start: number; end: number }

/** Trecho inicial: 3 s a partir do ponto atual (ou o que couber). */
export function defaultTrim(duration: number, at = 0): Trim {
  if (!(duration > 0)) return { start: 0, end: 0 };
  const length = Math.min(3, duration);
  const start = clamp(at, 0, Math.max(0, duration - length));
  return { start, end: start + length };
}

/** Mexer no início: o fim acompanha só o necessário para o trecho ficar entre 1 e 60 s. */
export function setTrimStart(trim: Trim, t: number, duration: number): Trim {
  if (duration <= MIN_LOOP_S) return { start: 0, end: Math.max(0, duration) };
  const start = clamp(t, 0, duration - MIN_LOOP_S);
  return { start, end: clamp(trim.end, start + MIN_LOOP_S, Math.min(duration, start + MAX_LOOP_S)) };
}

/** Mexer no fim: o início acompanha só o necessário para o trecho ficar entre 1 e 60 s. */
export function setTrimEnd(trim: Trim, t: number, duration: number): Trim {
  if (duration <= MIN_LOOP_S) return { start: 0, end: Math.max(0, duration) };
  const end = clamp(t, MIN_LOOP_S, duration);
  return { start: clamp(trim.start, Math.max(0, end - MAX_LOOP_S), end - MIN_LOOP_S), end };
}

export const trimLength = (trim: Trim) => Math.max(0, trim.end - trim.start);
/** Folga de meio quadro para arredondamentos do slider. */
export const trimValid = (trim: Trim) => trim.end > trim.start && trimLength(trim) >= MIN_LOOP_S - 0.02 && trimLength(trim) <= MAX_LOOP_S + 0.02;
export const defaultCoverTime = (trim: Trim) => (trim.start + trim.end) / 2;

export const stepFrame = (t: number, dir: -1 | 1, duration: number) => clamp(t + dir * FRAME_S, 0, Math.max(0, duration));

/** 4.23 → "00:04,2" */
export function formatClock(t: number): string {
  const tenths = Math.max(0, Math.round((Number.isFinite(t) ? t : 0) * 10));
  const m = Math.floor(tenths / 600);
  const s = Math.floor((tenths % 600) / 10);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')},${tenths % 10}`;
}
/** 3.04 → "3,0 s" */
export const formatSeconds = (t: number) => `${(Math.round(t * 10) / 10).toFixed(1).replace('.', ',')} s`;

export function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1).replace('.', ',')} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} kB`;
}

/** mp4 (H.264) primeiro — toca em qualquer aparelho; senão webm. */
export const LOOP_MIMES = ['video/mp4;codecs=avc1.42E01E', 'video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
export const pickLoopMime = (isSupported: (mime: string) => boolean): string | null =>
  LOOP_MIMES.find((m) => { try { return isSupported(m); } catch { return false; } }) ?? null;
export const loopExt = (mime: string) => (mime.toLowerCase().startsWith('video/webm') ? 'webm' : 'mp4');

/** Mesmo padrão de nomes da página de exercícios: fotos em exercises/, loops em loops/. */
export const stillPath = (id: string) => `exercises/${id}.jpg`;
export const loopPath = (id: string, mime: string) => `loops/${id}.${loopExt(mime)}`;

/** Caminho dentro do bucket a partir da URL pública (null se não for deste bucket). */
export function storagePathFromUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  const at = url.indexOf(PUBLIC_PREFIX);
  if (at < 0) return null;
  const path = decodeURIComponent(url.slice(at + PUBLIC_PREFIX.length).split(/[?#]/)[0]);
  return path || null;
}

/* ---------- "Vídeo como imagem": o vídeo do Cloudflare Stream toca no lugar da foto ---------- */
export const STREAM_HOST = 'https://customer-vqfal80lir76xyf0.cloudflarestream.com';
const STREAM_ID = /^[a-f0-9]{32}$/i;
/** MP4 (H.264) do vídeo inteiro, depois que o download foi habilitado no Stream. */
export const streamMp4Url = (id: string) => `${STREAM_HOST}/${id}/downloads/default.mp4`;
/** Miniatura que o próprio Stream gera: capa de reserva quando o navegador não deixa capturar o quadro. */
export const streamThumbUrl = (id: string, t: number) =>
  `${STREAM_HOST}/${id}/thumbnails/thumbnail.jpg?time=${Math.max(0, Math.round((Number.isFinite(t) ? t : 0) * 10) / 10)}s&height=${STILL_WIDTH}`;
/** Miniatura pequena do Stream para a faixa da linha do tempo (quando o canvas não consegue ler o vídeo). */
export const streamStripThumbUrl = (id: string, t: number) =>
  `${STREAM_HOST}/${id}/thumbnails/thumbnail.jpg?time=${Math.max(0, Math.round((Number.isFinite(t) ? t : 0) * 10) / 10)}s&height=112`;
/** Id do vídeo quando a URL é o MP4 do Stream (null para loops recortados no bucket). */
export function streamIdFromMp4Url(url: string | null | undefined): string | null {
  const m = typeof url === 'string' ? url.match(/^https:\/\/[a-z0-9.-]+\.(?:cloudflarestream\.com|videodelivery\.net)\/([a-f0-9]{32})\/downloads\/default\.mp4(?:[?#].*)?$/i) : null;
  return m && STREAM_ID.test(m[1]) ? m[1] : null;
}

/** Pré-download offline: loop maior que isto fica só online (aparece a capa sem internet). */
export const OFFLINE_LOOP_MAX_BYTES = 8 * 1024 * 1024;
export const loopFitsOffline = (bytes: number | null | undefined) =>
  typeof bytes === 'number' && Number.isFinite(bytes) && bytes > 0 && bytes <= OFFLINE_LOOP_MAX_BYTES;

/* ---------- gravação do trecho: nunca fica parada sem aviso ---------- */
export const LOOP_STALL_MS = 5000;
export const LOOP_STALL_MESSAGE = "O vídeo não tocou neste navegador, então o trecho não foi gravado. No iPhone use 'Vídeo como imagem'.";

export interface PlaybackWatch {
  /** Posição atual do vídeo, em segundos. */
  position: () => number;
  start: number;
  end: number;
  ended?: () => boolean;
  now: () => number;
  /** Agenda a próxima conferência (requestAnimationFrame no navegador). */
  schedule: (cb: () => void) => void;
  onFrame?: (fraction: number) => void;
  stallMs?: number;
}

/**
 * Acompanha o vídeo tocando de `start` a `end`. Se a posição ficar parada por `stallMs`
 * (vídeo que não toca, como no Safari), rejeita com a mensagem de erro em vez de esperar para sempre.
 */
export function watchPlayback({ position, start, end, ended, now, schedule, onFrame, stallMs = LOOP_STALL_MS }: PlaybackWatch): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    let last = position();
    let lastMoveAt = now();
    const tick = () => {
      const at = position();
      if (at > last + 0.01) { last = at; lastMoveAt = now(); }
      onFrame?.(Math.min(1, Math.max(0, (at - start) / Math.max(0.001, end - start))));
      if (at >= end || ended?.()) return resolve();
      if (now() - lastMoveAt >= stallMs) return reject(new Error(LOOP_STALL_MESSAGE));
      schedule(tick);
    };
    schedule(tick);
  });
}
