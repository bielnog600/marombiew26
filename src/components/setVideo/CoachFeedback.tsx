import React, { useEffect, useRef, useState } from 'react';
import { Check, ChevronRight, CloudUpload, Loader2, MessageSquareText, Video } from 'lucide-react';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { formatVideoTime, parseCoachMarks, videoExpiresAt } from '@/lib/setVideo/core';
import { signedSetVideoUrl, type SetVideoReview } from '@/lib/setVideo/api';
import type { SetVideoQueueState } from '@/lib/setVideo/uploadQueue';

const YELLOW = '#F5C400';
const AMBER = '#FF9F1C';

const dateLabel = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }) : '');

/** Texto do envio do vídeo: "Enviando vídeo…" / "Vídeo enviado". */
export function uploadStatusLabel(state: SetVideoQueueState, online: boolean, now = Date.now()): string | null {
  if (state.pending > 0) return online ? 'Enviando vídeo…' : 'Vídeo guardado · envia quando tiver internet';
  if (state.lastSentAt && now - state.lastSentAt < 15_000) return 'Vídeo enviado';
  return null;
}

/** Um feedback do coach: vídeo, comentários marcados no tempo (toque pula o vídeo) e tags. */
export const CoachFeedbackView: React.FC<{ review: SetVideoReview }> = ({ review }) => {
  const [url, setUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(!review.video_deleted_at);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const marks = parseCoachMarks(review.coach_marks);

  useEffect(() => {
    let alive = true;
    if (review.video_deleted_at) { setLoading(false); return; }
    signedSetVideoUrl(review.video_path).then((u) => { if (alive) { setUrl(u); setLoading(false); } });
    return () => { alive = false; };
  }, [review.video_path, review.video_deleted_at]);

  const seek = (t: number) => {
    const v = videoRef.current;
    if (!v) return;
    try { v.currentTime = Math.max(0, t); void v.play().catch(() => {}); } catch { /* ignore */ }
  };

  return (
    <div className="space-y-3" data-testid="coach-feedback-view">
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <span>Série {review.set_number}</span>
        {review.load_kg != null && review.reps != null && <span>· {String(review.load_kg).replace('.', ',')} kg × {review.reps}</span>}
        <span>· {dateLabel(review.reviewed_at)}</span>
        {review.status === 'novo_video_pedido' && <span className="rounded-full px-2 py-0.5 text-[10px] font-bold uppercase text-black" style={{ background: AMBER }}>Novo vídeo pedido</span>}
      </div>
      {review.video_deleted_at ? (
        <p className="rounded-xl border border-border bg-secondary/40 p-3 text-sm text-muted-foreground">O vídeo foi apagado depois de 60 dias. Os comentários ficam guardados.</p>
      ) : loading ? (
        <div className="flex aspect-video items-center justify-center rounded-xl bg-black"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>
      ) : url ? (
        <video ref={videoRef} src={url} controls controlsList="noplaybackrate" onRateChange={(e) => { if (e.currentTarget.playbackRate !== 1) e.currentTarget.playbackRate = 1; }} playsInline muted preload="metadata" className="max-h-[46dvh] w-full rounded-xl bg-black" data-testid="coach-feedback-video" />
      ) : (
        <p className="rounded-xl border border-border bg-secondary/40 p-3 text-sm text-muted-foreground">Não deu para carregar o vídeo agora.</p>
      )}
      {review.tags.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {review.tags.map((t) => <span key={t} className="rounded-full border px-2 py-0.5 text-[11px] font-semibold" style={{ borderColor: YELLOW, color: YELLOW }}>{t}</span>)}
        </div>
      )}
      {marks.length > 0 && (
        <ul className="space-y-1.5">
          {marks.map((m, i) => (
            <li key={i}>
              <button type="button" onClick={() => seek(m.t)} className="flex min-h-11 w-full items-start gap-2 rounded-xl border border-border bg-secondary/40 p-2 text-left" aria-label={`Ir para ${formatVideoTime(m.t)}`}>
                <span className="shrink-0 rounded-md px-1.5 py-0.5 font-mono text-xs font-bold text-black tabular-nums" style={{ background: YELLOW }}>{formatVideoTime(m.t)}</span>
                <span className="min-w-0 flex-1 text-sm">{m.tag && <span className="font-semibold" style={{ color: YELLOW }}>{m.tag}{m.texto ? ' · ' : ''}</span>}{m.texto}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {review.coach_comment && <p className="whitespace-pre-wrap rounded-xl border border-primary/25 bg-primary/10 p-3 text-sm">{review.coach_comment}</p>}
      {(() => { const exp = videoExpiresAt(review.reviewed_at); return exp && !review.video_deleted_at ? <p className="text-[11px] text-muted-foreground">O vídeo fica disponível até {exp.toLocaleDateString('pt-BR')}.</p> : null; })()}
    </div>
  );
};

interface StripProps {
  exerciseName: string;
  requested: boolean;
  feedback: SetVideoReview[];
  uploadLabel: string | null;
}

/** Faixa do exercício no treino: selo "Coach pediu vídeo", envio do vídeo e card "Feedback do coach". */
export const SetVideoStrip: React.FC<StripProps> = ({ exerciseName, requested, feedback, uploadLabel }) => {
  const [open, setOpen] = useState(false);
  if (!requested && !feedback.length && !uploadLabel) return null;
  const latest = feedback[0];
  return (
    <div className="shrink-0 mx-4 mb-1.5 space-y-1.5" data-testid="set-video-strip">
      {(requested || uploadLabel) && (
        <div className="flex flex-wrap items-center gap-1.5">
          {requested && <span className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-black" style={{ background: AMBER }} data-testid="coach-requested-badge"><Video className="h-3 w-3" /> Coach pediu vídeo</span>}
          {uploadLabel && (
            <span className="inline-flex items-center gap-1 rounded-full border border-primary/40 px-2 py-0.5 text-[10px] font-semibold text-primary" data-testid="set-video-upload-status">
              {uploadLabel === 'Vídeo enviado' ? <Check className="h-3 w-3" /> : <CloudUpload className="h-3 w-3" />} {uploadLabel}
            </span>
          )}
        </div>
      )}
      {latest && (
        <button type="button" onClick={() => setOpen(true)} className="flex min-h-11 w-full items-center gap-2 rounded-xl border border-primary/40 bg-primary/10 px-3 py-1.5 text-left" data-testid="coach-feedback-card">
          <MessageSquareText className="h-4 w-4 shrink-0 text-primary" />
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-bold leading-tight">Feedback do coach</span>
            <span className="block truncate text-[11px] text-muted-foreground">{dateLabel(latest.reviewed_at)}{latest.tags.length ? ` · ${latest.tags.join(', ')}` : ''}{latest.status === 'novo_video_pedido' ? ' · novo vídeo pedido' : ''}</span>
          </span>
          <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
        </button>
      )}
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="bottom" className="max-h-[90dvh] overflow-y-auto rounded-t-2xl">
          <SheetHeader><SheetTitle className="text-left">Feedback do coach · {exerciseName}</SheetTitle></SheetHeader>
          <div className="space-y-6 pt-3">
            {open && feedback.slice(0, 3).map((f) => <CoachFeedbackView key={f.id} review={f} />)}
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
};
