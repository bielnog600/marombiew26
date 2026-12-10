// "Vídeo como imagem" do cadastro de exercícios: só admin. Habilita o MP4 do vídeo que já está
// no Cloudflare Stream e grava a URL em exercises.imagem_loop_url (o vídeo completo não muda).
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import { z } from "npm:zod@3";
import { corsHeaders } from "../_shared/cors.ts";
import { requireAdminCaller } from "../_shared/requireAdminCaller.ts";
import { VIDEO_ID, prepareMp4, type CfReply } from "./core.ts";

const BodySchema = z.object({
  videoId: z.string().regex(VIDEO_ID),
  exerciseId: z.string().uuid().nullish(),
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

  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  try {
    const outcome = await prepareMp4(parsed.data, {
      cf: async (method, path): Promise<CfReply> => {
        const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${accountId}/stream/${path}`, {
          method,
          headers: { Authorization: `Bearer ${cfToken}`, "Content-Type": "application/json" },
        });
        const body = await res.json().catch(() => null);
        if (!res.ok) console.error("exercise-video-mp4 cloudflare", method, res.status, JSON.stringify(body?.errors ?? null));
        return { ok: res.ok && body?.success !== false, status: res.status, body };
      },
      saveLoopUrl: async (exerciseId, url) => {
        const { data, error } = await admin.from("exercises").update({ imagem_loop_url: url }).eq("id", exerciseId).select("id");
        if (error) throw error;
        if (!data?.length) throw new Error("Exercício não encontrado.");
      },
      headBytes: async (url) => {
        const res = await fetch(url, { method: "HEAD" });
        const bytes = Number(res.headers.get("content-length"));
        return res.ok && bytes > 0 ? bytes : null;
      },
      resolveDirect: async (url) => {
        const res = await fetch(url, { method: "HEAD", redirect: "manual" });
        return res.headers.get("location");
      },
      sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
      now: () => Date.now(),
    });
    return json(outcome.http, outcome.body);
  } catch (e) {
    console.error("exercise-video-mp4", (e as Error)?.message);
    return json(500, { error: (e as Error)?.message || "Não deu certo. Tente de novo." });
  }
});
