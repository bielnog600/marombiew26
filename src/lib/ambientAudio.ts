/**
 * Sons do app sem interromper a música de outros apps (Spotify etc.).
 * Safari/iOS 16.4+: `navigator.audioSession.type = 'ambient'` faz o áudio da página se
 * misturar à música. Bipes e vozes tocam só por Web Audio; no iPhone em modo silencioso
 * o som 'ambient' não toca, por isso os avisos importantes vibram junto.
 */
export function setAmbientAudioSession(): void {
  try {
    const session = (typeof navigator !== 'undefined' ? (navigator as any).audioSession : null) as { type?: string } | null;
    if (session && session.type !== 'ambient') session.type = 'ambient';
  } catch { /* navegador sem audioSession: Web Audio mesmo assim */ }
}

/** Vibração do aviso (quando o aparelho permite). */
export function vibrateCue(pattern: number | number[]): void {
  try { (navigator as any)?.vibrate?.(pattern); } catch { /* noop */ }
}
