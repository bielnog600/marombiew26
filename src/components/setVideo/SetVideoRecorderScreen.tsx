import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Loader2, RotateCcw, Send, Square, SwitchCamera, Video, X } from 'lucide-react';
import { useHoldAppUpdate } from '@/hooks/useHoldAppUpdate';
import { cn } from '@/lib/utils';
import { MAX_RECORD_S, formatVideoTime } from '@/lib/setVideo/core';
import { StillnessDetector, frameDiff } from '@/lib/setVideo/motion';
import { SetRecorder, setRecorderSupported, type RecordedVideo } from '@/lib/setVideo/recorder';

const YELLOW = '#F5C400';
const AMBER = '#FF9F1C';
const COUNTDOWN_S = 5;
const anton: React.CSSProperties = { fontFamily: "'Anton', 'Inter', sans-serif", letterSpacing: '0.02em' };
const mono = 'font-mono tabular-nums';

interface Props {
  exerciseName: string;
  setNumber: number;
  typeLabel: string;
  /** O coach pediu vídeo deste exercício. */
  requested: boolean;
  /** "Enviar para o coach": o vídeo vai para a fila de envio. */
  onSend: (video: RecordedVideo) => void;
  onClose: () => void;
  onCameraDenied: (message: string) => void;
}

type Stage = 'loading' | 'ready' | 'countdown' | 'recording' | 'review' | 'error';
type Facing = 'environment' | 'user';

/** Exercício sem contagem pela câmera: só grava a série para o coach (toque ou 4 s parado). */
const SetVideoRecorderScreen: React.FC<Props> = ({ exerciseName, setNumber, typeLabel, requested, onSend, onClose, onCameraDenied }) => {
  useHoldAppUpdate(true);
  const [stage, setStage] = useState<Stage>('loading');
  const stageRef = useRef<Stage>('loading');
  const go = (s: Stage) => { stageRef.current = s; setStage(s); };
  const [facing, setFacing] = useState<Facing>('environment');
  const facingRef = useRef<Facing>('environment');
  const [count, setCount] = useState(COUNTDOWN_S);
  const [elapsed, setElapsed] = useState(0);
  const [hint, setHint] = useState<string | null>(null);
  const [video, setVideo] = useState<RecordedVideo | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef(new SetRecorder());
  const timers = useRef<number[]>([]);
  const aliveRef = useRef(true);

  const clearTimers = () => { timers.current.forEach((t) => { window.clearInterval(t); window.clearTimeout(t); }); timers.current = []; };
  const stopStream = () => { streamRef.current?.getTracks().forEach((t) => t.stop()); streamRef.current = null; };

  const startCamera = useCallback(async (mode: Facing) => {
    stopStream();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: mode }, width: { ideal: 1280, max: 1280 }, height: { ideal: 720, max: 720 }, frameRate: { ideal: 30, max: 30 } },
      });
      if (!aliveRef.current) { stream.getTracks().forEach((t) => t.stop()); return; }
      streamRef.current = stream;
      if (videoRef.current) { videoRef.current.srcObject = stream; await videoRef.current.play().catch(() => {}); }
      go('ready');
    } catch (e: any) {
      if (!aliveRef.current) return;
      const name = e?.name ?? '';
      if (name === 'NotAllowedError' || name === 'SecurityError') { onCameraDenied('Sem acesso à câmera. Não deu para gravar a série.'); return; }
      onCameraDenied('Não deu para abrir a câmera.');
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    aliveRef.current = true;
    if (!setRecorderSupported()) { go('error'); return; }
    void startCamera('environment');
    return () => {
      aliveRef.current = false;
      clearTimers();
      recorderRef.current.cancel();
      stopStream();
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => () => { if (previewUrl) URL.revokeObjectURL(previewUrl); }, [previewUrl]);

  const finish = useCallback(async () => {
    if (stageRef.current !== 'recording') return;
    clearTimers();
    const out = await recorderRef.current.stop();
    recorderRef.current = new SetRecorder();
    if (!aliveRef.current) return;
    if (!out) { setHint('Não deu para gravar. Tenta de novo.'); go('ready'); return; }
    setVideo(out);
    setPreviewUrl(URL.createObjectURL(out.blob));
    go('review');
  }, []);

  const beginRecording = () => {
    const stream = streamRef.current;
    if (!stream) return;
    const ok = recorderRef.current.start(stream, performance.now(), {
      onWarn: () => setHint('A gravação termina em 10 s'),
      onLimit: () => { void finish(); },
    });
    if (!ok) { setHint('Este aparelho não conseguiu gravar.'); go('ready'); return; }
    setElapsed(0);
    setHint('Gravando. Para sozinho 4 s depois de você parar.');
    go('recording');
    // Fim automático: 4 s parado depois de se mexer (diferença entre quadros pequenos).
    const detector = new StillnessDetector();
    const canvas = document.createElement('canvas');
    canvas.width = 32; canvas.height = 24;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    let prev: Uint8ClampedArray | null = null;
    timers.current.push(window.setInterval(() => {
      setElapsed(recorderRef.current.elapsedS());
      const el = videoRef.current;
      if (!ctx || !el || el.readyState < 2) return;
      try {
        ctx.drawImage(el, 0, 0, 32, 24);
        const cur = ctx.getImageData(0, 0, 32, 24).data;
        if (prev && detector.push(performance.now(), frameDiff(prev, cur)) === 'stop') void finish();
        prev = new Uint8ClampedArray(cur);
      } catch { /* quadro perdido */ }
    }, 200));
  };

  const startCountdown = () => {
    setHint(null);
    setCount(COUNTDOWN_S);
    go('countdown');
    let left = COUNTDOWN_S;
    const t = window.setInterval(() => {
      left -= 1;
      if (left <= 0) { clearTimers(); beginRecording(); }
      else setCount(left);
    }, 1000);
    timers.current.push(t);
  };

  const redo = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(null); setVideo(null); setHint(null);
    go('ready');
    if (videoRef.current && streamRef.current) { videoRef.current.srcObject = streamRef.current; void videoRef.current.play().catch(() => {}); }
  };

  const switchCamera = () => {
    const next: Facing = facingRef.current === 'environment' ? 'user' : 'environment';
    facingRef.current = next; setFacing(next);
    void startCamera(next);
  };

  const iconBtn = 'flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-black/60 backdrop-blur';
  const live = stage !== 'review' && stage !== 'error';

  return createPortal(
    <div className="fixed inset-0 z-[130] flex flex-col overflow-hidden text-white" style={{ background: '#0B0D10' }} data-testid="set-video-recorder" data-stage={stage}>
      <video ref={videoRef} playsInline muted autoPlay className={cn('absolute inset-0 h-full w-full object-cover', !live && 'hidden')} style={facing === 'user' ? { transform: 'scaleX(-1)' } : undefined} />
      {stage === 'review' && previewUrl && <video src={previewUrl} playsInline muted loop autoPlay controls className="absolute inset-0 h-full w-full bg-black object-contain" data-testid="set-video-preview" />}

      <div className="relative z-10 flex items-start justify-between gap-3 bg-gradient-to-b from-black/85 to-transparent px-4 pb-6" style={{ paddingTop: 'calc(env(safe-area-inset-top) + 12px)' }}>
        <div className="min-w-0">
          <h2 className="truncate text-2xl uppercase leading-tight" style={anton}>{exerciseName}</h2>
          <p className="text-[11px] font-bold uppercase tracking-[0.2em]" style={{ color: YELLOW }}>Série {setNumber} · {typeLabel} · vídeo para o coach</p>
          {requested && <p className="text-[10px] font-bold uppercase tracking-[0.14em]" style={{ color: AMBER }}>Coach pediu vídeo</p>}
        </div>
        <div className="flex shrink-0 gap-2">
          {stage === 'ready' && <button type="button" aria-label="Trocar câmera" onClick={switchCamera} className={iconBtn}><SwitchCamera className="h-5 w-5" /></button>}
          <button type="button" aria-label="Fechar" onClick={onClose} className={iconBtn}><X className="h-5 w-5" /></button>
        </div>
      </div>

      <div className="relative z-10 flex min-h-0 flex-1 items-center justify-center px-6">
        {stage === 'loading' && <div className="flex flex-col items-center gap-3"><Loader2 className="h-8 w-8 animate-spin" style={{ color: YELLOW }} /><p className="text-sm text-white/70">Abrindo a câmera…</p></div>}
        {stage === 'error' && <p className="text-center text-base text-white/85">Este aparelho não consegue gravar vídeo pelo app.</p>}
        {stage === 'countdown' && <p role="timer" className={cn('text-[9rem] font-black leading-none', mono)} style={{ color: YELLOW }} data-testid="set-video-countdown">{count}</p>}
        {stage === 'recording' && (
          <div className="self-start rounded-full bg-black/70 px-4 py-2 backdrop-blur" data-testid="set-video-timer">
            <span className="mr-2 inline-block h-2.5 w-2.5 animate-pulse rounded-full align-middle" style={{ background: '#FF3B30' }} />
            <span className={cn('align-middle text-2xl font-black', mono)}>{formatVideoTime(elapsed)}</span>
            <span className={cn('align-middle text-sm text-white/55', mono)}> / {formatVideoTime(MAX_RECORD_S)}</span>
          </div>
        )}
      </div>

      <div className="relative z-10 space-y-3 rounded-t-3xl border-t border-white/10 px-4 pt-4" style={{ background: 'rgba(11,13,16,.94)', paddingBottom: 'calc(env(safe-area-inset-bottom) + 14px)' }}>
        {hint && <p className="text-center text-sm font-semibold" style={{ color: stage === 'recording' ? YELLOW : AMBER }} data-testid="set-video-hint">{hint}</p>}
        {stage === 'ready' && (
          <>
            <p className="text-[13px] leading-snug text-white/80">Celular parado, corpo inteiro na imagem. Toque em Gravar e vá para a posição: começa em {COUNTDOWN_S} s e para sozinho 4 s depois de você parar (ou no toque em Parar). Até {MAX_RECORD_S} s.</p>
            <button type="button" onClick={startCountdown} className="flex min-h-14 w-full items-center justify-center gap-2 rounded-2xl text-xl uppercase text-black" style={{ ...anton, background: YELLOW }}><Video className="h-5 w-5" /> Gravar</button>
          </>
        )}
        {stage === 'countdown' && <button type="button" onClick={() => { clearTimers(); go('ready'); }} className="min-h-12 w-full rounded-2xl border border-white/20 text-sm font-semibold">Cancelar</button>}
        {stage === 'recording' && <button type="button" onClick={() => void finish()} className="flex min-h-14 w-full items-center justify-center gap-2 rounded-2xl text-xl uppercase text-black" style={{ ...anton, background: AMBER }}><Square className="h-5 w-5" /> Parar</button>}
        {stage === 'review' && video && (
          <>
            <p className={cn('text-center text-sm text-white/75', mono)}>{formatVideoTime(video.durationS)} · {(video.blob.size / 1_048_576).toFixed(1).replace('.', ',')} MB{video.truncated ? ' · cortado em 90 s' : ''}</p>
            <button type="button" onClick={() => onSend(video)} className="flex min-h-14 w-full items-center justify-center gap-2 rounded-2xl text-xl uppercase text-black" style={{ ...anton, background: YELLOW }}><Send className="h-5 w-5" /> Enviar para o coach</button>
            <button type="button" onClick={redo} className="flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl border border-white/20 text-sm font-semibold"><RotateCcw className="h-4 w-4" /> Gravar de novo</button>
          </>
        )}
        {stage === 'error' && <button type="button" onClick={onClose} className="min-h-12 w-full rounded-2xl border border-white/20 text-sm font-semibold">Voltar</button>}
        <p className="text-center text-[11px] text-white/50">O vídeo vai só para o teu coach.</p>
      </div>
    </div>,
    document.body,
  );
};

export default SetVideoRecorderScreen;
