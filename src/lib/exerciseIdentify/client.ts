/** "Identificar com IA": compressão da imagem no navegador e chamada da função (só admin). */
import { supabase } from '@/integrations/supabase/client';
import { fitWithin, MAX_IDENTIFY_IMAGES, type IdentifyResult } from './core';

const JPEG_QUALITY = 0.82;

async function loadBitmap(blob: Blob): Promise<{ source: CanvasImageSource; width: number; height: number; close: () => void }> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bmp = await createImageBitmap(blob, { imageOrientation: 'from-image' } as ImageBitmapOptions);
      return { source: bmp, width: bmp.width, height: bmp.height, close: () => bmp.close() };
    } catch { /* cai para <img> */ }
  }
  const url = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Não consegui abrir esta imagem.'));
      el.src = url;
    });
    return { source: img, width: img.naturalWidth, height: img.naturalHeight, close: () => undefined };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Foto ou quadro do vídeo → JPEG de no máximo 1024 px (data URL). */
export async function compressImage(blob: Blob): Promise<string> {
  const bmp = await loadBitmap(blob);
  try {
    const { width, height } = fitWithin(bmp.width, bmp.height);
    if (!width || !height) throw new Error('Não consegui abrir esta imagem.');
    const canvas = document.createElement('canvas');
    canvas.width = width; canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Não consegui preparar a imagem.');
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(bmp.source, 0, 0, width, height);
    return canvas.toDataURL('image/jpeg', JPEG_QUALITY);
  } finally {
    bmp.close();
  }
}

/** Pede a sugestão à IA. `null` = a IA respondeu algo que não dá para usar. */
export async function identifyExercise(images: string[], groups: string[]): Promise<IdentifyResult | null> {
  const { data, error } = await supabase.functions.invoke('identify-exercise', {
    body: { images: images.slice(0, MAX_IDENTIFY_IMAGES), groups },
  });
  if (error) {
    let message = '';
    try { message = (await (error as { context?: Response }).context?.json())?.error ?? ''; } catch { /* sem corpo */ }
    throw new Error(message || 'Não consegui falar com a IA. Tente de novo.');
  }
  if (data?.error) throw new Error(data.error);
  return (data?.result ?? null) as IdentifyResult | null;
}
