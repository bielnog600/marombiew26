import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { ArrowDown, ArrowUp, Crop, GripVertical, Loader2, Pause, Play, Plus, Trash2, Video } from 'lucide-react';
import { toast } from 'sonner';
import { formatBytes, formatClock, formatSeconds, type CropRect } from '@/lib/exerciseMedia/core';
import { loopRecordingMime, seekTo } from '@/lib/exerciseMedia/capture';
import {
  DEFAULT_MERGE_FORMAT, MERGE_FORMATS, MERGE_FORMAT_KEYS, MERGE_LABEL_HINTS, MERGE_MAX_CLIPS, MERGE_MAX_S, MERGE_MIN_CLIPS,
  applyMergeFormat, checkMerge, cleanMergeLabel, clipLength, mergeAspect, mergeFileName, mergeSegments, moveClip, newMergeClip,
  reorderClips, setClipEnd, setClipStart, type MergeClip, type MergeFormat,
} from '@/lib/exerciseMedia/merge';
import { drawMergeFrame, recordMerged } from '@/lib/exerciseMedia/mergeRecord';
import { CropFrame, TrimStrip } from './CropFrame';

const YELLOW = '#F5C400';
const THUMBS = 10;
const anton: React.CSSProperties = { fontFamily: "'Anton', 'Inter', sans-serif", letterSpacing: '0.02em' };

interface Clip extends MergeClip { file: File; url: string; thumbs: string[] }
interface Result { file: File; url: string; size: number; ext: string }

export interface MergeVideosDialogProps {
  open: boolean;
  onClose: () => void;
  exerciseName: string;
  /** Envia o vídeo final pelo mesmo fluxo do cadastro e grava no exercício. */
  onSave: (file: File, onProgress: (percent: number) => void) => Promise<void>;
  /** Abre o editor de corte com o vídeo novo. */
  onOpenEditor: (file: File) => void;
}

function probe(url: string): Promise<{ duration: number; width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const v = document.createElement('video');
    v.preload = 'metadata'; v.muted = true; v.playsInline = true;
    const timer = setTimeout(() => reject(new Error('timeout')), 15000);
    v.onloadedmetadata = () => {
      clearTimeout(timer);
      if (!v.videoWidth || !Number.isFinite(v.duration) || v.duration <= 0) return reject(new Error('invalid'));
      resolve({ duration: v.duration, width: v.videoWidth, height: v.videoHeight });
    };
    v.onerror = () => { clearTimeout(timer); reject(new Error('unsupported')); };
    v.src = url;
  });
}

async function makeThumbs(url: string, duration: number, alive: () => boolean, onThumb: (list: string[]) => void) {
  const v = document.createElement('video');
  v.preload = 'auto'; v.muted = true; v.playsInline = true; v.src = url;
  await new Promise<void>((r) => { v.onloadeddata = () => r(); v.onerror = () => r(); setTimeout(r, 8000); });
  if (!v.videoWidth) return;
  const canvas = document.createElement('canvas');
  canvas.height = 54;
  canvas.width = Math.round((54 * v.videoWidth) / v.videoHeight);
  const ctx = canvas.getContext('2d');
  const out: string[] = [];
  for (let i = 0; i < THUMBS && ctx; i++) {
    if (!alive()) break;
    await seekTo(v, ((i + 0.5) / THUMBS) * duration);
    try { ctx.drawImage(v, 0, 0, canvas.width, canvas.height); out.push(canvas.toDataURL('image/jpeg', 0.6)); } catch { break; }
    onThumb([...out]);
  }
  v.removeAttribute('src'); v.load();
}

export function MergeVideosDialog({ open, onClose, exerciseName, onSave, onOpenEditor }: MergeVideosDialogProps) {
  const [supported] = useState(() => !!loopRecordingMime());
  const [clips, setClips] = useState<Clip[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [format, setFormat] = useState<MergeFormat>(DEFAULT_MERGE_FORMAT);
  const [showLabels, setShowLabels] = useState(true);
  const [adding, setAdding] = useState(false);
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [recording, setRecording] = useState(false);
  const [progress, setProgress] = useState(0);
  const [result, setResult] = useState<Result | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploadPct, setUploadPct] = useState(0);
  const [savedOk, setSavedOk] = useState(false);

  const fileRef = useRef<HTMLInputElement>(null);
  const stageVideo = useRef<HTMLVideoElement>(null);
  const previewRef = useRef<HTMLCanvasElement>(null);
  const workVideos = useRef(new Map<string, HTMLVideoElement>());
  const cancel = useRef({ cancelled: false });
  const dragFrom = useRef<number | null>(null);
  const alive = useRef(true);
  const urls = useRef<string[]>([]);

  const selected = clips.find((c) => c.id === selectedId) ?? clips[0] ?? null;
  const live = useRef({ selected, showLabels });
  live.current = { selected, showLabels };

  const reset = useCallback(() => {
    cancel.current.cancelled = true;
    urls.current.forEach((u) => URL.revokeObjectURL(u));
    urls.current = [];
    setClips([]); setSelectedId(null); setFormat(DEFAULT_MERGE_FORMAT); setShowLabels(true);
    setRecording(false); setProgress(0); setResult(null); setSaving(false); setUploadPct(0); setSavedOk(false);
  }, []);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useEffect(() => { if (!open) reset(); }, [open, reset]);

  // Relógio do clipe selecionado + prévia do quadro final (recorte e rótulo).
  useEffect(() => {
    if (!open || result) return;
    let raf = 0;
    const tick = () => {
      const v = stageVideo.current;
      const { selected: clip, showLabels: labels } = live.current;
      if (v && clip) {
        if (!v.paused && v.currentTime >= clip.trim.end) { v.pause(); v.currentTime = clip.trim.start; }
        setTime((prev) => (Math.abs(prev - v.currentTime) > 0.004 ? v.currentTime : prev));
        const canvas = previewRef.current;
        const ctx = canvas?.getContext('2d');
        if (canvas && ctx && v.readyState >= 2) drawMergeFrame(ctx, v, clip.crop, labels ? clip.label.trim() : '', canvas.width, canvas.height);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [open, result]);

  const patchClip = (id: string, fn: (c: Clip) => Clip) => setClips((list) => list.map((c) => (c.id === id ? fn(c) : c)));

  const addFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    const room = MERGE_MAX_CLIPS - clips.length;
    if (!files.length || room <= 0) return;
    if (files.length > room) toast.info(`No máximo ${MERGE_MAX_CLIPS} vídeos.`);
    setAdding(true);
    const added: Clip[] = [];
    for (const file of files.slice(0, room)) {
      const url = URL.createObjectURL(file);
      try {
        const meta = await probe(url);
        urls.current.push(url);
        added.push({ ...newMergeClip(crypto.randomUUID(), file.name, meta, format), file, url, thumbs: [] });
      } catch {
        URL.revokeObjectURL(url);
        toast.error(`Não consegui abrir "${file.name}" neste navegador. Use MP4.`);
      }
    }
    if (!alive.current) return;
    setAdding(false);
    if (!added.length) return;
    setClips((list) => [...list, ...added]);
    setSelectedId((id) => id ?? added[0].id);
    for (const clip of added) {
      void makeThumbs(clip.url, clip.duration, () => alive.current, (thumbs) => patchClip(clip.id, (c) => ({ ...c, thumbs })));
    }
  };

  const removeClip = (id: string) => {
    setClips((list) => list.filter((c) => c.id !== id));
    setSelectedId((cur) => (cur === id ? null : cur));
  };
  const changeFormat = (key: MergeFormat) => {
    setFormat(key);
    setClips((list) => applyMergeFormat(list, key).map((c, i) => ({ ...list[i], crop: c.crop })));
  };

  const seek = (t: number) => {
    const v = stageVideo.current;
    if (v && selected) v.currentTime = Math.min(Math.max(0, t), Math.max(0, selected.duration - 0.001));
  };
  const togglePlay = () => {
    const v = stageVideo.current;
    if (!v || !selected) return;
    if (!v.paused) return v.pause();
    if (v.currentTime < selected.trim.start || v.currentTime >= selected.trim.end - 0.05) v.currentTime = selected.trim.start;
    v.play().catch(() => {});
  };
  const trimStart = (t: number) => { if (!selected) return; stageVideo.current?.pause(); const next = setClipStart(selected, t); patchClip(selected.id, (c) => ({ ...c, trim: next.trim })); seek(next.trim.start); };
  const trimEnd = (t: number) => { if (!selected) return; stageVideo.current?.pause(); const next = setClipEnd(selected, t); patchClip(selected.id, (c) => ({ ...c, trim: next.trim })); seek(next.trim.end); };

  const check = checkMerge(clips);
  const size = MERGE_FORMATS[format];

  const generate = async () => {
    if (!check.ok || recording) return;
    stageVideo.current?.pause();
    cancel.current = { cancelled: false };
    const signal = cancel.current;
    setRecording(true);
    setProgress(0);
    try {
      const segments = mergeSegments(clips, showLabels);
      const inputs = clips.map((clip, i) => {
        const video = workVideos.current.get(clip.id);
        if (!video || !video.videoWidth) throw new Error('Os vídeos ainda estão carregando. Tente de novo em instantes.');
        return { video, crop: clip.crop as CropRect, segment: segments[i] };
      });
      const { blob, ext } = await recordMerged(inputs, format, (f) => alive.current && setProgress(f), signal);
      if (!alive.current || signal.cancelled) return;
      const file = new File([blob], mergeFileName(exerciseName, ext), { type: blob.type });
      const url = URL.createObjectURL(file);
      urls.current.push(url);
      setResult({ file, url, size: blob.size, ext });
    } catch (e) {
      if (!signal.cancelled) toast.error((e as Error)?.message || 'Não deu certo. Tente de novo.');
    } finally {
      if (alive.current) setRecording(false);
    }
  };

  const save = async () => {
    if (!result || saving) return;
    setSaving(true);
    setUploadPct(0);
    try {
      await onSave(result.file, (p) => alive.current && setUploadPct(p));
      if (alive.current) setSavedOk(true);
      // Vídeo salvo: segue direto para o editor de mídia (capa, vídeo no lugar da imagem e IA).
      onOpenEditor(result.file);
    } catch (e) {
      toast.error((e as Error)?.message || 'Erro no envio do vídeo.');
    } finally {
      if (alive.current) setSaving(false);
    }
  };

  const busy = recording || saving || adding;
  const iconBtn = 'flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-[#2B2F37] bg-[#111318] text-white hover:border-white/40 disabled:opacity-30';
  const previewW = format === '9:16' ? 180 : 320;
  const previewH = Math.round(previewW / mergeAspect(format));

  return (
    <Dialog open={open} onOpenChange={(o) => !o && !recording && !saving && onClose()}>
      <DialogContent
        className="left-0 top-0 block h-[100dvh] w-screen max-w-none translate-x-0 translate-y-0 gap-0 overflow-y-auto rounded-none border-[#23262D] bg-[#0B0D10] p-0 text-white sm:rounded-none md:left-1/2 md:top-1/2 md:h-auto md:max-h-[94vh] md:w-[min(1180px,96vw)] md:-translate-x-1/2 md:-translate-y-1/2 md:rounded-2xl"
        onPointerDownOutside={(e) => e.preventDefault()}
      >
        <div className="border-b border-[#23262D] px-4 py-3 pr-12 md:px-6">
          <p className="text-[10px] font-semibold uppercase tracking-[0.2em]" style={{ color: YELLOW }}>Juntar vídeos</p>
          <DialogTitle className="truncate text-2xl font-normal uppercase leading-tight md:text-3xl" style={anton}>{exerciseName || 'Exercício'}</DialogTitle>
          <DialogDescription className="sr-only">Junte de 2 a 4 ângulos num só vídeo do exercício, sem som.</DialogDescription>
        </div>

        {/* Vídeos auxiliares: um por clipe, usados na gravação. */}
        {clips.map((c) => (
          <video
            key={c.id}
            ref={(el) => { if (el) workVideos.current.set(c.id, el); else workVideos.current.delete(c.id); }}
            src={c.url}
            muted
            playsInline
            preload="auto"
            aria-hidden
            className="pointer-events-none fixed left-0 top-0 h-px w-px opacity-0"
          />
        ))}
        <input ref={fileRef} type="file" accept="video/*,.mov,.mp4,.m4v,.webm" multiple className="hidden" onChange={addFiles} />

        {!supported ? (
          <div className="flex min-h-[280px] items-center justify-center p-8 text-center">
            <p className="max-w-sm rounded-lg border border-[#FF9F1C]/40 bg-[#FF9F1C]/10 px-4 py-3 text-sm text-[#FFB95A]" data-testid="merge-unsupported">
              Use no computador (Chrome) para juntar vídeos.
            </p>
          </div>
        ) : result ? (
          <div className="grid gap-0 md:grid-cols-[minmax(0,1fr)_360px]">
            <div className="flex justify-center bg-black p-4">
              <video src={result.url} controls muted loop playsInline autoPlay className="max-h-[70vh] rounded-lg" style={{ aspectRatio: `${size.width} / ${size.height}` }} data-testid="merge-result" />
            </div>
            <aside className="space-y-4 border-t border-[#23262D] bg-[#111318] p-4 md:border-l md:border-t-0 md:p-6">
              <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-white/50">Vídeo pronto</p>
              <p className="font-mono text-xs tabular-nums" style={{ color: YELLOW }} data-testid="merge-result-info">
                {size.width}×{size.height} · {formatSeconds(check.total)} · {formatBytes(result.size)} · {result.ext.toUpperCase()}
              </p>
              {savedOk ? (
                <>
                  <p className="text-sm text-white/80">Vídeo salvo como vídeo do exercício. O Cloudflare pode levar alguns segundos para processar.</p>
                  <button type="button" onClick={() => onOpenEditor(result.file)} className="flex h-14 w-full items-center justify-center gap-2 rounded-xl text-base font-bold text-black" style={{ ...anton, background: YELLOW }}>
                    <Crop className="h-5 w-5" /> ABRIR EDITOR DE MÍDIA
                  </button>
                  <p className="text-xs text-white/50">No editor você escolhe a capa e toca em FINALIZAR.</p>
                  <button type="button" onClick={onClose} className="h-11 w-full rounded-lg border border-[#2B2F37] text-sm font-semibold text-white/80">Fechar</button>
                </>
              ) : (
                <>
                  <button type="button" onClick={save} disabled={saving} className="flex h-14 w-full items-center justify-center gap-2 rounded-xl text-base font-bold text-black disabled:opacity-60" style={{ ...anton, background: YELLOW }}>
                    {saving ? <><Loader2 className="h-5 w-5 animate-spin" /> ENVIANDO {uploadPct}%</> : 'SALVAR COMO VÍDEO DO EXERCÍCIO'}
                  </button>
                  <p className="text-xs text-white/50">Substitui o vídeo atual do exercício. A imagem e o loop não mudam.</p>
                  <button type="button" disabled={saving} onClick={() => setResult(null)} className="h-11 w-full rounded-lg border border-[#2B2F37] text-sm font-semibold text-white/80 disabled:opacity-40">Voltar e ajustar</button>
                </>
              )}
            </aside>
          </div>
        ) : clips.length === 0 ? (
          <div className="flex min-h-[320px] flex-col items-center justify-center gap-4 p-8 text-center">
            <Video className="h-10 w-10 text-white/40" />
            <p className="max-w-sm text-sm text-white/70">Escolha de {MERGE_MIN_CLIPS} a {MERGE_MAX_CLIPS} vídeos do mesmo exercício (ex.: lado, costas, frente). Eles viram um só vídeo, sem som.</p>
            <button type="button" onClick={() => fileRef.current?.click()} disabled={adding} className="flex h-12 items-center gap-2 rounded-xl px-6 text-sm font-bold text-black disabled:opacity-60" style={{ background: YELLOW }}>
              {adding && <Loader2 className="h-4 w-4 animate-spin" />} ESCOLHER VÍDEOS
            </button>
          </div>
        ) : (
          <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-0 md:grid-cols-[minmax(0,1fr)_380px]">
            <div className="min-w-0 space-y-4 p-4 md:p-6">
              {selected && (
                <>
                  <div className="flex justify-center rounded-xl bg-black">
                    <CropFrame
                      videoW={selected.width}
                      videoH={selected.height}
                      aspect={mergeAspect(format)}
                      crop={selected.crop}
                      disabled={busy}
                      onChange={(crop) => patchClip(selected.id, (c) => ({ ...c, crop }))}
                    >
                      <video
                        key={selected.id}
                        ref={stageVideo}
                        src={selected.url}
                        muted
                        playsInline
                        preload="auto"
                        onLoadedData={(e) => { e.currentTarget.currentTime = selected.trim.start; }}
                        onPlay={() => setPlaying(true)}
                        onPause={() => setPlaying(false)}
                        className="pointer-events-none absolute inset-0 h-full w-full"
                      />
                    </CropFrame>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button type="button" className={iconBtn} onClick={togglePlay} disabled={busy} aria-label={playing ? 'Pausar' : 'Tocar'} style={{ borderColor: YELLOW, color: YELLOW }}>
                      {playing ? <Pause className="h-5 w-5" /> : <Play className="ml-0.5 h-5 w-5" />}
                    </button>
                    <span className="font-mono text-sm tabular-nums">{formatClock(time)} <span className="text-white/40">/ {formatClock(selected.duration)}</span></span>
                    <div className="ml-auto flex items-center gap-4 font-mono text-xs tabular-nums">
                      <span><span className="text-white/45">Início </span>{formatClock(selected.trim.start)}</span>
                      <span><span className="text-white/45">Fim </span>{formatClock(selected.trim.end)}</span>
                      <span style={{ color: YELLOW }} data-testid="merge-clip-length">Corte {formatSeconds(clipLength(selected))}</span>
                    </div>
                  </div>
                  <TrimStrip
                    duration={selected.duration}
                    start={selected.trim.start}
                    end={selected.trim.end}
                    time={time}
                    thumbs={selected.thumbs}
                    slots={THUMBS}
                    disabled={busy}
                    onStart={trimStart}
                    onEnd={trimEnd}
                    onSeek={(t) => { stageVideo.current?.pause(); seek(t); }}
                  />
                  <p className="text-xs text-white/50">Arraste as alças para cortar o início e o fim deste ângulo, e a moldura amarela para enquadrar.</p>
                </>
              )}
            </div>

            <aside className="min-w-0 space-y-4 border-t border-[#23262D] bg-[#111318] p-4 md:border-l md:border-t-0 md:p-6">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-white/50">Ordem dos ângulos</p>
                <div className="flex gap-1 rounded-lg border border-[#23262D] bg-[#0B0D10] p-1">
                  {MERGE_FORMAT_KEYS.map((key) => (
                    <button key={key} type="button" aria-pressed={format === key} disabled={busy} onClick={() => changeFormat(key)}
                      className={`h-9 rounded-md px-3 font-mono text-xs font-bold ${format === key ? 'text-black' : 'text-white/70'}`} style={format === key ? { background: YELLOW } : undefined}>
                      {key}
                    </button>
                  ))}
                </div>
              </div>

              <ol className="space-y-2" data-testid="merge-list">
                {clips.map((clip, i) => (
                  <li
                    key={clip.id}
                    draggable={!busy}
                    onDragStart={() => { dragFrom.current = i; }}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => { e.preventDefault(); if (dragFrom.current !== null) setClips((list) => reorderClips(list, dragFrom.current!, i)); dragFrom.current = null; }}
                    onClick={() => setSelectedId(clip.id)}
                    className="cursor-pointer rounded-xl border bg-[#0B0D10] p-2"
                    style={{ borderColor: selected?.id === clip.id ? YELLOW : '#23262D' }}
                  >
                    <div className="flex items-center gap-2">
                      <GripVertical className="hidden h-4 w-4 shrink-0 cursor-grab text-white/30 md:block" />
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded font-mono text-xs font-bold text-black" style={{ background: YELLOW }}>{i + 1}</span>
                      <div className="h-11 w-11 shrink-0 rounded bg-[#15181D] bg-cover bg-center" style={clip.thumbs[0] ? { backgroundImage: `url(${clip.thumbs[Math.min(clip.thumbs.length - 1, 4)]})` } : undefined} />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs text-white/80">{clip.name}</p>
                        <p className="font-mono text-[11px] tabular-nums text-white/50">{formatSeconds(clipLength(clip))}</p>
                      </div>
                      <button type="button" className={iconBtn} aria-label={`Subir vídeo ${i + 1}`} disabled={busy || i === 0} onClick={(e) => { e.stopPropagation(); setClips((l) => moveClip(l, i, -1)); }}><ArrowUp className="h-4 w-4" /></button>
                      <button type="button" className={iconBtn} aria-label={`Descer vídeo ${i + 1}`} disabled={busy || i === clips.length - 1} onClick={(e) => { e.stopPropagation(); setClips((l) => moveClip(l, i, 1)); }}><ArrowDown className="h-4 w-4" /></button>
                      <button type="button" className={`${iconBtn} text-[#FF7A7A]`} aria-label={`Remover vídeo ${i + 1}`} disabled={busy} onClick={(e) => { e.stopPropagation(); removeClip(clip.id); }}><Trash2 className="h-4 w-4" /></button>
                    </div>
                    <input
                      value={clip.label}
                      onChange={(e) => patchClip(clip.id, (c) => ({ ...c, label: cleanMergeLabel(e.target.value) }))}
                      onClick={(e) => e.stopPropagation()}
                      disabled={busy || !showLabels}
                      list="merge-label-hints"
                      placeholder="Rótulo (opcional): LADO, COSTAS, FRENTE"
                      aria-label={`Rótulo do vídeo ${i + 1}`}
                      className="mt-2 h-10 w-full rounded-lg border border-[#2B2F37] bg-[#111318] px-3 text-xs uppercase text-white placeholder:normal-case placeholder:text-white/30 disabled:opacity-40"
                    />
                  </li>
                ))}
              </ol>
              <datalist id="merge-label-hints">{MERGE_LABEL_HINTS.map((h) => <option key={h} value={h} />)}</datalist>

              {clips.length < MERGE_MAX_CLIPS && (
                <button type="button" onClick={() => fileRef.current?.click()} disabled={busy} className="flex h-11 w-full items-center justify-center gap-2 rounded-lg border border-dashed border-[#2B2F37] text-xs font-semibold text-white/80 disabled:opacity-40">
                  {adding ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />} Adicionar vídeo
                </button>
              )}

              <label className="flex h-11 cursor-pointer items-center justify-between gap-3 rounded-lg border border-[#23262D] bg-[#0B0D10] px-3 text-xs font-semibold">
                Mostrar rótulos no vídeo
                <input type="checkbox" checked={showLabels} disabled={busy} onChange={(e) => setShowLabels(e.target.checked)} className="h-5 w-5 accent-[#F5C400]" />
              </label>

              <div className="flex items-center gap-3">
                <canvas ref={previewRef} width={previewW * 2} height={previewH * 2} className="shrink-0 rounded-lg bg-black" style={{ width: format === '9:16' ? 72 : 128, aspectRatio: `${size.width} / ${size.height}` }} data-testid="merge-preview" />
                <div className="min-w-0 text-xs text-white/60">
                  <p className="font-mono tabular-nums" style={{ color: check.problem === 'longo' ? '#FF9F1C' : YELLOW }} data-testid="merge-total">
                    Total {formatSeconds(check.total)} / {MERGE_MAX_S} s
                  </p>
                  <p>Saída {size.width}×{size.height}, sem som, corte seco entre os ângulos.</p>
                </div>
              </div>

              {!check.ok && <p className="rounded-lg border border-[#FF9F1C]/40 bg-[#FF9F1C]/10 px-3 py-2 text-xs text-[#FFB95A]" data-testid="merge-problem">{check.message}</p>}

              <button type="button" onClick={generate} disabled={!check.ok || busy} className="flex h-14 w-full items-center justify-center gap-2 rounded-xl text-base font-bold text-black disabled:opacity-50" style={{ ...anton, background: YELLOW }}>
                {recording ? <><Loader2 className="h-5 w-5 animate-spin" /> JUNTANDO… {Math.round(progress * 100)}%</> : 'JUNTAR VÍDEOS'}
              </button>
              {recording && (
                <div className="h-1.5 overflow-hidden rounded bg-[#23262D]"><div className="h-full" style={{ width: `${Math.round(progress * 100)}%`, background: YELLOW }} /></div>
              )}
              <p className="text-xs text-white/50">
                {recording
                  ? `Leva o tempo real do vídeo final (cerca de ${Math.ceil(check.total)} s). Deixe esta aba aberta e na frente.`
                  : `Juntar leva o tempo real do vídeo final${check.total > 0 ? ` (cerca de ${Math.ceil(check.total)} s)` : ''}: cada ângulo é tocado e gravado no navegador.`}
              </p>
              {recording && (
                <button type="button" onClick={() => { cancel.current.cancelled = true; }} className="h-11 w-full rounded-lg border border-[#2B2F37] text-sm font-semibold text-white/80">Cancelar</button>
              )}
            </aside>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

export default MergeVideosDialog;
