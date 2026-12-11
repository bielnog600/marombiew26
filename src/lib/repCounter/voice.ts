/**
 * Voz do "Contar com câmera": o mesmo player dos áudios gravados do personal da
 * Correção ao vivo (Web Audio, mesmo cache e desbloqueio no iPhone), baixando só as
 * falas que o contador usa. Nunca a voz sintética do celular.
 */
import { supabase } from '@/integrations/supabase/client';
import { createCoachVoice, type CoachVoice } from '@/lib/liveCorrection/voice/browserVoice';
import { REP_VOICE_KEYS, REP_VOICE_PRIORITY } from './voiceLines';

export const REP_VOICE_KEY = 'mw_rep_counter_voice';

export const repVoiceEnabled = (): boolean => {
  try { return localStorage.getItem(REP_VOICE_KEY) !== '0'; } catch { return true; }
};

let shared: { key: string; voice: CoachVoice } | null = null;

/**
 * `corrections` = câmera com as correções da Correção ao vivo (aluno Premium): baixa todas as
 * gravações liberadas para o aluno (números, correções e motivação), como a tela antiga fazia.
 * Sem correções, só as falas do contador.
 */
export function getRepVoice(studentId?: string | null, corrections = false): CoachVoice {
  const id = studentId ?? null;
  const key = `${id ?? ''}|${corrections ? 'c' : 'r'}`;
  if (shared && shared.key === key) return shared.voice;
  const voice = corrections
    ? createCoachVoice({ studentId: id })
    : createCoachVoice({
      studentId: id,
      fetchApproved: async () => {
        const { data, error } = await supabase.rpc('coach_voice_clips', id ? { _student_id: id } : {});
        if (error) throw error;
        return (Array.isArray(data) ? data : []).filter(
          (r: any) => (!r.tipo || r.tipo === 'sistema') && REP_VOICE_KEYS.has(String(r.phrase_key)),
        );
      },
      fetchMotivationEnabled: async () => false,
      fetchNamePhrasesEnabled: async () => false,
    });
  shared = { key, voice };
  return voice;
}

/**
 * Chamado dentro do toque que abre a câmera: libera o áudio no iPhone (a contagem
 * começa sem toque) e já começa a baixar as gravações.
 */
export function primeRepVoice(studentId?: string | null, corrections = false, extraPriority: readonly string[] = []): void {
  try {
    const voice = getRepVoice(studentId, corrections);
    voice.unlock();
    void voice.preload([...REP_VOICE_PRIORITY, ...extraPriority]);
  } catch { /* voz é opcional */ }
}
