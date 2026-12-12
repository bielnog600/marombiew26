import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { AlertTriangle, Check, ChevronLeft, ChevronRight, Clapperboard, Film, ImageIcon, Layers, Loader2, Pause, Play, RotateCcw, Scissors, Trash2, Upload } from 'lucide-react';
import { toast } from 'sonner';
import {
  ASPECTS, ASPECT_KEYS, DEFAULT_ASPECT, MAX_LOOP_S, MIN_LOOP_S,
  defaultCoverTime, defaultCrop, defaultTrim, formatBytes, formatClock, formatSeconds, loopExt, moveCrop,
  resizeCrop, setTrimEnd, setTrimStart, stepFrame, streamIdFromMp4Url, streamStripThumbUrl, streamThumbUrl, trimLength, trimValid, zoomCrop,
  type AspectKey, type Corner, type CropRect, type Trim,
} from '@/lib/exerciseMedia/core';
import {
  attachSource, captureStill, deleteLoopFile, loopRecordingMime, paintCrop, prefersMp4Source, recordLoop, saveExerciseMedia,
  seekTo, uploadLoop, uploadStill, type EditorSource, type MediaPatch,
} from '@/lib/exerciseMedia/capture';
import { clipStreamVideo, prepareStreamMp4, thumbnailBlob, type ClipKnown } from '@/lib/exerciseMedia/videoAsImage';
import { coverInCut, coverInsideClip, fullCut, isCut, scrubGate, setCutEnd, setCutStart, stripTimes, type Cut } from '@/lib/exerciseMedia/timeline';
import { VideoTimeline } from './VideoTimeline';
import { failedStep, finalizeDone, finalizeSteps, runFinalize, skipStep, type FinalizeMode, type FinalizeStep, type StepActions } from '@/lib/exerciseMedia/finalize';
import { compressImage, identifyExercise } from '@/lib/exerciseIdentify/client';
import type { IdentifyResult } from '@/lib/exerciseIdentify/core';
import { uploadExerciseVideo } from '@/lib/exerciseMedia/streamUpload';
import { normalizeVideoEmbed, streamVideoId } from '@/lib/exerciseVideoSrc';

const YELLOW = '#F5C400';
const THUMBS = 12;
const FULL: CropRect = { x: 0, y: 0, w: 1, h: 1 };
type Tab = 'video' | 'still' | 'loop';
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
  /** Id do vídeo do exercício no Cloudflare Stream (do `video_embed`), mesmo quando o editor abriu com o arquivo. */
  streamId?: string | null;
  /** O vídeo completo ainda está sendo enviado pelo formulário. */
  videoUploading?: boolean;
  onChange: (patch: MediaPatch) => void;
  /** Grupos musculares que o app já usa (vão para a IA no "FINALIZAR"). */
  groups?: string[];
  /** "FINALIZAR" terminou: a mídia já está gravada; `ai` é a sugestão (null = sem certeza, undefined = passo pulado). */
  onFinished?: (outcome: FinalizeOutcome) => void;
  /** Abre "Juntar vídeos". */
  onMerge?: () => void;
}

export interface FinalizeOutcome { exerciseId: string | null; mode: FinalizeMode; ai: IdentifyResult | null | undefined }

const errorText = (e: unknown): string => {
  const err = e as { name?: string; message?: string } | null;
  if (err?.name === 'SecurityError') return "Este navegador não deixa recortar o vídeo já hospedado. Escolha o arquivo do vídeo no aparelho.";
  return err?.message || 'Não deu certo. Tente de novo.';
};

export function ExerciseMediaEditor({ open, onClose, source, onMerge, ...rest }: ExerciseMediaEditorProps) {
  const [picked, setPicked] = useState<EditorSource | null>(null);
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
            <DialogDescription className="sr-only">Escolha se o vídeo aparece no lugar da imagem ou só a imagem parada, corte o começo e o fim se quiser, escolha a capa e toque em Finalizar.</DialogDescription>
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
          <EditorBody key={sourceKey} source={active} onClose={onClose} pickedHere={!!picked} {...rest} />
        ) : (
          <div className="flex min-h-[320px] flex-col items-center justify-center gap-4 p-8 text-center">
            <Film className="h-10 w-10 text-white/40" />
            <p className="max-w-sm text-sm text-white/70">Este exercício ainda não tem vídeo. Escolha o arquivo do vídeo para usar como imagem do exercício.</p>
            <button type="button" onClick={() => fileRef.current?.click()} className="h-12 rounded-xl px-6 text-sm font-bold text-black" style={{ background: YELLOW }}>
              ESCOLHER VÍDEO
            </button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

type BodyProps = Omit<ExerciseMediaEditorProps, 'open' | 'source' | 'onMerge'> & {
  source: EditorSource;
  /** O arquivo foi escolhido aqui dentro ("Usar arquivo do aparelho"): no modo vídeo ele vira o vídeo do exercício. */
  pickedHere: boolean;
};
interface RunState {
  mode: FinalizeMode; id: string | null; blob: Blob | null; coverLater: boolean; ai: IdentifyResult | null | undefined;
  /** Capa no vídeo aberto no editor (de onde o quadro é capturado). */
  captureAt: number;
  /** Capa no vídeo `id` (depois do corte: capa − início). */
  coverAt: number;
  /** Corte pedido (null = vídeo inteiro) e o clipe já criado, para o "Tentar de novo" não cortar duas vezes. */
  cut: Cut | null; clip: ClipKnown; clipped: boolean;
}
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
interface Meta { w: number; h: number; duration: number }

function EditorBody({ source, exerciseId, exerciseName, loopUrl, streamId, videoUploading, onChange, onClose, pickedHere, groups, onFinished }: BodyProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const workRef = useRef<HTMLVideoElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const stripRef = useRef<HTMLDivElement>(null);
  const previewRef = useRef<HTMLCanvasElement>(null);
  const coverRef = useRef<HTMLCanvasElement>(null);

  const [loopMime] = useState(() => loopRecordingMime());
  const [meta, setMeta] = useState<Meta | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('video');
  const [aspect, setAspect] = useState<AspectKey>(DEFAULT_ASPECT);
  const [crop, setCrop] = useState<CropRect>({ x: 0, y: 0, w: 1, h: 1 });
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [trim, setTrim] = useState<Trim>({ start: 0, end: 0 });
  const [coverTime, setCoverTime] = useState(0);
  const [coverManual, setCoverManual] = useState(false);
  const [thumbs, setThumbs] = useState<string[]>([]);
  /** O canvas não conseguiu ler o vídeo (Safari com HLS): a faixa usa as miniaturas do Cloudflare. */
  const [thumbsFailed, setThumbsFailed] = useState(false);
  /** Corte do vídeo no fluxo principal (padrão = vídeo inteiro). */
  const [cut, setCut] = useState<Cut>({ start: 0, end: 0 });
  /** Posição do dedo na linha do tempo: o playhead segue o dedo, não o vídeo (que demora a procurar). */
  const [scrubT, setScrubT] = useState<number | null>(null);
  const dragging = useRef(false);
  const gate = useRef(scrubGate());
  const [busy, setBusy] = useState<null | 'final' | 'loop' | 'remove'>(null);
  const [progress, setProgress] = useState(0);
  const [currentLoop, setCurrentLoop] = useState<string | null>(loopUrl ?? null);
  const [saved, setSaved] = useState<{ size: number; ext: string; url: string } | null>(null);
  /** Quadro da capa/imagem nos modos vídeo e imagem parada (null = meio do vídeo). */
  const [cover, setCover] = useState<number | null>(null);
  /** "FINALIZAR": passos na tela de progresso (null = editor normal). */
  const [steps, setSteps] = useState<FinalizeStep[] | null>(null);
  const run = useRef<RunState | null>(null);
  const [moreOpen, setMoreOpen] = useState(false);
  const [uploadedId, setUploadedId] = useState<string | null>(null);
  /** MP4 do Stream para o canvas: no Safari o HLS não serve para recortar, então o editor pede o MP4. */
  const [directMp4, setDirectMp4] = useState<string | null>(null);
  useEffect(() => {
    if (source.kind !== 'stream' || !prefersMp4Source()) return;
    let cancelled = false;
    // Sem id do exercício: só prepara o arquivo, nada é gravado.
    prepareStreamMp4(source.id, null).then((r) => { if (!cancelled && r.directUrl) setDirectMp4(r.directUrl); }).catch(() => undefined);
    return () => { cancelled = true; };
  }, [source]);
  const sid = uploadedId ?? streamId ?? (source.kind === 'stream' ? source.id : null);
  /** Props mais recentes, lidas dentro dos passos (o envio do formulário termina enquanto o passo espera). */
  const latest = useRef({ streamId, videoUploading, onFinished, onChange, onClose });
  latest.current = { streamId, videoUploading, onFinished, onChange, onClose };
  /** Vídeo que o exercício tinha quando este arquivo começou a subir pelo formulário: não é o vídeo novo. */
  const staleSid = useRef<string | null>(videoUploading ? streamId ?? null : null);
  const viewCrop = tab === 'video' ? FULL : crop;

  // Valores lidos dentro do laço de animação sem recriá-lo.
  const live = useRef({ crop: viewCrop, trim, tab, busy, cut, scrubT });
  live.current = { crop: viewCrop, trim, tab, busy, cut, scrubT };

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
    const detachMain = attachSource(video, source, directMp4);
    const detachWork = attachSource(work, source, directMp4);
    const onMeta = () => {
      if (!video.videoWidth || !Number.isFinite(video.duration)) return;
      setMeta((prev) => {
        const next = { w: video.videoWidth, h: video.videoHeight, duration: video.duration };
        if (!prev) {
          setCrop(defaultCrop(next.w, next.h, ASPECTS[DEFAULT_ASPECT]));
          const t = defaultTrim(next.duration, 0);
          setTrim(t);
          setCoverTime(defaultCoverTime(t));
          setCut(fullCut(next.duration));
          // Abre parado no meio do vídeo: é a capa padrão.
          try { video.currentTime = next.duration / 2; } catch { /* segue no início */ }
        }
        // A duração às vezes só fica exata depois: enquanto não houver corte, o trecho é o vídeo inteiro.
        else if (prev.duration !== next.duration) setCut((c) => (isCut(c, prev.duration) ? { start: Math.min(c.start, Math.max(0, next.duration - 1)), end: Math.min(c.end, next.duration) } : fullCut(next.duration)));
        return next;
      });
    };
    // Fim do vídeo com o play ligado: volta ao início do trecho e continua (loop do trecho).
    const onEnded = () => {
      const { tab: tb, busy: working, cut: c } = live.current;
      if (tb === 'loop' || working) return;
      try { video.currentTime = c.start; } catch { /* segue parado */ }
      video.play().catch(() => {});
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
    video.addEventListener('ended', onEnded);

    let raf = 0;
    const tick = () => {
      const { crop: c, trim, tab: tb, busy: working, cut: ct, scrubT: st } = live.current;
      // O play toca só o trecho (o do corte ou, em "Mais opções", o do loop), em loop.
      const t = tb === 'loop' ? trim : ct;
      if (!working && !video.paused && t.end > t.start && (video.currentTime >= t.end - 0.02 || video.currentTime < t.start - 0.05)) {
        video.currentTime = t.start;
      }
      // Soltou o dedo e o vídeo já chegou no quadro: o playhead volta a seguir o vídeo.
      if (st != null && !dragging.current && !video.seeking) setScrubT(null);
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
      video.removeEventListener('ended', onEnded);
      video.pause();
      work.pause();
      detachMain();
      detachWork();
    };
  }, [source, directMp4]);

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
      if (!work.videoWidth) { if (alive.current) setThumbsFailed(true); return; }
      const canvas = document.createElement('canvas');
      canvas.height = 54;
      canvas.width = Math.round((54 * work.videoWidth) / work.videoHeight);
      const ctx = canvas.getContext('2d');
      const out: string[] = [];
      if (!ctx && alive.current) setThumbsFailed(true);
      for (let i = 0; i < THUMBS && ctx; i++) {
        if (cancelled || !alive.current) return;
        await seekTo(work, ((i + 0.5) / THUMBS) * duration);
        try {
          ctx.drawImage(work, 0, 0, canvas.width, canvas.height);
          out.push(canvas.toDataURL('image/jpeg', 0.6));
        } catch { if (alive.current) setThumbsFailed(true); return; }
        if (!cancelled && alive.current) setThumbs([...out]);
      }
    });
    return () => { cancelled = true; };
  }, [duration, enqueue, workReady]);

  // Capa padrão: quadro do meio do trecho, até o coach trocar.
  useEffect(() => { if (!coverManual) setCoverTime(defaultCoverTime(trim)); }, [trim, coverManual]);

  // Miniatura da capa.
  const mainCover = coverInCut(cover, cut);
  const coverAt = tab === 'loop' ? coverTime : mainCover;
  useEffect(() => {
    if (!meta) return;
    const timer = setTimeout(() => {
      void enqueue(async () => {
        if (!alive.current) return;
        const work = await workReady();
        await seekTo(work, coverAt);
        if (coverRef.current && alive.current) paintCrop(coverRef.current, work, live.current.crop);
      });
    }, 180);
    return () => clearTimeout(timer);
  }, [coverAt, crop, meta, tab, enqueue, workReady]);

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
    const range = tab === 'loop' ? trim : cut;
    if (video.ended || video.currentTime < range.start || video.currentTime >= range.end - 0.05) video.currentTime = range.start;
    video.play().catch(() => {});
  };

  /* ---------- linha do tempo (toque) ---------- */
  /** Dedo na faixa: vídeo pausado mostrando o quadro. No arrasto, 1 seek a cada 80 ms (fastSeek se houver); ao soltar, seek exato. */
  const scrub = (t: number, final: boolean) => {
    const video = videoRef.current;
    if (!video || !meta || busy) return;
    if (!video.paused) video.pause();
    const to = Math.min(Math.max(0, t), Math.max(0, meta.duration - 0.001));
    dragging.current = !final;
    setScrubT(to);
    if (!gate.current(performance.now(), final)) return;
    const fast = (video as HTMLVideoElement & { fastSeek?: (t: number) => void }).fastSeek;
    if (!final && typeof fast === 'function') {
      try { fast.call(video, to); return; } catch { /* cai no seek comum */ }
    }
    try { video.currentTime = to; } catch { /* vídeo ainda carregando */ }
  };
  const moveCut = (kind: 'start' | 'end', t: number, final: boolean) => {
    if (!meta || busy) return;
    const base = live.current.cut;
    const next = kind === 'start' ? setCutStart(base, t, meta.duration) : setCutEnd(base, t, meta.duration);
    live.current.cut = next; // eventos de toque chegam mais rápido que o render
    setCut(next);
    scrub(kind === 'start' ? next.start : next.end, final);
  };
  const shown = scrubT ?? time;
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
    if (!meta || busy || tab === 'video') return;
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

  /* ---------- FINALIZAR ---------- */
  const mode: FinalizeMode = tab === 'still' ? 'still' : 'video';
  /** O vídeo ainda precisa ir para o Cloudflare (ou o envio do formulário ainda está rodando). */
  const cutActive = tab !== 'loop' && isCut(cut, duration);
  const needsUpload = source.kind === 'file' && (!!videoUploading || !sid || (pickedHere && (mode === 'video' || cutActive) && !uploadedId));

  const buildActions = (): StepActions => ({
    upload: async (report) => {
      const r = run.current!;
      if (source.kind !== 'file') return;
      if (latest.current.videoUploading) {
        // O formulário já está enviando este arquivo: espera terminar em vez de dar erro ou enviar duas vezes.
        report('Esperando o envio terminar…');
        while (latest.current.videoUploading && alive.current) await wait(300);
        await wait(60);
        const fresh = latest.current.streamId ?? null;
        if (fresh && fresh !== staleSid.current) { r.id = fresh; return; }
      }
      report('0%');
      const embed = await uploadExerciseVideo(source.file, exerciseName || source.file.name, (p) => report(`${p}%`));
      const id = streamVideoId(embed);
      if (!id) throw new Error('O envio do vídeo não devolveu um vídeo válido.');
      await saveExerciseMedia(exerciseId, { video_embed: embed });
      onChange({ video_embed: embed });
      if (alive.current) setUploadedId(id);
      r.id = id;
    },
    clip: async (report) => {
      const r = run.current!;
      if (!r.cut || r.clipped) return;
      if (!r.id) throw new Error('Este exercício ainda não tem vídeo.');
      // Corte no servidor (clip do Cloudflare): nada é regravado no aparelho e o vídeo original fica guardado.
      const out = await clipStreamVideo(r.id, r.cut.start, r.cut.end, r.clip, (st) =>
        report(st.status === 'processing' ? `Cloudflare convertendo… ${st.percent}%` : `${st.percent}%`));
      const embed = normalizeVideoEmbed(out.embed);
      await saveExerciseMedia(exerciseId, { video_embed: embed });
      onChange({ video_embed: embed });
      // Daqui em diante o vídeo do exercício é o clipe: MP4, miniatura e capa saem dele.
      r.coverAt = coverInsideClip(r.captureAt, out.start, out.duration);
      r.id = out.clipId;
      r.clipped = true;
    },
    cover: async (report) => {
      const r = run.current!;
      const video = videoRef.current;
      const still = r.mode === 'still';
      r.blob = null;
      try {
        if (!video || !meta) throw new Error('sem vídeo');
        video.pause();
        await seekTo(video, r.captureAt);
        r.blob = await captureStill(video, still ? crop : FULL, still ? aspect : meta.w / meta.h, true);
      } catch { r.blob = null; }
      // O Safari não deixou ler o quadro: a miniatura do Cloudflare do mesmo segundo serve de imagem.
      if (!r.blob && r.id) {
        report('Usando a miniatura do Cloudflare…');
        r.blob = await thumbnailBlob(r.id, r.coverAt, still ? 60_000 : 8_000);
      }
      if (!r.blob) {
        if (still || !r.id) throw new Error('Não consegui gerar a imagem deste quadro.');
        r.coverLater = true; // vídeo recém-enviado: a miniatura sai junto com o MP4, no passo seguinte
        return;
      }
      const url = await uploadStill(r.blob);
      const dropLoop = still && !!currentLoop;
      const patch: MediaPatch = dropLoop ? { imagem_url: url, imagem_loop_url: null } : { imagem_url: url };
      await saveExerciseMedia(exerciseId, patch);
      if (dropLoop) { void deleteLoopFile(currentLoop).catch(() => undefined); if (alive.current) setCurrentLoop(null); }
      onChange(patch);
    },
    mp4: async (report) => {
      const r = run.current!;
      if (!r.id) throw new Error('Este exercício ainda não tem vídeo.');
      const mp4 = await prepareStreamMp4(r.id, exerciseId, (st) => report(st.status === 'processing' ? `Cloudflare convertendo… ${st.percent}%` : `${st.percent}%`));
      const patch: MediaPatch = { imagem_loop_url: mp4.url };
      if (r.coverLater) {
        r.blob = await thumbnailBlob(r.id, r.coverAt, 20_000);
        patch.imagem_url = r.blob ? await uploadStill(r.blob) : streamThumbUrl(r.id, r.coverAt);
        r.coverLater = false;
      }
      await saveExerciseMedia(exerciseId, patch);
      if (currentLoop && currentLoop !== mp4.url) void deleteLoopFile(currentLoop).catch(() => undefined);
      onChange(patch);
      if (alive.current) setCurrentLoop(mp4.url);
    },
    identify: async () => {
      const r = run.current!;
      // Sempre a capa escolhida; nunca pede foto. Sem captura, vai a miniatura do Cloudflare.
      let blob = r.blob;
      if (!blob && r.id) blob = await thumbnailBlob(r.id, r.coverAt, 20_000);
      if (!blob) throw new Error('Não consegui preparar a imagem para a IA.');
      r.ai = await identifyExercise([await compressImage(blob)], groups ?? []);
    },
  });

  /** Roda os passos que faltam. `from` = lista já existente (Tentar de novo / Pular); sem ela, começa do zero. */
  const finalize = async (from?: FinalizeStep[]) => {
    if (!meta || busy) return;
    if (!from || !run.current) {
      const at = Math.min(mainCover, Math.max(0, meta.duration - 0.05));
      run.current = {
        mode, id: needsUpload ? null : sid, blob: null, coverLater: false, ai: undefined,
        captureAt: at, coverAt: at, cut: cutActive ? { ...cut } : null, clip: {}, clipped: false,
      };
      from = finalizeSteps(mode, needsUpload, cutActive);
      videoRef.current?.pause();
    }
    setBusy('final');
    setSteps(from);
    stageRef.current?.closest('[role="dialog"]')?.scrollTo?.({ top: 0 });
    const out = await runFinalize(from, buildActions(), (list) => { if (alive.current) setSteps(list); });
    if (!alive.current) return;
    setBusy(null);
    if (!finalizeDone(out)) return;
    latest.current.onFinished?.({ exerciseId: exerciseId ?? null, mode: run.current.mode, ai: run.current.ai });
    toast.success('Pronto');
    latest.current.onClose();
  };

  const saveLoop = async () => {
    const video = videoRef.current;
    if (!video || !meta || busy || !trimValid(trim)) return;
    setBusy('loop');
    setProgress(0);
    // Dentro do toque do botão: no iPhone o vídeo só toca se o play nascer aqui.
    video.muted = true;
    video.playbackRate = 1;
    try { video.currentTime = trim.start; } catch { /* o vigia abaixo avisa se não tocar */ }
    const playing = video.play();
    try {
      const { blob, mime } = await recordLoop(video, crop, aspect, trim.start, trim.end, (f) => alive.current && setProgress(f), playing);
      await seekTo(video, coverTime);
      const cover = await captureStill(video, crop, aspect);
      if (coverRef.current) paintCrop(coverRef.current, video, crop);
      const [loop, image] = await Promise.all([uploadLoop(blob, mime), uploadStill(cover)]);
      const result = { loop, image, size: blob.size, ext: loopExt(mime) };
      await saveExerciseMedia(exerciseId, { imagem_url: result.image, imagem_loop_url: result.loop });
      if (currentLoop && currentLoop !== result.loop) void deleteLoopFile(currentLoop).catch(() => undefined);
      onChange({ imagem_url: result.image, imagem_loop_url: result.loop });
      if (alive.current) {
        setCurrentLoop(result.loop);
        setSaved({ size: result.size, ext: result.ext, url: result.loop });
      }
      toast.success(`Pronto: loop e capa salvos · ${formatBytes(result.size)}`);
      onClose();
    } catch (e) {
      video.pause();
      toast.error(errorText(e), { duration: 8000 });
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
      toast.success('Vídeo removido da imagem. O exercício volta a mostrar a foto.');
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      if (alive.current) setBusy(null);
    }
  };

  /** Miniaturas da faixa pelo Cloudflare quando o canvas não lê o vídeo hospedado (Safari com HLS). */
  const stripStreamId = source.kind === 'stream' && (thumbsFailed || (prefersMp4Source() && !directMp4)) ? source.id : null;
  const ratio = tab === 'video' && meta ? meta.w / meta.h : ASPECTS[aspect];
  const videoIsCurrent = !!sid && streamIdFromMp4Url(currentLoop) === sid;
  const previewH = Math.round(360 / ratio);
  const pct = (v: number) => `${v * 100}%`;
  const timePct = duration ? pct(Math.min(1, time / duration)) : '0%';
  const loopOk = trimValid(trim);
  const choice = (key: Tab, title: string, text: string, icon: React.ReactNode) => (
    <button
      type="button"
      role="radio"
      aria-checked={tab === key}
      disabled={!!busy}
      onClick={() => { videoRef.current?.pause(); setTab(key); }}
      className={`flex min-h-[88px] min-w-0 flex-1 flex-col items-start gap-1 rounded-xl border-2 p-3 text-left transition disabled:opacity-40 ${tab === key ? 'bg-[#F5C400]/10' : 'border-[#23262D] bg-[#111318] hover:border-white/30'}`}
      style={tab === key ? { borderColor: YELLOW } : undefined}
    >
      <span className="flex items-center gap-2 text-base leading-tight sm:text-lg" style={{ ...anton, color: tab === key ? YELLOW : '#fff' }}>{icon}{title}</span>
      <span className="text-xs text-white/60">{text}</span>
    </button>
  );
  const failed = steps ? failedStep(steps) : null;
  const iconBtn = 'flex h-11 w-11 items-center justify-center rounded-lg border border-[#2B2F37] bg-[#111318] text-white hover:border-white/40 disabled:opacity-40';

  // Etapas no topo: o que já foi feito e o que falta (só leitura; o fluxo continua o mesmo).
  const flow: { key: string; label: string; state: 'done' | 'now' | 'todo' }[] = (() => {
    const sent = !!sid && !videoUploading;
    const cutDone = cutActive;
    const coverDone = cover != null;
    const order = [
      { key: 'send', label: videoUploading ? 'Enviando' : 'Enviar', done: sent },
      { key: 'cut', label: 'Cortar', done: cutDone },
      { key: 'cover', label: 'Quadro', done: coverDone },
      { key: 'save', label: 'Finalizar', done: false },
    ];
    const firstTodo = order.findIndex((o, i) => !o.done && i > 0);
    return order.map((o, i) => ({ key: o.key, label: o.label, state: o.done ? 'done' : i === (firstTodo < 0 ? 3 : firstTodo) ? 'now' : 'todo' }));
  })();

  return (
    <div className="relative grid min-w-0 grid-cols-[minmax(0,1fr)] gap-0 md:grid-cols-[minmax(0,1fr)_360px]">
      <ol className="grid grid-cols-4 gap-1.5 border-b border-[#23262D] px-4 py-2.5 md:col-span-2 md:px-6" data-testid="media-flow-steps" aria-label="Etapas">
        {flow.map((f) => (
          <li key={f.key} data-state={f.state} className={`text-center text-[11px] ${f.state === 'now' ? 'font-bold text-white' : 'text-white/55'}`}>
            <span className="mb-1 block h-1.5 rounded-full" style={{ background: f.state === 'done' ? '#3ECF74' : f.state === 'now' ? YELLOW : '#2B2F37' }} />
            {f.state === 'done' ? '✓ ' : ''}{f.label}
          </li>
        ))}
      </ol>
      {steps && (
        <div className="absolute inset-0 z-30 bg-[#0B0D10] p-5 md:p-8" data-testid="finalize-progress" aria-live="polite">
          <div className="mx-auto max-w-md space-y-5">
            <p className="text-2xl uppercase" style={anton}>{failed ? 'Parou num passo' : 'Finalizando…'}</p>
            <ol className="space-y-2">
              {steps.map((s) => (
                <li key={s.key} data-step={s.key} data-status={s.status} className="rounded-xl border border-[#23262D] bg-[#111318] p-3">
                  <div className="flex items-center gap-3">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full" style={s.status === 'done' ? { background: YELLOW, color: '#000' } : s.status === 'error' ? { background: '#FF7A7A22', color: '#FF7A7A' } : { background: '#1B1E24', color: '#ffffff80' }}>
                      {s.status === 'done' ? <Check className="h-4 w-4" /> : s.status === 'running' ? <Loader2 className="h-4 w-4 animate-spin" style={{ color: YELLOW }} /> : s.status === 'error' ? <AlertTriangle className="h-4 w-4" /> : <span className="h-1.5 w-1.5 rounded-full bg-current" />}
                    </span>
                    <span className={`min-w-0 flex-1 text-sm font-semibold ${s.status === 'pending' || s.status === 'skipped' ? 'text-white/50' : 'text-white'}`}>
                      {s.label}{s.status === 'skipped' ? ' · pulado' : ''}
                    </span>
                    {s.status === 'running' && s.detail && <span className="shrink-0 font-mono text-xs tabular-nums text-white/60">{s.detail}</span>}
                  </div>
                  {s.status === 'error' && (
                    <div className="mt-3 space-y-3">
                      <p className="text-xs text-[#FFB95A]">{s.error}</p>
                      <div className="flex flex-wrap gap-2">
                        <button type="button" onClick={() => finalize(steps)} className="flex h-11 items-center gap-2 rounded-lg px-4 text-sm font-bold text-black" style={{ background: YELLOW }}>
                          <RotateCcw className="h-4 w-4" /> Tentar de novo
                        </button>
                        {s.key === 'identify' && (
                          <button type="button" onClick={() => finalize(skipStep(steps, 'identify'))} className="h-11 rounded-lg border border-[#2B2F37] px-4 text-sm font-semibold text-white/80">Terminar sem a IA</button>
                        )}
                      </div>
                    </div>
                  )}
                </li>
              ))}
            </ol>
            {failed ? (
              run.current?.clipped ? (
                // O vídeo do exercício já é o clipe: reabrir o editor mostra o vídeo cortado.
                <button type="button" onClick={() => latest.current.onClose()} className="h-11 text-xs font-semibold text-white/60 underline">Fechar (o vídeo já foi cortado e o que foi feito fica salvo)</button>
              ) : (
                <button type="button" onClick={() => { setSteps(null); run.current = null; }} className="h-11 text-xs font-semibold text-white/60 underline">Voltar ao editor (o que já foi feito fica salvo)</button>
              )
            ) : (
              <p className="text-xs text-white/60">Deixe esta tela aberta. No modo vídeo pode levar 1 ou 2 minutos.</p>
            )}
          </div>
        </div>
      )}
      {/* Vídeo auxiliar: miniaturas, capa e gravação do loop. */}
      <video ref={workRef} muted playsInline preload="auto" aria-hidden className="pointer-events-none fixed left-0 top-0 h-px w-px opacity-0" />

      <div className="min-w-0 space-y-4 p-4 md:p-6">
        <div role="radiogroup" aria-label="Como a mídia aparece" className="flex gap-2">
          {choice('video', 'VÍDEO NO LUGAR DA IMAGEM', 'O vídeo toca sem som, em loop, onde aparece a imagem.', <Clapperboard className="h-5 w-5 shrink-0" />)}
          {choice('still', 'SÓ IMAGEM PARADA', 'Só a foto do quadro escolhido.', <ImageIcon className="h-5 w-5 shrink-0" />)}
        </div>
        {tab === 'loop' && <p className="text-xs text-white/60">Cortar um trecho aqui no app. No iPhone, prefira editar o vídeo na galeria e usar "Vídeo no lugar da imagem". <button type="button" className="font-semibold underline" style={{ color: YELLOW }} disabled={!!busy} onClick={() => { videoRef.current?.pause(); setTab('video'); }}>Voltar</button></p>}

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
            {meta && tab !== 'video' && (
              <div className="pointer-events-none absolute inset-0 overflow-hidden">
                <div className="absolute" style={{ left: pct(crop.x), top: pct(crop.y), width: pct(crop.w), height: pct(crop.h), boxShadow: '0 0 0 9999px rgba(0,0,0,.62)' }} />
              </div>
            )}
            {meta && tab !== 'video' && (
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
            {formatClock(shown)} <span className="text-white/40">/ {formatClock(duration)}</span>
          </span>
          <div className={`ml-auto gap-1 rounded-lg border border-[#23262D] bg-[#111318] p-1 ${tab === 'video' ? 'hidden' : 'flex'}`}>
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

        {tab !== 'loop' ? (
          <div className="space-y-2">
            <section className="exercise-cut-card space-y-4" aria-labelledby="media-cut-title">
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-3">
                  <h2 id="media-cut-title" className="exercise-cut-heading flex items-center gap-2 text-xl"><Scissors className="h-5 w-5 shrink-0" />CORTAR VÍDEO</h2>
                  <strong className="exercise-cut-duration shrink-0 font-mono text-lg tabular-nums" data-testid="cut-duration">{formatSeconds(cut.end - cut.start)}</strong>
                </div>
                <p className="exercise-cut-soft text-sm">Uma faixa só: arraste no meio para procurar o quadro e as alças amarelas das pontas para cortar</p>
              </div>
            <VideoTimeline
              duration={duration}
              time={shown}
              cut={cut}
              cover={mainCover}
              thumbs={stripTimes(duration || 1, THUMBS).map((t, i) => thumbs[i] ?? (stripStreamId ? streamStripThumbUrl(stripStreamId, t) : undefined))}
              disabled={!meta || !!busy}
              onScrub={scrub}
              onCut={moveCut}
              onCoverTap={() => scrub(mainCover, true)}
            />
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 font-mono text-sm tabular-nums" data-testid="cut-summary">
              <span><span className="exercise-cut-soft">Início </span>{formatClock(cut.start)}</span>
              <span><span className="exercise-cut-soft">Fim </span>{formatClock(cut.end)}</span>
              <span><span className="exercise-cut-soft">Duração </span><span className="exercise-cut-duration font-bold">{formatSeconds(cut.end - cut.start)}</span></span>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" type="button" disabled={!meta || !!busy} onClick={() => moveCut('start', videoRef.current?.currentTime ?? shown, true)} className="exercise-cut-button h-11 rounded-lg px-3 text-xs font-semibold">Marcar início aqui</Button>
              <Button variant="outline" type="button" disabled={!meta || !!busy} onClick={() => moveCut('end', videoRef.current?.currentTime ?? shown, true)} className="exercise-cut-button h-11 rounded-lg px-3 text-xs font-semibold">Marcar fim aqui</Button>
              <Button variant="outline" type="button" disabled={!meta || !!busy} onClick={() => { setCut(fullCut(duration)); }} className="exercise-cut-button h-11 gap-2 rounded-lg px-3 text-xs font-semibold"><RotateCcw className="h-4 w-4" />Vídeo inteiro</Button>
            </div>
            </section>
            <div className="flex items-center justify-between gap-3 rounded-xl border border-[#23262D] bg-[#111318] p-3">
              <div className="min-w-0">
                <p className="text-xs font-semibold">{tab === 'video' ? 'Foto de capa' : 'Imagem do exercício'}</p>
                <p className="exercise-cut-soft font-mono text-[11px] tabular-nums" data-testid="cover-time">
                  {formatClock(mainCover)} · {cover == null ? (cutActive ? 'meio do trecho' : 'meio do vídeo') : 'quadro escolhido'}
                </p>
              </div>
              <button
                type="button"
                disabled={!meta || !!busy}
                onClick={() => setCover(coverInCut(scrubT ?? videoRef.current?.currentTime ?? time, cut))}
                className="h-11 shrink-0 rounded-lg border px-3 text-xs font-bold disabled:opacity-40"
                style={{ borderColor: YELLOW, color: YELLOW }}
              >
                Escolher este quadro
              </button>
            </div>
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
          <div className="relative mx-auto" style={{ aspectRatio: `${ratio}`, width: ratio < 1 ? '62%' : '100%' }}>
            {tab === 'loop' && saved ? (
              <video key={saved.url} src={saved.url} autoPlay muted loop playsInline className="absolute inset-0 h-full w-full object-cover" data-testid="saved-loop" />
            ) : (
              <canvas ref={previewRef} width={360} height={previewH} className="absolute inset-0 h-full w-full" data-testid="crop-preview" />
            )}
            {tab !== 'still' && (
              <span className="absolute left-2 top-2 rounded px-1.5 py-0.5 font-mono text-[10px] font-bold text-black" style={{ background: YELLOW }}>{tab === 'video' ? 'VÍDEO' : 'LOOP'}</span>
            )}
          </div>
          <div className="flex items-center gap-3 p-3">
            <canvas ref={coverRef} width={160} height={Math.round(160 / ratio)} className="h-16 w-16 shrink-0 rounded-md bg-[#15181D] object-cover" data-testid="cover-thumb" />
            <div className="min-w-0">
              <p className="truncate text-sm font-bold uppercase" style={anton}>{exerciseName || 'Exercício'}</p>
              <p className="text-xs text-white/50">
                {tab === 'video' ? 'Card do treino com o vídeo tocando · ao lado, a capa das miniaturas' : tab === 'still' ? 'Ao lado, a nova imagem do exercício em todo o app' : 'Card do treino com o loop · miniatura 64×64 da capa'}
              </p>
            </div>
          </div>
        </div>

        {tab !== 'loop' ? (
          <>
            <button
              type="button"
              onClick={() => finalize()}
              disabled={!meta || !!busy}
              className="flex h-14 w-full items-center justify-center gap-2 rounded-xl text-xl text-black disabled:opacity-50"
              style={{ ...anton, background: YELLOW }}
            >
              FINALIZAR
            </button>
            <p className="text-xs text-white/60">
              {tab === 'video'
                ? `Envia o vídeo, ${cutActive ? 'corta, ' : ''}salva a capa, prepara o vídeo e identifica o exercício com a IA. Depois fecha sozinho.`
                : `${cutActive ? 'Corta o vídeo, salva' : 'Salva'} a imagem e identifica o exercício com a IA. Depois fecha sozinho.`}
            </p>
            {tab === 'still' && currentLoop && <p className="text-xs text-[#FFB95A]">Hoje este exercício mostra um vídeo no lugar da imagem. Com "Só imagem parada" ele volta a mostrar só a foto.</p>}
            {tab === 'video' && videoIsCurrent && <p className="text-xs font-semibold" style={{ color: YELLOW }}>Este vídeo já aparece no lugar da imagem.</p>}
            {needsUpload && videoUploading && <p className="text-xs text-white/50">O vídeo ainda está sendo enviado. Pode tocar em FINALIZAR: o app espera o envio terminar.</p>}
            <p className="text-xs text-white/50">{cutActive ? 'O vídeo cortado passa a ser o vídeo do exercício. O original fica guardado no Cloudflare.' : 'O vídeo completo continua como vídeo do exercício.'}</p>
            {currentLoop && (
              <button type="button" onClick={removeLoop} disabled={!!busy} className="flex h-11 items-center gap-2 text-xs font-semibold text-[#FF7A7A] disabled:opacity-40">
                {busy === 'remove' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />} Tirar o vídeo da imagem
              </button>
            )}
            <button type="button" onClick={() => setMoreOpen((v) => !v)} aria-expanded={moreOpen} className="h-11 text-xs text-white/50 underline">Mais opções</button>
            {moreOpen && (
              <div className="space-y-2 rounded-xl border border-[#23262D] bg-[#0B0D10] p-3">
                <button type="button" disabled={!loopMime || !!busy} onClick={() => { videoRef.current?.pause(); setTab('loop'); }} className="flex h-11 w-full items-center gap-2 rounded-lg border border-[#2B2F37] px-3 text-xs font-semibold disabled:opacity-40">
                  <Film className="h-4 w-4" /> Cortar um trecho em loop
                </button>
                {!loopMime && <p className="text-xs text-[#FFB95A]">Para cortar um trecho, use o computador (Chrome).</p>}
              </div>
            )}
          </>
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
              {busy === 'loop' ? <><Loader2 className="h-5 w-5 animate-spin" /> {progress > 0 ? `GERANDO ${Math.round(progress * 100)}%` : 'INICIANDO O VÍDEO…'}</> : 'SALVAR LOOP E CAPA'}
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
