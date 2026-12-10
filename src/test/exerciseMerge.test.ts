import { describe, expect, it } from 'vitest';
import { cropToVideoPixels } from '@/lib/exerciseMedia/core';
import {
  MERGE_BITRATE, MERGE_FORMATS, MERGE_MAX_S, applyMergeFormat, checkMerge, cleanMergeLabel, clipLength, mergeAspect,
  mergeFileName, mergeProgress, mergeSegments, mergeTotal, moveClip, newMergeClip, reorderClips, setClipEnd, setClipStart,
} from '@/lib/exerciseMedia/merge';

const clip = (id: string, duration: number, w = 1920, h = 1080) => newMergeClip(id, `${id}.mp4`, { duration, width: w, height: h }, '9:16');

describe('Juntar vídeos: saída', () => {
  it('9:16 = 1080×1920 e 16:9 = 1280×720, a ~4 Mbps', () => {
    expect(MERGE_FORMATS['9:16']).toEqual({ width: 1080, height: 1920 });
    expect(MERGE_FORMATS['16:9']).toEqual({ width: 1280, height: 720 });
    expect(MERGE_BITRATE).toBe(4_000_000);
  });
  it('cada clipe é enquadrado no formato escolhido', () => {
    const wide = clip('a', 10);
    const px = cropToVideoPixels(wide.crop, 1920, 1080);
    expect(px.sh).toBe(1080);
    expect(px.sw / px.sh).toBeCloseTo(9 / 16, 2);
    const [again] = applyMergeFormat([wide], '16:9');
    expect(cropToVideoPixels(again.crop, 1920, 1080)).toEqual({ sx: 0, sy: 0, sw: 1920, sh: 1080 });
    expect(again.trim).toEqual(wide.trim);
    expect(mergeAspect('16:9')).toBeCloseTo(16 / 9, 5);
  });
});

describe('Juntar vídeos: ordem e cortes', () => {
  const list = [clip('lado', 10), clip('costas', 8), clip('frente', 6)];
  it('setas e arrastar mudam a ordem sem perder clipes', () => {
    expect(moveClip(list, 0, 1).map((c) => c.id)).toEqual(['costas', 'lado', 'frente']);
    expect(moveClip(list, 2, -1).map((c) => c.id)).toEqual(['lado', 'frente', 'costas']);
    expect(moveClip(list, 0, -1).map((c) => c.id)).toEqual(['lado', 'costas', 'frente']);
    expect(moveClip(list, 2, 1).map((c) => c.id)).toEqual(['lado', 'costas', 'frente']);
    expect(reorderClips(list, 2, 0).map((c) => c.id)).toEqual(['frente', 'lado', 'costas']);
  });
  it('o corte fica dentro do vídeo e com pelo menos 1 s', () => {
    let c = setClipStart(list[0], 3);
    c = setClipEnd(c, 7.5);
    expect(c.trim).toEqual({ start: 3, end: 7.5 });
    expect(clipLength(c)).toBe(4.5);
    expect(setClipStart(c, 99).trim).toEqual({ start: 6.5, end: 7.5 });
    expect(setClipEnd(c, 0).trim).toEqual({ start: 3, end: 4 });
    expect(setClipEnd(c, 99).trim.end).toBe(10);
    expect(setClipStart(c, -5).trim.start).toBe(0);
  });
  it('a linha do tempo segue a ordem da lista, colando um clipe no outro', () => {
    const cut = [setClipEnd(setClipStart(list[1], 2), 5), setClipEnd(list[0], 4), { ...list[2], label: 'FRENTE' }];
    const segs = mergeSegments(cut);
    expect(segs.map((s) => [s.id, s.start, s.end, s.offset])).toEqual([['costas', 2, 5, 0], ['lado', 0, 4, 3], ['frente', 0, 6, 7]]);
    expect(segs[2].label).toBe('FRENTE');
    expect(mergeSegments(cut, false)[2].label).toBe('');
    expect(mergeTotal(cut)).toBe(13);
    expect(mergeProgress(segs, 1, 2)).toBeCloseTo(5 / 13, 6);
    expect(mergeProgress(segs, 2, 99)).toBe(1);
  });
  it('rótulo curto e em maiúsculas; nome do arquivo sem acento', () => {
    expect(cleanMergeLabel('  lado direito e mais')).toBe('LADO DIREITO');
    expect(mergeFileName('Remada Pronada Máquina', 'mp4')).toBe('remada-pronada-maquina-angulos.mp4');
  });
});

describe('Juntar vídeos: limites', () => {
  it('precisa de 2 a 4 vídeos', () => {
    expect(checkMerge([clip('a', 5)]).problem).toBe('poucos');
    expect(checkMerge([clip('a', 5), clip('b', 5)]).ok).toBe(true);
    expect(checkMerge(['a', 'b', 'c', 'd', 'e'].map((id) => clip(id, 5))).problem).toBe('muitos');
  });
  it('o total nunca passa de 90 s', () => {
    expect(MERGE_MAX_S).toBe(90);
    expect(checkMerge([clip('a', 45), clip('b', 45)]).ok).toBe(true);
    const over = checkMerge([clip('a', 60), clip('b', 40.5)]);
    expect(over.ok).toBe(false);
    expect(over.problem).toBe('longo');
    expect(over.message).toContain('Corte 11 s');
    expect(checkMerge([clip('a', 60), setClipEnd(clip('b', 40.5), 30)]).ok).toBe(true);
  });
  it('vídeo com menos de 1 s não entra', () => {
    expect(checkMerge([clip('a', 5), clip('b', 0.4)]).problem).toBe('curto');
  });
});
