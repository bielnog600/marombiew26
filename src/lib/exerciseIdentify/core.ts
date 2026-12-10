/** "Identificar com IA": regras puras compartilhadas com a função identify-exercise. */
export * from '../../../supabase/functions/_shared/exerciseIdentify';
import { IDENTIFY_IMAGE_MAX_PX } from '../../../supabase/functions/_shared/exerciseIdentify';

/** Tamanho da imagem enviada: o maior lado cai para 1024 px, sem nunca ampliar. */
export function fitWithin(width: number, height: number, max = IDENTIFY_IMAGE_MAX_PX): { width: number; height: number } {
  if (!(width > 0) || !(height > 0)) return { width: 0, height: 0 };
  const scale = Math.min(1, max / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}
