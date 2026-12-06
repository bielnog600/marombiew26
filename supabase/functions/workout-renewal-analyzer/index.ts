import { anthropicChat, anthropicFailure, anthropicErrorStatus, PRESCRIPTION_MODEL } from "../_shared/anthropic.ts";
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { authorizePrivilegedRequest, unauthorizedResponse } from "../_shared/authorizePrivilegedRequest.ts";
import {
  resolveRenewalPeriodization,
  buildRenewalPromptBlock,
  checkRenewalContinuity,
  snapshotToPlanColumns,
  type RenewalPeriodization,
} from "../_shared/renewalPeriodization.ts";
import { setAiUsageStudent, withAiUsage } from "../_shared/aiUsage.ts"

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

const ANTHROPIC_API_KEY = Deno.env.get("ANTHROPIC_API_KEY")!;
const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;

function daysBetween(a: Date, b: Date) {
  return Math.floor((b.getTime() - a.getTime()) / 86400000);
}

function trend(values: number[]): "subindo" | "descendo" | "estavel" | "sem_dados" {
  if (values.length < 3) return "sem_dados";
  const first = values.slice(0, Math.max(1, Math.floor(values.length / 3)));
  const last = values.slice(-Math.max(1, Math.floor(values.length / 3)));
  const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
  const a = avg(first);
  const b = avg(last);
  const diff = b - a;
  const rel = a !== 0 ? diff / a : diff;
  if (Math.abs(rel) < 0.03) return "estavel";
  return rel > 0 ? "subindo" : "descendo";
}

async function gatherContext(supabase: any, plan: any) {
  const studentId = plan.student_id;
  setAiUsageStudent(studentId);
  const created = new Date(plan.created_at);
  const cycleDays = plan.cycle_days ?? 45;
  const now = new Date();
  const elapsed = daysBetween(created, now);
  const remaining = cycleDays - elapsed;

  const { data: spFlag } = await supabase
    .from("students_profile")
    .select("low_cost")
    .eq("user_id", studentId)
    .maybeSingle();
  const isLowCost = !!spFlag?.low_cost;

  // Ampliando a janela para 30 dias para pegar volume e tendências por grupo
  const windowDays = 30;
  const since = new Date(now);
  since.setDate(since.getDate() - windowDays);
  const sinceIso = since.toISOString();

  const [
    { data: sessions },
    { data: setLogs },
    { data: tracking },
    { data: profile },
    { data: sp },
    { data: alerts },
    { data: checkins },
  ] = await Promise.all([
    supabase
      .from("workout_sessions")
      .select("id, status, completed_at, started_at, duration_minutes, exercises_completed, total_exercises, total_sets, total_volume_kg, avg_rpe, day_name, phase, counts_as_workout, completion_source")
      .eq("student_id", studentId)
      .gte("completed_at", sinceIso)
      .order("completed_at", { ascending: false }),
    supabase
      .from("workout_progression_logs")
      .select("exercise_name, muscle_group, set_number, reps, weight_kg, rpe, performed_at")
      .eq("student_id", studentId)
      .gte("performed_at", sinceIso)
      .order("performed_at", { ascending: true }),
    supabase
      .from("daily_tracking")
      .select("date, workout_completed")
      .eq("student_id", studentId)
      .gte("date", since.toISOString().slice(0, 10)),
    supabase.from("profiles").select("nome").eq("user_id", studentId).maybeSingle(),
    supabase
      .from("students_profile")
      .select("objetivo, observacoes, restricoes, lesoes")
      .eq("user_id", studentId)
      .maybeSingle(),
    supabase
      .from("behavioral_alerts")
      .select("alert_key, priority, title, status, created_at")
      .eq("student_id", studentId)
      .order("created_at", { ascending: false })
      .limit(5),
    supabase
      .from("workout_checkins")
      .select("*")
      .eq("student_id", studentId)
      .order("completed_at", { ascending: false })
      .limit(3),
  ]);

  const sessionsInPeriod = sessions ?? [];
  const completedSessions = sessionsInPeriod.filter((s: any) => s.counts_as_workout === true);
  const abandonedSessions = sessionsInPeriod.filter((s: any) => s.counts_as_workout !== true);
  
  const sessionsStarted = sessionsInPeriod.length;
  const sessionsFinished = completedSessions.length;
  const totalLogsCount = (setLogs ?? []).length;

  const sessionsCount = completedSessions.length;
  const sessionFrequency = sessionsCount / (windowDays / 7); // sessions per week

  // Heurística de qualidade de registro
  let registrationQuality: "boa" | "incompleta" | "insuficiente" = "insuficiente";
  if (sessionsStarted > 0) {
    const logsPerSession = totalLogsCount / sessionsStarted;
    const completionRatio = sessionsFinished / sessionsStarted;
    
    if (completionRatio >= 0.8 && logsPerSession >= 5) {
      registrationQuality = "boa";
    } else if (sessionsStarted > 0 && (logsPerSession >= 3 || sessionsFinished > 0)) {
      registrationQuality = "incompleta";
    }
  }

  // Completion rate (exercises_completed / total_exercises)
  const compRates = completedSessions
    .filter((s: any) => (s.total_exercises ?? 0) > 0)
    .map((s: any) => Math.min(1, (s.exercises_completed ?? 0) / s.total_exercises));
  const completionRate = compRates.length
    ? compRates.reduce((a: number, b: number) => a + b, 0) / compRates.length
    : null;

  // Aderência geral: workout_completed days / windowDays + completion mix
  const trackingDays = tracking ?? [];
  const workoutDays = trackingDays.filter((d: any) => d.workout_completed).length;
  const baseAdherence = workoutDays / windowDays;
  const adherenceScore = Math.min(
    1,
    completionRate != null ? baseAdherence * 0.6 + completionRate * 0.4 : baseAdherence,
  );

  // Load / reps / volume progressions across all sets
  const loads = (setLogs ?? [])
    .map((s: any) => Number(s.weight_kg))
    .filter((n: number) => !Number.isNaN(n) && n > 0);
  const reps = (setLogs ?? [])
    .map((s: any) => Number(s.reps))
    .filter((n: number) => !Number.isNaN(n) && n > 0);
  const volumePerSession = completedSessions
    .map((s: any) => Number(s.total_volume_kg))
    .filter((n: number) => !Number.isNaN(n) && n > 0)
    .reverse(); // oldest to newest

  const loadProgression = trend(loads);
  const repsProgression = trend(reps);
  const volumeTrend = trend(volumePerSession);

  const rpes = completedSessions
    .map((s: any) => Number(s.avg_rpe))
    .filter((n: number) => !Number.isNaN(n) && n > 0);
  const avgRpe = rpes.length ? rpes.reduce((a: number, b: number) => a + b, 0) / rpes.length : null;

  // Average session duration and long session detection
  const durations = completedSessions
    .map((s: any) => Number(s.duration_minutes))
    .filter((n: number) => !Number.isNaN(n) && n > 0);
  const avgDuration = durations.length 
    ? durations.reduce((a: number, b: number) => a + b, 0) / durations.length
    : null;
  const hasLongSessions = durations.some((d: number) => d > 75);

  // Fatigue / monotony heuristics
  let fatigueSignal: "baixa" | "media" | "alta" = "baixa";
  if (avgRpe != null && avgRpe >= 9) fatigueSignal = "alta";
  else if (avgRpe != null && avgRpe >= 8) fatigueSignal = "media";

  // Monotony: same exercises every session, no load progression
  const distinctExercises = new Set((setLogs ?? []).map((s: any) => s.exercise_name)).size;
  let monotonyRisk: "baixo" | "medio" | "alto" = "baixo";
  if (distinctExercises > 0 && distinctExercises < 8 && loadProgression !== "subindo") monotonyRisk = "alto";
  else if (loadProgression === "estavel" && volumeTrend === "estavel") monotonyRisk = "medio";

  // Pain/injury alerts
  const painAlerts = (alerts ?? []).filter((a: any) =>
    /dor|lesao|lesão|restric/i.test(a.alert_key + " " + a.title),
  );

  const dataQuality = sessionsCount >= 6 ? "sufficient" : sessionsCount >= 3 ? "partial" : "insufficient";

  // For Low Cost, also gather the LATEST real session as a continuity anchor
  // (last performed exercises, loads, reps, skipped items, session time).
  let lastSessionSummary: any = null;
  let recentExerciseStats: any[] = [];
  if (isLowCost) {
    const lastSession = completedSessions[0] ?? null;
    if (lastSession) {
      const lastLogs = (setLogs ?? []).filter((s: any) => {
        // logs from same calendar day as last completed session
        if (!lastSession.completed_at) return false;
        const d1 = new Date(s.performed_at).toISOString().slice(0, 10);
        const d2 = new Date(lastSession.completed_at).toISOString().slice(0, 10);
        return d1 === d2;
      });
      const exMap = new Map<string, { sets: number; reps: number[]; loads: number[]; rpe: number[] }>();
      for (const l of lastLogs) {
        const k = l.exercise_name;
        if (!exMap.has(k)) exMap.set(k, { sets: 0, reps: [], loads: [], rpe: [] });
        const e = exMap.get(k)!;
        e.sets += 1;
        if (l.reps != null) e.reps.push(Number(l.reps));
        if (l.weight_kg != null) e.loads.push(Number(l.weight_kg));
        if (l.rpe != null) e.rpe.push(Number(l.rpe));
      }
      const skipped = Math.max(0, (lastSession.total_exercises ?? 0) - (lastSession.exercises_completed ?? 0));
      lastSessionSummary = {
        date: lastSession.completed_at,
        day_name: lastSession.day_name ?? null,
        phase: lastSession.phase ?? null,
        duration_minutes: lastSession.duration_minutes ?? null,
        exercises_completed: lastSession.exercises_completed ?? null,
        total_exercises: lastSession.total_exercises ?? null,
        skipped_exercises: skipped,
        total_volume_kg: lastSession.total_volume_kg ?? null,
        avg_rpe: lastSession.avg_rpe ?? null,
        exercises: Array.from(exMap.entries()).map(([name, v]) => ({
          name,
          sets: v.sets,
          last_load_kg: v.loads.length ? Math.max(...v.loads) : null,
          avg_reps: v.reps.length ? Math.round(v.reps.reduce((a, b) => a + b, 0) / v.reps.length) : null,
          avg_rpe: v.rpe.length ? Number((v.rpe.reduce((a, b) => a + b, 0) / v.rpe.length).toFixed(1)) : null,
        })),
      };
    }

  }

  // Aggregate per-exercise progression across the window (top 10 by sets).
  // Usado tanto no modo Low Cost quanto pela camada de periodização (anchors).
  {
    const exAgg = new Map<string, { sets: number; loads: number[]; reps: number[] }>();
    for (const l of setLogs ?? []) {
      const k = l.exercise_name;
      if (!exAgg.has(k)) exAgg.set(k, { sets: 0, loads: [], reps: [] });
      const e = exAgg.get(k)!;
      e.sets += 1;
      if (l.weight_kg != null) e.loads.push(Number(l.weight_kg));
      if (l.reps != null) e.reps.push(Number(l.reps));
    }
    recentExerciseStats = Array.from(exAgg.entries())
      .map(([name, v]) => ({
        name,
        sets: v.sets,
        load_trend: trend(v.loads),
        reps_trend: trend(v.reps),
        max_load_kg: v.loads.length ? Math.max(...v.loads) : null,
      }))
      .sort((a, b) => b.sets - a.sets)
      .slice(0, 10);
  }


  // Análise por grupo muscular
  const muscleGroupStats = new Map<string, { sets: number; volume: number; loadTrends: number[] }>();
  (setLogs ?? []).forEach((log: any) => {
    const mg = log.muscle_group || "Outros";
    if (!muscleGroupStats.has(mg)) muscleGroupStats.set(mg, { sets: 0, volume: 0, loadTrends: [] });
    const stat = muscleGroupStats.get(mg)!;
    stat.sets += 1;
    stat.volume += (Number(log.weight_kg) || 0) * (Number(log.reps) || 0);
    if (log.weight_kg) stat.loadTrends.push(Number(log.weight_kg));
  });

  const muscleGroups = Array.from(muscleGroupStats.entries()).map(([name, data]) => ({
    name,
    total_sets: data.sets,
    avg_sets_per_week: Number((data.sets / (windowDays / 7)).toFixed(1)),
    volume_total: data.volume,
    load_trend: trend(data.loadTrends),
  }));

  return {
    student_name: profile?.nome ?? "",
    days_elapsed: elapsed,
    days_remaining: remaining,
    cycle_days: cycleDays,
    window_days: windowDays,
    sessions_in_window: sessionsCount,
    sessions_started: sessionsStarted,
    sessions_finished: sessionsFinished,
    total_logs_count: totalLogsCount,
    registration_quality: registrationQuality,
    low_cost: isLowCost,
    abandoned_sessions: abandonedSessions.length,
    session_frequency: Number(sessionFrequency.toFixed(2)),
    completion_rate: completionRate != null ? Number(completionRate.toFixed(2)) : null,
    adherence_score: Number(adherenceScore.toFixed(2)),
    load_progression: loadProgression,
    reps_progression: repsProgression,
    volume_trend: volumeTrend,
    avg_rpe: avgRpe != null ? Number(avgRpe.toFixed(1)) : null,
    avg_duration: avgDuration != null ? Number(avgDuration.toFixed(1)) : null,
    has_long_sessions: hasLongSessions,
    distinct_exercises: distinctExercises,
    fatigue_signal: fatigueSignal,
    monotony_risk: monotonyRisk,
    muscle_groups: muscleGroups,
    objetivo: sp?.objetivo ?? null,
    observacoes: sp?.observacoes ?? null,
    restricoes: sp?.restricoes ?? null,
    lesoes: sp?.lesoes ?? null,
    pain_alerts: painAlerts,
    fase_atual: plan.fase ?? null,
    data_quality: dataQuality,
    last_session_summary: lastSessionSummary,
    recent_exercise_stats: recentExerciseStats,
    recent_checkins: checkins ?? [],
  };
}

async function callAI(context: any, currentPlanExcerpt: string) {
  const lowCostNote = context.low_cost
    ? `\n\nMODO LOW COST: Este aluno está no fluxo automatizado de revisão. A decisão deve manter CONTINUIDADE com o plano atual e com o desempenho real recente (cargas, reps, exercícios concluídos/pulados, tempo de sessão da última sessão e estatísticas das últimas 2-4 semanas). NÃO baseie a decisão em uma única sessão isolada — sempre cruze 'last_session_summary' com 'recent_exercise_stats' e métricas agregadas. Prefira AJUSTAR (manter base estrutural, refinar cargas/reps/volume) ao invés de GERAR_NOVO, exceto quando houver platô claro (≥3 semanas estagnadas em cargas e volume) com aderência boa.`
    : "";

const system = `Você é o AGENTE MAROMBIEW em modo ANALISTA DE PROGRAMAÇÃO. Sua missão é realizar um diagnóstico profundo do ciclo de treino atual vs execução real.

SUA ARQUITETURA DE ANÁLISE:
1. DIAGNÓSTICO ESTRUTURADO: Analise a última versão do treino (planejado) vs logbook (real).
2. DETECÇÃO DE ERROS/RISCOS: Identifique volume excessivo/insuficiente, sessões longas demais, fadiga acumulada, subestímulo ou falta de progressão.
3. ANÁLISE DE QUALIDADE DE REGISTRO: Diferencie baixa aderência real de registro incompleto.
   - Baixa Aderência Real: Poucos treinos iniciados E poucos finalizados.
   - Registro Incompleto: Muitos treinos iniciados, séries/cargas lançadas, mas baixa taxa de finalização (muitas sessões abandonadas).
   - Baixa Confiabilidade: Poucos dados válidos para uma conclusão segura.
4. DECISÃO DE AJUSTE: Use o histórico das últimas 2-4 semanas para decidir entre Manter, Ajustar, Trocar Exercícios ou Renovar Bloco.

DIRETRIZES DE FREQUÊNCIA E ADERÊNCIA:
- Se houver evidência de treino iniciado + registros parciais, considere "Registro Incompleto".
- Em caso de registro incompleto, PRIORIZE: solicitar feedback e orientar uso do app. EVITE ajustes agressivos sem dados confiáveis.
- Só recomende reduzir dias de treino se houver evidência clara de que a rotina não sustenta a frequência atual (relato do aluno ou fadiga extrema).
- DÊ MUITO PESO AOS CHECK-INS SUBJETIVOS RECENTES ('recent_checkins').

${lowCostNote}`;

  const body = {
    model: PRESCRIPTION_MODEL,
    max_tokens: 4000,
    messages: [
      { role: "system", content: system },
      {
        role: "user",
        content: `CONTEXTO DO ALUNO (JSON):\n${JSON.stringify(context, null, 2)}\n\nTRECHO DO TREINO ATUAL (até 1500 chars):\n${currentPlanExcerpt.slice(0, 1500)}\n\nResponda chamando a tool 'recommend_action'.`,
      },
    ],
    tools: [
      {
        type: "function",
        function: {
          name: "recommend_action",
          description: "Sugere a ação a tomar para o ciclo de treino do aluno.",
          parameters: {
            type: "object",
            properties: {
              suggested_action: {
                type: "string",
                enum: ["manter", "ajustar", "trocar_exercicios", "deload", "renovar_bloco", "solicitar_dados"],
              },
              summary_reason: { type: "string", description: "Motivo resumido em 3-5 palavras (ex: 'estagnação em membros superiores', 'baixa aderência/falta sessões')." },
              confidence_score: { type: "number", description: "Score de 0 a 1 indicando a qualidade dos dados para esta análise." },
              registration_quality: { type: "string", enum: ["boa", "incompleta", "insuficiente"], description: "Qualidade do registro no app pelo aluno." },
              rationale: { type: "string", description: "Justificativa em 2-4 frases, em português, tom técnico." },
              monotony_risk: { type: "string", enum: ["baixo", "medio", "alto"] },
              fatigue_signal: { type: "string", enum: ["baixa", "media", "alta"] },
              priority: { type: "string", enum: ["baixa", "media", "alta"] },
              suggested_adjustments: {
                type: "array",
                items: { type: "string" },
                description: "Lista curta de ajustes concretos (máx 5).",
              },
              frequency_adjustment_data: {
                type: "object",
                properties: {
                  suggest_reduction: { type: "boolean", description: "Se recomenda reduzir a frequência semanal." },
                  reason_category: { type: "string", enum: ["disponibilidade_real", "volume_excessivo", "split_incompativel", "aderencia_parcial", "comportamento"], description: "Categoria do problema identificado." },
                  justification: { type: "string", description: "Por que reduzir ou por que manter apesar da baixa aderência." }
                }
              },
              alternatives_considered: {
                type: "array",
                items: { type: "string" },
                description: "Alternativas avaliadas antes de sugerir redução de frequência (ex: 'reduzir volume por sessão', 'trocar split')."
              }
            },
            required: ["suggested_action", "rationale", "summary_reason", "confidence_score", "registration_quality", "monotony_risk", "fatigue_signal", "priority"],
            additionalProperties: false,
          },
        },
      },
    ],
    tool_choice: { type: "function", function: { name: "recommend_action" } },
  };

  const resp = await anthropicChat({
    method: "POST",
    
    body: JSON.stringify(body),
  });

  if (!resp.ok) {
    const failure = await anthropicFailure(resp, corsHeaders);
    const detail = await failure.json();
    throw Object.assign(new Error(detail.error), { status: failure.status });
  }
  const data = await resp.json();
  const tc = data.choices?.[0]?.message?.tool_calls?.[0];
  if (!tc) throw new Error("AI did not return a tool_call");
  return JSON.parse(tc.function.arguments);
}

function actionToCycleStatus(action: string): string {
  switch (action) {
    case "manter":
      return "pre_renovacao";
    case "ajustar":
      return "renovacao_sugerida";
    case "gerar_novo":
      return "renovacao_sugerida";
    case "solicitar_dados":
      return "aguardando_dados";
    default:
      return "pre_renovacao";
  }
}

async function buildStudentContextForAgent(supabase: any, studentId: string) {
  setAiUsageStudent(studentId);
  const [{ data: profile }, { data: sp }, { data: assessment }] = await Promise.all([
    supabase.from("profiles").select("nome").eq("user_id", studentId).maybeSingle(),
    supabase
      .from("students_profile")
      .select("data_nascimento, sexo, altura, objetivo, observacoes, restricoes, lesoes, raca")
      .eq("user_id", studentId)
      .maybeSingle(),
    supabase
      .from("assessments")
      .select("id")
      .eq("student_id", studentId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);

  let antro: any = null;
  let comp: any = null;
  let anamnese: any = null;
  if (assessment?.id) {
    const [{ data: a }, { data: c }, { data: an }] = await Promise.all([
      supabase.from("anthropometrics").select("*").eq("assessment_id", assessment.id).maybeSingle(),
      supabase.from("composition").select("*").eq("assessment_id", assessment.id).maybeSingle(),
      supabase.from("anamnese").select("*").eq("assessment_id", assessment.id).maybeSingle(),
    ]);
    antro = a;
    comp = c;
    anamnese = an;
  }

  return {
    nome: profile?.nome,
    sexo: sp?.sexo,
    data_nascimento: sp?.data_nascimento,
    altura: sp?.altura,
    objetivo: sp?.objetivo,
    observacoes: sp?.observacoes,
    restricoes: sp?.restricoes,
    lesoes: sp?.lesoes,
    raca: sp?.raca,
    peso: antro?.peso,
    imc: antro?.imc,
    percentual_gordura: comp?.percentual_gordura,
    massa_magra: comp?.massa_magra,
    anamnese: anamnese
      ? {
          historico_saude: anamnese.historico_saude,
          medicacao: anamnese.medicacao,
          dores: anamnese.dores,
          sono: anamnese.sono,
          stress: anamnese.stress,
          treino_atual: anamnese.treino_atual,
        }
      : null,
  };
}

/**
 * Calls the trainer-agent (SSE) and accumulates the final markdown output.
 */
async function callTrainerAgent(
  prompt: string,
  studentContext: any,
  periodization?: unknown,
  phase?: string | null,
): Promise<string> {
  const url = `${SUPABASE_URL}/functions/v1/trainer-agent`;
  const resp = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? ""}`,
    },
    body: JSON.stringify({
      messages: [{ role: "user", content: prompt }],
      studentContext,
      ...(periodization ? { periodization } : {}),
      ...(phase ? { phase } : {}),
    }),
  });

  if (!resp.ok || !resp.body) {
    const text = await resp.text().catch(() => "");
    throw new Error(`trainer-agent error ${resp.status}: ${text.slice(0, 300)}`);
  }

  const reader = resp.body.getReader();
  const decoder = new TextDecoder();
  let textBuffer = "";
  let accumulated = "";
  let streamDone = false;

  while (!streamDone) {
    const { done, value } = await reader.read();
    if (done) break;
    textBuffer += decoder.decode(value, { stream: true });
    let idx: number;
    while ((idx = textBuffer.indexOf("\n")) !== -1) {
      let line = textBuffer.slice(0, idx);
      textBuffer = textBuffer.slice(idx + 1);
      if (line.endsWith("\r")) line = line.slice(0, -1);
      if (!line.startsWith("data: ")) continue;
      const jsonStr = line.slice(6).trim();
      if (jsonStr === "[DONE]") {
        streamDone = true;
        break;
      }
      try {
        const parsed = JSON.parse(jsonStr);
        const content = parsed.choices?.[0]?.delta?.content as string | undefined;
        if (content) accumulated += content;
      } catch {
        textBuffer = line + "\n" + textBuffer;
        break;
      }
    }
  }

  return accumulated.trim();
}

async function snapshotPlan(supabase: any, plan: any, generatedBy: string, reason: string | null, status = "archived") {
  // Find previous version_id
  const { data: prev } = await supabase
    .from("workout_plan_versions")
    .select("id")
    .eq("plan_id", plan.id)
    .order("version_number", { ascending: false })
    .limit(1)
    .maybeSingle();

  const { data: snap, error } = await supabase
    .from("workout_plan_versions")
    .insert({
      plan_id: plan.id,
      student_id: plan.student_id,
      version_number: plan.version ?? 1,
      previous_version_id: prev?.id ?? null,
      status,
      generated_by: generatedBy,
      titulo: plan.titulo,
      conteudo: plan.conteudo,
      fase: plan.fase,
      snapshot_json: {
        cycle_days: plan.cycle_days,
        cycle_status: plan.cycle_status,
        renewal_mode: plan.renewal_mode,
      },
      reason_summary: reason,
      archived_at: new Date().toISOString(),
    })
    .select()
    .single();
  if (error) throw error;
  return snap;
}

async function generateDraft(supabase: any, planId: string, source: "manual" | "auto") {
  const { data: plan, error } = await supabase.from("ai_plans").select("*").eq("id", planId).maybeSingle();
  if (error || !plan) throw new Error("Plan not found");
  if (plan.is_draft) throw new Error("Source plan is already a draft");
  if (plan.tipo !== "treino") throw new Error("Not a workout plan");

  // MODO MANUAL: nunca gerar automaticamente. O admin pode forçar (source manual).
  if (source === "auto" && plan.renewal_mode === "manual") {
    throw new Error("Plano em modo manual — geração automática desativada");
  }

  const { data: existingDraft } = await supabase
    .from("ai_plans")
    .select("*")
    .eq("parent_plan_id", planId)
    .eq("is_draft", true)
    .eq("tipo", "treino")
    .maybeSingle();
  if (existingDraft) return { draft: existingDraft, reused: true };

  const { data: latestAnalysis } = await supabase
    .from("workout_renewal_analysis")
    .select("*")
    .eq("plan_id", planId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  const studentContext = await buildStudentContextForAgent(supabase, plan.student_id);

  // Detect Low Cost mode for continuity-aware prompt
  const { data: spLc } = await supabase
    .from("students_profile")
    .select("low_cost")
    .eq("user_id", plan.student_id)
    .maybeSingle();
  const isLowCost = !!spLc?.low_cost;

  const lastSession = latestAnalysis?.context_snapshot?.last_session_summary ?? null;
  const recentStats = latestAnalysis?.context_snapshot?.recent_exercise_stats ?? [];

  // ---- PERIODIZAÇÃO: decisão determinística ANTES de chamar a IA.
  const analysisCtx = latestAnalysis?.context_snapshot ?? (await gatherContext(supabase, plan));
  const periodization: RenewalPeriodization = resolveRenewalPeriodization(plan, analysisCtx);
  const periodizationBlock = buildRenewalPromptBlock(periodization);


  const ctxBlock = latestAnalysis
    ? `\n\n=== ANÁLISE DE RENOVAÇÃO DA IA ===\nSugestão: ${latestAnalysis.suggested_action}\nAderência: ${latestAnalysis.adherence_score ?? "—"}\nFrequência semanal: ${latestAnalysis.session_frequency ?? "—"}\nProgressão de carga: ${latestAnalysis.load_progression ?? "—"}\nProgressão de reps: ${latestAnalysis.reps_progression ?? "—"}\nVolume: ${latestAnalysis.volume_trend ?? "—"}\nRPE médio: ${latestAnalysis.avg_rpe ?? "—"}\nFadiga: ${latestAnalysis.fatigue_signal ?? "—"}\nMonotonia: ${latestAnalysis.monotony_risk ?? "—"}\nJustificativa: ${latestAnalysis.rationale}\n=== FIM ANÁLISE ===\n`
    : "";

  const previousExcerpt = (plan.conteudo ?? "").slice(0, isLowCost ? 3000 : 1500);

  const lowCostBlock = isLowCost
    ? `\n\n=== MODO LOW COST — CONTINUIDADE ===\nEste aluno está no fluxo automatizado. A nova versão DEVE preservar continuidade:\n- USE o plano atual (abaixo) como BASE ESTRUTURAL (mesma divisão, mesma lógica de fases, mesmo objetivo).\n- USE os últimos registros REAIS do aluno como ponto de partida da progressão (cargas, reps, exercícios concluídos/pulados, tempo de sessão).\n- NÃO troque o treino inteiro. Refine: aumente carga onde houve subida, mantenha onde estável, reduza onde houve fadiga alta ou exercícios pulados recorrentes.\n- Substitua APENAS exercícios claramente estagnados (≥3 semanas sem progressão de carga/reps) ou que o aluno tem pulado consistentemente.\n\nÚLTIMA SESSÃO REAL DO ALUNO:\n${lastSession ? JSON.stringify(lastSession, null, 2) : "— (sem registro)"}\n\nESTATÍSTICAS POR EXERCÍCIO (últimas 2-4 semanas, top 10):\n${recentStats.length ? JSON.stringify(recentStats, null, 2) : "— (sem registros suficientes)"}\n=== FIM MODO LOW COST ===\n`
    : "";

  const structureBlock = (plan.mobility_count !== null || plan.main_exercises_count !== null)
    ? `\n\n=== ESTRUTURA DA SESSÃO (OBRIGATÓRIO) ===\n` +
      (plan.mobility_count !== null ? `- Exercícios de Mobilidade: EXATAMENTE ${plan.mobility_count}\n` : "- Exercícios de Mobilidade: Automático pela IA\n") +
      (plan.main_exercises_count !== null ? `- Exercícios Principais: EXATAMENTE ${plan.main_exercises_count}\n` : "- Exercícios Principais: Automático pela IA\n") +
      `Respeite rigorosamente estas quantidades na tabela final.\n`
    : "";

  const buildPrompt = (periodBlock: string) =>
    isLowCost
      ? `Você está RENOVANDO o ciclo de treino deste aluno em MODO LOW COST (revisão automatizada a cada 30 dias).${periodBlock}${ctxBlock}${lowCostBlock}${structureBlock}

OBJETIVO DA RENOVAÇÃO LOW COST:
- Manter CONTINUIDADE com o plano atual (mesma estrutura/divisão) e com o último desempenho real registrado.
- Ajustar cargas, reps e volume com base nos números reais do aluno (acima).
- NÃO recriar o treino do zero — evolua a partir do que existe.
- Respeitar restrições/lesões e o objetivo do aluno.
- Se houver platô claro, substitua APENAS os exercícios estagnados (não todos).

PLANO ATUAL (BASE ESTRUTURAL — preservar divisão e lógica):
${previousExcerpt}

ENTREGUE OBRIGATORIAMENTE:
1) Tabela completa do treino com TODAS as colunas: TREINO DO DIA | EXERCÍCIO | SÉRIE | SÉRIE 2 | REPETIÇÕES | RIR | PAUSA | DESCRIÇÃO | VARIAÇÃO
2) Divisão semanal idêntica à atual (a menos que haja motivo claro para mudar)
3) Prescrição coerente com o bloco e a semana definidos na camada de periodização acima
4) Notas curtas de progressão indicando, por exercício mantido, a nova carga sugerida com base na última carga real registrada`
      : `Você está RENOVANDO o ciclo de treino deste aluno.${periodBlock}${ctxBlock}${structureBlock}

OBJETIVO DA RENOVAÇÃO:
- Considere a aderência, progressão e fadiga acima
- Prescreva dentro da estratégia de periodização já decidida (volume, intensidade, RIR, faixas de reps)
- Preserve as âncoras indicadas; rotacione apenas exercícios estagnados ou com dor/restrição
- Mantenha o objetivo do aluno e respeite restrições/lesões

TRECHO DO TREINO ATUAL (base de continuidade):
${previousExcerpt}

ENTREGUE OBRIGATORIAMENTE:
1) Tabela completa do treino com TODAS as colunas: TREINO DO DIA | EXERCÍCIO | SÉRIE | SÉRIE 2 | REPETIÇÕES | RIR | PAUSA | DESCRIÇÃO | VARIAÇÃO
2) Divisão semanal clara
3) Prescrição coerente com o bloco/semana da periodização acima
4) Notas de progressão e segurança`;

  const technicalReason = periodization.anchors.remove.length > 0
    ? `remoção por dor/restrição: ${periodization.anchors.remove.join(", ")}`
    : null;

  const phaseForAgent = `semana_${periodization.snapshot.week.weekNumber}`.replace("semana_4", "deload");

  let draftContent = await callTrainerAgent(
    buildPrompt(periodizationBlock),
    studentContext,
    periodization.snapshot,
    phaseForAgent,
  );
  if (!draftContent || draftContent.length < 200) {
    throw new Error("Conteúdo do rascunho insuficiente — tente novamente");
  }

  // Validação determinística de continuidade (âncoras + similaridade + motivo).
  let continuity = checkRenewalContinuity(periodization, draftContent, technicalReason);
  if (!continuity.ok) {
    console.log("renewal_continuity_retry", continuity.reason);
    const retryContent = await callTrainerAgent(
      buildPrompt(buildRenewalPromptBlock(periodization, continuity.reason)),
      studentContext,
      periodization.snapshot,
      phaseForAgent,
    );
    if (retryContent && retryContent.length >= 200) {
      const retryCheck = checkRenewalContinuity(periodization, retryContent, technicalReason);
      if (retryCheck.ok || retryCheck.similarity > continuity.similarity) {
        draftContent = retryContent;
        continuity = retryCheck;
      }
    }
  }
  const reviewRequired = periodization.reviewRequired || !continuity.ok;


  // Snapshot current plan
  await snapshotPlan(supabase, plan, source === "manual" ? "manual" : "auto", `Snapshot antes do rascunho v${(plan.version ?? 1) + 1}`);

  const baseReason =
    latestAnalysis?.rationale?.slice(0, 400) ??
    (source === "manual" ? "Rascunho gerado manualmente pelo admin." : "Rascunho gerado automaticamente.");
  const reason = `${baseReason} | Periodização: ${periodization.snapshot.model}, decisão ${periodization.nextStep.action}${reviewRequired ? " (REVIEW_REQUIRED)" : ""}`.slice(0, 500);

  const periodColumns = snapshotToPlanColumns(periodization.snapshot);
  periodColumns.periodization_snapshot = {
    ...(periodization.snapshot as unknown as Record<string, unknown>),
    resolver_decision: periodization.nextStep.action,
    resolver_reason: periodization.nextStep.reason,
    planned_week_before: periodization.plannedWeek,
    anchors: periodization.anchors,
    continuity: {
      ok: continuity.ok,
      similarity: Number(continuity.similarity.toFixed(2)),
      anchors_retained: continuity.audit.anchorsRetained,
      anchors_previous: continuity.audit.anchorsPrevious,
      reason: continuity.reason,
    },
    review_required: reviewRequired,
  };

  const { data: draft, error: draftErr } = await supabase
    .from("ai_plans")
    .insert({
      student_id: plan.student_id,
      tipo: "treino",
      titulo: `${plan.titulo} (rascunho v${(plan.version ?? 1) + 1})`,
      conteudo: draftContent,
      fase: plan.fase,
      cycle_days: plan.cycle_days,
      cycle_status: "rascunho_gerado",
      renewal_mode: plan.renewal_mode,
      parent_plan_id: plan.id,
      version: (plan.version ?? 1) + 1,
      is_draft: true,
      draft_source: source,
      draft_reason: reason,
      draft_analysis_id: latestAnalysis?.id ?? null,
      ...periodColumns,
    })
    .select()
    .single();
  if (draftErr) throw draftErr;


  await supabase.from("ai_plans").update({ cycle_status: "rascunho_gerado" }).eq("id", plan.id);

  // Also create a "draft" version row pointing to the new draft (not yet published)
  await supabase.from("workout_plan_versions").insert({
    plan_id: plan.id,
    student_id: plan.student_id,
    version_number: (plan.version ?? 1) + 1,
    status: "draft",
    generated_by: source === "manual" ? "manual" : "ia",
    titulo: draft.titulo,
    conteudo: draftContent,
    fase: plan.fase,
    snapshot_json: { draft_id: draft.id, periodization: periodColumns.periodization_snapshot },
    reason_summary: reason,
  });

  if (latestAnalysis?.id) {
    await supabase
      .from("workout_renewal_analysis")
      .update({ draft_plan_id: draft.id })
      .eq("id", latestAnalysis.id);
  }

  return {
    draft,
    reused: false,
    periodization: {
      model: periodization.snapshot.model,
      block_type: periodization.snapshot.block.blockType,
      block_number: periodization.snapshot.block.blockNumber,
      week: periodization.snapshot.week.weekNumber,
      decision: periodization.nextStep.action,
      decision_reason: periodization.nextStep.reason,
      anchors_retained: continuity.audit.anchorsRetained,
      anchors_previous: continuity.audit.anchorsPrevious,
      review_required: reviewRequired,
    },
  };
}


async function discardDraft(supabase: any, draftId: string) {
  const { data: draft } = await supabase.from("ai_plans").select("*").eq("id", draftId).maybeSingle();
  if (!draft || !draft.is_draft) throw new Error("Draft not found");

  const parentId = draft.parent_plan_id;
  await supabase.from("ai_plans").delete().eq("id", draftId);

  if (parentId) {
    const { data: latest } = await supabase
      .from("workout_renewal_analysis")
      .select("suggested_action")
      .eq("plan_id", parentId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    const newStatus = latest ? actionToCycleStatus(latest.suggested_action) : "pre_renovacao";
    await supabase.from("ai_plans").update({ cycle_status: newStatus }).eq("id", parentId);
  }

  return { ok: true };
}

async function analyzePlan(supabase: any, planId: string) {
  const { data: plan, error } = await supabase.from("ai_plans").select("*").eq("id", planId).maybeSingle();
  if (error || !plan) throw new Error("Plan not found");
  if (plan.tipo !== "treino") throw new Error("Not a workout plan");

  const ctx = await gatherContext(supabase, plan);
  const ai = await callAI(ctx, plan.conteudo ?? "");

  // Decisão determinística da periodização (a IA não escolhe bloco/modelo).
  const periodization = resolveRenewalPeriodization(plan, ctx);
  const periodizationSummary = {
    model: periodization.snapshot.model,
    model_reason: periodization.snapshot.reason,
    block_type: periodization.snapshot.block.blockType,
    block_number: periodization.snapshot.block.blockNumber,
    block_total: periodization.snapshot.block.blockTotal,
    next_block_type: periodization.snapshot.block.nextBlockType,
    planned_week: periodization.plannedWeek,
    next_week: periodization.snapshot.week.weekNumber,
    decision: periodization.nextStep.action,
    decision_reason: periodization.nextStep.reason,
    review_required: periodization.reviewRequired,
    anchors: periodization.anchors,
  };


  const { data: analysis, error: insErr } = await supabase
    .from("workout_renewal_analysis")
    .insert({
      plan_id: plan.id,
      student_id: plan.student_id,
      days_remaining: ctx.days_remaining,
      adherence_score: ctx.adherence_score,
      session_frequency: ctx.session_frequency,
      sessions_started: ctx.sessions_started,
      sessions_finished: ctx.sessions_finished,
      total_logs_count: ctx.total_logs_count,
      registration_quality: ai.registration_quality || ctx.registration_quality,
      completion_rate: ctx.completion_rate,
      load_progression: ctx.load_progression,
      reps_progression: ctx.reps_progression,
      volume_trend: ctx.volume_trend,
      avg_rpe: ctx.avg_rpe,
      fatigue_signal: ai.fatigue_signal ?? ctx.fatigue_signal,
      monotony_risk: ai.monotony_risk ?? ctx.monotony_risk,
      data_quality: ctx.data_quality,
      suggested_action: ai.suggested_action,
      decision_type: ai.suggested_action,
      summary_reason: ai.summary_reason,
      confidence_score: ai.confidence_score,
      priority: ai.priority,
      rationale: ai.rationale,
      frequency_adjustment_data: ai.frequency_adjustment_data || null,
      alternatives_considered: ai.alternatives_considered || [],
      volume_analysis: {
        muscle_groups: ctx.muscle_groups,
        avg_rpe: ctx.avg_rpe,
        avg_duration: ctx.avg_duration,
        has_long_sessions: ctx.has_long_sessions,
        fatigue_signal: ai.fatigue_signal,
        data_quality: ctx.data_quality,
      },
      context_snapshot: { ...ctx, ai, periodization: periodizationSummary },
    })
    .select()
    .single();
  if (insErr) throw insErr;

  const newStatus = actionToCycleStatus(ai.suggested_action);
  await supabase
    .from("ai_plans")
    .update({ cycle_status: newStatus, last_analysis_at: new Date().toISOString() })
    .eq("id", plan.id);

  return { analysis, plan_status: newStatus, periodization: periodizationSummary };
}

serve(withAiUsage("renovacao_treino_ia", "workout-renewal-analyzer", async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  // Autorização obrigatória ANTES de qualquer uso do service role.
  const auth = await authorizePrivilegedRequest(req);
  if (!auth.ok) return unauthorizedResponse(auth, corsHeaders);

  try {
    const supabase = createClient(SUPABASE_URL, SERVICE_ROLE);
    const body = await req.json().catch(() => ({}));
    const action = body.action ?? "analyze";

    if (action === "analyze") {
      if (!body.plan_id) throw new Error("plan_id required");
      const result = await analyzePlan(supabase, body.plan_id);
      return new Response(JSON.stringify({ ok: true, ...result }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (action === "scan_due") {
      const { data: plans } = await supabase
        .from("ai_plans")
        .select("id, created_at, cycle_days, cycle_status, is_draft")
        .eq("tipo", "treino")
        .eq("is_draft", false);
      const now = Date.now();
      const due = (plans ?? []).filter((p: any) => {
        const elapsed = Math.floor((now - new Date(p.created_at).getTime()) / 86400000);
        const remaining = (p.cycle_days ?? 45) - elapsed;
        return remaining <= 15;
      });
      const results = [];
      for (const p of due) {
        try {
          const r = await analyzePlan(supabase, p.id);
          results.push({ plan_id: p.id, ok: true, status: r.plan_status });
        } catch (e) {
          results.push({ plan_id: p.id, ok: false, error: (e as Error).message });
        }
      }
      return new Response(JSON.stringify({ ok: true, scanned: due.length, results }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (action === "apply_action") {
      const { plan_id, user_action, draft_id } = body;
      if (!plan_id || !user_action) throw new Error("plan_id and user_action required");

      const { data: plan } = await supabase.from("ai_plans").select("*").eq("id", plan_id).maybeSingle();
      if (!plan) throw new Error("Plan not found");

      if (user_action === "manter") {
        await supabase
          .from("ai_plans")
          .update({ cycle_status: "em_dia", created_at: new Date().toISOString() })
          .eq("id", plan_id);
        return new Response(JSON.stringify({ ok: true, action: "kept" }), {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      if (user_action === "publish_draft") {
        if (!draft_id) throw new Error("draft_id required");
        const { data: draft } = await supabase.from("ai_plans").select("*").eq("id", draft_id).maybeSingle();
        if (!draft || !draft.parent_plan_id) throw new Error("Invalid draft");

        // Archive the parent first
        await snapshotPlan(supabase, plan, "ia", "Substituído por nova versão publicada", "archived");

        // Promote draft → parent
        await supabase
          .from("ai_plans")
          .update({
            titulo: draft.titulo.replace(/\s*\(rascunho v\d+\)\s*$/i, ""),
            conteudo: draft.conteudo,
            version: draft.version,
            cycle_status: "em_dia",
            created_at: new Date().toISOString(),
            is_draft: false,
            draft_source: null,
            draft_reason: null,
            draft_analysis_id: null,
            // Versionamento: metadados de periodização acompanham a publicação.
            periodization_model: draft.periodization_model ?? null,
            periodization_reason: draft.periodization_reason ?? null,
            periodization_snapshot: draft.periodization_snapshot ?? null,
            macrocycle_weeks: draft.macrocycle_weeks ?? null,
            block_type: draft.block_type ?? null,
            block_number: draft.block_number ?? null,
            block_total: draft.block_total ?? null,
            next_block_type: draft.next_block_type ?? null,
            block_start_date: draft.block_start_date ?? null,
            block_end_date: draft.block_end_date ?? null,

          })
          .eq("id", draft.parent_plan_id);
        await supabase.from("ai_plans").delete().eq("id", draft_id);

        // Mark the draft version row as published
        await supabase
          .from("workout_plan_versions")
          .update({ status: "published", published_at: new Date().toISOString() })
          .eq("plan_id", draft.parent_plan_id)
          .eq("version_number", draft.version)
          .eq("status", "draft");

        return new Response(JSON.stringify({ ok: true, action: "draft_published" }), {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      throw new Error("Unknown user_action");
    }

    if (action === "generate_draft") {
      const planId = body.plan_id;
      const source = (body.source as "manual" | "auto") ?? "manual";
      const mobility_count = body.mobility_count;
      const main_exercises_count = body.main_exercises_count;
      
      if (!planId) throw new Error("plan_id required");
      
      // Update plan structure if provided
      if (mobility_count !== undefined || main_exercises_count !== undefined) {
        const updateData: any = {};
        if (mobility_count !== undefined) updateData.mobility_count = mobility_count === "auto" ? null : Number(mobility_count);
        if (main_exercises_count !== undefined) updateData.main_exercises_count = main_exercises_count === "auto" ? null : Number(main_exercises_count);
        
        await supabase.from("ai_plans").update(updateData).eq("id", planId);
      }
      
      const result = await generateDraft(supabase, planId, source);
      return new Response(
        JSON.stringify({
          ok: true,
          draft_id: result.draft.id,
          reused: result.reused,
          periodization: (result as any).periodization ?? null,
        }),
        {

        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (action === "discard_draft") {
      const draftId = body.draft_id;
      if (!draftId) throw new Error("draft_id required");
      const r = await discardDraft(supabase, draftId);
      return new Response(JSON.stringify(r), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    throw new Error("Unknown action");
  } catch (e) {
    console.error("workout-renewal-analyzer error:", e);
    return new Response(JSON.stringify({ error: (e as Error).message }), {
      status: anthropicErrorStatus(e),
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
}));
