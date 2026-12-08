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

let shared: { studentId: string | null; voice: CoachVoice } | null = null;

export function getRepVoice(studentId?: string | null): CoachVoice {
  const id = studentId ?? null;
  if (shared && shared.studentId === id) return shared.voice;
  const voice = createCoachVoice({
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
  shared = { studentId: id, voice };
  return voice;
}

/**
 * Chamado dentro do toque que abre a câmera: libera o áudio no iPhone (a contagem
 * começa sem toque) e já começa a baixar as gravações.
 */
export function primeRepVoice(studentId?: string | null): void {
  try {
    const voice = getRepVoice(studentId);
    voice.unlock();
    void voice.preload(REP_VOICE_PRIORITY);
  } catch { /* voz é opcional */ }
}
