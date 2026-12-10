/**
 * "FINALIZAR" do editor de mídia: a lista de passos e quem os executa em ordem (puro, sem rede).
 * Passo concluído nunca roda de novo; passo que falha para a fila e fica com "Tentar de novo".
 */
export type FinalizeMode = 'video' | 'still';
export type StepKey = 'upload' | 'clip' | 'cover' | 'mp4' | 'identify';
export type StepStatus = 'pending' | 'running' | 'done' | 'error' | 'skipped';
export interface FinalizeStep { key: StepKey; label: string; status: StepStatus; detail?: string; error?: string }

export const STEP_LABELS: Record<StepKey, string> = {
  upload: 'Enviando vídeo',
  clip: 'Cortando vídeo',
  cover: 'Salvando imagem',
  mp4: 'Preparando vídeo',
  identify: 'Identificando exercício',
};

/**
 * Passos na ordem: envio (só se o vídeo ainda não está no Cloudflare), corte (só se o vídeo foi cortado,
 * logo depois do envio e antes de tudo que sai do vídeo), imagem, MP4 (só no modo vídeo) e IA.
 */
export function finalizeSteps(mode: FinalizeMode, needsUpload: boolean, cut = false): FinalizeStep[] {
  const keys: StepKey[] = [...(needsUpload ? ['upload' as const] : []), ...(cut ? ['clip' as const] : []), 'cover', ...(mode === 'video' ? ['mp4' as const] : []), 'identify'];
  return keys.map((key) => ({ key, label: STEP_LABELS[key], status: 'pending' }));
}

export type StepActions = Record<StepKey, (report: (detail: string) => void) => Promise<void>>;

const settled = (s: FinalizeStep) => s.status === 'done' || s.status === 'skipped';
export const finalizeDone = (steps: readonly FinalizeStep[]) => steps.length > 0 && steps.every(settled);
export const failedStep = (steps: readonly FinalizeStep[]) => steps.find((s) => s.status === 'error') ?? null;
export const skipStep = (steps: readonly FinalizeStep[], key: StepKey): FinalizeStep[] =>
  steps.map((s) => (s.key === key && !settled(s) ? { key: s.key, label: s.label, status: 'skipped' as const } : s));

/**
 * Executa os passos que faltam, um de cada vez. Chamado de novo depois de uma falha, recomeça
 * exatamente no passo que falhou (os concluídos ficam como estão).
 */
export async function runFinalize(
  steps: readonly FinalizeStep[], actions: StepActions, onChange: (steps: FinalizeStep[]) => void,
): Promise<FinalizeStep[]> {
  let list: FinalizeStep[] = steps.map((s) => (s.status === 'error' || s.status === 'running' ? { key: s.key, label: s.label, status: 'pending' as const } : { ...s }));
  const set = (i: number, patch: Partial<FinalizeStep>) => {
    list = list.map((s, at) => (at === i ? { ...s, ...patch } : s));
    onChange(list);
  };
  for (let i = 0; i < list.length; i++) {
    if (settled(list[i])) continue;
    set(i, { status: 'running', detail: undefined, error: undefined });
    try {
      await actions[list[i].key]((detail) => { if (list[i].status === 'running') set(i, { detail }); });
      set(i, { status: 'done', detail: undefined });
    } catch (e) {
      set(i, { status: 'error', detail: undefined, error: (e as { message?: string } | null)?.message || 'Não deu certo. Tente de novo.' });
      return list;
    }
  }
  return list;
}
