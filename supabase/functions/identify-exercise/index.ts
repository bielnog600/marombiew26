// "Identificar com IA" do cadastro de exercícios: só admin. Recebe até 3 fotos já comprimidas
// (máquina, pessoa executando ou quadro do vídeo) e devolve uma sugestão de nome e grupos.
// Nada é gravado aqui: o coach confere no formulário e salva.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import { z } from "npm:zod@3";
import { corsHeaders } from "../_shared/cors.ts";
import { aiFetch, withAiUsage } from "../_shared/aiUsage.ts";
import { requireAdminCaller } from "../_shared/requireAdminCaller.ts";
import {
  IDENTIFY_IMAGE_MAX_CHARS, IDENTIFY_IMAGE_PREFIX, MAX_IDENTIFY_IMAGES,
  MAX_PROMPT_CORRECTIONS, buildIdentifyPrompt, parseIdentifyResponse,
} from "../_shared/exerciseIdentify.ts";

const MODEL = "openai/gpt-5.5";

const BodySchema = z.object({
  images: z.array(z.string().max(IDENTIFY_IMAGE_MAX_CHARS).regex(IDENTIFY_IMAGE_PREFIX)).min(1).max(MAX_IDENTIFY_IMAGES),
  groups: z.array(z.string().trim().min(1).max(40)).min(1).max(80),
});

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

Deno.serve(withAiUsage("identificar_exercicio_ia", "identify-exercise", async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  const denied = await requireAdminCaller(req, corsHeaders);
  if (denied) return denied;

  let raw: unknown;
  try { raw = await req.json(); } catch { return json(400, { error: "Pedido inválido." }); }
  const parsed = BodySchema.safeParse(raw);
  if (!parsed.success) return json(400, { error: "Envie de 1 a 3 imagens (JPG, até 1024 px).", fields: parsed.error.flatten().fieldErrors });
  const { images, groups } = parsed.data;

  const lovableKey = Deno.env.get("LOVABLE_API_KEY");
  if (!lovableKey) return json(500, { error: "IA não configurada." });

  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const { data: rows } = await admin.from("exercises").select("nome").order("nome").limit(1000);
  const names = (rows ?? []).map((r: { nome: string }) => r.nome).filter(Boolean);
  // O que o coach já corrigiu vira exemplo de texto (sem imagem) para a IA acertar da próxima vez.
  const { data: fixes, error: fixesError } = await admin.from("exercise_ai_corrections")
    .select("ai_descricao_visual, nome_correto, grupo_correto")
    .order("created_at", { ascending: false }).limit(MAX_PROMPT_CORRECTIONS);
  if (fixesError) console.error("identify-exercise corrections", fixesError.message);
  const prompt = buildIdentifyPrompt(groups, names, fixes ?? []);

  let resp: Response;
  try {
    resp = await aiFetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", "Lovable-API-Key": lovableKey },
      body: JSON.stringify({
        model: MODEL,
        messages: [
          { role: "system", content: prompt.system },
          {
            role: "user",
            content: [
              { type: "text", text: prompt.user },
              ...images.map((url) => ({ type: "image_url", image_url: { url } })),
            ],
          },
        ],
        response_format: { type: "json_object" },
      }),
    });
  } catch (e) {
    console.error("identify-exercise network", (e as Error)?.message);
    return json(502, { error: "A IA não respondeu. Tente de novo." });
  }
  if (!resp.ok) {
    const detail = (await resp.text()).slice(0, 300);
    console.error("identify-exercise gateway", resp.status, detail);
    if (resp.status === 429) return json(429, { error: "Muitos pedidos agora. Tente de novo em instantes." });
    if (resp.status === 402) return json(402, { error: "Os créditos de IA acabaram." });
    return json(502, { error: "A IA não respondeu. Tente de novo." });
  }
  const data = await resp.json();
  const result = parseIdentifyResponse(data?.choices?.[0]?.message?.content ?? "", groups);
  // Resposta que não serve não é erro de sistema: a tela mostra "Não consegui identificar com certeza".
  return json(200, { result });
}));
