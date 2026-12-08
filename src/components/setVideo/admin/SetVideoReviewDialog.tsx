import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Loader2, MessageSquarePlus, Pause, Play, Send, Trash2, Video, X } from 'lucide-react';
import { toast } from 'sonner';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { useAuth } from '@/contexts/AuthContext';
import { cn } from '@/lib/utils';
import { SET_TYPE_LABEL } from '@/lib/setTypes';
import {
  COACH_TAGS, SET_VIDEO_STATUS_LABEL, addCoachMark, formatVideoTime, parseCoachMarks, parseRepMarks, removeCoachMark,
  type CoachMark, type SetVideoStatus,
} from '@/lib/setVideo/core';
import { requestNewSetVideo, sendSetVideoFeedback, signedSetVideoUrl, type SetVideoListItem } from '@/lib/setVideo/api';

const YELLOW = '#F5C400';
const AMBER = '#FF9F1C';
const FRAME_S = 1 / 30;
const mono = 'font-mono tabular-nums';
const kg = (n: number | null) => (n == null ? '—' : `${String(n).replace('.', ',')} kg`);
const secs = (n: number | null) => (n == null ? '—' : `${n.toFixed(1).replace('.', ',')} s`);

interface Props {
  review: SetVideoListItem | null;
  onClose: () => void;
  /** Feedback enviado ou novo vídeo pedido: a lista recarrega. */
  onSaved: () => void;
}

/** Revisão do vídeo da série: player, marcas das reps, comentários no tempo, tags e resposta ao aluno. */
const SetVideoReviewDialog: React.FC<Props> = ({ review, onClose, onSaved }) => {
  const { user } = useAuth();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [paused, setPaused] = useState(true);
  const [time, setTime] = useState(0);
  const [mediaDuration, setMediaDuration] = useState<number | null>(null);
  const [rate, setRate] = useState(1);
  const [marks, setMarks] = useState<CoachMark[]>([]);
  const [tags, setTags] = useState<string[]>([]);
  const [comment, setComment] = useState('');
  const [pointText, setPointText] = useState('');
  const [pointTag, setPointTag] = useState<string | null>(null);
  const [busy, setBusy] = useState<'feedback' | 'novo' | null>(null);

  const repMarks = useMemo(() => parseRepMarks(review?.rep_marks), [review?.rep_marks]);

  useEffect(() => {
    if (!review) return;
    let alive = true;
    setUrl(null); setLoading(!review.video_deleted_at); setPaused(true); setTime(0); setMediaDuration(null); setRate(1);
    setMarks(parseCoachMarks(review.coach_marks));
    setTags(review.tags ?? []);
    setComment(review.coach_comment ?? '');
    setPointText(''); setPointTag(null);
    if (!review.video_deleted_at) signedSetVideoUrl(review.video_path).then((u) => { if (alive) { setUrl(u); setLoading(false); } });
    return () => { alive = false; };
  }, [review]);

  if (!review) return null;
  const duration = Math.max(0.1, mediaDuration ?? Number(review.duration_s ?? 0) ?? 0, ...repMarks.reps.map((r) => r.t), ...marks.map((m) => m.t));
  const pct = (t: number) => `${Math.min(100, Math.max(0, (t / duration) * 100))}%`;

  const seek = (t: number) => {
    const v = videoRef.current;
    if (!v) return;
    try { v.currentTime = Math.min(duration, Math.max(0, t)); setTime(v.currentTime); } catch { /* ignore */ }
  };
  const step = (dir: 1 | -1) => { videoRef.current?.pause(); seek((videoRef.current?.currentTime ?? time) + dir * FRAME_S); };
  const togglePlay = () => { const v = videoRef.current; if (!v) return; if (v.paused) void v.play().catch(() => {}); else v.pause(); };
  const changeRate = (r: number) => { setRate(r); if (videoRef.current) videoRef.current.playbackRate = r; };
  const addPoint = () => {
    const next = addCoachMark(marks, { t: videoRef.current?.currentTime ?? time, texto: pointText, tag: pointTag });
    if (next === marks) { toast.error('Escreva o comentário ou escolha uma tag.'); return; }
    setMarks(next); setPointText(''); setPointTag(null);
  };
  const toggleTag = (t: string) => setTags((prev) => (prev.includes(t) ? prev.filter((x) => x !== t) : [...prev, t]));

  const submit = async (kind: 'feedback' | 'novo') => {
    if (!user || busy) return;
    setBusy(kind);
    try {
      const draft = { marks, comment, tags, reviewerId: user.id };
      if (kind === 'feedback') await sendSetVideoFeedback(review, draft);
      else await requestNewSetVideo(review, draft);
      toast.success(kind === 'feedback' ? 'Feedback enviado. O aluno foi avisado.' : 'Novo vídeo pedido. O aluno foi avisado.');
      onSaved();
    } catch {
      toast.error('Não foi possível salvar. Tente de novo.');
    } finally { setBusy(null); }
  };

  const chip = (active: boolean) => cn('min-h-9 rounded-full border px-3 text-xs font-semibold transition-colors', active ? 'text-black' : 'border-white/20 text-white/75');
  const ctl = 'flex h-11 min-w-11 items-center justify-center rounded-xl bg-white/10 px-3 text-sm font-semibold text-white active:bg-white/20 disabled:opacity-40';
  const typeLabel = SET_TYPE_LABEL[(review.set_type ?? 'work') as keyof typeof SET_TYPE_LABEL] ?? 'Trabalho';

  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="flex h-[94dvh] w-[calc(100vw-1rem)] max-w-5xl flex-col gap-0 overflow-hidden border-white/10 p-0 text-white [&>button]:hidden" style={{ background: '#0B0D10' }} data-testid="set-video-review">
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-white/10 px-4 py-3">
          <div className="min-w-0">
            <DialogTitle className="truncate text-lg font-bold">{review.student_name} · {review.exercise_name}</DialogTitle>
            <DialogDescription className={cn('text-xs text-white/60', mono)}>
              Série {review.set_number} · {typeLabel} · {kg(review.load_kg)} × {review.reps ?? '—'} reps · {new Date(review.created_at).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })} · {SET_VIDEO_STATUS_LABEL[review.status as SetVideoStatus] ?? review.status}
            </DialogDescription>
          </div>
          <button type="button" aria-label="Fechar" onClick={onClose} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white/10"><X className="h-5 w-5" /></button>
        </div>

        <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 overflow-y-auto p-4 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
          <div className="space-y-3">
            {review.video_deleted_at ? (
              <p className="rounded-xl border border-white/10 bg-white/5 p-4 text-sm text-white/70">O arquivo foi apagado 60 dias depois da revisão. Os comentários ficam guardados.</p>
            ) : loading ? (
              <div className="flex aspect-video items-center justify-center rounded-xl bg-black"><Loader2 className="h-7 w-7 animate-spin" style={{ color: YELLOW }} /></div>
            ) : url ? (
              <video
                ref={videoRef} src={url} playsInline muted controls preload="auto"
                className="max-h-[52dvh] w-full rounded-xl bg-black"
                onPlay={() => setPaused(false)} onPause={() => setPaused(true)}
                onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
                onLoadedMetadata={(e) => { const d = e.currentTarget.duration; setMediaDuration(Number.isFinite(d) && d > 0 ? d : null); e.currentTarget.playbackRate = rate; }}
                data-testid="set-video-player"
              />
            ) : (
              <p className="rounded-xl border border-white/10 bg-white/5 p-4 text-sm text-white/70">Não deu para carregar o vídeo. Feche e abra de novo.</p>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <button type="button" aria-label="Voltar um quadro" onClick={() => step(-1)} disabled={!url} className={ctl}><ChevronLeft className="h-5 w-5" /></button>
              <button type="button" aria-label={paused ? 'Tocar' : 'Pausar'} onClick={togglePlay} disabled={!url} className={ctl}>{paused ? <Play className="h-5 w-5" /> : <Pause className="h-5 w-5" />}</button>
              <button type="button" aria-label="Avançar um quadro" onClick={() => step(1)} disabled={!url} className={ctl}><ChevronRight className="h-5 w-5" /></button>
              {[0.5, 1].map((r) => (
                <button key={r} type="button" aria-pressed={rate === r} onClick={() => changeRate(r)} className={ctl} style={rate === r ? { background: YELLOW, color: '#000' } : undefined}>{String(r).replace('.', ',')}x</button>
              ))}
              <span className={cn('ml-auto text-sm text-white/70', mono)} data-testid="set-video-time">{formatVideoTime(time)} / {formatVideoTime(duration)}</span>
            </div>

            {/* Linha do tempo: amarelo = rep ok, âmbar = lenta/curta, branco = comentário do coach. */}
            <div>
              <div role="slider" aria-label="Linha do tempo" aria-valuemin={0} aria-valuemax={Math.round(duration)} aria-valuenow={Math.round(time)} tabIndex={0}
                className="relative h-10 cursor-pointer rounded-lg bg-white/10"
                onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); seek(((e.clientX - r.left) / r.width) * duration); }}
                data-testid="set-video-timeline">
                <div className="absolute inset-y-0 left-0 rounded-l-lg bg-white/10" style={{ width: pct(time) }} />
                {repMarks.reps.map((r) => (
                  <button key={r.n} type="button" title={`Rep ${r.n}${r.lenta ? ' · lenta' : ''}${r.curta ? ' · curta' : ''}`} aria-label={`Rep ${r.n} em ${formatVideoTime(r.t)}`}
                    onClick={(e) => { e.stopPropagation(); seek(r.t); }}
                    className="absolute top-1 bottom-1 w-1.5 -translate-x-1/2 rounded-full" style={{ left: pct(r.t), background: r.lenta || r.curta ? AMBER : YELLOW }} data-rep-mark={r.lenta || r.curta ? 'warn' : 'ok'} />
                ))}
                {marks.map((m, i) => <span key={i} className="pointer-events-none absolute -top-1 h-3 w-3 -translate-x-1/2 rotate-45 bg-white" style={{ left: pct(m.t) }} />)}
                <span className="pointer-events-none absolute inset-y-0 w-0.5 bg-white" style={{ left: pct(time) }} />
              </div>
              <p className="mt-1 text-[11px] text-white/50">Amarelo = rep ok · âmbar = lenta ou curta · losango = comentário</p>
            </div>

            <div className="rounded-xl border border-white/10 bg-white/5 p-3" data-testid="set-video-point-form">
              <p className="mb-2 flex items-center gap-2 text-sm font-bold"><MessageSquarePlus className="h-4 w-4" style={{ color: YELLOW }} /> Comentar neste ponto <span className={cn('rounded-md px-1.5 py-0.5 text-xs text-black', mono)} style={{ background: YELLOW }}>{formatVideoTime(time)}</span></p>
              {paused ? (
                <>
                  <input aria-label="Comentário neste ponto" value={pointText} onChange={(e) => setPointText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') addPoint(); }} placeholder="Ex.: desce mais devagar aqui" maxLength={300} className="h-11 w-full rounded-xl border border-white/15 bg-black/40 px-3 text-sm outline-none focus:border-[#F5C400]" />
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {COACH_TAGS.map((t) => <button key={t} type="button" aria-pressed={pointTag === t} onClick={() => setPointTag((cur) => (cur === t ? null : t))} className={chip(pointTag === t)} style={pointTag === t ? { background: YELLOW, borderColor: YELLOW } : undefined}>{t}</button>)}
                  </div>
                  <button type="button" onClick={addPoint} className="mt-2 min-h-11 w-full rounded-xl text-sm font-bold text-black" style={{ background: YELLOW }}>Adicionar comentário em {formatVideoTime(time)}</button>
                </>
              ) : (
                <p className="text-sm text-white/60">Pause o vídeo no ponto que quer comentar.</p>
              )}
            </div>
          </div>

          <div className="space-y-3">
            {repMarks.reps.length > 0 ? (
              <div className="rounded-xl border border-white/10 bg-white/5 p-3">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <p className="text-sm font-bold">Reps contadas pelo app</p>
                  <p className={cn('text-xs text-white/70', mono)}>RIR estimado: <span style={{ color: YELLOW }}>{repMarks.rir_estimado ?? '—'}</span></p>
                </div>
                <table className={cn('w-full text-left text-xs', mono)} data-testid="set-video-rep-table">
                  <thead className="text-white/50"><tr><th className="py-1 font-medium">Rep</th><th className="font-medium">Tempo</th><th className="font-medium">Ida</th><th className="font-medium">Volta</th><th className="font-medium">Amplitude</th></tr></thead>
                  <tbody>
                    {repMarks.reps.map((r) => (
                      <tr key={r.n} className="cursor-pointer border-t border-white/5 hover:bg-white/5" onClick={() => seek(r.t)} style={r.lenta || r.curta ? { color: AMBER } : undefined}>
                        <td className="py-1.5">{r.n}{r.lenta ? ' · lenta' : ''}{r.curta ? ' · curta' : ''}</td>
                        <td>{formatVideoTime(r.t)}</td><td>{secs(r.ida)}</td><td>{secs(r.volta)}</td><td>{r.amplitude == null ? '—' : `${Math.round(r.amplitude * 100)}%`}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="rounded-xl border border-white/10 bg-white/5 p-3 text-sm text-white/60"><Video className="mr-1.5 inline h-4 w-4" />Vídeo gravado sem contagem pelo app: não há marcas de reps.</p>
            )}

            <div className="rounded-xl border border-white/10 bg-white/5 p-3">
              <p className="mb-2 text-sm font-bold">Comentários no vídeo ({marks.length})</p>
              {marks.length === 0 && <p className="text-sm text-white/55">Nenhum comentário marcado ainda.</p>}
              <ul className="space-y-1.5" data-testid="set-video-marks">
                {marks.map((m, i) => (
                  <li key={i} className="flex items-start gap-2 rounded-lg bg-black/40 p-2">
                    <button type="button" onClick={() => seek(m.t)} className={cn('shrink-0 rounded-md px-1.5 py-0.5 text-xs font-bold text-black', mono)} style={{ background: YELLOW }} aria-label={`Ir para ${formatVideoTime(m.t)}`}>{formatVideoTime(m.t)}</button>
                    <span className="min-w-0 flex-1 text-sm">{m.tag && <span className="font-semibold" style={{ color: YELLOW }}>{m.tag}{m.texto ? ' · ' : ''}</span>}{m.texto}</span>
                    <button type="button" aria-label="Remover comentário" onClick={() => setMarks((prev) => removeCoachMark(prev, i))} className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-white/50 hover:text-white"><Trash2 className="h-4 w-4" /></button>
                  </li>
                ))}
              </ul>
            </div>

            <div className="rounded-xl border border-white/10 bg-white/5 p-3">
              <p className="mb-2 text-sm font-bold">Tags</p>
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Tags rápidas">
                {COACH_TAGS.map((t) => <button key={t} type="button" aria-pressed={tags.includes(t)} onClick={() => toggleTag(t)} className={chip(tags.includes(t))} style={tags.includes(t) ? { background: YELLOW, borderColor: YELLOW } : undefined}>{t}</button>)}
              </div>
              <label className="mt-3 block text-sm font-bold" htmlFor="set-video-comment">Comentário geral</label>
              <textarea id="set-video-comment" value={comment} onChange={(e) => setComment(e.target.value)} rows={3} maxLength={1500} placeholder="O que o aluno deve ajustar na próxima série" className="mt-1 w-full rounded-xl border border-white/15 bg-black/40 p-3 text-sm outline-none focus:border-[#F5C400]" />
            </div>
          </div>
        </div>

        <div className="flex shrink-0 flex-col gap-2 border-t border-white/10 p-3 sm:flex-row">
          <button type="button" onClick={() => void submit('novo')} disabled={!!busy} className="flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl border text-sm font-bold disabled:opacity-50" style={{ borderColor: AMBER, color: AMBER }}>
            {busy === 'novo' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Video className="h-4 w-4" />} Pedir novo vídeo
          </button>
          <button type="button" onClick={() => void submit('feedback')} disabled={!!busy} className="flex min-h-12 flex-[1.4] items-center justify-center gap-2 rounded-xl text-sm font-bold text-black disabled:opacity-50" style={{ background: YELLOW }}>
            {busy === 'feedback' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />} Enviar feedback
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default SetVideoReviewDialog;
