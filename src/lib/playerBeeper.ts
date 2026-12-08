// Bipes do Player do cardio: só Web Audio com sessão 'ambient' (toca por cima da música, nunca a pausa)
// e vibração junto (no iPhone em modo silencioso o som não toca). `unlock()` dentro de um toque.
import { setAmbientAudioSession, vibrateCue } from './ambientAudio';

export type BeepKind = 'countdown' | 'transition';

export const PLAYER_TONES: Record<BeepKind, { freq: number; dur: number; vol: number }> = {
  countdown: { freq: 880, dur: 0.14, vol: 0.3 },
  transition: { freq: 1320, dur: 0.36, vol: 0.32 },
};

export interface PlayerBeeper {
  unlock(): void;
  beep(kind: BeepKind): void;
  dispose(): void;
}

// Um só contexto de áudio para o app: liberado num toque (ex.: "INICIAR CARDIO" antes de abrir o player)
// continua liberado quando o player monta. Por isso não é fechado ao sair do player.
const shared: { ctx: AudioContext | null } = { ctx: null };

/** Contexto de áudio do player (o mesmo dos bipes), para a faixa de cadência agendar no mesmo relógio. */
export function playerAudioContext(): AudioContext | null { return audioCtx(); }

function audioCtx(): AudioContext | null {
  try {
    if (!shared.ctx || shared.ctx.state === 'closed') {
      const C = window.AudioContext || (window as any).webkitAudioContext;
      if (!C) return null;
      setAmbientAudioSession();
      shared.ctx = new C();
    }
    if (shared.ctx.state === 'suspended') shared.ctx.resume().catch(() => {});
    return shared.ctx;
  } catch { return null; }
}

/** Libera o som no iPhone. Chamar dentro do toque do usuário (pode ser antes de abrir o player). */
export function unlockPlayerAudio(): void {
  setAmbientAudioSession();
  const c = audioCtx();
  try {
    if (c) {
      const s = c.createBufferSource();
      s.buffer = c.createBuffer(1, 1, c.sampleRate || 44100);
      s.connect(c.destination); s.start(0);
    }
  } catch { /* noop */ }
}

export function createPlayerBeeper(isMuted: () => boolean): PlayerBeeper {
  const onVisible = () => { if (shared.ctx?.state === 'suspended') shared.ctx.resume().catch(() => {}); };
  if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisible);

  return {
    unlock: unlockPlayerAudio,
    beep(kind) {
      if (isMuted()) return;
      const t = PLAYER_TONES[kind];
      vibrateCue(kind === 'transition' ? [120, 60, 120] : 60);
      const c = audioCtx();
      if (c) {
        try {
          const at = c.currentTime + 0.01;
          const osc = c.createOscillator();
          const gain = c.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(t.freq, at);
          gain.gain.setValueAtTime(0.0001, at);
          gain.gain.exponentialRampToValueAtTime(t.vol, at + 0.01);
          gain.gain.exponentialRampToValueAtTime(0.0001, at + t.dur);
          osc.connect(gain).connect(c.destination);
          osc.start(at); osc.stop(at + t.dur + 0.05);
        } catch { /* sem som: a vibração avisa */ }
      }
    },
    dispose() {
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisible);
    },
  };
}
