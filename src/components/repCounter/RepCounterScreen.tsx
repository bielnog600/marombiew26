import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { PoseLandmarker } from '@mediapipe/tasks-vision';
import { Check, Loader2, Minus, Pause, Play, Plus, SwitchCamera, Volume2, VolumeX, X } from 'lucide-react';
import { useHoldAppUpdate } from '@/hooks/useHoldAppUpdate';
import { cn } from '@/lib/utils';
import {
  isRepBodyVisible, jointAngle, pickRepSide, POSE,
  type BodySide, type PosePoint, type RepExerciseConfig,
} from '@/lib/repCounter/exercises';
import {
  RepCounter, buildCameraMetrics, formatSecondsPt, repSpeech, restSpeech, slowSpeech, summarizeSeries,
  targetComparison, targetRepRange, numberWord,
  type CameraMetrics, type RepRecord, type RepSeriesSummary,
} from '@/lib/repCounter/counter';

const MP_VERSION = '0.10.17';
const WASM_URL = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MP_VERSION}/wasm`;
const MODEL_URL = 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task';

const YELLOW = '#F5C400';
const AMBER = '#FF9F1C';
const VOICE_KEY = 'mw_rep_counter_voice';
/** Abaixo disto (≈15 fps) a câmera cai para 480p. */
const SLOW_FRAME_MS = 66;
const CURVE_MS = 6000;

export interface RepCounterResult {
  reps: number;
  weight: string;
  /** RIR estimado (inteiro, limite de baixo da faixa); null sem estimativa. */
  rir: number | null;
  metrics: CameraMetrics;
}

interface Props {
  exerciseName: string;
  config: RepExerciseConfig;
  setNumber: number;
  totalSets: number;
  /** Meta do plano como está escrita (ex.: "6-8"). */
  targetLabel?: string | null;
  initialWeight: string;
  restSeconds: number;
  restLabel: string;
  onSave: (result: RepCounterResult) => void;
  onClose: () => void;
  /** Câmera negada ou indisponível: volta ao registro manual. */
  onCameraDenied: (message: string) => void;
}

type Phase = 'loading' | 'position' | 'counting' | 'done' | 'error';
type Facing = 'environment' | 'user';
type Alert = { kind: 'slow'; concentricS: number; baselineS: number } | { kind: 'short' } | null;

const readVoicePref = () => { try { return localStorage.getItem(VOICE_KEY) !== '0'; } catch { return true; } };

const mono = 'font-mono tabular-nums';
const anton: React.CSSProperties = { fontFamily: "'Anton', 'Inter', sans-serif", letterSpacing: '0.02em' };

const Chip: React.FC<{ label: string; value: string }> = ({ label, value }) => (
  <div className="flex-1 min-w-0 rounded-xl border border-white/10 bg-white/5 px-2.5 py-2 text-center">
    <p className="text-[9px] font-bold uppercase tracking-[0.16em] text-white/50">{label}</p>
    <p className={cn('text-sm font-bold text-white truncate', mono)}>{value}</p>
  </div>
);

const CheckRow: React.FC<{ ok: boolean; label: string }> = ({ ok, label }) => (
  <div className="flex items-center gap-2" data-ok={ok}>
    <span className={cn('h-5 w-5 rounded-full border flex items-center justify-center shrink-0', ok ? 'border-transparent' : 'border-white/25')} style={ok ? { background: YELLOW } : undefined}>
      {ok && <Check className="h-3.5 w-3.5 text-black" strokeWidth={3} />}
    </span>
    <span className={cn('text-[13px]', ok ? 'text-white' : 'text-white/55')}>{label}</span>
  </div>
);

/** Barrinhas de velocidade por rep (âmbar nas lentas). */
const SpeedBars: React.FC<{ summary: RepSeriesSummary; height?: number }> = ({ summary, height = 44 }) => (
  <div className="flex items-end gap-1" style={{ height }} data-testid="rep-speed-bars">
    {summary.relativeSpeed.map((v, i) => {
      const slow = summary.slowReps.includes(i + 1);
      return (
        <div key={i} className="flex-1 min-w-[4px] rounded-sm" style={{
          height: `${Math.max(12, Math.min(100, (v ?? 0.5) * 100))}%`,
          background: slow ? AMBER : YELLOW, opacity: v == null ? 0.35 : 1,
        }} />
      );
    })}
  </div>
);

const RepCounterScreen: React.FC<Props> = ({
  exerciseName, config, setNumber, totalSets, targetLabel, initialWeight, restSeconds, restLabel,
  onSave, onClose, onCameraDenied,
}) => {
  useHoldAppUpdate(true);
  const range = useMemo(() => targetRepRange(targetLabel), [targetLabel]);
  const target = range?.max ?? null;

  const [phase, setPhase] = useState<Phase>('loading');
  const phaseRef = useRef<Phase>('loading');
  const goPhase = (p: Phase) => { phaseRef.current = p; setPhase(p); };
  const [errorText, setErrorText] = useState('');
  const [facing, setFacing] = useState<Facing>('environment');
  const facingRef = useRef<Facing>('environment');
  const [voiceOn, setVoiceOn] = useState(readVoicePref);
  const voiceRef = useRef(voiceOn);
  voiceRef.current = voiceOn;
  const [checks, setChecks] = useState({ body: false, light: false, still: false });
  const [paused, setPaused] = useState(false);
  const pausedRef = useRef(false);
  const [live, setLive] = useState<{ count: number; last: RepRecord | null; status: string; interval: number | null; curve: string; ampRatio: number | null }>({ count: 0, last: null, status: 'waiting', interval: null, curve: '', ampRatio: null });
  const [alert, setAlert] = useState<Alert>(null);
  const [bubble, setBubble] = useState<string | null>(null);
  const [summary, setSummary] = useState<RepSeriesSummary | null>(null);
  const [liveSummary, setLiveSummary] = useState<RepSeriesSummary | null>(null);
  const [savedReps, setSavedReps] = useState(0);
  const [weight, setWeight] = useState(initialWeight);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const landmarkerRef = useRef<PoseLandmarker | null>(null);
  const rafRef = useRef<number | null>(null);
  const counterRef = useRef(new RepCounter(config));
  const sideRef = useRef<BodySide | null>(null);
  const lastSideRef = useRef<BodySide>('left');
  const processRef = useRef<(lms: PosePoint[] | undefined, now: number, video: HTMLVideoElement) => void>(() => {});
  const lastDetectRef = useRef(0);
  const frameCostRef = useRef({ ema: 0, n: 0, lowered: false });
  const stillRef = useRef<{ t: number; x: number; y: number }[]>([]);
  const lightRef = useRef({ at: 0, ok: false, canvas: null as HTMLCanvasElement | null });
  const curveRef = useRef<{ t: number; a: number }[]>([]);
  const pausedTotalRef = useRef(0);
  const pauseStartRef = useRef(0);
  const lastUiRef = useRef(0);
  const bubbleTimer = useRef<number | null>(null);
  const alertTimer = useRef<number | null>(null);
  const aliveRef = useRef(true);
  const repsRef = useRef<RepRecord[]>([]);

  const showBubble = useCallback((text: string, ms = 2600) => {
    setBubble(text);
    if (bubbleTimer.current) window.clearTimeout(bubbleTimer.current);
    bubbleTimer.current = window.setTimeout(() => setBubble(null), ms);
  }, []);

  const speak = useCallback((text: string, show = true) => {
    if (show) showBubble(text);
    if (!voiceRef.current) return;
    try {
      const synth = window.speechSynthesis;
      if (!synth || typeof SpeechSynthesisUtterance === 'undefined') return;
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'pt-BR';
      u.rate = 1.15;
      const voice = synth.getVoices().find((v) => /^pt[-_]BR/i.test(v.lang)) ?? synth.getVoices().find((v) => /^pt/i.test(v.lang));
      if (voice) u.voice = voice;
      synth.cancel();
      synth.speak(u);
    } catch { /* voz é opcional */ }
  }, [showBubble]);

  const toggleVoice = () => {
    const next = !voiceRef.current;
    voiceRef.current = next;
    setVoiceOn(next);
    try { localStorage.setItem(VOICE_KEY, next ? '1' : '0'); } catch { /* ignore */ }
    if (!next) { try { window.speechSynthesis?.cancel(); } catch { /* ignore */ } }
  };

  const stopLoop = () => { if (rafRef.current != null) cancelAnimationFrame(rafRef.current); rafRef.current = null; };
  const stopStream = () => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
  };

  const startCamera = async (mode: Facing) => {
    stopStream();
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: { ideal: mode }, width: { ideal: frameCostRef.current.lowered ? 640 : 1280 }, height: { ideal: frameCostRef.current.lowered ? 480 : 720 }, frameRate: { ideal: 30, max: 30 } },
    });
    if (!aliveRef.current) { stream.getTracks().forEach((t) => t.stop()); return; }
    streamRef.current = stream;
    const video = videoRef.current;
    if (!video) return;
    video.srcObject = stream;
    await video.play().catch(() => {});
  };

  const drawSkeleton = (lms: readonly PosePoint[] | null, side: BodySide, amber: boolean) => {
    const canvas = canvasRef.current, video = videoRef.current;
    if (!canvas || !video) return;
    const cw = canvas.clientWidth, ch = canvas.clientHeight;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (canvas.width !== Math.round(cw * dpr) || canvas.height !== Math.round(ch * dpr)) { canvas.width = Math.round(cw * dpr); canvas.height = Math.round(ch * dpr); }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cw, ch);
    if (!lms || !video.videoWidth) return;
    const vw = video.videoWidth, vh = video.videoHeight;
    const scale = Math.max(cw / vw, ch / vh);
    const dx = (cw - vw * scale) / 2, dy = (ch - vh * scale) / 2;
    const px = (i: number) => {
      const x = lms[i].x * vw * scale + dx;
      return { x: facingRef.current === 'user' ? cw - x : x, y: lms[i].y * vh * scale + dy };
    };
    const [a, b, c] = config.landmarks[side];
    // Só os membros usados: o trio do ângulo e a ligação com o tronco.
    const trunk = side === 'left' ? [POSE.leftShoulder, POSE.leftHip] : [POSE.rightShoulder, POSE.rightHip];
    const lines: [number, number][] = [[a, b], [b, c], [trunk[0], trunk[1]]];
    const color = amber ? AMBER : YELLOW;
    ctx.lineCap = 'round';
    ctx.strokeStyle = color; ctx.fillStyle = color;
    ctx.shadowColor = color; ctx.shadowBlur = 12;
    ctx.lineWidth = 5;
    for (const [i, j] of lines) {
      const p = px(i), q = px(j);
      ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); ctx.stroke();
    }
    for (const i of new Set([a, b, c, ...trunk])) {
      const p = px(i);
      ctx.beginPath(); ctx.arc(p.x, p.y, i === b ? 9 : 6, 0, Math.PI * 2); ctx.fill();
    }
    ctx.shadowBlur = 0;
  };

  const checkLight = (video: HTMLVideoElement, now: number) => {
    const l = lightRef.current;
    if (now - l.at < 500) return l.ok;
    l.at = now;
    try {
      if (!l.canvas) { l.canvas = document.createElement('canvas'); l.canvas.width = 32; l.canvas.height = 24; }
      const ctx = l.canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return l.ok;
      ctx.drawImage(video, 0, 0, 32, 24);
      const d = ctx.getImageData(0, 0, 32, 24).data;
      let sum = 0;
      for (let i = 0; i < d.length; i += 4) sum += 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
      l.ok = sum / (d.length / 4) > 45;
    } catch { l.ok = true; }
    return l.ok;
  };

  const finishSeries = useCallback(() => {
    if (phaseRef.current !== 'counting') return;
    const reps = counterRef.current.finish();
    if (!reps.length) {
      // Nada contado: volta a posicionar, sem tela de confirmação vazia.
      counterRef.current = new RepCounter(config);
      curveRef.current = [];
      setAlert(null);
      sideRef.current = null;
      goPhase('position');
      showBubble('Nenhuma rep contada. Confere a posição e tenta de novo.', 4000);
      return;
    }
    stopLoop();
    stopStream();
    repsRef.current = reps;
    const s = summarizeSeries(reps, config.concentric);
    setSummary(s);
    setSavedReps(reps.length);
    goPhase('done');
    speak(restSpeech(restSeconds), false);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [config, restSeconds, speak]);

  const refreshLive = (now: number, force = false) => {
    if (!force && now - lastUiRef.current < 120) return;
    lastUiRef.current = now;
    const c = counterRef.current;
    const pts = curveRef.current;
    let curve = '';
    if (pts.length > 1) {
      const t0 = pts[pts.length - 1].t - CURVE_MS;
      let lo = Infinity, hi = -Infinity;
      for (const p of pts) { if (p.a < lo) lo = p.a; if (p.a > hi) hi = p.a; }
      const span = Math.max(20, hi - lo);
      curve = pts.map((p) => `${(((p.t - t0) / CURVE_MS) * 100).toFixed(1)},${(4 + ((hi - p.a) / span) * 32).toFixed(1)}`).join(' ');
    }
    const s = c.count ? summarizeSeries(c.reps, config.concentric) : null;
    setLiveSummary(s);
    setLive({
      count: c.count,
      last: c.reps[c.reps.length - 1] ?? null,
      status: c.status(now - pausedTotalRef.current),
      interval: c.meanIntervalS(),
      curve,
      ampRatio: s ? s.amplitudeRatio[s.amplitudeRatio.length - 1] : null,
    });
  };

  const processFrame = (lms: PosePoint[] | undefined, now: number, video: HTMLVideoElement) => {
    const side = sideRef.current ?? (lms ? pickRepSide(config, lms) : lastSideRef.current);
    lastSideRef.current = side;
    const visible = isRepBodyVisible(config, lms, side);

    if (phaseRef.current === 'position') {
      let still = false;
      if (lms && visible) {
        const [, b] = config.landmarks[side];
        const hist = stillRef.current;
        hist.push({ t: now, x: lms[b].x, y: lms[b].y });
        while (hist.length > 1 && now - hist[0].t > 700) hist.shift();
        if (now - hist[0].t >= 500) {
          const xs = hist.map((h) => h.x), ys = hist.map((h) => h.y);
          still = Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) < 0.04;
        }
      } else stillRef.current = [];
      const light = checkLight(video, now);
      setChecks((prev) => (prev.body === visible && prev.light === light && prev.still === still ? prev : { body: visible, light, still }));
      drawSkeleton(visible ? lms! : null, side, false);
      return;
    }

    if (phaseRef.current !== 'counting') return;
    const c = counterRef.current;
    const tc = now - pausedTotalRef.current;
    let amber = false;
    if (!pausedRef.current) {
      const triple = config.landmarks[side];
      const usable = !!lms && triple.every((i) => (lms[i]?.visibility ?? 1) >= 0.3);
      if (usable) {
        const events = c.push(tc, jointAngle(lms!, triple, video.videoWidth / Math.max(1, video.videoHeight)));
        curveRef.current.push({ t: tc, a: c.smoothed });
        while (curveRef.current.length > 1 && tc - curveRef.current[0].t > CURVE_MS) curveRef.current.shift();
        if (events.length) {
          const rep = events.find((e) => e.type === 'rep');
          const slow = events.find((e) => e.type === 'slow');
          const short = events.find((e) => e.type === 'short');
          if (alertTimer.current) { window.clearTimeout(alertTimer.current); alertTimer.current = null; }
          if (slow && slow.type === 'slow') {
            setAlert({ kind: 'slow', concentricS: slow.concentricS, baselineS: slow.baselineS });
            const phrase = slowSpeech(slow.rep.n, target);
            speak(rep ? `${numberWord(slow.rep.n)}. ${phrase}` : phrase);
          } else if (rep) {
            if (short) {
              setAlert({ kind: 'short' });
              alertTimer.current = window.setTimeout(() => setAlert((a) => (a?.kind === 'short' ? null : a)), 3000);
              speak(repSpeech(rep.rep.n, target), false);
              showBubble('Rep curta · vai até o fim');
            } else {
              setAlert(null);
              speak(repSpeech(rep.rep.n, target));
            }
          }
          refreshLive(now, true);
        }
      }
      if (c.status(tc) === 'ended') { finishSeries(); return; }
    }
    const lastRep = c.reps[c.reps.length - 1];
    amber = !!lastRep && (lastRep.slow || lastRep.short);
    drawSkeleton(lms && visible ? lms : null, side, amber);
    refreshLive(now);
  };

  processRef.current = processFrame;

  const loop = useCallback(() => {
    rafRef.current = requestAnimationFrame(loop);
    const video = videoRef.current, lm = landmarkerRef.current;
    if (!video || !lm || video.readyState < 2 || !video.videoWidth) return;
    const now = performance.now();
    if (now - lastDetectRef.current < 33) return;
    lastDetectRef.current = now;
    try {
      const res = lm.detectForVideo(video, now);
      const cost = performance.now() - now;
      const fc = frameCostRef.current;
      fc.ema = fc.n ? fc.ema * 0.9 + cost * 0.1 : cost;
      fc.n += 1;
      if (!fc.lowered && fc.n > 45 && fc.ema > SLOW_FRAME_MS) {
        // Celular fraco: baixa a câmera para 480p.
        fc.lowered = true;
        streamRef.current?.getVideoTracks()[0]?.applyConstraints({ width: { ideal: 640 }, height: { ideal: 480 } }).catch(() => {});
      }
      processRef.current(res.landmarks?.[0] as PosePoint[] | undefined, now, video);
    } catch { /* quadro perdido */ }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const begin = useCallback(async (mode: Facing) => {
    goPhase('loading');
    try {
      const cameraPromise = startCamera(mode);
      if (!landmarkerRef.current) {
        const vision = await import('@mediapipe/tasks-vision');
        const fileset = await vision.FilesetResolver.forVisionTasks(WASM_URL);
        const create = (delegate: 'GPU' | 'CPU') => vision.PoseLandmarker.createFromOptions(fileset, {
          baseOptions: { modelAssetPath: MODEL_URL, delegate },
          runningMode: 'VIDEO', numPoses: 1,
          minPoseDetectionConfidence: 0.5, minPosePresenceConfidence: 0.5, minTrackingConfidence: 0.5,
        });
        landmarkerRef.current = await create('GPU').catch(() => create('CPU'));
      }
      await cameraPromise;
      if (!aliveRef.current) return;
      sideRef.current = null;
      stillRef.current = [];
      goPhase('position');
      stopLoop();
      rafRef.current = requestAnimationFrame(loop);
    } catch (e: any) {
      stopLoop(); stopStream();
      if (!aliveRef.current) return;
      const name = e?.name ?? '';
      if (name === 'NotAllowedError' || name === 'SecurityError') { onCameraDenied('Sem acesso à câmera. Registre a série manualmente.'); return; }
      if (name === 'NotFoundError' || name === 'OverconstrainedError' || name === 'NotReadableError') { onCameraDenied('Não deu para abrir a câmera. Registre a série manualmente.'); return; }
      setErrorText(navigator.onLine
        ? 'Não foi possível carregar o contador. Tente de novo.'
        : 'O contador precisa de internet no primeiro uso. Depois funciona sem internet.');
      goPhase('error');
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loop]);

  useEffect(() => {
    aliveRef.current = true;
    void begin('environment');
    return () => {
      aliveRef.current = false;
      stopLoop(); stopStream();
      try { landmarkerRef.current?.close(); } catch { /* ignore */ }
      landmarkerRef.current = null;
      try { window.speechSynthesis?.cancel(); } catch { /* ignore */ }
      if (bubbleTimer.current) window.clearTimeout(bubbleTimer.current);
      if (alertTimer.current) window.clearTimeout(alertTimer.current);
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const switchCamera = () => {
    const next: Facing = facingRef.current === 'environment' ? 'user' : 'environment';
    facingRef.current = next; setFacing(next);
    void startCamera(next).catch(() => {});
  };

  const startSeries = () => {
    counterRef.current = new RepCounter(config);
    // Lado do corpo fica fixo durante a série.
    sideRef.current = lastSideRef.current;
    curveRef.current = [];
    pausedTotalRef.current = 0;
    pausedRef.current = false; setPaused(false);
    setAlert(null); setLiveSummary(null);
    setLive({ count: 0, last: null, status: 'waiting', interval: null, curve: '', ampRatio: null });
    goPhase('counting');
    // Dentro do toque: libera a voz no iPhone.
    speak('Pode começar');
  };

  const togglePause = () => {
    const now = performance.now();
    if (pausedRef.current) { pausedTotalRef.current += now - pauseStartRef.current; pausedRef.current = false; setPaused(false); }
    else { pauseStartRef.current = now; pausedRef.current = true; setPaused(true); }
  };

  const save = () => {
    const reps = Math.max(1, savedReps);
    onSave({
      reps,
      weight: weight.trim(),
      rir: summary?.rir?.value ?? null,
      metrics: buildCameraMetrics(repsRef.current, config, reps),
    });
  };

  const isAlert = phase === 'counting' && !!alert;
  const accent = isAlert ? AMBER : YELLOW;
  const left = target != null ? Math.max(0, target - live.count) : null;
  const shortName = exerciseName.length > 22 ? `${exerciseName.slice(0, 21)}…` : exerciseName;
  const closingS = live.last?.closingS ?? null;
  const openingS = live.last?.openingS ?? null;
  const showVideo = phase === 'loading' || phase === 'position' || phase === 'counting';

  const content = (
    <div className="fixed inset-0 z-[130] flex flex-col overflow-hidden text-white" style={{ background: '#0B0D10' }} data-testid="rep-counter-screen" data-phase={phase}>
      {showVideo && (
        <>
          <video ref={videoRef} playsInline muted autoPlay className="absolute inset-0 h-full w-full object-cover" style={facing === 'user' ? { transform: 'scaleX(-1)' } : undefined} />
          <canvas ref={canvasRef} className="absolute inset-0 h-full w-full pointer-events-none" />
        </>
      )}

      {phase === 'loading' && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-[#0B0D10]/85">
          <Loader2 className="h-8 w-8 animate-spin" style={{ color: YELLOW }} />
          <p className="text-sm text-white/70">Abrindo a câmera…</p>
          <button type="button" onClick={onClose} className="mt-2 min-h-11 px-4 text-sm text-white/60 underline">Cancelar</button>
        </div>
      )}

      {phase === 'error' && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 px-8 text-center">
          <p className="text-base text-white/85">{errorText}</p>
          <button type="button" onClick={() => void begin(facingRef.current)} className="min-h-12 w-full max-w-xs rounded-2xl font-bold text-black" style={{ background: YELLOW }}>Tentar de novo</button>
          <button type="button" onClick={onClose} className="min-h-11 px-4 text-sm text-white/60 underline">Voltar ao registro manual</button>
        </div>
      )}

      {phase === 'position' && (
        <div className="relative z-10 flex h-full flex-col" style={{ paddingTop: 'env(safe-area-inset-top)' }}>
          <div className="flex items-start justify-between gap-3 bg-gradient-to-b from-black/80 to-transparent px-4 pb-6 pt-3">
            <div className="min-w-0">
              <h2 className="truncate text-2xl uppercase leading-tight" style={anton}>{exerciseName}</h2>
              <p className="text-[11px] font-bold uppercase tracking-[0.2em]" style={{ color: YELLOW }}>Série {setNumber} de {totalSets}</p>
            </div>
            <div className="flex shrink-0 gap-2">
              <button type="button" aria-label="Trocar câmera" onClick={switchCamera} className="flex h-11 w-11 items-center justify-center rounded-full bg-black/60 backdrop-blur"><SwitchCamera className="h-5 w-5" /></button>
              <button type="button" aria-label="Fechar" onClick={onClose} className="flex h-11 w-11 items-center justify-center rounded-full bg-black/60 backdrop-blur"><X className="h-5 w-5" /></button>
            </div>
          </div>
          <div className="relative mx-6 min-h-0 flex-1">
            <div className="absolute inset-0 rounded-3xl border-2 border-dashed" style={{ borderColor: checks.body ? YELLOW : 'rgba(245,196,0,.55)' }} />
            {bubble && <p className="absolute inset-x-3 bottom-3 rounded-xl bg-white px-3 py-2 text-center text-sm font-semibold text-black">{bubble}</p>}
          </div>
          <div className="mt-3 space-y-3 rounded-t-3xl border-t border-white/10 px-4 pt-4" style={{ background: 'rgba(11,13,16,.94)', paddingBottom: 'calc(env(safe-area-inset-bottom) + 14px)' }}>
            <p className="text-[13px] leading-snug text-white/80">Celular no chão ou no banco, de lado, a 2–3 m. Corpo inteiro dentro da moldura.</p>
            <div className="grid grid-cols-1 gap-1.5" data-testid="rep-checklist">
              <CheckRow ok={checks.body} label="Corpo inteiro visível" />
              <CheckRow ok={checks.light} label="Luz boa" />
              <CheckRow ok={checks.still} label="Celular parado" />
            </div>
            <div className="flex gap-2">
              <Chip label="Meta" value={targetLabel ? `${targetLabel} reps` : '—'} />
              <Chip label="Carga" value={weight.trim() ? `${weight} kg` : '—'} />
              <Chip label="Descanso" value={restLabel} />
            </div>
            <button type="button" role="switch" aria-checked={voiceOn} onClick={toggleVoice} className="flex min-h-11 w-full items-center justify-between rounded-xl border border-white/10 bg-white/5 px-3">
              <span className="flex items-center gap-2 text-sm">{voiceOn ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />} Voz contando as reps</span>
              <span className="relative h-6 w-11 rounded-full transition-colors" style={{ background: voiceOn ? YELLOW : 'rgba(255,255,255,.18)' }}>
                <span className={cn('absolute top-0.5 h-5 w-5 rounded-full bg-black transition-all', voiceOn ? 'left-[22px]' : 'left-0.5 bg-white')} />
              </span>
            </button>
            <button type="button" disabled={!checks.body} onClick={startSeries} className="min-h-14 w-full rounded-2xl text-xl uppercase text-black disabled:opacity-40" style={{ ...anton, background: YELLOW }}>
              Começar série
            </button>
            <p className="text-center text-[11px] text-white/50">O vídeo fica só no celular. Nada é gravado nem enviado.</p>
          </div>
        </div>
      )}

      {phase === 'counting' && (
        <div className="relative z-10 flex h-full flex-col" style={{ paddingTop: 'env(safe-area-inset-top)' }}>
          <div className="flex items-center gap-2 bg-gradient-to-b from-black/85 to-transparent px-3 pb-5 pt-3">
            <span className="flex min-w-0 flex-1 items-center gap-2 rounded-full bg-black/60 px-3 py-2 text-[11px] font-bold uppercase tracking-[0.14em] backdrop-blur">
              <span className="h-2 w-2 shrink-0 animate-pulse rounded-full" style={{ background: paused ? 'rgba(255,255,255,.5)' : '#FF3B30' }} />
              <span className="truncate">{paused ? 'Pausado' : 'Ao vivo'} · {shortName} · S{setNumber}</span>
            </span>
            <button type="button" aria-label={voiceOn ? 'Silenciar' : 'Ligar som'} onClick={toggleVoice} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-black/60 backdrop-blur">{voiceOn ? <Volume2 className="h-5 w-5" /> : <VolumeX className="h-5 w-5" />}</button>
            <button type="button" aria-label={paused ? 'Continuar' : 'Pausar'} onClick={togglePause} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-black/60 backdrop-blur">{paused ? <Play className="h-5 w-5" /> : <Pause className="h-5 w-5" />}</button>
          </div>

          <div className="grid grid-cols-2 gap-2 px-3">
            <div className="rounded-2xl border border-white/10 bg-black/60 p-3 backdrop-blur" data-testid="rep-count-card">
              <p className="text-[9px] font-bold uppercase tracking-[0.18em] text-white/55">Reps</p>
              <p className={cn('leading-none', mono)}>
                <span className="text-5xl font-black" style={{ color: accent }}>{live.count}</span>
                {target != null && <span className="text-xl font-bold text-white/50"> / {target}</span>}
              </p>
              {target != null && (
                <div className="mt-2 flex gap-0.5">
                  {Array.from({ length: Math.min(target, 30) }, (_, i) => (
                    <span key={i} className="h-1 flex-1 rounded-full" style={{ background: i < live.count ? accent : 'rgba(255,255,255,.16)' }} />
                  ))}
                </div>
              )}
              <p className="mt-1.5 text-[11px] text-white/60">{left == null ? 'sem meta de reps' : left === 0 ? 'meta batida' : left === 1 ? 'falta 1' : `faltam ${left}`}</p>
            </div>

            {alert?.kind === 'slow' && liveSummary ? (
              <div className="rounded-2xl border bg-black/60 p-3 backdrop-blur" style={{ borderColor: AMBER }} data-testid="rep-speed-card">
                <p className="text-[9px] font-bold uppercase tracking-[0.18em]" style={{ color: AMBER }}>Velocidade por rep</p>
                <div className="mt-1.5"><SpeedBars summary={liveSummary} height={40} /></div>
                <p className={cn('mt-1.5 text-[11px] text-white/75', mono)}>queda de {Math.round((liveSummary.velocityDrop ?? 0) * 100)}%</p>
              </div>
            ) : (
              <div className="rounded-2xl border border-white/10 bg-black/60 p-3 backdrop-blur" data-testid="rep-cadence-card">
                <p className="text-[9px] font-bold uppercase tracking-[0.18em] text-white/55">Cadência</p>
                <svg viewBox="0 0 100 40" preserveAspectRatio="none" className="mt-1 h-10 w-full">
                  {live.curve && <polyline points={live.curve} fill="none" stroke={accent} strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />}
                </svg>
                <p className={cn('mt-1 text-[11px] text-white/85', mono)}>
                  {live.last ? `${config.verbs.closing} ${formatSecondsPt(closingS).replace(' s', 's')} · ${config.verbs.opening} ${formatSecondsPt(openingS).replace(' s', 's')}` : 'esperando a 1ª rep'}
                </p>
                <p className={cn('text-[11px] text-white/55', mono)}>{live.ampRatio != null ? `amplitude ${Math.round(live.ampRatio * 100)}%` : ' '}</p>
              </div>
            )}
          </div>

          <div className="flex min-h-0 flex-1 items-end justify-center px-6 pb-3">
            {bubble && <p className="max-w-full rounded-2xl rounded-bl-sm bg-white px-4 py-2.5 text-center text-lg font-bold text-black shadow-xl" data-testid="rep-bubble">{bubble}</p>}
          </div>

          <div className="mx-3 mb-0 rounded-2xl border bg-black/75 p-3 backdrop-blur" style={{ borderColor: isAlert ? AMBER : 'rgba(255,255,255,.12)', marginBottom: 'calc(env(safe-area-inset-bottom) + 12px)' }} data-testid="rep-console">
            <div className="flex items-center gap-3">
              <div className="min-w-0 flex-1">
                {alert?.kind === 'slow' ? (
                  <>
                    <p className="text-lg uppercase leading-tight" style={{ ...anton, color: AMBER }}>Ficando lento</p>
                    <p className={cn('text-xs text-white/80', mono)}>{config.verbs.concentricPast} em {formatSecondsPt(alert.concentricS)}, nas primeiras foi {formatSecondsPt(alert.baselineS)}</p>
                    {liveSummary?.rir && <p className="text-xs text-white/60">Estimativa: RIR {liveSummary.rir.label}</p>}
                  </>
                ) : alert?.kind === 'short' ? (
                  <>
                    <p className="text-lg uppercase leading-tight" style={{ ...anton, color: AMBER }}>Rep curta</p>
                    <p className="text-xs text-white/80">Vai até o fim</p>
                  </>
                ) : paused ? (
                  <p className="text-sm font-semibold text-white/85">Pausado · toque em continuar</p>
                ) : live.status === 'paused' ? (
                  <p className="text-sm font-semibold text-white/85">Pausou · contagem segura</p>
                ) : live.count === 0 ? (
                  <p className="text-sm font-semibold text-white/85">Pronto · pode começar</p>
                ) : (
                  <p className={cn('text-sm font-semibold text-white/90', mono)}>
                    Contando · rep {live.count}{target != null ? ` de ${target}` : ''}{live.interval != null ? ` · ${formatSecondsPt(live.interval)} por rep` : ''}
                  </p>
                )}
              </div>
              <button type="button" onClick={finishSeries} className="min-h-12 shrink-0 rounded-xl px-4 text-base uppercase text-black" style={{ ...anton, background: accent }}>Encerrar</button>
            </div>
          </div>
        </div>
      )}

      {phase === 'done' && summary && (
        <div className="relative z-10 flex h-full flex-col overflow-y-auto px-4" style={{ paddingTop: 'calc(env(safe-area-inset-top) + 16px)', paddingBottom: 'calc(env(safe-area-inset-bottom) + 16px)' }}>
          <div className="rounded-2xl border border-white/10 bg-white/5 p-4">
            <p className="text-2xl uppercase leading-tight" style={{ ...anton, color: YELLOW }}>Série {setNumber} concluída</p>
            <p className={cn('text-sm text-white/65', mono)}>{exerciseName} · {Math.round(summary.durationS)} s de série</p>
          </div>

          <p className="mb-2 mt-4 text-[11px] font-bold uppercase tracking-[0.2em] text-white/55">Confere e salva</p>
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-2xl border border-white/10 bg-white/5 p-3">
              <p className="text-[9px] font-bold uppercase tracking-[0.18em] text-white/55">Reps</p>
              <div className="mt-1 flex items-center justify-between gap-1">
                <button type="button" aria-label="Diminuir reps" onClick={() => setSavedReps((v) => Math.max(1, v - 1))} className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/10"><Minus className="h-4 w-4" /></button>
                <span className={cn('text-4xl font-black', mono)} style={{ color: YELLOW }} data-testid="rep-saved-reps">{savedReps}</span>
                <button type="button" aria-label="Aumentar reps" onClick={() => setSavedReps((v) => Math.min(100, v + 1))} className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/10"><Plus className="h-4 w-4" /></button>
              </div>
              <p className="mt-1 text-[10px] text-white/45">câmera contou {summary.reps}</p>
            </div>
            <label className="rounded-2xl border border-white/10 bg-white/5 p-3">
              <span className="text-[9px] font-bold uppercase tracking-[0.18em] text-white/55">Carga (kg)</span>
              <input
                aria-label="Carga em kg" type="text" inputMode="decimal" value={weight}
                onChange={(e) => { const v = e.target.value.replace('.', ','); if (/^\d{0,3}(,\d{0,2})?$/.test(v)) setWeight(v); }}
                placeholder="kg"
                className={cn('mt-1 h-11 w-full rounded-xl bg-white/10 text-center text-3xl font-black text-white outline-none focus:ring-2 focus:ring-[#F5C400]', mono)}
              />
              <span className="mt-1 block text-[10px] text-white/45">pode ajustar</span>
            </label>
          </div>

          <div className="mt-2 grid grid-cols-3 gap-2">
            <div className="rounded-xl border border-white/10 bg-white/5 p-2 text-center">
              <p className="text-[9px] font-bold uppercase tracking-[0.14em] text-white/50">RIR estim.</p>
              <p className={cn('text-lg font-black', mono)}>{summary.rir?.label ?? '—'}</p>
            </div>
            <div className="rounded-xl border border-white/10 bg-white/5 p-2 text-center">
              <p className="text-[9px] font-bold uppercase tracking-[0.14em] text-white/50">{config.verbs.concentricNoun} média</p>
              <p className={cn('text-lg font-black', mono)}>{formatSecondsPt(summary.avgConcentricS)}</p>
            </div>
            <div className="rounded-xl border border-white/10 bg-white/5 p-2 text-center">
              <p className="text-[9px] font-bold uppercase tracking-[0.14em] text-white/50">Amplitude média</p>
              <p className={cn('text-lg font-black', mono)}>{summary.avgAmplitudeRatio != null ? `${Math.round(summary.avgAmplitudeRatio * 100)}%` : '—'}</p>
            </div>
          </div>

          <div className="mt-2 rounded-2xl border border-white/10 bg-white/5 p-3">
            <p className="mb-2 text-[9px] font-bold uppercase tracking-[0.18em] text-white/55">Velocidade de cada rep</p>
            <SpeedBars summary={summary} height={52} />
            {summary.slowReps.length > 0 && <p className="mt-2 text-[11px]" style={{ color: AMBER }}>Em âmbar: reps mais lentas.</p>}
          </div>

          <p className="mt-3 text-sm text-white/85" data-testid="rep-target-comparison">{targetComparison(savedReps, range)}</p>
          {summary.rir && <p className="text-[11px] text-white/45">RIR é estimativa pela queda de velocidade.</p>}

          <div className="mt-auto space-y-2 pt-4">
            <button type="button" onClick={save} className="min-h-14 w-full rounded-2xl text-xl uppercase text-black" style={{ ...anton, background: YELLOW }}>Salvar série</button>
            <button type="button" onClick={onClose} className="min-h-11 w-full rounded-2xl text-sm font-semibold text-white/65">Descartar</button>
          </div>
        </div>
      )}
    </div>
  );

  return createPortal(content, document.body);
};

export default RepCounterScreen;
