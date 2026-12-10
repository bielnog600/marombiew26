// "Vídeo como imagem": habilita o MP4 do vídeo no Cloudflare Stream e, pronto, grava a URL
// em exercises.imagem_loop_url. Lógica pura (rede e banco entram por `deps`) para ser testada.
export const VIDEO_ID = /^[a-f0-9]{32}$/i;
const DIRECT_URL = /^https:\/\/[a-z0-9.-]+\.(cloudflarestream\.com|videodelivery\.net)\/[a-f0-9]{32}\/dl\/default\.mp4\?[^\s]+$/i;
const MP4_URL = /^https:\/\/[a-z0-9.-]+\.(cloudflarestream\.com|videodelivery\.net)\/[a-f0-9]{32}\/downloads\/default\.mp4$/i;

export interface CfReply { ok: boolean; status: number; body: any }
export interface Mp4Deps {
  /** Chamada à API do Stream; `path` começa no id do vídeo. */
  cf: (method: "GET" | "POST", path: string) => Promise<CfReply>;
  saveLoopUrl: (exerciseId: string, url: string) => Promise<void>;
  /** Tamanho do MP4 em bytes (null se o servidor não informar). */
  headBytes: (url: string) => Promise<number | null>;
  /** Endereço final do arquivo (depois do redirecionamento), que o editor consegue ler no canvas. */
  resolveDirect?: (url: string) => Promise<string | null>;
  sleep: (ms: number) => Promise<void>;
  now: () => number;
}
export interface Mp4Body {
  status: "processing" | "preparing" | "ready" | "error";
  percent: number;
  url?: string;
  bytes?: number | null;
  duration?: number | null;
  /** Só para o editor abrir o vídeo; nunca é gravado. */
  directUrl?: string | null;
  saved?: boolean;
  error?: string;
}
export interface Mp4Outcome { http: number; body: Mp4Body }

const fail = (http: number, error: string): Mp4Outcome => ({ http, body: { status: "error", percent: 0, error } });
const pct = (v: unknown) => Math.min(100, Math.max(0, Math.round(Number(v) || 0)));

/**
 * Um passo curto (até `waitMs`): a tela chama de novo enquanto vier "processing"/"preparing".
 * "processing" = o Stream ainda está convertendo o vídeo; "preparing" = o MP4 está sendo gerado.
 */
export async function prepareMp4(
  input: { videoId: string; exerciseId?: string | null },
  deps: Mp4Deps,
  waitMs = 20_000,
  stepMs = 2_500,
): Promise<Mp4Outcome> {
  const { videoId, exerciseId } = input;
  if (!VIDEO_ID.test(videoId)) return fail(400, "Vídeo inválido.");
  const deadline = deps.now() + waitMs;
  let duration: number | null = null;

  // 1) O vídeo precisa ter terminado de processar no Stream.
  for (;;) {
    const details = await deps.cf("GET", videoId);
    if (details.status === 404) return fail(404, "Este vídeo não existe mais no Cloudflare. Envie o vídeo de novo.");
    if (!details.ok) return fail(502, "O Cloudflare não respondeu. Tente de novo.");
    const video = details.body?.result ?? {};
    if (video.status?.state === "error") return fail(422, "O Cloudflare não conseguiu processar este vídeo. Envie o vídeo de novo.");
    const d = Number(video.duration);
    duration = d > 0 ? d : null;
    if (video.readyToStream) break;
    if (deps.now() + stepMs > deadline) return { http: 200, body: { status: "processing", percent: pct(video.status?.pctComplete), duration } };
    await deps.sleep(stepMs);
  }

  // 2) Habilita o MP4 (pedir de novo não refaz o que já existe) e espera ficar pronto.
  let reply = await deps.cf("POST", `${videoId}/downloads`);
  for (;;) {
    if (!reply.ok) return fail(502, "O Cloudflare não liberou o MP4 deste vídeo. Tente de novo.");
    const file = reply.body?.result?.default ?? {};
    if (file.status === "error") return fail(422, "O Cloudflare não conseguiu gerar o MP4 deste vídeo.");
    if (file.status === "ready") {
      const url = String(file.url ?? "");
      if (!MP4_URL.test(url) || !url.toLowerCase().includes(videoId.toLowerCase())) return fail(502, "O Cloudflare devolveu um endereço inesperado.");
      const bytes = await deps.headBytes(url).catch(() => null);
      const direct = deps.resolveDirect ? await deps.resolveDirect(url).catch(() => null) : null;
      const directUrl = direct && DIRECT_URL.test(direct) && direct.toLowerCase().includes(videoId.toLowerCase()) ? direct : null;
      if (exerciseId) await deps.saveLoopUrl(exerciseId, url);
      return { http: 200, body: { status: "ready", percent: 100, url, bytes, duration, directUrl, saved: !!exerciseId } };
    }
    if (deps.now() + stepMs > deadline) return { http: 200, body: { status: "preparing", percent: pct(file.percentComplete), duration } };
    await deps.sleep(stepMs);
    reply = await deps.cf("GET", `${videoId}/downloads`);
  }
}
