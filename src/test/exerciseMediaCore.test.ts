import { describe, expect, it } from 'vitest';
import {
  ASPECTS, MAX_LOOP_S, MIN_LOOP_S, cropToVideoPixels, defaultCoverTime, defaultCrop, defaultTrim, formatClock,
  loopPath, moveCrop, outputSize, pickLoopMime, resizeCrop, setTrimEnd, setTrimStart, stepFrame, storagePathFromUrl,
  trimLength, trimValid, zoomCrop,
} from '@/lib/exerciseMedia/core';

describe('editor de corte: moldura → coordenadas do vídeo', () => {
  it('4:3 (padrão) em vídeo 1920×1080: altura toda, centralizado', () => {
    const px = cropToVideoPixels(defaultCrop(1920, 1080, ASPECTS['4:3']), 1920, 1080);
    expect(px).toEqual({ sx: 240, sy: 0, sw: 1440, sh: 1080 });
  });
  it('1:1 em vídeo 1920×1080', () => {
    expect(cropToVideoPixels(defaultCrop(1920, 1080, ASPECTS['1:1']), 1920, 1080)).toEqual({ sx: 420, sy: 0, sw: 1080, sh: 1080 });
  });
  it('16:9 em vídeo 1920×1080: o quadro inteiro', () => {
    expect(cropToVideoPixels(defaultCrop(1920, 1080, ASPECTS['16:9']), 1920, 1080)).toEqual({ sx: 0, sy: 0, sw: 1920, sh: 1080 });
  });
  it('vídeo em pé 1080×1920: os 3 formatos usam a largura toda', () => {
    expect(cropToVideoPixels(defaultCrop(1080, 1920, ASPECTS['4:3']), 1080, 1920)).toEqual({ sx: 0, sy: 555, sw: 1080, sh: 810 });
    expect(cropToVideoPixels(defaultCrop(1080, 1920, ASPECTS['1:1']), 1080, 1920)).toEqual({ sx: 0, sy: 420, sw: 1080, sh: 1080 });
    const wide = cropToVideoPixels(defaultCrop(1080, 1920, ASPECTS['16:9']), 1080, 1920);
    expect(wide.sw).toBe(1080);
    expect(wide.sh).toBe(608);
  });
  it('mover a moldura nunca sai do vídeo', () => {
    const rect = defaultCrop(1920, 1080, ASPECTS['4:3']);
    expect(cropToVideoPixels(moveCrop(rect, 5, 5), 1920, 1080)).toEqual({ sx: 480, sy: 0, sw: 1440, sh: 1080 });
    expect(moveCrop(rect, -5, -5).x).toBe(0);
  });
  it('arrastar um canto mantém o formato e o canto oposto', () => {
    const rect = defaultCrop(1920, 1080, ASPECTS['4:3']);
    const next = resizeCrop(rect, 'se', rect.x + rect.w / 2, 0.5, 1920, 1080, ASPECTS['4:3']);
    const px = cropToVideoPixels(next, 1920, 1080);
    expect(px).toEqual({ sx: 240, sy: 0, sw: 720, sh: 540 });
    expect(px.sw / px.sh).toBeCloseTo(4 / 3, 5);
    // Puxar para fora não passa da borda; puxar para dentro não some.
    const out = resizeCrop(next, 'se', 3, 3, 1920, 1080, ASPECTS['4:3']);
    expect(cropToVideoPixels(out, 1920, 1080)).toEqual({ sx: 240, sy: 0, sw: 1440, sh: 1080 });
    const tiny = resizeCrop(rect, 'nw', rect.x + rect.w, 1, 1920, 1080, ASPECTS['4:3']);
    expect(cropToVideoPixels(tiny, 1920, 1080).sw).toBe(288);
    expect(tiny.x + tiny.w).toBeCloseTo(rect.x + rect.w, 6);
  });
  it('pinça aproxima em volta do centro, dentro dos limites', () => {
    const rect = defaultCrop(1920, 1080, ASPECTS['1:1']);
    const px = cropToVideoPixels(zoomCrop(rect, 2, 1920, 1080, ASPECTS['1:1']), 1920, 1080);
    expect(px).toEqual({ sx: 690, sy: 270, sw: 540, sh: 540 });
    expect(zoomCrop(rect, 0.1, 1920, 1080, ASPECTS['1:1'])).toEqual(rect);
  });
  it('tamanho dos arquivos: JPG 1200 de largura, loop 720 com lados pares', () => {
    expect(outputSize(ASPECTS['4:3'], 1200)).toEqual({ width: 1200, height: 900 });
    expect(outputSize(ASPECTS['16:9'], 1200)).toEqual({ width: 1200, height: 675 });
    expect(outputSize(ASPECTS['16:9'], 720, true)).toEqual({ width: 720, height: 404 });
    expect(outputSize(ASPECTS['1:1'], 720, true)).toEqual({ width: 720, height: 720 });
  });
});

describe('editor de corte: limites do trecho', () => {
  it('trecho inicial de 3 s e capa no meio', () => {
    const trim = defaultTrim(18, 0);
    expect(trim).toEqual({ start: 0, end: 3 });
    expect(defaultCoverTime(trim)).toBe(1.5);
    expect(defaultTrim(2, 0)).toEqual({ start: 0, end: 2 });
  });
  it('trecho de 1 a 60 s: 15, 20 e 30 s valem; acima de 60 s o outro lado acompanha', () => {
    expect(MIN_LOOP_S).toBe(1);
    expect(MAX_LOOP_S).toBe(60);
    expect(setTrimEnd({ start: 2, end: 5 }, 12, 18)).toEqual({ start: 2, end: 12 });
    expect(setTrimEnd({ start: 0, end: 3 }, 27, 27)).toEqual({ start: 0, end: 27 });
    for (const length of [15, 20, 30, 60]) expect(trimValid({ start: 1, end: 1 + length })).toBe(true);
    expect(setTrimEnd({ start: 2, end: 5 }, 90, 120)).toEqual({ start: 30, end: 90 });
    expect(setTrimStart({ start: 30, end: 90 }, 10, 120)).toEqual({ start: 10, end: 70 });
    expect(trimLength(setTrimEnd({ start: 0, end: 3 }, 120, 120))).toBe(MAX_LOOP_S);
  });
  it('nunca fica menor que 1 s e o fim fica depois do início', () => {
    expect(setTrimStart({ start: 2, end: 5 }, 4.8, 18)).toEqual({ start: 4.8, end: 5.8 });
    expect(setTrimEnd({ start: 2, end: 5 }, 0.2, 18)).toEqual({ start: 0, end: 1 });
    const crossed = setTrimStart({ start: 2, end: 5 }, 17.9, 18);
    expect(crossed).toEqual({ start: 17, end: 18 });
    expect(crossed.end).toBeGreaterThan(crossed.start);
    expect(trimLength(crossed)).toBe(MIN_LOOP_S);
  });
  it('vídeo com menos de 1 s não vale como loop', () => {
    expect(trimValid(setTrimEnd({ start: 0, end: 0.6 }, 0.6, 0.6))).toBe(false);
    expect(trimValid({ start: 1, end: 4 })).toBe(true);
    expect(trimValid({ start: 1, end: 8 })).toBe(true);
    expect(trimValid({ start: 1, end: 62 })).toBe(false);
    expect(trimValid({ start: 4, end: 4 })).toBe(false);
  });
  it('relógio, quadro a quadro, formato e caminhos', () => {
    expect(formatClock(4.23)).toBe('00:04,2');
    expect(formatClock(18)).toBe('00:18,0');
    expect(formatClock(75.96)).toBe('01:16,0');
    expect(stepFrame(1, 1, 18)).toBeCloseTo(1 + 1 / 30, 6);
    expect(stepFrame(0, -1, 18)).toBe(0);
    expect(pickLoopMime((m) => m.startsWith('video/webm'))).toBe('video/webm;codecs=vp9');
    expect(pickLoopMime(() => true)).toBe('video/mp4;codecs=avc1.42E01E');
    expect(pickLoopMime(() => false)).toBeNull();
    expect(loopPath('abc', 'video/mp4;codecs=avc1')).toBe('loops/abc.mp4');
    expect(loopPath('abc', 'video/webm')).toBe('loops/abc.webm');
    expect(storagePathFromUrl('https://x.supabase.co/storage/v1/object/public/exercise-images/loops/abc.mp4?v=1')).toBe('loops/abc.mp4');
    expect(storagePathFromUrl('https://outro.com/a.mp4')).toBeNull();
  });
});
