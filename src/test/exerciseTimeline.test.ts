import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import {
  coverInCut, coverInsideClip, cutSummary, fullCut, isCut, scrubGate, setCutEnd, setCutStart, stripTimes, timeFromPointer,
} from '@/lib/exerciseMedia/timeline';
import { clipVideo, wholeSeconds, type CfReply, type ClipDeps } from '../../supabase/functions/exercise-video-clip/core';

vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));
import { clipStreamVideo, type ClipKnown, type ClipStatus } from '@/lib/exerciseMedia/videoAsImage';

const ID = '0c9d0d80da0d793ba764cd48ae9f3cbd';
const CLIP = 'ab12cd34ef56ab12cd34ef56ab12cd34';

describe('linha do tempo: posição do dedo → tempo do vídeo', () => {
  it('proporcional à largura da faixa, descontando onde a faixa começa na tela', () => {
    expect(timeFromPointer(16, 16, 358, 27)).toBe(0);
    expect(timeFromPointer(16 + 179, 16, 358, 27)).toBeCloseTo(13.5, 5);
    expect(timeFromPointer(16 + 358, 16, 358, 27)).toBe(27);
  });
  it('dedo fora da faixa (o ponteiro é capturado) fica preso nas pontas', () => {
    expect(timeFromPointer(-40, 16, 358, 27)).toBe(0);
    expect(timeFromPointer(900, 16, 358, 27)).toBe(27);
  });
  it('faixa ainda sem tamanho ou vídeo sem duração não quebra', () => {
    expect(timeFromPointer(100, 0, 0, 27)).toBe(0);
    expect(timeFromPointer(100, 0, 300, 0)).toBe(0);
  });
  it('no arrasto passa 1 seek a cada 80 ms; o seek final sempre passa', () => {
    const gate = scrubGate();
    expect(gate(1000)).toBe(true);
    expect(gate(1040)).toBe(false);
    expect(gate(1079)).toBe(false);
    expect(gate(1080)).toBe(true);
    expect(gate(1090, true)).toBe(true);
  });
  it('miniaturas: centro de cada célula', () => {
    expect(stripTimes(12, 4)).toEqual([1.5, 4.5, 7.5, 10.5]);
  });
});

describe('corte do vídeo: mínimo 1 s, sem máximo, capa dentro do trecho', () => {
  it('padrão = vídeo inteiro (não é corte)', () => {
    expect(fullCut(27)).toEqual({ start: 0, end: 27 });
    expect(isCut(fullCut(27), 27)).toBe(false);
    expect(isCut({ start: 2.1, end: 27 }, 27)).toBe(true);
    expect(isCut({ start: 0, end: 18.4 }, 27)).toBe(true);
  });
  it('o início nunca passa de fim − 1 s e o fim nunca fica antes de início + 1 s', () => {
    expect(setCutStart({ start: 0, end: 10 }, 9.7, 27)).toEqual({ start: 9, end: 10 });
    expect(setCutStart({ start: 0, end: 10 }, -3, 27)).toEqual({ start: 0, end: 10 });
    expect(setCutEnd({ start: 5, end: 27 }, 5.2, 27)).toEqual({ start: 5, end: 6 });
    expect(setCutEnd({ start: 5, end: 10 }, 99, 27)).toEqual({ start: 5, end: 27 });
  });
  it('não há limite máximo: 2 minutos inteiros valem', () => {
    expect(setCutEnd({ start: 0, end: 30 }, 120, 120)).toEqual({ start: 0, end: 120 });
  });
  it('vídeo de 1 s ou menos fica inteiro', () => {
    expect(setCutStart({ start: 0, end: 0.8 }, 0.5, 0.8)).toEqual({ start: 0, end: 0.8 });
  });
  it('a capa fica sempre dentro do trecho; sem escolha é o meio do trecho', () => {
    const cut = { start: 2, end: 18 };
    expect(coverInCut(null, cut)).toBe(10);
    expect(coverInCut(0.5, cut)).toBe(2);
    expect(coverInCut(25, cut)).toBe(18);
    expect(coverInCut(7.3, cut)).toBe(7.3);
  });
  it('depois do corte a capa é relativa ao clipe (capa − início)', () => {
    expect(coverInsideClip(7.3, 2)).toBeCloseTo(5.3, 5);
    expect(coverInsideClip(1, 2)).toBe(0);
    expect(coverInsideClip(18, 2, 16)).toBeCloseTo(15.95, 5);
  });
  it('texto do corte', () => {
    expect(cutSummary({ start: 2.1, end: 18.4 })).toBe('Início 00:02,1 · Fim 00:18,4 · Duração 16,3 s');
  });
});

function deps(handler: (method: string, path: string, body?: any) => CfReply) {
  let clock = 0;
  const calls: { method: string; path: string; body?: any }[] = [];
  const d: ClipDeps = {
    cf: async (method, path, body) => { calls.push({ method, path, body }); return handler(method, path, body); },
    sleep: async (ms) => { clock += ms; },
    now: () => clock,
  };
  return { d, calls };
}
const ok = (result: unknown): CfReply => ({ ok: true, status: 200, body: { success: true, result } });

describe('função exercise-video-clip', () => {
  const src = readFileSync(join(__dirname, '../../supabase/functions/exercise-video-clip/index.ts'), 'utf8');
  it('confere o admin antes de ler o corpo e de falar com o Cloudflare', () => {
    const guard = src.indexOf('requireAdminCaller(req');
    expect(guard).toBeGreaterThan(-1);
    expect(src.slice(guard, guard + 120)).toContain('if (denied) return denied');
    expect(guard).toBeLessThan(src.indexOf('req.json()'));
    expect(guard).toBeLessThan(src.indexOf('CLOUDFLARE_STREAM_TOKEN'));
    expect(guard).toBeLessThan(src.indexOf('clipVideo('));
  });

  it('cria o clipe com o vídeo de origem, início e fim, e devolve o novo embed quando fica pronto', async () => {
    const { d, calls } = deps((method, path) => {
      if (method === 'POST') return ok({ uid: CLIP });
      if (path === ID) return ok({ readyToStream: true, duration: 27.3 });
      return ok({ readyToStream: true, duration: 16.3, clippedFromVideoUID: ID });
    });
    const out = await clipVideo({ videoId: ID, start: 2.1, end: 18.4 }, d);
    expect(calls.map((c) => `${c.method} ${c.path}`)).toEqual([`GET ${ID}`, 'POST clip', `GET ${CLIP}`]);
    expect(calls[1].body).toEqual({ clippedFromVideoUID: ID, startTimeSeconds: 2.1, endTimeSeconds: 18.4 });
    expect(out.body.status).toBe('ready');
    expect(out.body.clipId).toBe(CLIP);
    expect(out.body.embed).toContain(`https://iframe.videodelivery.net/${CLIP}?`);
    expect(out.body).toMatchObject({ start: 2.1, end: 18.4, duration: 16.3 });
  });

  it('Cloudflare recusa décimos: corta em segundos inteiros que contêm o trecho e avisa quais usou', async () => {
    const { d, calls } = deps((method, path, body) => {
      if (method === 'POST') return Number.isInteger(body.startTimeSeconds) ? ok({ uid: CLIP }) : { ok: false, status: 400, body: null };
      return ok(path === ID ? { readyToStream: true, duration: 27.3 } : { readyToStream: true, duration: 17 });
    });
    const out = await clipVideo({ videoId: ID, start: 2.1, end: 18.4 }, d);
    expect(calls.filter((c) => c.method === 'POST').map((c) => [c.body.startTimeSeconds, c.body.endTimeSeconds])).toEqual([[2.1, 18.4], [2, 19]]);
    expect(out.body).toMatchObject({ status: 'ready', start: 2, end: 19 });
    expect(wholeSeconds(26.4, 27.3, 27.3)).toEqual({ start: 26, end: 28 });
  });

  it('com o clipe já criado só acompanha: não corta de novo', async () => {
    let n = 0;
    const { d, calls } = deps(() => ok({ readyToStream: ++n > 2, status: { pctComplete: '40' }, clippedFromVideoUID: ID }));
    const waiting = await clipVideo({ videoId: ID, start: 2, end: 18, clipId: CLIP }, d, 3000, 2500);
    expect(waiting.body).toMatchObject({ status: 'clipping', clipId: CLIP, percent: 40 });
    const done = await clipVideo({ videoId: ID, start: 2, end: 18, clipId: CLIP }, d, 3000, 2500);
    expect(done.body.status).toBe('ready');
    expect(calls.every((c) => c.method === 'GET' && c.path === CLIP)).toBe(true);
  });

  it('vídeo de origem ainda convertendo: espera, sem criar o clipe', async () => {
    const { d, calls } = deps(() => ok({ readyToStream: false, status: { pctComplete: '35' } }));
    const out = await clipVideo({ videoId: ID, start: 0, end: 5 }, d, 3000, 2500);
    expect(out.body).toMatchObject({ status: 'processing', percent: 35, clipId: null });
    expect(calls.some((c) => c.method === 'POST')).toBe(false);
  });

  it('recusa trecho menor que 1 s, id inválido e clipe de outro vídeo', async () => {
    const { d, calls } = deps(() => ok({ readyToStream: true, clippedFromVideoUID: 'ffffffffffffffffffffffffffffffff' }));
    expect((await clipVideo({ videoId: ID, start: 3, end: 3.5 }, d)).http).toBe(400);
    expect((await clipVideo({ videoId: 'x', start: 0, end: 5 }, d)).http).toBe(400);
    expect(calls).toHaveLength(0);
    expect((await clipVideo({ videoId: ID, start: 0, end: 5, clipId: CLIP }, d)).http).toBe(400);
  });
});

describe('corte: a tela acompanha o mesmo clipe até ficar pronto', () => {
  it('manda de volta o clipId recebido e devolve o início/fim que o servidor usou', async () => {
    const sent: (string | null)[] = [];
    const replies: ClipStatus[] = [
      { status: 'processing', percent: 50, clipId: null },
      { status: 'clipping', percent: 10, clipId: CLIP, start: 2, end: 19 },
      { status: 'ready', percent: 100, clipId: CLIP, embed: '<iframe></iframe>', duration: 17 },
    ];
    const known: ClipKnown = {};
    const seen: string[] = [];
    const out = await clipStreamVideo(ID, 2.1, 18.4, known, (s) => seen.push(s.status), async (body) => { sent.push(body.clipId); return replies.shift()!; }, () => 0);
    expect(sent).toEqual([null, null, CLIP]);
    expect(seen).toEqual(['processing', 'clipping']);
    expect(out).toEqual({ clipId: CLIP, embed: '<iframe></iframe>', start: 2, end: 19, duration: 17 });
    expect(known.clipId).toBe(CLIP);
  });
  it('erro do servidor vira erro na tela (com "Tentar de novo")', async () => {
    await expect(clipStreamVideo(ID, 0, 5, {}, undefined, async () => ({ status: 'error', percent: 0, error: 'O Cloudflare não respondeu. Tente de novo.' }), () => 0))
      .rejects.toThrow('O Cloudflare não respondeu. Tente de novo.');
  });
});
