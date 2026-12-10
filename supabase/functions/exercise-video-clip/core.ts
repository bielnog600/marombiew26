// Corte do vídeo do exercício no servidor: cria um clipe no Cloudflare Stream (API de clip) e
// acompanha até ficar pronto. O vídeo original não é apagado. Lógica pura (rede entra por `deps`).
export const VIDEO_ID = /^[a-f0-9]{32}$/i;
export const MIN_CLIP_S = 1;

export interface CfReply { ok: boolean; status: number; body: any }
export interface ClipDeps {
  /** Chamada à API do Stream; `path` é relativo a `/stream/` ("clip" ou o id do vídeo). */
  cf: (method: "GET" | "POST", path: string, body?: unknown) => Promise<CfReply>;
  sleep: (ms: number) => Promise<void>;
  now: () => number;
}
export interface ClipBody {
  status: "processing" | "clipping" | "ready" | "error";
  percent: number;
  clipId?: string | null;
  /** Início e fim que o Cloudflare aceitou (só na chamada que cria o clipe). */
  start?: number | null;
  end?: number | null;
  duration?: number | null;
  embed?: string;
  error?: string;
}
export interface ClipOutcome { http: number; body: ClipBody }
export interface ClipInput { videoId: string; start: number; end: number; clipId?: string | null }

const fail = (http: number, error: string): ClipOutcome => ({ http, body: { status: "error", percent: 0, error } });
const pct = (v: unknown) => Math.min(100, Math.max(0, Math.round(Number(v) || 0)));
const tenth = (v: number) => Math.round(v * 10) / 10;

/** O mesmo embed que o envio do cadastro grava em `exercises.video_embed`. */
export const clipEmbed = (uid: string) =>
  `<iframe src="https://iframe.videodelivery.net/${uid}?muted=true&preload=true&loop=true&autoplay=true" loading="lazy" style="border:none;position:absolute;top:0;left:0;height:100%;width:100%;" allow="accelerometer; gyroscope; autoplay; encrypted-media; picture-in-picture;" allowfullscreen="true"></iframe>`;

/** Segundos inteiros que contêm o trecho pedido (o Cloudflare pode recusar décimos). */
export function wholeSeconds(start: number, end: number, duration: number | null): { start: number; end: number } {
  const s = Math.max(0, Math.floor(start));
  let e = Math.max(s + MIN_CLIP_S, Math.ceil(end));
  if (duration && duration > 0) e = Math.max(s + MIN_CLIP_S, Math.min(e, Math.ceil(duration)));
  return { start: s, end: e };
}

/**
 * Um passo curto (até `waitMs`): a tela chama de novo enquanto vier "processing"/"clipping", sempre
 * devolvendo o `clipId` que recebeu, para o clipe ser criado uma vez só.
 */
export async function clipVideo(input: ClipInput, deps: ClipDeps, waitMs = 20_000, stepMs = 2_500): Promise<ClipOutcome> {
  const { videoId } = input;
  if (!VIDEO_ID.test(videoId)) return fail(400, "Vídeo inválido.");
  if (input.clipId != null && !VIDEO_ID.test(input.clipId)) return fail(400, "Clipe inválido.");
  const start = Number(input.start);
  const end = Number(input.end);
  if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end - start < MIN_CLIP_S - 0.05) {
    return fail(400, `O trecho precisa ter pelo menos ${MIN_CLIP_S} s.`);
  }
  const deadline = deps.now() + waitMs;
  let clipId = input.clipId ?? null;
  let used: { start: number; end: number } | null = null;

  if (!clipId) {
    // 1) O vídeo de origem precisa ter terminado de processar no Stream.
    let duration: number | null = null;
    for (;;) {
      const details = await deps.cf("GET", videoId);
      if (details.status === 404) return fail(404, "Este vídeo não existe mais no Cloudflare. Envie o vídeo de novo.");
      if (!details.ok) return fail(502, "O Cloudflare não respondeu. Tente de novo.");
      const video = details.body?.result ?? {};
      if (video.status?.state === "error") return fail(422, "O Cloudflare não conseguiu processar este vídeo. Envie o vídeo de novo.");
      const d = Number(video.duration);
      duration = d > 0 ? d : null;
      if (video.readyToStream) break;
      if (deps.now() + stepMs > deadline) return { http: 200, body: { status: "processing", percent: pct(video.status?.pctComplete), clipId: null } };
      await deps.sleep(stepMs);
    }
    if (duration && start > duration - MIN_CLIP_S + 0.05) return fail(400, "O início do corte fica depois do fim do vídeo.");

    // 2) Cria o clipe: primeiro com décimos; se o Cloudflare recusar, com segundos inteiros.
    used = { start: tenth(start), end: tenth(duration ? Math.min(end, duration) : end) };
    const post = (t: { start: number; end: number }) =>
      deps.cf("POST", "clip", { clippedFromVideoUID: videoId, startTimeSeconds: t.start, endTimeSeconds: t.end });
    let created = await post(used);
    if (!created.ok && created.status >= 400 && created.status < 500 && !(Number.isInteger(used.start) && Number.isInteger(used.end))) {
      used = wholeSeconds(start, end, duration);
      created = await post(used);
    }
    if (!created.ok) return fail(502, "O Cloudflare não conseguiu cortar este vídeo. Tente de novo.");
    const uid = String(created.body?.result?.uid ?? "");
    if (!VIDEO_ID.test(uid) || uid.toLowerCase() === videoId.toLowerCase()) return fail(502, "O Cloudflare devolveu um clipe inesperado.");
    clipId = uid;
  }

  // 3) Espera o clipe ficar pronto para tocar.
  for (;;) {
    const details = await deps.cf("GET", clipId);
    if (details.status === 404) return fail(404, "O clipe não existe mais no Cloudflare. Corte de novo.");
    if (!details.ok) return fail(502, "O Cloudflare não respondeu. Tente de novo.");
    const clip = details.body?.result ?? {};
    const from = clip.clippedFromVideoUID ?? clip.clippedFrom;
    if (from && String(from).toLowerCase() !== videoId.toLowerCase()) return fail(400, "Este clipe não é deste vídeo.");
    if (clip.status?.state === "error") return fail(422, "O Cloudflare não conseguiu cortar este vídeo.");
    const d = Number(clip.duration);
    const body = { clipId, start: used?.start ?? null, end: used?.end ?? null, duration: d > 0 ? d : null };
    if (clip.readyToStream) return { http: 200, body: { status: "ready", percent: 100, ...body, embed: clipEmbed(clipId) } };
    if (deps.now() + stepMs > deadline) return { http: 200, body: { status: "clipping", percent: pct(clip.status?.pctComplete), ...body } };
    await deps.sleep(stepMs);
  }
}
