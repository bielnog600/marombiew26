/**
 * Aprender com as correções do coach (puro): quando o nome salvo é diferente do que a IA sugeriu,
 * ou a IA não teve certeza, a descrição visual + o nome certo viram exemplo no pedido seguinte.
 */
import { identifyUncertain, normalizeExerciseName, type IdentifyResult } from './core';

/** O que a IA disse nesta abertura do formulário (some ao fechar ou trocar de exercício). */
export interface AiTrace { nomeSugerido: string; descricao: string; uncertain: boolean }

export interface AiCorrectionRow {
  ai_nome_sugerido: string;
  ai_descricao_visual: string;
  nome_correto: string;
  grupo_correto: string;
  exercise_id: string | null;
}

/** Sem descrição visual não há o que ensinar (resposta antiga ou inútil): sem rastro. */
export function aiTraceOf(result: IdentifyResult | null | undefined): AiTrace | null {
  const descricao = (result?.descricao_visual ?? '').trim();
  if (!result || !descricao) return null;
  return { nomeSugerido: result.nome_exercicio, descricao, uncertain: identifyUncertain(result) };
}

/** Linha a gravar ao salvar o exercício, ou null quando o coach ficou com o nome que a IA afirmou. */
export function correctionFor(
  trace: AiTrace | null, saved: { nome: string; grupo?: string | null; exerciseId?: string | null },
): AiCorrectionRow | null {
  const nome = saved.nome.trim();
  if (!trace || !nome) return null;
  const same = normalizeExerciseName(nome) === normalizeExerciseName(trace.nomeSugerido);
  if (same && !trace.uncertain) return null;
  return {
    ai_nome_sugerido: trace.nomeSugerido.slice(0, 80),
    ai_descricao_visual: trace.descricao.slice(0, 300),
    nome_correto: nome.toUpperCase().slice(0, 80),
    grupo_correto: (saved.grupo ?? '').trim().slice(0, 40),
    exercise_id: saved.exerciseId ?? null,
  };
}
