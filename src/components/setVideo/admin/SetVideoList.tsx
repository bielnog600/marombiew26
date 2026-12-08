import React, { useCallback, useEffect, useState } from 'react';
import { ChevronRight, Video } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { SET_TYPE_LABEL } from '@/lib/setTypes';
import { SET_VIDEO_STATUS_LABEL, type SetVideoStatus } from '@/lib/setVideo/core';
import { listSetVideos, type SetVideoListItem } from '@/lib/setVideo/api';
import { SET_VIDEOS_CHANGED } from '@/hooks/usePendingSetVideos';
import SetVideoReviewDialog from './SetVideoReviewDialog';

type Filter = 'pendentes' | 'revisados';
const STATUS_CLASS: Record<SetVideoStatus, string> = {
  pendente: 'bg-primary text-primary-foreground',
  revisado: 'bg-chart-3/20 text-chart-3',
  novo_video_pedido: 'bg-[#FF9F1C]/20 text-[#FF9F1C]',
};
const kg = (n: number | null) => (n == null ? '—' : `${String(n).replace('.', ',')} kg`);

/** Lista dos vídeos de série (todos os alunos, ou só o aluno da ficha) com filtro Pendentes/Revisados. */
const SetVideoList: React.FC<{ studentId?: string; title?: string }> = ({ studentId, title }) => {
  const [filter, setFilter] = useState<Filter>('pendentes');
  const [rows, setRows] = useState<SetVideoListItem[] | null>(null);
  const [error, setError] = useState(false);
  const [open, setOpen] = useState<SetVideoListItem | null>(null);

  const load = useCallback(async () => {
    setError(false);
    try { setRows(await listSetVideos({ filter, studentId })); } catch { setError(true); setRows([]); }
  }, [filter, studentId]);
  useEffect(() => { setRows(null); void load(); }, [load]);

  return (
    <Card className="glass-card" data-testid="set-video-list">
      <CardContent className="space-y-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 text-base font-bold"><Video className="h-4 w-4 text-primary" /> {title ?? 'Vídeos das séries'}</h3>
          <div className="flex gap-2" role="group" aria-label="Filtro dos vídeos">
            {(['pendentes', 'revisados'] as const).map((f) => (
              <Button key={f} size="sm" variant={filter === f ? 'default' : 'outline'} aria-pressed={filter === f} onClick={() => setFilter(f)}>{f === 'pendentes' ? 'Pendentes' : 'Revisados'}</Button>
            ))}
          </div>
        </div>
        {rows == null ? (
          <div className="space-y-2">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-16 w-full rounded-xl" />)}</div>
        ) : error ? (
          <div className="rounded-xl border border-destructive/40 p-3 text-sm">Não foi possível carregar os vídeos. <button type="button" className="underline" onClick={() => void load()}>Tentar de novo</button></div>
        ) : rows.length === 0 ? (
          <p className="rounded-xl border border-border p-4 text-center text-sm text-muted-foreground">{filter === 'pendentes' ? 'Nenhum vídeo esperando revisão.' : 'Nenhum vídeo revisado ainda.'}</p>
        ) : (
          <ul className="space-y-2">
            {rows.map((r) => {
              const status = r.status as SetVideoStatus;
              const type = SET_TYPE_LABEL[(r.set_type ?? 'work') as keyof typeof SET_TYPE_LABEL] ?? 'Trabalho';
              return (
                <li key={r.id}>
                  <button type="button" onClick={() => setOpen(r)} className="flex w-full items-center gap-3 rounded-xl border border-border bg-card/40 p-3 text-left hover:border-primary/50" data-testid="set-video-row">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/15 text-primary"><Video className="h-5 w-5" /></span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold">{studentId ? r.exercise_name : `${r.student_name} · ${r.exercise_name}`}</span>
                      <span className="block truncate text-xs text-muted-foreground tabular-nums">
                        Série {r.set_number} · {type} · {kg(r.load_kg)} × {r.reps ?? '—'} · {new Date(r.created_at).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}
                      </span>
                    </span>
                    <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${STATUS_CLASS[status] ?? ''}`}>{SET_VIDEO_STATUS_LABEL[status] ?? r.status}</span>
                    <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>
      <SetVideoReviewDialog
        review={open}
        onClose={() => setOpen(null)}
        onSaved={() => { setOpen(null); window.dispatchEvent(new Event(SET_VIDEOS_CHANGED)); void load(); }}
      />
    </Card>
  );
};

export default SetVideoList;
