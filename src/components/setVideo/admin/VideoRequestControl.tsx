import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { Video } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/AuthContext';
import { exerciseKey } from '@/lib/setVideo/core';
import { cancelVideoRequest, listOpenVideoRequests, requestVideo, type VideoRequest } from '@/lib/setVideo/api';

interface Ctx { open: Map<string, VideoRequest>; toggle: (exerciseName: string) => Promise<void> }
const VideoRequestContext = createContext<Ctx | null>(null);

/** Na ficha do aluno: os pedidos de vídeo abertos e a ação "Pedir vídeo" para o editor de treino. */
export const VideoRequestProvider: React.FC<{ studentId: string; children: React.ReactNode }> = ({ studentId, children }) => {
  const { user } = useAuth();
  const [rows, setRows] = useState<VideoRequest[]>([]);
  const load = useCallback(async () => { try { setRows(await listOpenVideoRequests(studentId)); } catch { /* fica como estava */ } }, [studentId]);
  useEffect(() => { void load(); }, [load]);

  const open = useMemo(() => new Map(rows.map((r) => [r.exercise_key, r])), [rows]);
  const toggle = useCallback(async (exerciseName: string) => {
    const existing = open.get(exerciseKey(exerciseName));
    try {
      if (existing) { await cancelVideoRequest(existing.id); toast.success('Pedido de vídeo cancelado.'); }
      else { await requestVideo(studentId, exerciseName, null, user?.id ?? null); toast.success(`Vídeo pedido: ${exerciseName}. O aluno vê o selo no exercício.`); }
      await load();
    } catch { toast.error('Não foi possível salvar o pedido de vídeo.'); }
  }, [open, studentId, user?.id, load]);

  return <VideoRequestContext.Provider value={useMemo(() => ({ open, toggle }), [open, toggle])}>{children}</VideoRequestContext.Provider>;
};

/** "Pedir vídeo" em cada exercício do editor (só aparece dentro da ficha de um aluno). */
export const VideoRequestButton: React.FC<{ exerciseName: string }> = ({ exerciseName }) => {
  const ctx = useContext(VideoRequestContext);
  const [busy, setBusy] = useState(false);
  if (!ctx || !exerciseKey(exerciseName)) return null;
  const asked = ctx.open.has(exerciseKey(exerciseName));
  return (
    <button
      type="button" aria-pressed={asked} disabled={busy}
      onClick={async () => { setBusy(true); try { await ctx.toggle(exerciseName); } finally { setBusy(false); } }}
      className={`inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-xs font-semibold disabled:opacity-50 ${asked ? 'border-[#FF9F1C] bg-[#FF9F1C]/15 text-[#FF9F1C]' : 'border-border text-muted-foreground hover:text-foreground'}`}
      data-testid="video-request-button"
    >
      <Video className="h-3.5 w-3.5" /> {asked ? 'Vídeo pedido · cancelar' : 'Pedir vídeo'}
    </button>
  );
};
