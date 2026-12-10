/**
 * Linha do tempo do editor de mídia: regras puras (sem DOM). Posição do dedo → tempo do vídeo,
 * corte de início/fim (mínimo 1 s, sem máximo) e capa sempre dentro do trecho.
 */
import { formatClock, formatSeconds } from './core';

export const MIN_CUT_S = 1;
/** Intervalo mínimo entre dois "seeks" enquanto o dedo arrasta. */
export const SCRUB_MS = 80;
/** Folga para considerar que a alça está na ponta do vídeo (vídeo inteiro = sem corte). */
const EDGE_S = 0.05;

export interface Cut { start: number; end: number }

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const num = (v: number) => (Number.isFinite(v) ? v : 0);

/** Tempo do vídeo no ponto em que o dedo está: a faixa vai de `left` a `left + width` na tela. */
export function timeFromPointer(clientX: number, left: number, width: number, duration: number): number {
  if (!(width > 0) || !(duration > 0)) return 0;
  return clamp((num(clientX) - num(left)) / width, 0, 1) * duration;
}

export const fullCut = (duration: number): Cut => ({ start: 0, end: Math.max(0, num(duration)) });

/** Mexer no início: nunca passa de (fim − 1 s). O fim não se mexe. */
export function setCutStart(cut: Cut, t: number, duration: number): Cut {
  if (!(duration > MIN_CUT_S)) return fullCut(duration);
  const end = clamp(cut.end, MIN_CUT_S, duration);
  return { start: clamp(num(t), 0, end - MIN_CUT_S), end };
}

/** Mexer no fim: nunca fica antes de (início + 1 s). O início não se mexe. */
export function setCutEnd(cut: Cut, t: number, duration: number): Cut {
  if (!(duration > MIN_CUT_S)) return fullCut(duration);
  const start = clamp(cut.start, 0, duration - MIN_CUT_S);
  return { start, end: clamp(num(t), start + MIN_CUT_S, duration) };
}

export const cutLength = (cut: Cut) => Math.max(0, cut.end - cut.start);
/** O vídeo foi cortado (início > 0 ou fim < duração)? */
export const isCut = (cut: Cut, duration: number) => duration > 0 && (cut.start > EDGE_S || cut.end < duration - EDGE_S);
export const sameCut = (a: Cut | null | undefined, b: Cut | null | undefined) =>
  !!a && !!b && Math.abs(a.start - b.start) < EDGE_S && Math.abs(a.end - b.end) < EDGE_S;

/** Capa: o quadro escolhido, puxado para dentro do trecho; sem escolha, o meio do trecho. */
export function coverInCut(cover: number | null | undefined, cut: Cut): number {
  if (cover == null || !Number.isFinite(cover)) return (cut.start + cut.end) / 2;
  return clamp(cover, cut.start, Math.max(cut.start, cut.end));
}

/** Tempo da capa dentro do clipe cortado (capa − início), sem sair do clipe. */
export function coverInsideClip(cover: number, clipStart: number, clipDuration?: number | null): number {
  const t = Math.max(0, num(cover) - num(clipStart));
  return clipDuration && clipDuration > 0 ? Math.min(t, Math.max(0, clipDuration - EDGE_S)) : t;
}

/** "Início 00:02,1 · Fim 00:18,4 · Duração 16,3 s" */
export const cutSummary = (cut: Cut) => `Início ${formatClock(cut.start)} · Fim ${formatClock(cut.end)} · Duração ${formatSeconds(cutLength(cut))}`;

/** Limita os "seeks" do arrasto a 1 a cada `ms`; o seek final (exato) sempre passa. */
export function scrubGate(ms = SCRUB_MS): (now: number, final?: boolean) => boolean {
  let last = -Infinity;
  return (now, final = false) => {
    if (!final && now - last < ms) return false;
    last = now;
    return true;
  };
}

/** Momentos das miniaturas da faixa (centro de cada célula). */
export const stripTimes = (duration: number, count: number): number[] =>
  Array.from({ length: Math.max(0, count) }, (_, i) => ((i + 0.5) / count) * Math.max(0, num(duration)));
