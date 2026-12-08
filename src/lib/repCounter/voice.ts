export const REP_VOICE_KEY = 'mw_rep_counter_voice';

export const repVoiceEnabled = (): boolean => {
  try { return localStorage.getItem(REP_VOICE_KEY) !== '0'; } catch { return true; }
};

/**
 * Chamado dentro do toque que abre a câmera: o iPhone só deixa a voz falar
 * depois de uma fala iniciada por um toque, e a contagem começa sem toque.
 */
export function primeRepVoice(): void {
  if (!repVoiceEnabled()) return;
  try {
    const synth = window.speechSynthesis;
    if (!synth || typeof SpeechSynthesisUtterance === 'undefined') return;
    const u = new SpeechSynthesisUtterance(' ');
    u.volume = 0;
    synth.speak(u);
  } catch { /* voz é opcional */ }
}
