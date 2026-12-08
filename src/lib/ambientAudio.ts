/**
 * Sons do app sem interromper a música de outros apps (Spotify etc.).
 * Safari/iOS 16.4+: `navigator.audioSession.type = 'ambient'` faz o áudio da página se
 * misturar à música. Bipes e vozes tocam só por Web Audio; no iPhone em modo silencioso
 * o som 'ambient' não toca, por isso os avisos importantes vibram junto.
 *
 * Exceção: a faixa de bipes do cardio/TABATA ("Bipes com o app minimizado") precisa do modo
 * 'playback' para continuar com a tela bloqueada. Enquanto ela segura esse modo, ninguém
 * volta para 'ambient' (senão o iPhone cortaria a faixa em segundo plano).
 */
let playbackHeld = false;

const audioSession = (): { type?: string } | null => {
  try { return (typeof navigator !== 'undefined' ? (navigator as any).audioSession : null) ?? null; } catch { return null; }
};

export function setAmbientAudioSession(): void {
  try {
    const session = audioSession();
    const want = playbackHeld ? 'playback' : 'ambient';
    if (session && session.type !== want) session.type = want;
  } catch { /* navegador sem audioSession: Web Audio mesmo assim */ }
}

/** Liga/desliga o modo que toca com a tela bloqueada (só a faixa de bipes em segundo plano usa). */
export function holdPlaybackAudioSession(on: boolean): void {
  playbackHeld = on;
  setAmbientAudioSession();
}

export const playbackAudioSessionHeld = () => playbackHeld;

/** Vibração do aviso (quando o aparelho permite). */
export function vibrateCue(pattern: number | number[]): void {
  try { (navigator as any)?.vibrate?.(pattern); } catch { /* noop */ }
}
