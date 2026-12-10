/**
 * "Juntar vídeos" (2 a 4 ângulos num só vídeo do exercício): regras puras, sem DOM.
 * Ordem, cortes, limite de duração e tamanho de saída.
 */
import { defaultCrop, type CropRect, type Trim } from './core';

export type MergeFormat = '9:16' | '16:9';
export const MERGE_FORMAT_KEYS: MergeFormat[] = ['9:16', '16:9'];
export const DEFAULT_MERGE_FORMAT: MergeFormat = '9:16';
/** Tamanho do vídeo final. */
export const MERGE_FORMATS: Record<MergeFormat, { width: number; height: number }> = {
  '9:16': { width: 1080, height: 1920 },
  '16:9': { width: 1280, height: 720 },
};
export const mergeAspect = (format: MergeFormat) => MERGE_FORMATS[format].width / MERGE_FORMATS[format].height;

export const MERGE_BITRATE = 4_000_000;
export const MERGE_FPS = 30;
export const MERGE_MIN_CLIPS = 2;
export const MERGE_MAX_CLIPS = 4;
export const MERGE_MAX_S = 90;
/** Cada ângulo precisa de pelo menos 1 s. */
export const MERGE_MIN_CLIP_S = 1;
export const MERGE_LABEL_MAX = 12;
export const MERGE_LABEL_HINTS = ['LADO', 'COSTAS', 'FRENTE'];

export interface MergeClip {
  id: string;
  name: string;
  /** Duração do arquivo de origem. */
  duration: number;
  width: number;
  height: number;
  trim: Trim;
  crop: CropRect;
  /** Rótulo do ângulo ('' = sem rótulo). */
  label: string;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Clipe novo: vídeo inteiro e a maior moldura do formato, centralizada. */
export function newMergeClip(id: string, name: string, meta: { duration: number; width: number; height: number }, format: MergeFormat): MergeClip {
  const duration = Math.max(0, meta.duration);
  return {
    id, name, duration, width: meta.width, height: meta.height,
    trim: { start: 0, end: duration },
    crop: defaultCrop(meta.width, meta.height, mergeAspect(format)),
    label: '',
  };
}

/** Trocar o formato refaz a moldura de todos os clipes (os cortes ficam). */
export const applyMergeFormat = (clips: MergeClip[], format: MergeFormat): MergeClip[] =>
  clips.map((c) => ({ ...c, crop: defaultCrop(c.width, c.height, mergeAspect(format)) }));

/** Setas: sobe (-1) ou desce (+1) um clipe; nas pontas fica igual. */
export function moveClip<T>(list: readonly T[], index: number, dir: -1 | 1): T[] {
  return reorderClips(list, index, index + dir);
}

/** Arrastar: tira de `from` e coloca em `to`. */
export function reorderClips<T>(list: readonly T[], from: number, to: number): T[] {
  const out = [...list];
  if (from < 0 || from >= out.length || to < 0 || to >= out.length || from === to) return out;
  const [item] = out.splice(from, 1);
  out.splice(to, 0, item);
  return out;
}

/** Início do corte: nunca passa do fim menos 1 s. */
export function setClipStart(clip: MergeClip, t: number): MergeClip {
  if (clip.duration <= MERGE_MIN_CLIP_S) return { ...clip, trim: { start: 0, end: clip.duration } };
  return { ...clip, trim: { start: clamp(t, 0, clip.trim.end - MERGE_MIN_CLIP_S), end: clip.trim.end } };
}
/** Fim do corte: nunca fica a menos de 1 s do início. */
export function setClipEnd(clip: MergeClip, t: number): MergeClip {
  if (clip.duration <= MERGE_MIN_CLIP_S) return { ...clip, trim: { start: 0, end: clip.duration } };
  return { ...clip, trim: { start: clip.trim.start, end: clamp(t, clip.trim.start + MERGE_MIN_CLIP_S, clip.duration) } };
}

export const clipLength = (clip: Pick<MergeClip, 'trim'>) => Math.max(0, clip.trim.end - clip.trim.start);
export const mergeTotal = (clips: readonly Pick<MergeClip, 'trim'>[]) => clips.reduce((sum, c) => sum + clipLength(c), 0);

export const cleanMergeLabel = (value: string) => value.replace(/\s+/g, ' ').trimStart().toUpperCase().slice(0, MERGE_LABEL_MAX);

export interface MergeSegment { id: string; start: number; end: number; offset: number; label: string }

/** Linha do tempo do vídeo final: cada clipe na ordem da lista, colado no anterior (corte seco). */
export function mergeSegments(clips: readonly MergeClip[], showLabels = true): MergeSegment[] {
  let offset = 0;
  return clips.map((c) => {
    const seg = { id: c.id, start: c.trim.start, end: c.trim.end, offset, label: showLabels ? c.label.trim() : '' };
    offset += clipLength(c);
    return seg;
  });
}

export type MergeProblem = 'poucos' | 'muitos' | 'curto' | 'longo';
export interface MergeCheck { ok: boolean; problem: MergeProblem | null; total: number; message: string }

/** Pode gerar? 2 a 4 clipes, cada um com 1 s ou mais, e no máximo 90 s no total. */
export function checkMerge(clips: readonly MergeClip[]): MergeCheck {
  const total = mergeTotal(clips);
  const fail = (problem: MergeProblem, message: string): MergeCheck => ({ ok: false, problem, total, message });
  if (clips.length < MERGE_MIN_CLIPS) return fail('poucos', `Escolha de ${MERGE_MIN_CLIPS} a ${MERGE_MAX_CLIPS} vídeos.`);
  if (clips.length > MERGE_MAX_CLIPS) return fail('muitos', `No máximo ${MERGE_MAX_CLIPS} vídeos.`);
  if (clips.some((c) => clipLength(c) < MERGE_MIN_CLIP_S - 0.02)) return fail('curto', `Cada vídeo precisa ter pelo menos ${MERGE_MIN_CLIP_S} s.`);
  if (total > MERGE_MAX_S + 0.02) return fail('longo', `O total passa de ${MERGE_MAX_S} s. Corte ${Math.ceil(total - MERGE_MAX_S)} s.`);
  return { ok: true, problem: null, total, message: '' };
}

/** Progresso 0..1 do vídeo final a partir do clipe em gravação e do tempo dele. */
export function mergeProgress(segments: readonly MergeSegment[], index: number, currentTime: number): number {
  const total = segments.reduce((s, x) => s + (x.end - x.start), 0);
  const seg = segments[index];
  if (!seg || !(total > 0)) return 0;
  return clamp((seg.offset + clamp(currentTime - seg.start, 0, seg.end - seg.start)) / total, 0, 1);
}

export const mergeFileName = (exerciseName: string, ext: string) =>
  `${(exerciseName || 'exercicio').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase() || 'exercicio'}-angulos.${ext}`;
