import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import {
  LOOP_STALL_MESSAGE, LOOP_STALL_MS, OFFLINE_LOOP_MAX_BYTES, loopFitsOffline, streamIdFromMp4Url, streamMp4Url,
  streamThumbUrl, watchPlayback,
} from '@/lib/exerciseMedia/core';
import { prepareMp4, type CfReply, type Mp4Deps } from '../../supabase/functions/exercise-video-mp4/core';

vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));
import { MP4_SLOW_MESSAGE, prepareStreamMp4, type Mp4Status } from '@/lib/exerciseMedia/videoAsImage';
import { prefetchLoop } from '@/lib/studentOfflinePrefetch';

const ID = '0c9d0d80da0d793ba764cd48ae9f3cbd';
const MP4 = `https://customer-vqfal80lir76xyf0.cloudflarestream.com/${ID}/downloads/default.mp4`;
const BUCKET = 'https://x.supabase.co/storage/v1/object/public/exercise-images/loops/a.mp4';
const EXERCISE = '11111111-1111-4111-8111-111111111111';

function deps(replies: Record<string, CfReply[]>) {
  let clock = 0;
  const calls: string[] = [];
  const saved: [string, string][] = [];
  const d: Mp4Deps = {
    cf: async (method, path) => {
      const key = `${method} ${path}`;
      calls.push(key);
      const list = replies[key] ?? [];
      return list.length > 1 ? list.shift()! : list[0] ?? { ok: false, status: 500, body: null };
    },
    saveLoopUrl: async (id, url) => { saved.push([id, url]); },
    headBytes: async () => 9_400_000,
    sleep: async (ms) => { clock += ms; },
    now: () => clock,
  };
  return { d, calls, saved };
}
const ok = (result: unknown): CfReply => ({ ok: true, status: 200, body: { success: true, result } });
const ready = ok({ readyToStream: true, duration: 27.3, status: { state: 'ready' } });

describe('"Vídeo como imagem": função exercise-video-mp4', () => {
  const src = readFileSync(join(__dirname, '../../supabase/functions/exercise-video-mp4/index.ts'), 'utf8');
  it('confere o admin antes de ler o corpo, de falar com o Cloudflare e de gravar', () => {
    const at = src.indexOf('requireAdminCaller(req');
    expect(at).toBeGreaterThan(0);
    expect(src.slice(at, at + 120)).toMatch(/if \(denied\) return denied;/);
    for (const later of ['req.json()', 'CLOUDFLARE_STREAM_TOKEN', 'SUPABASE_SERVICE_ROLE_KEY', 'prepareMp4(']) {
      expect(at).toBeLessThan(src.indexOf(later));
    }
    expect(src).toMatch(/update\(\{ imagem_loop_url: url \}\)/);
    expect(src).not.toMatch(/video_embed/);
  });
  it('MP4 pronto: grava imagem_loop_url com a URL MP4 e devolve tamanho e duração', async () => {
    const { d, calls, saved } = deps({
      [`GET ${ID}`]: [ready],
      [`POST ${ID}/downloads`]: [ok({ default: { status: 'inprogress', url: MP4, percentComplete: 40 } })],
      [`GET ${ID}/downloads`]: [ok({ default: { status: 'ready', url: MP4, percentComplete: 100 } })],
    });
    const out = await prepareMp4({ videoId: ID, exerciseId: EXERCISE }, d);
    expect(out).toEqual({ http: 200, body: { status: 'ready', percent: 100, url: MP4, bytes: 9_400_000, duration: 27.3, directUrl: null, saved: true } });
    expect(saved).toEqual([[EXERCISE, MP4]]);
    expect(calls).toEqual([`GET ${ID}`, `POST ${ID}/downloads`, `GET ${ID}/downloads`]);
  });
  it('ainda preparando: devolve o andamento e não grava nada', async () => {
    const { d, saved } = deps({
      [`GET ${ID}`]: [ready],
      [`POST ${ID}/downloads`]: [ok({ default: { status: 'inprogress', url: MP4, percentComplete: 10 } })],
      [`GET ${ID}/downloads`]: [ok({ default: { status: 'inprogress', url: MP4, percentComplete: 55 } })],
    });
    const out = await prepareMp4({ videoId: ID, exerciseId: EXERCISE }, d, 6000);
    expect(out.body).toMatchObject({ status: 'preparing', percent: 55 });
    expect(saved).toEqual([]);
  });
  it('vídeo recém-enviado ainda convertendo: não pede o MP4 antes da hora', async () => {
    const { d, calls } = deps({ [`GET ${ID}`]: [ok({ readyToStream: false, status: { state: 'inprogress', pctComplete: '30' } })] });
    const out = await prepareMp4({ videoId: ID }, d, 6000);
    expect(out.body).toMatchObject({ status: 'processing', percent: 30 });
    expect(calls.some((c) => c.startsWith('POST'))).toBe(false);
  });
  it('exercício novo (sem id) não grava; id inválido, vídeo apagado e endereço estranho viram erro', async () => {
    const good = deps({ [`GET ${ID}`]: [ready], [`POST ${ID}/downloads`]: [ok({ default: { status: 'ready', url: MP4 } })] });
    expect((await prepareMp4({ videoId: ID }, good.d)).body).toMatchObject({ status: 'ready', saved: false });
    expect(good.saved).toEqual([]);
    expect((await prepareMp4({ videoId: '../x' }, good.d)).http).toBe(400);
    const gone = deps({ [`GET ${ID}`]: [{ ok: false, status: 404, body: null }] });
    expect((await prepareMp4({ videoId: ID, exerciseId: EXERCISE }, gone.d)).http).toBe(404);
    const odd = deps({ [`GET ${ID}`]: [ready], [`POST ${ID}/downloads`]: [ok({ default: { status: 'ready', url: 'https://evil.example/x.mp4' } })] });
    const res = await prepareMp4({ videoId: ID, exerciseId: EXERCISE }, odd.d);
    expect(res.http).toBe(502);
    expect(odd.saved).toEqual([]);
  });
});

describe('"Vídeo como imagem": tela', () => {
  it('chama de novo até o MP4 ficar pronto e mostra o andamento', async () => {
    const steps: Mp4Status[] = [
      { status: 'processing', percent: 20 }, { status: 'preparing', percent: 60 }, { status: 'ready', percent: 100, url: MP4, bytes: 5, duration: 27 },
    ];
    const seen: string[] = [];
    const out = await prepareStreamMp4(ID, EXERCISE, (s) => seen.push(`${s.status} ${s.percent}`), async () => steps.shift()!);
    expect(out).toEqual({ url: MP4, bytes: 5, duration: 27, directUrl: null });
    expect(seen).toEqual(['processing 20', 'preparing 60']);
  });
  it('erro do servidor e demora demais viram mensagem, nunca espera sem fim', async () => {
    await expect(prepareStreamMp4(ID, null, undefined, async () => ({ status: 'error', percent: 0, error: 'Sem vídeo.' }))).rejects.toThrow('Sem vídeo.');
    let clock = 0;
    await expect(prepareStreamMp4(ID, null, undefined, async () => { clock += 30_000; return { status: 'preparing', percent: 1 }; }, () => clock, 60_000))
      .rejects.toThrow(MP4_SLOW_MESSAGE);
  });
  it('endereços do Stream', () => {
    expect(streamMp4Url(ID)).toBe(MP4);
    expect(streamIdFromMp4Url(MP4)).toBe(ID);
    expect(streamIdFromMp4Url('https://x.supabase.co/storage/v1/object/public/exercise-images/loops/a.mp4')).toBeNull();
    expect(streamThumbUrl(ID, 13.64)).toBe(`https://customer-vqfal80lir76xyf0.cloudflarestream.com/${ID}/thumbnails/thumbnail.jpg?time=13.6s&height=1200`);
  });
});

describe('gravação do trecho: nunca fica travada em 0%', () => {
  const run = (positions: (tick: number) => number, stepMs = 100) => {
    let clock = 0;
    let tick = 0;
    const fractions: number[] = [];
    const queue: (() => void)[] = [];
    const promise = watchPlayback({
      position: () => positions(tick), start: 2, end: 4,
      now: () => clock, schedule: (cb) => queue.push(cb), onFrame: (f) => fractions.push(f),
    });
    const settled = promise.then(() => 'ok', (e: Error) => e.message);
    for (let i = 0; i < 400 && queue.length; i++) { clock += stepMs; tick += 1; queue.shift()!(); }
    return { settled, fractions, clock: () => clock };
  };
  it('vídeo que não toca: erro em 5 s mandando usar "Vídeo como imagem"', async () => {
    const r = run(() => 2);
    expect(await r.settled).toBe(LOOP_STALL_MESSAGE);
    expect(LOOP_STALL_MESSAGE).toContain("No iPhone use 'Vídeo como imagem'");
    expect(r.clock()).toBeLessThanOrEqual(LOOP_STALL_MS + 100);
    expect(Math.max(...r.fractions)).toBe(0);
  });
  it('vídeo que toca: o progresso anda até 100% e termina', async () => {
    const r = run((tick) => 2 + tick * 0.1);
    expect(await r.settled).toBe('ok');
    expect(r.fractions[0]).toBeLessThan(0.1);
    expect(r.fractions.at(-1)).toBe(1);
    expect(r.fractions.every((f, i) => i === 0 || f >= r.fractions[i - 1])).toBe(true);
  });
  it('vídeo que trava no meio também vira erro', async () => {
    const r = run((tick) => Math.min(3, 2 + tick * 0.1));
    expect(await r.settled).toBe(LOOP_STALL_MESSAGE);
  });
});

describe('pré-download offline do loop', () => {
  const fetcher = (bytes: number | null) => {
    const calls: string[] = [];
    const fn = (async (_url: string, init?: RequestInit) => {
      calls.push(init?.method ?? 'GET');
      return { ok: true, headers: new Headers(bytes == null ? {} : { 'content-length': String(bytes) }) } as Response;
    }) as unknown as typeof fetch;
    return { fn, calls };
  };
  it('MP4 maior que 8 MB não é baixado; menor entra no cache', async () => {
    expect(OFFLINE_LOOP_MAX_BYTES).toBe(8 * 1024 * 1024);
    expect(loopFitsOffline(8 * 1024 * 1024)).toBe(true);
    expect(loopFitsOffline(8 * 1024 * 1024 + 1)).toBe(false);
    const big = fetcher(12_000_000);
    expect(await prefetchLoop(BUCKET, big.fn)).toBe(false);
    expect(big.calls).toEqual(['HEAD']);
    const small = fetcher(350_000);
    expect(await prefetchLoop(BUCKET, small.fn)).toBe(true);
    expect(small.calls).toEqual(['HEAD', 'GET']);
    const unknown = fetcher(null);
    expect(await prefetchLoop(BUCKET, unknown.fn)).toBe(false);
    expect(unknown.calls).toEqual(['HEAD']);
    // MP4 do Cloudflare ("Vídeo como imagem") nunca entra no pré-download.
    const stream = fetcher(350_000);
    expect(await prefetchLoop(MP4, stream.fn)).toBe(false);
    expect(stream.calls).toEqual([]);
  });
});
