/**
 * "Bipes com o app minimizado": o iPhone suspende o Web Audio em segundo plano, então os bipes
 * do cardio/TABATA somem com a tela bloqueada. Aqui a sessão que falta vira UMA faixa de áudio
 * (WAV gerado no aparelho: silêncio + bipes nos tempos exatos de cada troca de fase, 3-2-1 e
 * cadência da bike) tocada por um <audio>, que continua em segundo plano no iPhone e no Android.
 *
 * - Regras puras: `segmentTones` (quando cada bipe toca) e `renderBeepTrackWav` (o arquivo).
 * - Controle: um único <audio> para o app (liberado num toque e reaproveitado), sincronizado
 *   pelo relógio real (`currentTime = agora − início da faixa`), com Media Session.
 * - Enquanto a faixa toca, ela é a única fonte dos bipes (os players calam o Web Audio).
 * - Usa o modo de áudio 'playback' só enquanto existe faixa; depois volta ao que mistura com música.
 */
import { holdPlaybackAudioSession } from './ambientAudio';
import { CADENCE_TONES, cadenceToneFor } from './cadenceAudio';
import {
  CADENCE_END_QUIET_MS, CADENCE_START_QUIET_MS, cadenceBeat, cadenceIntervalMs,
  type CadenceBeatMode, type CadenceSound,
} from './cadenceMetronome';
import { PLAYER_TONES } from './playerBeeper';

// ───────────────────────── Regras puras ─────────────────────────

export interface TrackTone { atSec: number; freq: number; durSec: number; vol: number; wave?: 'sine' | 'square' }

export interface TrackSegment {
  durSec: number;
  /** false = sem bipes 3-2-1 no fim (a voz gravada faz a contagem). */
  countdown?: boolean;
  /** Cadência da bike nesta fase (null = sem). */
  cadence?: { rpm: number; mode: CadenceBeatMode; sound: CadenceSound } | null;
}

export const TRACK_SAMPLE_RATE = 8000;
/** A faixa é mais alta que os bipes do Web Audio (mesma proporção entre eles). */
const TRACK_GAIN = 2.7;
const TRACK_MAX_SECONDS = 3 * 60 * 60;
const trackVol = (v: number) => Math.min(0.92, v * TRACK_GAIN);

/**
 * Bipes da sessão que falta. `firstElapsedSec` = quanto da primeira fase já passou.
 * Em cada fase: 3-2-1 nos últimos segundos, bipe de troca no fim e, na bike, a cadência
 * (calada no começo da fase e nos 3 s finais, igual ao player).
 */
export function segmentTones(segments: TrackSegment[], firstElapsedSec = 0): { tones: TrackTone[]; durationSec: number } {
  const tones: TrackTone[] = [];
  let start = -Math.max(0, firstElapsedSec);
  const cd = PLAYER_TONES.countdown;
  const tr = PLAYER_TONES.transition;
  for (const seg of segments) {
    const d = Math.max(0, seg.durSec);
    const end = start + d;
    if (end >= 0) {
      const c = seg.cadence;
      if (c && c.sound !== 'mute' && c.rpm > 0) {
        const interval = cadenceIntervalMs(c.rpm, c.mode) / 1000;
        const first = Math.max(0, Math.ceil(-start / interval - 1e-9));
        for (let n = first; start + n * interval < end; n++) {
          const at = start + n * interval;
          if (at < 0) continue;
          if (at - start < CADENCE_START_QUIET_MS / 1000) continue;
          if (end - at <= CADENCE_END_QUIET_MS / 1000) continue;
          const t = CADENCE_TONES[cadenceToneFor(c.sound, cadenceBeat(n, c.mode).accent)];
          tones.push({ atSec: at, freq: t.freq, durSec: t.dur, vol: trackVol(t.vol), wave: t.wave });
        }
      }
      if (seg.countdown !== false) {
        for (const n of [3, 2, 1]) {
          const at = end - n;
          if (n <= d && at >= 0) tones.push({ atSec: at, freq: cd.freq, durSec: cd.dur, vol: trackVol(cd.vol) });
        }
      }
      tones.push({ atSec: end, freq: tr.freq, durSec: tr.dur, vol: trackVol(tr.vol) });
    }
    start = end;
  }
  tones.sort((a, b) => a.atSec - b.atSec);
  return { tones, durationSec: Math.max(0, start) + 1 };
}

/** WAV mono 8 bits: silêncio com os bipes nos tempos pedidos. */
export function renderBeepTrackWav(tones: TrackTone[], durationSec: number, sampleRate = TRACK_SAMPLE_RATE): Uint8Array {
  const total = Math.max(1, Math.round(Math.min(TRACK_MAX_SECONDS, Math.max(0.05, durationSec)) * sampleRate));
  const out = new Uint8Array(44 + total);
  const view = new DataView(out.buffer);
  const text = (offset: number, s: string) => { for (let i = 0; i < s.length; i++) out[offset + i] = s.charCodeAt(i); };
  text(0, 'RIFF'); view.setUint32(4, 36 + total, true); text(8, 'WAVE');
  text(12, 'fmt '); view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true); view.setUint32(28, sampleRate, true); view.setUint16(32, 1, true); view.setUint16(34, 8, true);
  text(36, 'data'); view.setUint32(40, total, true);
  out.fill(128, 44);
  for (const t of tones) {
    const from = Math.round(t.atSec * sampleRate);
    const len = Math.round(t.durSec * sampleRate);
    if (len <= 0 || from < 0 || from >= total) continue;
    const attack = Math.max(1, Math.round(0.004 * sampleRate));
    for (let i = 0; i < len && from + i < total; i++) {
      const env = Math.min(1, i / attack) * Math.exp(-5 * (i / len));
      const phase = 2 * Math.PI * t.freq * (i / sampleRate);
      const wave = t.wave === 'square' ? (Math.sin(phase) >= 0 ? 1 : -1) : Math.sin(phase);
      const v = out[44 + from + i] + Math.round(127 * t.vol * env * wave);
      out[44 + from + i] = v < 0 ? 0 : v > 255 ? 255 : v;
    }
  }
  return out;
}

// ───────────────────────── Preferência ─────────────────────────

export const BG_BEEPS_KEY = 'marombiew:bg-beeps';
export const BG_BEEPS_LABEL = 'Bipes com o app minimizado';
export const BG_BEEPS_HINT = 'No iPhone pode abaixar a música enquanto toca.';

/** Padrão LIGADO. */
export function readBgBeepsEnabled(storage?: Pick<Storage, 'getItem'> | null): boolean {
  try {
    const s = storage ?? (typeof localStorage !== 'undefined' ? localStorage : null);
    return s?.getItem(BG_BEEPS_KEY) !== 'off';
  } catch { return true; }
}
export function writeBgBeepsEnabled(on: boolean, storage?: Pick<Storage, 'setItem'> | null): void {
  try {
    const s = storage ?? (typeof localStorage !== 'undefined' ? localStorage : null);
    s?.setItem(BG_BEEPS_KEY, on ? 'on' : 'off');
  } catch { /* modo privado */ }
}

// ───────────────────────── Controle (um <audio> para o app) ─────────────────────────

export interface BeepTrackMeta { title: string; artist?: string }
export interface BeepTrackHandlers { onPlay?: () => void; onPause?: () => void }

const st = {
  el: null as HTMLAudioElement | null,
  url: null as string | null,
  /** Relógio real do tempo 0 da faixa. */
  originMs: 0,
  durationSec: 0,
  /** Deveria estar tocando agora. */
  wanted: false,
  /** Tem faixa carregada (tocando ou pausada pelo aluno). */
  loaded: false,
  playing: false,
  /** Já foi liberado por um toque (iPhone). */
  primed: false,
  retryArmed: false,
  timer: null as ReturnType<typeof setInterval> | null,
  listeners: new Set<(playing: boolean) => void>(),
  handlers: null as BeepTrackHandlers | null,
};

const supported = () =>
  typeof window !== 'undefined' && typeof Audio !== 'undefined'
  && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function' && typeof Blob !== 'undefined';

const mediaSession = (): any => {
  try { return typeof navigator !== 'undefined' ? (navigator as any).mediaSession ?? null : null; } catch { return null; }
};

function setPlaying(v: boolean) {
  if (st.playing === v) return;
  st.playing = v;
  st.listeners.forEach(fn => { try { fn(v); } catch { /* noop */ } });
}

function element(): HTMLAudioElement | null {
  if (!supported()) return null;
  if (st.el) return st.el;
  try {
    const el = new Audio();
    el.preload = 'auto';
    el.setAttribute('playsinline', '');
    el.addEventListener('playing', () => { if (st.wanted) { setPlaying(true); seek(); } });
    el.addEventListener('pause', () => setPlaying(false));
    el.addEventListener('error', () => setPlaying(false));
    el.addEventListener('ended', () => {
      setPlaying(false);
      if (st.wanted) { st.wanted = false; st.loaded = false; releaseSession(); }
    });
    st.el = el;
    if (typeof document !== 'undefined') {
      const back = () => { if (document.visibilityState !== 'hidden') syncBeepTrack(); };
      document.addEventListener('visibilitychange', back);
      window.addEventListener('pageshow', back);
      window.addEventListener('focus', back);
    }
    return el;
  } catch { return null; }
}

function setUrl(bytes: Uint8Array): string {
  if (st.url) { try { URL.revokeObjectURL(st.url); } catch { /* noop */ } }
  st.url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'audio/wav' }));
  return st.url;
}

/** Posição certa da faixa pelo relógio real. */
function seek() {
  const el = st.el;
  if (!el || !st.wanted) return;
  const target = (Date.now() - st.originMs) / 1000;
  if (target < 0 || target >= st.durationSec) return;
  try {
    if (Math.abs(el.currentTime - target) > 0.25) el.currentTime = target;
    mediaSession()?.setPositionState?.({ duration: st.durationSec, playbackRate: 1, position: Math.min(st.durationSec, target) });
  } catch { /* ainda sem metadados: o próximo ajuste resolve */ }
}

function armRetry() {
  if (st.retryArmed || typeof document === 'undefined') return;
  st.retryArmed = true;
  const onTap = () => {
    st.retryArmed = false;
    document.removeEventListener('pointerdown', onTap, true);
    if (st.wanted) tryPlay();
  };
  document.addEventListener('pointerdown', onTap, true);
}

function tryPlay() {
  const el = st.el;
  if (!el || !st.wanted) return;
  try {
    const p = el.play();
    if (p && typeof p.then === 'function') p.then(() => { seek(); }, () => { if (st.wanted) armRetry(); });
  } catch { armRetry(); }
}

function releaseSession() {
  holdPlaybackAudioSession(false);
  if (st.timer) { clearInterval(st.timer); st.timer = null; }
  const ms = mediaSession();
  try { if (ms) { ms.playbackState = 'none'; ms.metadata = null; } } catch { /* noop */ }
}

/**
 * Libera o <audio> no iPhone. Chamar dentro do toque (INICIAR, Continuar, ligar o switch…):
 * depois disso a faixa pode começar sozinha quando o player abrir.
 */
export function primeBeepTrack(): void {
  if (!readBgBeepsEnabled() || st.wanted || st.loaded || st.primed) return;
  const el = element();
  if (!el) return;
  try {
    el.src = setUrl(renderBeepTrackWav([], 0.2));
    const p = el.play();
    if (p && typeof p.then === 'function') {
      p.then(() => { st.primed = true; if (!st.wanted) el.pause(); }, () => { /* sem toque: tenta no próximo */ });
    }
  } catch { /* noop */ }
}

/** Carrega a faixa da sessão que falta (tempo 0 = agora) e toca. */
export function startBeepTrack(input: { tones: TrackTone[]; durationSec: number; meta?: BeepTrackMeta }): boolean {
  const el = element();
  if (!el) return false;
  try {
    st.wanted = true;
    st.loaded = true;
    st.durationSec = Math.min(TRACK_MAX_SECONDS, input.durationSec);
    holdPlaybackAudioSession(true);
    el.src = setUrl(renderBeepTrackWav(input.tones, st.durationSec));
    st.originMs = Date.now();
    if (input.meta) setBeepTrackMeta(input.meta);
    const ms = mediaSession();
    try {
      if (ms) {
        ms.playbackState = 'playing';
        ms.setActionHandler?.('play', () => st.handlers?.onPlay?.());
        ms.setActionHandler?.('pause', () => st.handlers?.onPause?.());
        for (const a of ['seekbackward', 'seekforward', 'seekto', 'previoustrack', 'nexttrack']) {
          try { ms.setActionHandler?.(a, null); } catch { /* ação não suportada */ }
        }
      }
    } catch { /* noop */ }
    if (!st.timer) st.timer = setInterval(() => { if (st.wanted && st.playing) seek(); }, 4000);
    tryPlay();
    return true;
  } catch { return false; }
}

/** Pausa do aluno: a faixa para junto; o controle da tela bloqueada continua para retomar. */
export function pauseBeepTrack(): void {
  if (!st.loaded) return;
  st.wanted = false;
  try { st.el?.pause(); } catch { /* noop */ }
  setPlaying(false);
  try { const ms = mediaSession(); if (ms) ms.playbackState = 'paused'; } catch { /* noop */ }
}

/** Fim / mudo / switch desligado: para tudo e volta ao modo que mistura com a música. */
export function stopBeepTrack(): void {
  if (!st.loaded && !st.wanted) return;
  st.wanted = false;
  st.loaded = false;
  try { st.el?.pause(); } catch { /* noop */ }
  setPlaying(false);
  releaseSession();
}

/** Voltou para o app: retoma se o sistema parou a faixa e acerta a posição pelo relógio. */
export function syncBeepTrack(): void {
  const el = st.el;
  if (!el || !st.wanted) return;
  if (el.paused) tryPlay(); else seek();
}

export function setBeepTrackMeta(meta: BeepTrackMeta): void {
  try {
    const ms = mediaSession();
    const MM = (typeof window !== 'undefined' ? (window as any).MediaMetadata : null);
    if (!ms || !MM) return;
    ms.metadata = new MM({
      title: meta.title, artist: meta.artist ?? '', album: 'Marombiew',
      artwork: [{ src: '/pwa-512.png', sizes: '512x512', type: 'image/png' }],
    });
  } catch { /* noop */ }
}

/** Botões play/pause da tela bloqueada → pausar/retomar do player. */
export function setBeepTrackHandlers(handlers: BeepTrackHandlers | null): void { st.handlers = handlers; }

/** true = a faixa está tocando (ela é a fonte dos bipes). */
export const beepTrackPlaying = () => st.playing;

export function onBeepTrackChange(fn: (playing: boolean) => void): () => void {
  st.listeners.add(fn);
  return () => { st.listeners.delete(fn); };
}
