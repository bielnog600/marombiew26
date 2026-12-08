import { describe, expect, it, vi } from 'vitest';
import {
  COACH_TAGS, MAX_RECORD_S, VIDEO_BITRATE, WARN_RECORD_S, addCoachMark, buildRepMarks, estimateVideoBytes, exerciseKey, feedbackPatch,
  newVideoPatch, parseCoachMarks, parseRepMarks, pickRecorderMime, recordDefaultOn, setVideoPath, videoExpiresAt,
} from '@/lib/setVideo/core';
import { StillnessDetector } from '@/lib/setVideo/motion';
import { createSetVideoQueue, memoryVideoStore, type SetVideoRow, type VideoTransport } from '@/lib/setVideo/uploadQueue';
import type { RepRecord } from '@/lib/repCounter/counter';

const row = (id: string, over: Partial<SetVideoRow> = {}): SetVideoRow => ({
  id, student_id: 'aluno-1', session_id: 'sessao-1', exercise_name: 'Agachamento livre', exercise_key: 'agachamento livre',
  set_number: 2, set_type: 'work', load_kg: 60, reps: 8, video_path: `aluno-1/sessao-1/${id}.mp4`, duration_s: 42, mime: 'video/mp4', size_bytes: 3, rep_marks: {}, ...over,
});
const blob = () => new Blob(['abc'], { type: 'video/mp4' });
const transportOf = (over: Partial<VideoTransport> = {}) => {
  const calls: string[] = [];
  const rows: SetVideoRow[] = [];
  const t: VideoTransport = {
    upload: async (path) => { calls.push(`upload:${path}`); },
    insertRow: async (r) => { calls.push(`row:${r.id}`); rows.push(r); },
    patchRow: async (id, p) => { calls.push(`patch:${id}:${JSON.stringify(p)}`); },
    ...over,
  };
  return { t, calls, rows };
};

describe('Vídeo da série — fila de envio', () => {
  it('sem internet o vídeo fica guardado e sobe quando a internet volta (arquivo antes da linha)', async () => {
    const store = memoryVideoStore();
    const { t, calls } = transportOf();
    let online = false;
    const q = createSetVideoQueue({ store, transport: t, isOnline: () => online });
    expect(await q.enqueue({ id: 'v1', blob: blob(), row: row('v1') })).toBe(true);
    expect(calls).toEqual([]);
    expect(q.state().pending).toBe(1);
    expect(await store.all()).toHaveLength(1);

    online = true;
    expect(await q.flush()).toEqual({ sent: 1, remaining: 0 });
    expect(calls).toEqual(['upload:aluno-1/sessao-1/v1.mp4', 'row:v1']);
    expect(await store.all()).toHaveLength(0);
    expect(q.state()).toMatchObject({ pending: 0, sending: false });
    expect(q.state().lastSentAt).not.toBeNull();
  });

  it('envio que falha nunca lança erro nem perde o vídeo: fica na fila para a próxima tentativa', async () => {
    const store = memoryVideoStore();
    let fail = true;
    const { t, calls } = transportOf({ upload: async () => { if (fail) throw new Error('rede caiu'); } });
    const q = createSetVideoQueue({ store, transport: t, isOnline: () => true });
    // Guardar devolve na hora, mesmo com o envio falhando por trás.
    await expect(q.enqueue({ id: 'v2', blob: blob(), row: row('v2') })).resolves.toBe(true);
    await expect(q.flush()).resolves.toMatchObject({ sent: 0, remaining: 1 });
    expect((await store.get('v2'))!.attempts).toBeGreaterThan(0);
    fail = false;
    await expect(q.flush()).resolves.toEqual({ sent: 1, remaining: 0 });
    expect(calls).toEqual(['row:v2']);
  });

  it('arquivo já enviado não sobe de novo quando só a linha falhou', async () => {
    const store = memoryVideoStore();
    let failRow = true;
    const uploads = vi.fn(async () => {});
    const { t } = transportOf({ upload: uploads, insertRow: async () => { if (failRow) throw new Error('sem permissão ainda'); } });
    const q = createSetVideoQueue({ store, transport: t, isOnline: () => false });
    await q.enqueue({ id: 'v3', blob: blob(), row: row('v3') });
    const online = createSetVideoQueue({ store, transport: t, isOnline: () => true });
    await online.flush();
    failRow = false;
    await online.flush();
    expect(uploads).toHaveBeenCalledTimes(1);
    expect(await store.all()).toHaveLength(0);
  });

  it('reps e carga corrigidas depois de gravar acompanham o vídeo (na fila ou já enviado)', async () => {
    const store = memoryVideoStore();
    const { t, calls, rows } = transportOf();
    let online = false;
    const q = createSetVideoQueue({ store, transport: t, isOnline: () => online });
    await q.enqueue({ id: 'v4', blob: blob(), row: row('v4', { reps: null, load_kg: null }) });
    await q.patch('v4', { reps: 9, load_kg: 42.5 });
    online = true;
    await q.flush();
    expect(rows[0]).toMatchObject({ id: 'v4', reps: 9, load_kg: 42.5 });
    await q.patch('v4', { reps: 8, load_kg: 40 });
    expect(calls.at(-1)).toBe('patch:v4:{"reps":8,"load_kg":40}');
  });

  it('acerto de reps/carga que chega no meio do envio não se perde', async () => {
    const store = memoryVideoStore();
    let release!: () => void;
    const gate = new Promise<void>((r) => { release = r; });
    const { t, rows } = transportOf({ upload: async () => { await gate; } });
    const q = createSetVideoQueue({ store, transport: t, isOnline: () => true });
    await q.enqueue({ id: 'v6', blob: blob(), row: row('v6', { reps: null, load_kg: null }) });
    // O arquivo ainda está subindo quando o aluno confirma a série.
    await q.patch('v6', { reps: 10, load_kg: 2.5 });
    release();
    await q.flush();
    expect(rows[0]).toMatchObject({ id: 'v6', reps: 10, load_kg: 2.5 });
  });

  it('se o aparelho não consegue guardar, devolve false sem lançar', async () => {
    const store = { ...memoryVideoStore(), put: async () => { throw new Error('sem espaço'); } };
    const q = createSetVideoQueue({ store, transport: transportOf().t, isOnline: () => true });
    await expect(q.enqueue({ id: 'v5', blob: blob(), row: row('v5') })).resolves.toBe(false);
  });
});

describe('Vídeo da série — revisão do coach', () => {
  it('"Comentar neste ponto" grava {t, texto, tag} na ordem do vídeo e exige texto ou tag', () => {
    let marks = addCoachMark([], { t: 12.34, texto: ' Desce mais ', tag: 'Amplitude' });
    marks = addCoachMark(marks, { t: 4, texto: '', tag: 'Joelho' });
    marks = addCoachMark(marks, { t: 20, texto: 'boa', tag: null });
    expect(marks).toEqual([
      { t: 4, texto: '', tag: 'Joelho' },
      { t: 12.3, texto: 'Desce mais', tag: 'Amplitude' },
      { t: 20, texto: 'boa', tag: null },
    ]);
    expect(addCoachMark(marks, { t: 5, texto: '  ', tag: null })).toBe(marks);
    expect(parseCoachMarks(JSON.parse(JSON.stringify(marks)))).toEqual(marks);
  });

  it('"Enviar feedback" grava os comentários e muda o status para revisado', () => {
    const now = new Date('2026-12-08T22:00:00Z');
    const marks = [{ t: 4, texto: 'joelho para fora', tag: 'Joelho' }];
    const patch = feedbackPatch({ marks, comment: ' Boa série. ', tags: ['Boa execução'], reviewerId: 'coach-1' }, now);
    expect(patch).toEqual({
      status: 'revisado', coach_marks: marks, coach_comment: 'Boa série.', tags: ['Boa execução', 'Joelho'],
      reviewed_at: '2026-12-08T22:00:00.000Z', reviewed_by: 'coach-1',
    });
  });

  it('"Pedir novo vídeo" muda o status para novo_video_pedido e guarda o que o coach escreveu', () => {
    const patch = newVideoPatch({ marks: [], comment: 'Filma mais de lado', tags: [], reviewerId: 'coach-1' }, new Date('2026-12-08T22:00:00Z'));
    expect(patch).toMatchObject({ status: 'novo_video_pedido', coach_comment: 'Filma mais de lado', coach_marks: [], tags: [] });
  });

  it('tags rápidas são as nove pedidas', () => {
    expect([...COACH_TAGS]).toEqual(['Amplitude', 'Cadência', 'Coluna', 'Joelho', 'Cotovelo', 'Pegada', 'Carga baixa', 'Carga alta', 'Boa execução']);
  });

  it('o arquivo sai 60 dias depois da revisão', () => {
    expect(videoExpiresAt('2026-12-08T22:00:00Z')!.toISOString()).toBe('2027-02-06T22:00:00.000Z');
    expect(videoExpiresAt(null)).toBeNull();
  });
});

describe('Vídeo da série — gravação', () => {
  it('pedido de vídeo liga a chave só para aquele exercício (acentos e maiúsculas não importam)', () => {
    const asked = new Set([exerciseKey('Elevação Pélvica')]);
    expect(recordDefaultOn(asked, 'ELEVACAO PELVICA')).toBe(true);
    expect(recordDefaultOn(asked, 'Agachamento livre')).toBe(false);
    expect(recordDefaultOn(new Set(), 'Elevação pélvica')).toBe(false);
    expect(recordDefaultOn(asked, '')).toBe(false);
  });

  it('mp4 (H.264) quando o navegador suporta, senão webm; caminho na pasta do aluno', () => {
    expect(pickRecorderMime(() => true)).toBe('video/mp4;codecs=avc1.42E01E');
    expect(pickRecorderMime((m) => m === 'video/mp4')).toBe('video/mp4');
    expect(pickRecorderMime((m) => m.startsWith('video/webm'))).toBe('video/webm;codecs=vp9');
    expect(pickRecorderMime(() => false)).toBeNull();
    expect(setVideoPath('aluno-1', 'sessao-9', 'abc', 'video/mp4;codecs=avc1')).toBe('aluno-1/sessao-9/abc.mp4');
    expect(setVideoPath('aluno-1', null, 'abc', 'video/webm;codecs=vp9')).toBe('aluno-1/sem-sessao/abc.webm');
  });

  it('limite de 90 s com aviso aos 80 s; 60 s ocupam cerca de 13,5 MB', () => {
    expect(MAX_RECORD_S).toBe(90);
    expect(WARN_RECORD_S).toBe(80);
    expect(VIDEO_BITRATE).toBeGreaterThanOrEqual(1_500_000);
    expect(VIDEO_BITRATE).toBeLessThanOrEqual(2_000_000);
    expect(estimateVideoBytes(60)).toBe(13_500_000);
  });

  it('marcas das reps ficam no tempo do vídeo; rep fora da gravação não entra', () => {
    const rec = (n: number, at: number, over: Partial<RepRecord> = {}): RepRecord => ({ n, bottomAt: at - 400, countedAt: at, closingS: 1.2, openingS: 1.8, amplitudeDeg: 80, short: false, slow: false, ...over });
    const marks = buildRepMarks([rec(1, 9_000), rec(2, 13_500), rec(3, 18_000, { slow: true, openingS: 3 })], 10_000, { id: 'squat', concentric: 'opening' }, 60);
    expect(marks.reps.map((r) => [r.n, r.t])).toEqual([[2, 3.5], [3, 8]]);
    expect(marks.reps[0]).toMatchObject({ ida: 1.8, volta: 1.2, lenta: false, curta: false });
    expect(marks.reps[1]).toMatchObject({ lenta: true });
    expect(marks.exercicio_config).toBe('squat');
    expect(parseRepMarks(JSON.parse(JSON.stringify(marks))).reps).toHaveLength(2);
    expect(parseRepMarks(null).reps).toEqual([]);
  });

  it('gravação sem contagem para sozinha 4 s depois de o aluno parar, nunca antes de ele se mexer', () => {
    const d = new StillnessDetector();
    let t = 0;
    const run = (ms: number, diff: number) => { let last = d.push(t, diff); for (let i = 0; i < ms / 200; i++) { t += 200; last = d.push(t, diff); } return last; };
    // Parado antes de começar: espera.
    expect(run(8000, 0.001)).toBe('waiting');
    // Série (movimento) e depois parado.
    expect(run(6000, 0.05)).toBe('moving');
    expect(run(3800, 0.001)).toBe('still');
    expect(run(400, 0.001)).toBe('stop');
  });
});

describe('Vídeo da série — velocidade', () => {
  it('player do admin e do aluno ficam sempre em 1x, sem seletor de velocidade', async () => {
    const { readFileSync } = await import('node:fs');
    for (const file of ['src/components/setVideo/admin/SetVideoReviewDialog.tsx', 'src/components/setVideo/CoachFeedback.tsx']) {
      const src = readFileSync(file, 'utf8');
      expect(src).toContain('controlsList="noplaybackrate"');
      expect(src).toContain('onRateChange');
      expect(src).not.toMatch(/0[.,]5x|playbackRate\s*=\s*[^1=\s]/);
    }
  });
});
