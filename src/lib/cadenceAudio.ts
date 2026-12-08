/**
 * Som da faixa de cadência da bike: só Web Audio no contexto do player (sessão 'ambient'),
 * agendado no relógio do AudioContext, para tocar por cima da música de outros apps sem
 * pausá-la. No iPhone em modo silencioso a cadência não toca (a luz continua piscando).
 * Nunca toca por cima dos bipes 3-2-1/troca de fase: quem decide pular é o agendador puro.
 */
export type CadenceTone = 'beep' | 'beepAccent' | 'click' | 'clickAccent';

export const CADENCE_TONES: Record<CadenceTone, { freq: number; dur: number; vol: number; wave: 'sine' | 'square' }> = {
  beep: { freq: 1000, dur: 0.05, vol: 0.18, wave: 'sine' },
  beepAccent: { freq: 1568, dur: 0.07, vol: 0.3, wave: 'sine' },
  click: { freq: 2600, dur: 0.012, vol: 0.16, wave: 'square' },
  clickAccent: { freq: 3600, dur: 0.016, vol: 0.26, wave: 'square' },
};

export const cadenceToneFor = (sound: 'beep' | 'click', accent: boolean): CadenceTone =>
  sound === 'click' ? (accent ? 'clickAccent' : 'click') : (accent ? 'beepAccent' : 'beep');

/** Mantido por compatibilidade: não há mais pool de <audio> para liberar. */
export function unlockCadenceAudio(): void { /* noop */ }

export interface CadenceAudio {
  /** Toca o tom daqui a `delayMs` (agendado com precisão). */
  play(tone: CadenceTone, delayMs: number): void;
  /** Cancela o que já estava agendado (pausa, troca de bloco, mudo). */
  cancelAll(): void;
}

export function createCadenceAudio(getContext: () => AudioContext | null): CadenceAudio {
  const nodes = new Set<OscillatorNode>();
  return {
    play(tone, delayMs) {
      const c = getContext();
      if (!c || c.state !== 'running') return;
      try {
        const t = CADENCE_TONES[tone];
        const at = c.currentTime + Math.max(0, delayMs) / 1000 + 0.005;
        const osc = c.createOscillator();
        const gain = c.createGain();
        osc.type = t.wave;
        osc.frequency.setValueAtTime(t.freq, at);
        gain.gain.setValueAtTime(0.0001, at);
        gain.gain.exponentialRampToValueAtTime(t.vol, at + 0.003);
        gain.gain.exponentialRampToValueAtTime(0.0001, at + t.dur);
        osc.connect(gain).connect(c.destination);
        osc.start(at); osc.stop(at + t.dur + 0.02);
        nodes.add(osc);
        osc.onended = () => nodes.delete(osc);
      } catch { /* sem som */ }
    },
    cancelAll() {
      nodes.forEach((n) => { try { n.stop(); } catch { /* já parou */ } });
      nodes.clear();
    },
  };
}
