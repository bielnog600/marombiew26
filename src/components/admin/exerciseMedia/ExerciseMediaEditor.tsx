import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { ChevronLeft, ChevronRight, Film, ImageIcon, Layers, Loader2, Pause, Play, Sparkles, Trash2, Upload } from 'lucide-react';
import { toast } from 'sonner';
import {
  ASPECTS, ASPECT_KEYS, DEFAULT_ASPECT, FRAME_S, MAX_LOOP_S, MIN_LOOP_S,
  defaultCoverTime, defaultCrop, defaultTrim, formatBytes, formatClock, formatSeconds, loopExt, moveCrop,
  resizeCrop, setTrimEnd, setTrimStart, stepFrame, trimLength, trimValid, zoomCrop,
  type AspectKey, type Corner, type CropRect, type Trim,
} from '@/lib/exerciseMedia/core';
import {
  attachSource, captureStill, deleteLoopFile, loopRecordingMime, paintCrop, recordLoop, saveExerciseMedia,
  seekTo, uploadLoop, uploadStill, type EditorSource, type MediaPatch,
} from '@/lib/exerciseMedia/capture';

const YELLOW = '#F5C400';
const THUMBS = 12;
const anton: React.CSSProperties = { fontFamily: "'Anton', 'Inter', sans-serif", letterSpacing: '0.02em' };

export interface ExerciseMediaEditorProps {
  open: boolean;
  onClose: () => void;
  /** Exercício já salvo: o editor grava direto nele. Sem id (exercício novo), só devolve os valores. */
  exerciseId?: string | null;
  exerciseName: string;
  /** Vídeo a recortar; null abre pedindo o arquivo. */
  source: EditorSource | null;
  /** Loop que o exercício já tem. */
  loopUrl?: string | null;
  onChange: (patch: MediaPatch) => void;
  /** "Identificar com IA": recebe a captura do recorte do quadro atual (null sem vídeo aberto). */
  onIdentify?: (grabFrame: (() => Promise<Blob>) | null) => void;
  /** Abre "Juntar vídeos". */
  onMerge?: () => void;
}

const errorText = (e: unknown): string => {
  const err = e as { name?: string; message?: string } | null;
  if (err?.name === 'SecurityError') return 'Este navegador não deixa recortar o vídeo já hospedado. Escolha o arquivo do vídeo no aparelho.';
  return err?.message || 'Não deu certo. Tente de novo.';
};

export function ExerciseMediaEditor({ open, onClose, source, onIdentify, onMerge, ...rest }: ExerciseMediaEditorProps) {
  const [picked, setPicked] = useState<EditorSource | null>(null);
  /** Captura do recorte atual, registrada pelo corpo do editor enquanto há vídeo aberto. */
  const grabRef = useRef<(() => Promise<Blob>) | null>(null);
  const headerBtn = 'flex h-10 shrink-0 items-center gap-2 rounded-lg border border-[#2B2F37] bg-[#111318] px-3 text-xs font-semibold text-white/80 hover:text-white';
  const fileRef = useRef<HTMLInputElement>(null);
  useEffect(() => { if (!open) setPicked(null); }, [open]);
  const active = picked ?? source;
  const sourceKey = !active ? 'none' : active.kind === 'file' ? `file:${active.file.name}:${active.file.size}:${active.file.lastModified}` : `stream:${active.id}`;

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        className="left-0 top-0 block h-[100dvh] w-screen max-w-none translate-x-0 translate-y-0 gap-0 overflow-y-auto rounded-none border-[#23262D] bg-[#0B0D10] p-0 text-white sm:rounded-none md:left-1/2 md:top-1/2 md:h-auto md:max-h-[94vh] md:w-[min(1180px,96vw)] md:-translate-x-1/2 md:-translate-y-1/2 md:rounded-2xl"
        onPointerDownOutside={(e) => e.preventDefault()}
      >
        <div className="flex items-center gap-3 border-b border-[#23262D] px-4 py-3 pr-12 md:px-6">
          <div className="min-w-0 flex-1">
            <p className="text-[10px] font-semibold uppercase tracking-[0.2em]" style={{ color: YELLOW }}>Editar mídia</p>
            <DialogTitle className="truncate text-2xl font-normal uppercase leading-tight md:text-3xl" style={anton}>
              {rest.exerciseName || 'Exercício'}
            </DialogTitle>
            <DialogDescription className="sr-only">Recorte a imagem parada ou um trecho em loop do vídeo do exercício.</DialogDescription>
          </div>
          <input
            ref={fileRef}
            type="file"
            accept="video/*,.mov,.mp4,.m4v,.webm"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) setPicked({ kind: 'file', file });
            }}
          />
          {onIdentify && (
            <button type="button" onClick={() => onIdentify(grabRef.current)} className={headerBtn} aria-label="Identificar com IA" style={{ borderColor: `${YELLOW}80`, color: YELLOW }}>
              <Sparkles className="h-4 w-4" /> <span className="hidden lg:inline">Identificar com IA</span>
            </button>
          )}
          {onMerge && (
            <button type="button" onClick={onMerge} className={headerBtn} aria-label="Juntar vídeos">
              <Layers className="h-4 w-4" /> <span className="hidden lg:inline">Juntar vídeos</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className={headerBtn}
          >
            <Upload className="h-4 w-4" /> <span className="hidden sm:inline">Usar arquivo do aparelho</span><span className="sm:hidden">Arquivo</span>
          </button>
        </div>
        {active ? (
          <EditorBody key={sourceKey} source={active} onClose={onClose} grabRef={grabRef} {...rest} />
        ) : (
          <div className="flex min-h-[320px] flex-col items-center justify-center gap-4 p-8 text-center">
            <Film className="h-10 w-10 text-white/40" />
            <p className="max-w-sm text-sm text-white/70">Este exercício ainda não tem vídeo. Escolha o arquivo do vídeo para recortar a imagem ou o loop.</p>
            <button type="button" onClick={() => fileRef.current?.click()} className="h-12 rounded-xl px-6 text-sm font-bold text-black" style={{ background: YELLOW }}>
              ESCOLHER VÍDEO
            </button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

type BodyProps = Omit<ExerciseMediaEditorProps, 'open' | 'source' | 'onIdentify' | 'onMerge'> & {
  source: EditorSource;
  grabRef: React.MutableRefObject<(() => Promise<Blob>) | null>;
};
interface Meta { w: number; h: number; duration: number }

function EditorBody({ source, exerciseId, exerciseName, loopUrl, onChange, onClose, grabRef }: BodyProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const workRef = useRef<HTMLVideoElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const stripRef = useRef<HTMLDivElement>(null);
  const previewRef = useRef<HTMLCanvasElement>(null);
  const coverRef = useRef<HTMLCanvasElement>(null);

  const [loopMime] = useState(() => loopRecordingMime());
  const [meta, setMeta] = useState<Meta | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [tab, setTab] = useState<'still' | 'loop'>('still');
  const [aspect, setAspect] = useState<AspectKey>(DEFAULT_ASPECT);
  const [crop, setCrop] = useState<CropRect>({ x: 0, y: 0, w: 1, h: 1 });
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [trim, setTrim] = useState<Trim>({ start: 0, end: 0 });
  const [coverTime, setCoverTime] = useState(0);
  const [coverManual, setCoverManual] = useState(false);
  const [thumbs, setThumbs] = useState<string[]>([]);
  const [busy, setBusy] = useState<null | 'still' | 'loop' | 'remove'>(null);
  const [progress, setProgress] = useState(0);
  const [currentLoop, setCurrentLoop] = useState<string | null>(loopUrl ?? null);
  const [saved, setSaved] = useState<{ size: number; ext: string; url: string } | null>(null);

  // Valores lidos dentro do laço de animação sem recriá-lo.
  const live = useRef({ crop, trim, tab, busy, aspect });
  live.current = { crop, trim, tab, busy, aspect };

  // "Identificar com IA" usa o recorte do quadro em que o vídeo está agora.
  useEffect(() => {
    grabRef.current = async () => {
      const video = videoRef.current;
      if (!video || !video.videoWidth) throw new Error('O vídeo ainda está carregando.');
      video.pause();
      try { return await captureStill(video, live.current.crop, live.current.aspect); } catch (e) { throw new Error(errorText(e)); }
    };
    return () => { grabRef.current = null; };
  }, [grabRef]);

  /** O vídeo auxiliar (miniaturas, capa e gravação) faz uma coisa de cada vez. */
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const alive = useRef(true);
  const enqueue = useCallback(<T,>(job: () => Promise<T>): Promise<T> => {
    const next = queue.current.then(job, job);
    queue.current = next.catch(() => undefined);
    return next;
  }, []);

  useEffect(() => {
    alive.current = true;
    const video = videoRef.current!;
    const work = workRef.current!;
    const detachMain = attachSource(video, source);
    const detachWork = attachSource(work, source);
    const onMeta = () => {
      if (!video.videoWidth || !Number.isFinite(video.duration)) return;
      setMeta((prev) => {
        const next = { w: video.videoWidth, h: video.videoHeight, duration: video.duration };
        if (!prev) {
          setCrop(defaultCrop(next.w, next.h, ASPECTS[DEFAULT_ASPECT]));
          const t = defaultTrim(next.duration, 0);
          setTrim(t);
          setCoverTime(defaultCoverTime(t));
        }
        return next;
      });
    };
    const onError = () => setLoadError('Não consegui abrir este vídeo neste navegador. Escolha outro arquivo (MP4) ou tente no Chrome do computador.');
    const onPlay = () => setPlaying(true);
    const onPause = () => setPlaying(false);
    video.addEventListener('loadedmetadata', onMeta);
    video.addEventListener('durationchange', onMeta);
    video.addEventListener('resize', onMeta);
    video.addEventListener('error', onError);
    video.addEventListener('play', onPlay);
    video.addEventListener('pause', onPause);

    let raf = 0;
    const tick = () => {
      const { crop: c, trim: t, tab: tb } = live.current;
      if (tb === 'loop' && !video.paused && t.end > t.start && (video.currentTime >= t.end || video.currentTime < t.start - 0.05)) {
        video.currentTime = t.start;
      }
      setTime((prev) => (Math.abs(prev - video.currentTime) > 0.004 ? video.currentTime : prev));
      if (previewRef.current && video.readyState >= 2) paintCrop(previewRef.current, video, c);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);

    return () => {
      alive.current = false;
      cancelAnimationFrame(raf);
      video.removeEventListener('loadedmetadata', onMeta);
      video.removeEventListener('durationchange', onMeta);
      video.removeEventListener('resize', onMeta);
      video.removeEventListener('error', onError);
      video.removeEventListener('play', onPlay);
      video.removeEventListener('pause', onPause);
      video.pause();
      work.pause();
      detachMain();
      detachWork();
    };
  }, [source]);

  const workReady = useCallback(async () => {
    const work = workRef.current!;
    if (work.readyState >= 1 && work.videoWidth) return work;
    await new Promise<void>((resolve) => {
      const done = () => { work.removeEventListener('loadedmetadata', done); resolve(); };
      work.addEventListener('loadedmetadata', done);
      setTimeout(done, 15000);
    });
    return work;
  }, []);

  // Miniaturas da faixa do vídeo.
  const duration = meta?.duration ?? 0;
  useEffect(() => {
    if (!duration) return;
    let cancelled = false;
    void enqueue(async () => {
      const work = await workReady();
      if (!work.videoWidth) return;
      const canvas = document.createElement('canvas');
      canvas.height = 54;
      canvas.width = Math.round((54 * work.videoWidth) / work.videoHeight);
      const ctx = canvas.getContext('2d');
      const out: string[] = [];
      for (let i = 0; i < THUMBS && ctx; i++) {
        if (cancelled || !alive.current) return;
        await seekTo(work, ((i + 0.5) / THUMBS) * duration);
        try {
          ctx.drawImage(work, 0, 0, canvas.width, canvas.height);
          out.push(canvas.toDataURL('image/jpeg', 0.6));
        } catch { return; }
        if (!cancelled && alive.current) setThumbs([...out]);
      }
    });
    return () => { cancelled = true; };
  }, [duration, enqueue, workReady]);

  // Capa padrão: quadro do meio do trecho, até o coach trocar.
  useEffect(() => { if (!coverManual) setCoverTime(defaultCoverTime(trim)); }, [trim, coverManual]);

  // Miniatura da capa.
  useEffect(() => {
    if (!meta || tab !== 'loop') return;
    const timer = setTimeout(() => {
      void enqueue(async () => {
        if (!alive.current) return;
        const work = await workReady();
        await seekTo(work, coverTime);
        if (coverRef.current && alive.current) paintCrop(coverRef.current, work, live.current.crop);
      });
    }, 180);
    return () => clearTimeout(timer);
  }, [coverTime, crop, meta, tab, enqueue, workReady]);

  const seek = (t: number) => {
    const video = videoRef.current;
    if (!video || !meta) return;
    video.currentTime = Math.min(Math.max(0, t), Math.max(0, meta.duration - 0.001));
  };
  const step = (dir: -1 | 1) => {
    const video = videoRef.current;
    if (!video || !meta) return;
    video.pause();
    seek(stepFrame(video.currentTime, dir, meta.duration));
  };
  const togglePlay = () => {
    const video = videoRef.current;
    if (!video || !meta) return;
    if (!video.paused) return video.pause();
    if (tab === 'loop' && (video.currentTime < trim.start || video.currentTime >= trim.end - 0.05)) video.currentTime = trim.start;
    else if (video.ended) video.currentTime = 0;
    video.play().catch(() => {});
  };
  const changeAspect = (key: AspectKey) => {
    setAspect(key);
    if (meta) setCrop(defaultCrop(meta.w, meta.h, ASPECTS[key]));
  };

  /* ---------- moldura de recorte ---------- */
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<null | { kind: 'move' | Corner; x: number; y: number; rect: CropRect } | { kind: 'pinch'; dist: number; rect: CropRect }>(null);
  const norm = (e: React.PointerEvent) => {
    const r = stageRef.current!.getBoundingClientRect();
    return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height };
  };
  const pinchDist = () => {
    const [a, b] = [...pointers.current.values()];
    return Math.hypot(a.x - b.x, a.y - b.y) || 0.0001;
  };
  const onStageDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!meta || busy) return;
    const p = norm(e);
    pointers.current.set(e.pointerId, p);
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* noop */ }
    if (pointers.current.size === 2) {
      gesture.current = { kind: 'pinch', dist: pinchDist(), rect: crop };
      return;
    }
    const target = e.target as HTMLElement;
    const corner = target.closest('[data-corner]')?.getAttribute('data-corner') as Corner | null;
    if (corner) gesture.current = { kind: corner, x: p.x, y: p.y, rect: crop };
    else if (target.closest('[data-crop]')) gesture.current = { kind: 'move', x: p.x, y: p.y, rect: crop };
    else gesture.current = null;
  };
  const onStageMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const g = gesture.current;
    if (!g || !meta || !pointers.current.has(e.pointerId)) return;
    const p = norm(e);
    pointers.current.set(e.pointerId, p);
    const a = ASPECTS[aspect];
    if (g.kind === 'pinch') {
      if (pointers.current.size >= 2) setCrop(zoomCrop(g.rect, pinchDist() / g.dist, meta.w, meta.h, a));
    } else if (g.kind === 'move') setCrop(moveCrop(g.rect, p.x - g.x, p.y - g.y));
    else setCrop(resizeCrop(g.rect, g.kind, p.x, p.y, meta.w, meta.h, a));
  };
  const onStageUp = (e: React.PointerEvent<HTMLDivElement>) => {
    pointers.current.delete(e.pointerId);
    gesture.current = null;
  };

  /* ---------- faixa do trecho ---------- */
  const stripDrag = useRef<null | 'start' | 'end' | 'seek'>(null);
  const stripTime = (e: React.PointerEvent) => {
    const r = stripRef.current!.getBoundingClientRect();
    return Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * duration;
  };
  const applyStrip = (kind: 'start' | 'end' | 'seek', t: number) => {
    videoRef.current?.pause();
    if (kind === 'start') { const next = setTrimStart(trim, t, duration); setTrim(next); seek(next.start); }
    else if (kind === 'end') { const next = setTrimEnd(trim, t, duration); setTrim(next); seek(next.end); }
    else seek(t);
  };
  const onStripDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!meta || busy) return;
    const handle = (e.target as HTMLElement).closest('[data-handle]')?.getAttribute('data-handle') as 'start' | 'end' | null;
    stripDrag.current = handle ?? 'seek';
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* noop */ }
    if (!handle) applyStrip('seek', stripTime(e));
  };
  const onStripMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (stripDrag.current) applyStrip(stripDrag.current, stripTime(e));
  };

  /* ---------- salvar ---------- */
  const useFrame = async () => {
    const video = videoRef.current;
    if (!video || !meta || busy) return;
    setBusy('still');
    try {
      video.pause();
      const blob = await captureStill(video, crop, aspect);
      const url = await uploadStill(blob);
      await saveExerciseMedia(exerciseId, { imagem_url: url });
      onChange({ imagem_url: url });
      toast.success('Imagem do exercício atualizada.');
      onClose();
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      if (alive.current) setBusy(null);
    }
  };

  const saveLoop = async () => {
    if (!meta || busy || !trimValid(trim)) return;
    setBusy('loop');
    setProgress(0);
    videoRef.current?.pause();
    try {
      const result = await enqueue(async () => {
        const work = await workReady();
        const { blob, mime } = await recordLoop(work, crop, aspect, trim.start, trim.end, (f) => alive.current && setProgress(f));
        await seekTo(work, coverTime);
        const cover = await captureStill(work, crop, aspect);
        if (coverRef.current) paintCrop(coverRef.current, work, crop);
        const [loop, image] = await Promise.all([uploadLoop(blob, mime), uploadStill(cover)]);
        return { loop, image, size: blob.size, ext: loopExt(mime) };
      });
      await saveExerciseMedia(exerciseId, { imagem_url: result.image, imagem_loop_url: result.loop });
      if (currentLoop && currentLoop !== result.loop) void deleteLoopFile(currentLoop).catch(() => undefined);
      onChange({ imagem_url: result.image, imagem_loop_url: result.loop });
      if (alive.current) {
        setCurrentLoop(result.loop);
        setSaved({ size: result.size, ext: result.ext, url: result.loop });
      }
      toast.success(`Loop e capa salvos · ${formatBytes(result.size)}`);
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      if (alive.current) setBusy(null);
    }
  };

  const removeLoop = async () => {
    if (!currentLoop || busy) return;
    setBusy('remove');
    try {
      await saveExerciseMedia(exerciseId, { imagem_loop_url: null });
      await deleteLoopFile(currentLoop).catch(() => undefined);
      onChange({ imagem_loop_url: null });
      setCurrentLoop(null);
      setSaved(null);
      toast.success('Loop removido. O exercício volta a mostrar a foto.');
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      if (alive.current) setBusy(null);
    }
  };

  const ratio = ASPECTS[aspect];
  const previewH = Math.round(360 / ratio);
  const pct = (v: number) => `${v * 100}%`;
  const timePct = duration ? pct(Math.min(1, time / duration)) : '0%';
  const loopOk = trimValid(trim);
  const tabBtn = (key: 'still' | 'loop', label: string, icon: React.ReactNode, disabled = false) => (
    <button
      type="button"
      role="tab"
      aria-selected={tab === key}
      disabled={disabled || !!busy}
      onClick={() => { videoRef.current?.pause(); setTab(key); }}
      className={`flex h-11 flex-1 items-center justify-center gap-2 rounded-lg text-sm font-bold transition disabled:opacity-40 ${tab === key ? 'text-black' : 'text-white/70 hover:text-white'}`}
      style={tab === key ? { background: YELLOW } : undefined}
    >
      {icon}{label}
    </button>
  );
  const iconBtn = 'flex h-11 w-11 items-center justify-center rounded-lg border border-[#2B2F37] bg-[#111318] text-white hover:border-white/40 disabled:opacity-40';

  return (
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-0 md:grid-cols-[minmax(0,1fr)_360px]">
      {/* Vídeo auxiliar: miniaturas, capa e gravação do loop. */}
      <video ref={workRef} muted playsInline preload="auto" aria-hidden className="pointer-events-none fixed left-0 top-0 h-px w-px opacity-0" />

      <div className="min-w-0 space-y-4 p-4 md:p-6">
        <div role="tablist" className="flex gap-1 rounded-xl border border-[#23262D] bg-[#111318] p-1">
          {tabBtn('still', 'Imagem parada', <ImageIcon className="h-4 w-4" />)}
          {tabBtn('loop', 'Trecho em loop', <Film className="h-4 w-4" />, !loopMime)}
        </div>
        {!loopMime && (
          <p className="rounded-lg border border-[#FF9F1C]/40 bg-[#FF9F1C]/10 px-3 py-2 text-xs text-[#FFB95A]">
            Use no computador (Chrome) para criar o loop. A imagem parada funciona aqui.
          </p>
        )}

        <div className="flex justify-center rounded-xl bg-black">
          <div
            ref={stageRef}
            data-testid="crop-stage"
            className="relative touch-none select-none"
            style={meta
              ? { aspectRatio: `${meta.w} / ${meta.h}`, width: `min(100%, calc(min(52vh, 540px) * ${meta.w / meta.h}))` }
              : { width: '100%', aspectRatio: '16 / 9' }}
            onPointerDown={onStageDown}
            onPointerMove={onStageMove}
            onPointerUp={onStageUp}
            onPointerCancel={onStageUp}
          >
            <video ref={videoRef} muted playsInline preload="auto" className="pointer-events-none absolute inset-0 h-full w-full" />
            {!meta && !loadError && (
              <div className="absolute inset-0 flex items-center justify-center gap-2 text-sm text-white/70">
                <Loader2 className="h-5 w-5 animate-spin" /> Carregando vídeo…
              </div>
            )}
            {loadError && <div className="absolute inset-0 flex items-center justify-center p-6 text-center text-sm text-[#FFB95A]">{loadError}</div>}
            {meta && (
              <div className="pointer-events-none absolute inset-0 overflow-hidden">
                <div className="absolute" style={{ left: pct(crop.x), top: pct(crop.y), width: pct(crop.w), height: pct(crop.h), boxShadow: '0 0 0 9999px rgba(0,0,0,.62)' }} />
              </div>
            )}
            {meta && (
              <div
                data-crop
                data-testid="crop-frame"
                className="absolute cursor-move"
                style={{ left: pct(crop.x), top: pct(crop.y), width: pct(crop.w), height: pct(crop.h), border: `2px solid ${YELLOW}` }}
              >
                <div className="pointer-events-none absolute inset-0 grid grid-cols-3 grid-rows-3 opacity-30">
                  {Array.from({ length: 9 }).map((_, i) => <div key={i} className="border border-white/40" />)}
                </div>
                {(['nw', 'ne', 'sw', 'se'] as Corner[]).map((c) => (
                  <div
                    key={c}
                    data-corner={c}
                    aria-label={`Canto ${c}`}
                    className="absolute flex h-11 w-11 items-center justify-center"
                    style={{
                      left: c.endsWith('w') ? -22 : undefined, right: c.endsWith('e') ? -22 : undefined,
                      top: c.startsWith('n') ? -22 : undefined, bottom: c.startsWith('s') ? -22 : undefined,
                      cursor: c === 'nw' || c === 'se' ? 'nwse-resize' : 'nesw-resize',
                    }}
                  >
                    <span className="h-4 w-4 rounded-sm border-2 border-black" style={{ background: YELLOW }} />
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className={iconBtn} onClick={() => step(-1)} disabled={!meta || !!busy} aria-label="Voltar 1 quadro"><ChevronLeft className="h-5 w-5" /></button>
          <button type="button" className={iconBtn} onClick={togglePlay} disabled={!meta || !!busy} aria-label={playing ? 'Pausar' : 'Tocar'} style={{ borderColor: YELLOW, color: YELLOW }}>
            {playing ? <Pause className="h-5 w-5" /> : <Play className="ml-0.5 h-5 w-5" />}
          </button>
          <button type="button" className={iconBtn} onClick={() => step(1)} disabled={!meta || !!busy} aria-label="Avançar 1 quadro"><ChevronRight className="h-5 w-5" /></button>
          <span className="ml-1 font-mono text-sm tabular-nums text-white" data-testid="clock">
            {formatClock(time)} <span className="text-white/40">/ {formatClock(duration)}</span>
          </span>
          <div className="ml-auto flex gap-1 rounded-lg border border-[#23262D] bg-[#111318] p-1">
            {ASPECT_KEYS.map((key) => (
              <button
                key={key}
                type="button"
                aria-pressed={aspect === key}
                disabled={!!busy}
                onClick={() => changeAspect(key)}
                className={`h-9 rounded-md px-3 font-mono text-xs font-bold ${aspect === key ? 'text-black' : 'text-white/70'}`}
                style={aspect === key ? { background: YELLOW } : undefined}
              >
                {key}
              </button>
            ))}
          </div>
        </div>

        {tab === 'still' ? (
          <div className="space-y-1">
            <input
              type="range"
              aria-label="Escolher o quadro"
              min={0}
              max={duration || 0}
              step={FRAME_S}
              value={Math.min(time, duration)}
              disabled={!meta || !!busy}
              onChange={(e) => { videoRef.current?.pause(); seek(Number(e.target.value)); }}
              className="h-11 w-full accent-[#F5C400]"
            />
            <p className="text-xs text-white/50">Arraste para achar o quadro e use as setas para acertar quadro a quadro.</p>
          </div>
        ) : (
          <div className="space-y-3">
            <div
              ref={stripRef}
              data-testid="filmstrip"
              className="relative h-[54px] touch-none select-none overflow-hidden rounded-lg border border-[#23262D] bg-[#111318]"
              onPointerDown={onStripDown}
              onPointerMove={onStripMove}
              onPointerUp={() => { stripDrag.current = null; }}
              onPointerCancel={() => { stripDrag.current = null; }}
            >
              <div className="absolute inset-0 flex">
                {Array.from({ length: THUMBS }).map((_, i) => (
                  <div key={i} className="h-full flex-1 bg-[#15181D] bg-cover bg-center" style={thumbs[i] ? { backgroundImage: `url(${thumbs[i]})` } : undefined} />
                ))}
              </div>
              {duration > 0 && (
                <>
                  <div className="absolute inset-y-0 left-0 bg-black/70" style={{ width: pct(trim.start / duration) }} />
                  <div className="absolute inset-y-0 right-0 bg-black/70" style={{ width: pct(1 - trim.end / duration) }} />
                  <div className="pointer-events-none absolute inset-y-0 border-y-2" style={{ left: pct(trim.start / duration), width: pct((trim.end - trim.start) / duration), borderColor: YELLOW }} />
                  {(['start', 'end'] as const).map((h) => (
                    <div
                      key={h}
                      data-handle={h}
                      role="slider"
                      aria-label={h === 'start' ? 'Início do trecho' : 'Fim do trecho'}
                      aria-valuenow={Math.round((h === 'start' ? trim.start : trim.end) * 10) / 10}
                      className="absolute inset-y-0 flex w-11 -translate-x-1/2 cursor-ew-resize justify-center"
                      style={{ left: pct((h === 'start' ? trim.start : trim.end) / duration) }}
                    >
                      <span className="flex h-full w-3 items-center justify-center rounded-sm" style={{ background: YELLOW }}>
                        <span className="h-5 w-0.5 rounded bg-black/70" />
                      </span>
                    </div>
                  ))}
                  <div className="pointer-events-none absolute inset-y-0 w-0.5 -translate-x-1/2 bg-white shadow-[0_0_4px_rgba(0,0,0,.8)]" style={{ left: timePct }} />
                </>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={!meta || !!busy} onClick={() => applyStrip('start', time)} className="h-11 rounded-lg border border-[#2B2F37] bg-[#111318] px-3 text-xs font-semibold disabled:opacity-40">Marcar início aqui</button>
              <button type="button" disabled={!meta || !!busy} onClick={() => applyStrip('end', time)} className="h-11 rounded-lg border border-[#2B2F37] bg-[#111318] px-3 text-xs font-semibold disabled:opacity-40">Marcar fim aqui</button>
              <div className="ml-auto flex items-center gap-4 font-mono text-xs tabular-nums">
                <span><span className="text-white/45">Início </span>{formatClock(trim.start)}</span>
                <span><span className="text-white/45">Fim </span>{formatClock(trim.end)}</span>
                <span data-testid="trim-length" style={{ color: loopOk ? YELLOW : '#FF9F1C' }}>Trecho {formatSeconds(trimLength(trim))}</span>
              </div>
            </div>
            <p className="text-xs text-white/50">
              {loopOk ? `O trecho precisa ter de ${MIN_LOOP_S} a ${MAX_LOOP_S} s. O play toca só o trecho, em loop.` : `Este vídeo é curto demais: o trecho precisa ter pelo menos ${MIN_LOOP_S} s.`}
            </p>
          </div>
        )}
      </div>

      {/* COMO VAI APARECER */}
      <aside className="min-w-0 space-y-4 border-t border-[#23262D] bg-[#111318] p-4 md:border-l md:border-t-0 md:p-6">
        <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-white/50">Como vai aparecer</p>

        <div className="overflow-hidden rounded-2xl border border-[#23262D] bg-[#0B0D10]">
          <div className="relative w-full" style={{ aspectRatio: `${ratio}` }}>
            {tab === 'loop' && saved ? (
              <video key={saved.url} src={saved.url} autoPlay muted loop playsInline className="absolute inset-0 h-full w-full object-cover" data-testid="saved-loop" />
            ) : (
              <canvas ref={previewRef} width={360} height={previewH} className="absolute inset-0 h-full w-full" data-testid="crop-preview" />
            )}
            {tab === 'loop' && (
              <span className="absolute left-2 top-2 rounded px-1.5 py-0.5 font-mono text-[10px] font-bold text-black" style={{ background: YELLOW }}>LOOP</span>
            )}
          </div>
          <div className="flex items-center gap-3 p-3">
            {tab === 'loop' && <canvas ref={coverRef} width={160} height={Math.round(160 / ratio)} className="h-16 w-16 shrink-0 rounded-md bg-[#15181D] object-cover" data-testid="cover-thumb" />}
            <div className="min-w-0">
              <p className="truncate text-sm font-bold uppercase" style={anton}>{exerciseName || 'Exercício'}</p>
              <p className="text-xs text-white/50">
                {tab === 'still' ? 'Nova imagem do exercício · substitui a foto atual em todo o app' : 'Card do treino com o loop · miniatura 64×64 da capa'}
              </p>
            </div>
          </div>
        </div>

        {tab === 'still' ? (
          <button
            type="button"
            onClick={useFrame}
            disabled={!meta || !!busy}
            className="flex h-14 w-full items-center justify-center gap-2 rounded-xl text-base font-bold text-black disabled:opacity-50"
            style={{ ...anton, background: YELLOW }}
          >
            {busy === 'still' && <Loader2 className="h-5 w-5 animate-spin" />} USAR ESTE QUADRO
          </button>
        ) : (
          <>
            <div className="flex items-center justify-between gap-3 rounded-xl border border-[#23262D] bg-[#0B0D10] p-3">
              <div className="min-w-0">
                <p className="text-xs font-semibold">Foto de capa</p>
                <p className="font-mono text-[11px] tabular-nums text-white/50">
                  {formatClock(coverTime)} · {coverManual ? 'quadro escolhido' : 'meio do trecho'}
                </p>
              </div>
              <button
                type="button"
                disabled={!meta || !!busy}
                onClick={() => { setCoverManual(true); setCoverTime(videoRef.current?.currentTime ?? time); }}
                className="h-11 shrink-0 rounded-lg border border-[#2B2F37] px-3 text-xs font-semibold disabled:opacity-40"
                title="Usa o quadro em que o vídeo está parado agora"
              >
                Trocar quadro
              </button>
            </div>
            <button
              type="button"
              onClick={saveLoop}
              disabled={!meta || !!busy || !loopOk}
              className="flex h-14 w-full items-center justify-center gap-2 rounded-xl text-base font-bold text-black disabled:opacity-50"
              style={{ ...anton, background: YELLOW }}
            >
              {busy === 'loop' ? <><Loader2 className="h-5 w-5 animate-spin" /> GERANDO {Math.round(progress * 100)}%</> : 'SALVAR LOOP E CAPA'}
            </button>
            {saved && (
              <p className="font-mono text-xs tabular-nums" style={{ color: YELLOW }} data-testid="loop-size">
                Loop salvo · {formatBytes(saved.size)} · {saved.ext.toUpperCase()}
              </p>
            )}
            {saved?.ext === 'webm' && (
              <p className="text-xs text-[#FFB95A]">Este navegador gravou em WebM. Em iPhones antigos pode aparecer só a capa; no Chrome do computador o loop sai em MP4.</p>
            )}
            <p className="text-xs text-white/50">O vídeo completo continua como vídeo do exercício.</p>
            {currentLoop && (
              <button type="button" onClick={removeLoop} disabled={!!busy} className="flex h-11 items-center gap-2 text-xs font-semibold text-[#FF7A7A] disabled:opacity-40">
                {busy === 'remove' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />} Remover loop
              </button>
            )}
          </>
        )}
      </aside>
    </div>
  );
}

export default ExerciseMediaEditor;
