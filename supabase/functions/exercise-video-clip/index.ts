// Corte do vídeo do exercício (FINALIZAR do editor de mídia): só admin. Cria um clipe do vídeo que já
// está no Cloudflare Stream; nada é regravado no aparelho e o vídeo original não é apagado.
// Não grava no banco: a tela grava o novo `video_embed` como faz com o envio.
import { z } from "npm:zod@3";
import { corsHeaders } from "../_shared/cors.ts";
import { requireAdminCaller } from "../_shared/requireAdminCaller.ts";
import { VIDEO_ID, clipVideo, type CfReply } from "./core.ts";

const BodySchema = z.object({
  videoId: z.string().regex(VIDEO_ID),
  start: z.number().finite().min(0).max(36_000),
  end: z.number().finite().min(0).max(36_000),
  clipId: z.string().regex(VIDEO_ID).nullish(),
});

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  const denied = await requireAdminCaller(req, corsHeaders);
  if (denied) return denied;

  let raw: unknown;
  try { raw = await req.json(); } catch { return json(400, { error: "Pedido inválido." }); }
  const parsed = BodySchema.safeParse(raw);
  if (!parsed.success) return json(400, { error: "Pedido inválido.", fields: parsed.error.flatten().fieldErrors });

  const accountId = Deno.env.get("CLOUDFLARE_ACCOUNT_ID");
  const cfToken = Deno.env.get("CLOUDFLARE_STREAM_TOKEN");
  if (!accountId || !cfToken) return json(500, { error: "Cloudflare não configurado." });

  try {
    const outcome = await clipVideo(parsed.data, {
      cf: async (method, path, body): Promise<CfReply> => {
        const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${accountId}/stream/${path}`, {
          method,
          headers: { Authorization: `Bearer ${cfToken}`, "Content-Type": "application/json" },
          body: body === undefined ? undefined : JSON.stringify(body),
        });
        const reply = await res.json().catch(() => null);
        if (!res.ok) console.error("exercise-video-clip cloudflare", method, path === "clip" ? path : "video", res.status, JSON.stringify(reply?.errors ?? null));
        return { ok: res.ok && reply?.success !== false, status: res.status, body: reply };
      },
      sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
      now: () => Date.now(),
    });
    return json(outcome.http, outcome.body);
  } catch (e) {
    console.error("exercise-video-clip", (e as Error)?.message);
    return json(500, { error: (e as Error)?.message || "Não deu certo. Tente de novo." });
  }
});
