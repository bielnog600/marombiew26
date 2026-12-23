import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { PoseLandmarker } from '@mediapipe/tasks-vision';
import { Camera, Check, ChevronRight, Loader2, Minus, Pause, Pencil, Play, Plus, SwitchCamera, Video, Volume2, VolumeX, X } from 'lucide-react';
import { useHoldAppUpdate } from '@/hooks/useHoldAppUpdate';
import { cn } from '@/lib/utils';
import { supabase } from '@/integrations/supabase/client';
import {
  isRepBodyVisible, pickRepSide, repSignal, POSE,
  type BodySide, type PosePoint, type RepExerciseConfig, type RepExerciseId,
} from '@/lib/repCounter/exercises';
import {
  RuleSeriesCounter, buildRuleCameraMetrics, cameraSessionRow, isRuleRep, ruleRepSpeech, ruleVoiceKeys,
  type CameraMode, type RuleSample,
} from '@/lib/repCounter/ruleCounter';
import {
  DEPTH_LEVELS, FacingGate, SIDE_POINTS, isFacingCamera, isFullBodyVisible, type Landmark,
} from '@/lib/liveCorrection/squatAnalysis';
import { ARM_POINTS, LEG_LABELS, isWrongView, wrongViewMessage, type LiveSessionSummary } from '@/lib/liveCorrection/exercises';
import { legSwitchMessage, voicePhraseKey } from '@/lib/liveCorrection/voice/phrases';
import { MotivationPicker, type VoiceMoment } from '@/lib/liveCorrection/voice/motivation';
import type { VoiceItem } from '@/lib/liveCorrection/voice/queue';
import {
  buildCameraMetrics, formatSecondsPt, summarizeSeries,
  targetComparison, targetRepRange,
  type CameraMetrics, type RepEvent, type RepRecord, type RepSeriesSummary,
} from '@/lib/repCounter/counter';
import { PREPARE_AT_S, RepSessionFlow, type FlowAction, type FlowPhase } from '@/lib/repCounter/sessionFlow';
import { REP_VOICE_KEY, getRepVoice, repVoiceEnabled } from '@/lib/repCounter/voice';
import { REP_VOICE_PRIORITY, repLine, resolveRepLine, slowLine, type RepLine } from '@/lib/repCounter/voiceLines';
import { loadStepFor } from '@/lib/setTypes';
import { VOICE_SILENT_KEY, setVoiceInSilentMode, voiceSilentModePref } from '@/lib/ambientAudio';
import { buildRepMarks, type RepMarks } from '@/lib/setVideo/core';
import { SetRecorder, setRecorderSupported, type RecordedVideo } from '@/lib/setVideo/recorder';

import { PoseStabilizer } from '@/lib/poseTracking/stabilizer';
import { CadenceWave } from '@/lib/liveCorrection/cadenceWave';
import { PoseModelFallback, initialPoseTier, rememberLiteTier } from '@/lib/poseTracking/modelPolicy';
import { createPoseLandmarker } from '@/lib/poseTracking/landmarker';


const YELLOW = '#F5C400';
const AMBER = '#FF9F1C';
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

/** Uma série do exercício como o treino a tem agora. */
export interface RepCounterSet {
  completed: boolean;
  /** Série comum por repetições; cluster/rest-pause/drop set ficam fora. */
  countable: boolean;
  reps: string;
  /** Carga já preenchida (ou a sugerida pelo app para esta série). */
  weight: string;
  /** Meta do plano como está escrita (ex.: "6-8"). */
  targetLabel: string | null;
  /** Tipo da série como o treino mostra ("Aquecimento", "Preparatória", "Trabalho"). */
  typeLabel: string;
  /** Descanso que o app usa depois desta série. */
  restSeconds: number;
}

/** O cronômetro de descanso do próprio treino (o mesmo do card da série). */
export interface RepCounterRest { remaining: number; total: number; setIndex: number; label?: string | null }

export interface RepCounterCorrection { reps: number; weight: string; metrics: CameraMetrics }

/** "Gravar série para o coach": o vídeo da série sai do mesmo stream da câmera. */
export interface RepCounterRecord {
  /** O coach pediu vídeo deste exercício: a chave já vem ligada. */
  requested: boolean;
  /** Vídeo pronto da série salva (vai para a fila de envio; nunca bloqueia o treino). */
  onVideo: (setIndex: number, video: RecordedVideo, repMarks: RepMarks) => void;
  /** Texto do envio ("Enviando vídeo…" / "Vídeo enviado"), quando houver. */
  status?: string | null;
}

interface Props {
  /** Aluno do treino: baixa as gravações do personal liberadas para ele. */
  studentId?: string | null;
  exerciseName: string;
  /**
   * Como contar: o contador simples, ou uma regra da Correção ao vivo dentro do mesmo fluxo
   * sem toque (com correções para o aluno Premium; sem Premium, só conta).
   */
  mode: Exclude<CameraMode, { kind: 'timed' }>;
  /** Nível de profundidade do aluno (definido pelo personal); só usado com regra. */
  depthLevel?: string | null;
  sets: RepCounterSet[];
  rest: RepCounterRest | null;
  nextExercise: { name: string; camera: boolean } | null;
  /** Grava a série pelo mesmo caminho do ✓ manual (uma vez por série). */
  onSave: (setIndex: number, result: RepCounterResult) => void;
  /** Regrava a MESMA série já salva (sem duplicar nem reiniciar o descanso). */
  onCorrect: (setIndex: number, correction: RepCounterCorrection) => void;
  /** Carga mudada na câmera: atualiza a mesma linha da lista (mesmo estado das séries). */
  onWeightChange: (setIndex: number, weight: string) => void;
  onRestSkip: () => void;
  onRestAdd: (seconds: number) => void;
  onNextExercise: () => void;
  onClose: () => void;
  /** Ausente = este aparelho/tela não grava vídeo para o coach. */
  record?: RepCounterRecord;
  /** Câmera negada ou indisponível: volta ao registro manual. */
  onCameraDenied: (message: string) => void;
}

type Stage = 'loading' | 'ready' | 'error';
type View = { phase: FlowPhase; active: number | null; provisional: boolean };
type LastSet = {
  setIndex: number; records: RepRecord[]; summary: RepSeriesSummary; reps: number; weight: string; metrics: CameraMetrics;
  /** Há tempos de ida/volta (barrinhas e RIR estimado). */
  timed: boolean;
  /** Série contada com correções: completas/incompletas, erros e nível. */
  correction: { summary: LiveSessionSummary; levelLabel: string } | null;
};
type Facing = 'environment' | 'user';
type Alert = { kind: 'slow'; concentricS: number; baselineS: number } | { kind: 'short' } | { kind: 'correction'; text: string } | null;

const clock = (s: number) => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.max(0, s) % 60).padStart(2, '0')}`;

const mono = 'font-mono tabular-nums';
const anton: React.CSSProperties = { fontFamily: "'Anton', 'Inter', sans-serif", letterSpacing: '0.02em' };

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
  studentId, exerciseName, mode, depthLevel, sets, rest, nextExercise,
  onSave, onCorrect, onWeightChange, onRestSkip, onRestAdd, onNextExercise, onClose, onCameraDenied, record,
}) => {
  useHoldAppUpdate(true);

  // Regra da Correção ao vivo (quando o exercício tem uma) e o contador simples (ou só os tempos dele).
  const rule = mode.kind === 'rule' ? mode.rule : null;
  const corrections = mode.kind === 'rule' && mode.corrections;
  const config: RepExerciseConfig | null = mode.kind === 'count' ? mode.config : mode.timing;
  const depthRef = useRef(depthLevel);
  depthRef.current = depthLevel;
  const [frontLeg, setFrontLeg] = useState<BodySide | null>(null);
  const frontLegRef = useRef<BodySide | null>(null);
  const [positionHint, setPositionHint] = useState<string | null>(null);
  const facingGateRef = useRef(new FacingGate());
  /** Correções: intervalo de 3 s entre falas e avisos de "1x por série". */
  const correctionRef = useRef<{ lastAt: number | null; spokenOnce: Set<string>; startedAt: Date | null }>({ lastAt: null, spokenOnce: new Set(), startedAt: null });

  const [stage, setStage] = useState<Stage>('loading');
  const flowRef = useRef<RepSessionFlow | null>(null);
  if (!flowRef.current) {
    flowRef.current = rule
      ? new RepSessionFlow(() => new RuleSeriesCounter(rule, {
        corrections, level: depthRef.current, exerciseName, frontLeg: frontLegRef.current ?? undefined, timing: mode.kind === 'rule' ? mode.timing : null,
      }), sets)
      : new RepSessionFlow(config!, sets);
  }
  const ruleCounter = () => (rule ? flowRef.current!.counter as RuleSeriesCounter : null);
  const [view, setView] = useState<View>(() => ({ phase: flowRef.current!.phase, active: flowRef.current!.activeIndex, provisional: false }));
  const viewRef = useRef(view);
  const [errorText, setErrorText] = useState('');
  const [facing, setFacing] = useState<Facing>('environment');
  const facingRef = useRef<Facing>('environment');
  const [voiceOn, setVoiceOn] = useState(repVoiceEnabled);
  const voiceRef = useRef(voiceOn);
  voiceRef.current = voiceOn;
  const [checks, setChecks] = useState({ body: false, light: false, still: false });
  const [paused, setPaused] = useState(false);
  const pausedRef = useRef(false);
  const [live, setLive] = useState<{ count: number; last: RepRecord | null; status: string; interval: number | null; curve: string; ampRatio: number | null; incomplete: number }>({ count: 0, last: null, status: 'waiting', interval: null, curve: '', ampRatio: null, incomplete: 0 });
  const [alert, setAlert] = useState<Alert>(null);
  const [bubble, setBubble] = useState<string | null>(null);
  const [liveSummary, setLiveSummary] = useState<RepSeriesSummary | null>(null);
  const [last, setLast] = useState<LastSet | null>(null);
  const lastRef = useRef<LastSet | null>(null);
  const [edit, setEdit] = useState<{ reps: number; weight: string } | null>(null);

  // Sempre os valores do render atual dentro do laço da câmera.
  const propsRef = useRef({ sets, rest, onSave, onRestSkip, record });
  propsRef.current = { sets, rest, onSave, onRestSkip, record };

  // Vídeo para o coach: desligado por padrão; ligado quando o coach pediu vídeo deste exercício.
  const canRecord = useMemo(() => !!record && setRecorderSupported(), [record]);
  const [recordOn, setRecordOn] = useState(() => !!record?.requested && setRecorderSupported());
  const recordOnRef = useRef(recordOn);
  recordOnRef.current = recordOn;
  const [recording, setRecording] = useState(false);
  const recorderRef = useRef(new SetRecorder());

  const activeSet = view.active != null ? sets[view.active] : null;
  const setNumber = (view.active ?? 0) + 1;
  const range = useMemo(() => targetRepRange(activeSet?.targetLabel), [activeSet?.targetLabel]);
  const target = range?.max ?? null;
  const targetRef = useRef(target);
  targetRef.current = target;

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const landmarkerRef = useRef<PoseLandmarker | null>(null);
  const rafRef = useRef<number | null>(null);
  const loopGenRef = useRef(0);
  const loopRef = useRef<() => void>(() => {});
  const usingVfcRef = useRef(false);
  const frameSyncedRef = useRef(false);
  const frameDrawnRef = useRef(false);
  const sideRef = useRef<BodySide | null>(null);
  const lastSideRef = useRef<BodySide>('left');
  /** Pontos estabilizados (visibilidade, trava de segmento e filtro One Euro). */
  const stabilizerRef = useRef(new PoseStabilizer());
  /** Onda da cadência nos exercícios com regra (correção ao vivo): articulação que mais se mexe. */
  const cadenceWaveRef = useRef(new CadenceWave());
  /** Modelo completo por padrão; cai para o leve se o aparelho não acompanhar. */
  const modelRef = useRef(new PoseModelFallback(initialPoseTier()));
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

  /** Relógio do fluxo: tempo real menos o que ficou no Pausar. */
  const flowNow = () => performance.now() - pausedTotalRef.current - (pausedRef.current ? performance.now() - pauseStartRef.current : 0);

  const showBubble = useCallback((text: string, ms = 2600) => {
    setBubble(text);
    if (bubbleTimer.current) window.clearTimeout(bubbleTimer.current);
    bubbleTimer.current = window.setTimeout(() => setBubble(null), ms);
  }, []);

  /** Começa a gravar a série (mesmo stream da câmera, sem áudio). Falhar aqui nunca atrapalha a contagem. */
  const startRecording = () => {
    const rec = recorderRef.current;
    if (!recordOnRef.current || !propsRef.current.record || rec.hasVideo || !streamRef.current) return;
    const ok = rec.start(streamRef.current, flowNow(), {
      onWarn: () => showBubble('A gravação termina em 10 s', 4000),
      onLimit: () => { setRecording(false); showBubble('Gravação encerrada (90 s). A contagem continua.', 4000); },
    });
    setRecording(ok);
  };
  const dropRecording = () => {
    recorderRef.current.cancel();
    recorderRef.current = new SetRecorder();
    setRecording(false);
  };
  /** Config das marcas do vídeo: a do contador simples ou, na regra, a fase que teve tempos medidos. */
  const marksConfig = (reps: RepRecord[]): Pick<RepExerciseConfig, 'id' | 'concentric'> => {
    if (!rule) return config!;
    const timed = reps.some((r) => r.openingS != null);
    return { id: rule.id as unknown as RepExerciseId, concentric: timed && config ? config.concentric : 'opening' };
  };
  /** Série salva: fecha o vídeo e entrega com as marcas das reps no tempo do vídeo. */
  const deliverRecording = (setIndex: number, reps: RepRecord[]) => {
    const rec = recorderRef.current;
    if (!rec.hasVideo) return;
    recorderRef.current = new SetRecorder();
    setRecording(false);
    const startedAt = rec.startedAtClock;
    void rec.stop().then((video) => {
      if (!video) return;
      try { propsRef.current.record?.onVideo(setIndex, video, buildRepMarks(reps, startedAt, marksConfig(reps), video.durationS)); } catch { /* o treino segue */ }
    }).catch(() => {});
  };
  const toggleRecord = () => {
    const next = !recordOnRef.current;
    recordOnRef.current = next;
    setRecordOn(next);
    if (!next) dropRecording();
    else if (flowRef.current!.phase === 'counting') startRecording();
  };

  /** Só a voz gravada do personal (mesmo player da Correção ao vivo); sem gravação fica muda ou dá um bipe. */
  const coachRef = useRef(getRepVoice(studentId, corrections));
  /** Motivação do personal (só com correções, como na tela antiga): sempre depois do número/correção. */
  const motivationRef = useRef<MotivationPicker | null>(null);
  if (corrections && !motivationRef.current) motivationRef.current = new MotivationPicker(() => coachRef.current.motivationClips());
  const motivation = (moment: VoiceMoment): VoiceItem[] => {
    const clip = motivationRef.current?.pick(moment) ?? null;
    return clip ? [{ clip: clip.key, text: clip.text }] : [];
  };
  const say = useCallback((line: RepLine, show = true, extra: VoiceItem[] = []) => {
    if (show) showBubble(line.text);
    if (!voiceRef.current) return;
    try {
      const voice = coachRef.current;
      const keys = resolveRepLine(line, (k) => voice.outputs.hasClip(k));
      if (keys.length || extra.length) voice.say([...keys.map((clip) => ({ clip, text: '' })), ...extra]);
      else if (line.beep) voice.beep();
    } catch { /* voz é opcional */ }
  }, [showBubble]);
  /** Áudios gravados pela chave (número, correção, motivação); o que não tiver gravação fica mudo. */
  const sayClips = (clips: string[], extra: VoiceItem[] = [], beep = false) => {
    if (!voiceRef.current) return;
    try {
      const voice = coachRef.current;
      const ready = clips.filter((k) => voice.outputs.hasClip(k));
      if (ready.length || extra.length) voice.say([...ready.map((clip) => ({ clip, text: '' })), ...extra]);
      else if (beep) voice.beep();
    } catch { /* voz é opcional */ }
  };

  // Voz mesmo no silencioso (iPhone): liga a sessão 'playback' enquanto a câmera está aberta.
  const [silentVoice, setSilentVoice] = useState(voiceSilentModePref);
  useEffect(() => {
    setVoiceInSilentMode(silentVoice);
    return () => setVoiceInSilentMode(false);
  }, [silentVoice]);
  const toggleSilentVoice = () => {
    const next = !silentVoice;
    setSilentVoice(next);
    try { localStorage.setItem(VOICE_SILENT_KEY, next ? '1' : '0'); } catch { /* ignore */ }
  };
  // Estado da voz (áudios baixados, contexto de som) para o aluno ver se está pronta.
  const [voiceStatus, setVoiceStatus] = useState(() => coachRef.current.getStatus());
  useEffect(() => coachRef.current.subscribe((st) => setVoiceStatus({ ...st })), []);
  const testVoice = () => {
    const voice = coachRef.current;
    try {
      voice.unlock();
      const key = voicePhraseKey('Pode começar');
      if (voice.outputs.hasClip(key)) voice.say([{ clip: key, text: '' }]);
      else voice.beep();
    } catch { /* voz é opcional */ }
  };
  const voiceStatusText = !voiceStatus.listed
    ? (voiceStatus.loadErrors ? 'Voz: não baixou os áudios (confira a internet)' : 'Voz: carregando os áudios…')
    : voiceStatus.ready < Math.min(voiceStatus.approved, 10)
      ? `Voz: baixando ${voiceStatus.ready}/${voiceStatus.approved}…`
      : voiceStatus.lastPlayFailed
        ? 'Voz: não tocou — toque na tela e tente de novo'
        : `Voz pronta · ${voiceStatus.ready} áudios`;

  const toggleVoice = () => {
    const next = !voiceRef.current;
    voiceRef.current = next;
    setVoiceOn(next);
    try { localStorage.setItem(REP_VOICE_KEY, next ? '1' : '0'); } catch { /* ignore */ }
    if (!next) { try { coachRef.current.cancel(); } catch { /* ignore */ } }
  };

  const stopLoop = () => {
    loopGenRef.current += 1;
    if (rafRef.current != null && rafRef.current > 0) cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
    // Volta a mostrar o vídeo direto até o próximo quadro sincronizado.
    frameSyncedRef.current = false;
    if (videoRef.current) videoRef.current.style.opacity = '';
  };
  /**
   * Próximo quadro: com requestVideoFrameCallback cada quadro novo da câmera é processado uma vez
   * só (sem repetir nem pular); sem ele, requestAnimationFrame.
   */
  const scheduleNext = () => {
    const v = videoRef.current as (HTMLVideoElement & { requestVideoFrameCallback?: (cb: () => void) => number }) | null;
    if (v && typeof v.requestVideoFrameCallback === 'function') {
      const gen = loopGenRef.current;
      v.requestVideoFrameCallback(() => { if (gen === loopGenRef.current) loopRef.current(); });
      rafRef.current = -1;
      usingVfcRef.current = true;
    } else {
      rafRef.current = requestAnimationFrame(() => loopRef.current());
      usingVfcRef.current = false;
    }
  };
  /**
   * Desenha o quadro que vai ser analisado no próprio canvas: vídeo e esqueleto saem do mesmo
   * quadro, então os pontos ficam colados nas articulações (antes o vídeo andava na frente).
   */
  const drawVideoFrame = (video: HTMLVideoElement): boolean => {
    const canvas = canvasRef.current;
    if (!canvas || !video.videoWidth) return false;
    const cw = canvas.clientWidth, ch = canvas.clientHeight;
    if (!cw || !ch) return false;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (canvas.width !== Math.round(cw * dpr) || canvas.height !== Math.round(ch * dpr)) { canvas.width = Math.round(cw * dpr); canvas.height = Math.round(ch * dpr); }
    const ctx = canvas.getContext('2d');
    if (!ctx) return false;
    const vw = video.videoWidth, vh = video.videoHeight;
    const scale = Math.max(cw / vw, ch / vh);
    const dx = (cw - vw * scale) / 2, dy = (ch - vh * scale) / 2;
    try {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, cw, ch);
      if (facingRef.current === 'user') { ctx.translate(cw, 0); ctx.scale(-1, 1); }
      ctx.drawImage(video, dx, dy, vw * scale, vh * scale);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    } catch { return false; }
    if (!frameSyncedRef.current) { frameSyncedRef.current = true; video.style.opacity = '0'; }
    return true;
  };
  const stopStream = () => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
  };

  const startCamera = async (mode: Facing) => {
    dropRecording();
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

  /** Linhas desenhadas: as da regra (pernas, braço de lado, os dois braços…) ou as do contador simples. */
  const skeletonLines = (side: BodySide): { lines: (readonly [number, number])[]; joint: number | null } => {
    const chain = (ids: number[]): [number, number][] => ids.slice(1).map((id, k) => [ids[k], id]);
    if (rule) {
      const leg = (s: BodySide) => { const p = SIDE_POINTS[s]; return chain([p.shoulder, p.hip, p.knee, p.ankle]); };
      const arm = (s: BodySide) => { const a = ARM_POINTS[s]; return chain([a.hip, a.shoulder, a.elbow, a.wrist]); };
      const kind = rule.skeleton ?? 'legs';
      if (kind === 'arms') return { lines: [...arm('left'), ...arm('right')], joint: null };
      if (kind === 'legs_front') return { lines: [...leg('left'), ...leg('right')], joint: null };
      return kind === 'arm_side' ? { lines: arm(side), joint: ARM_POINTS[side].elbow } : { lines: leg(side), joint: SIDE_POINTS[side].knee };
    }
    const cfg = config!;
    if (cfg.lines) return { lines: [...cfg.lines], joint: null };
    const [a, b, c] = cfg.landmarks[side];
    // Só os membros usados: o trio do ângulo e a ligação com o tronco.
    const trunk = side === 'left' ? [POSE.leftShoulder, POSE.leftHip] : [POSE.rightShoulder, POSE.rightHip];
    return { lines: [[a, b], [b, c], [trunk[0], trunk[1]]], joint: b };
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
    // Com o quadro já desenhado no canvas, o esqueleto vai por cima dele (não limpa).
    if (!frameDrawnRef.current) ctx.clearRect(0, 0, cw, ch);
    if (!lms || !video.videoWidth) return;
    const vw = video.videoWidth, vh = video.videoHeight;
    const scale = Math.max(cw / vw, ch / vh);
    const dx = (cw - vw * scale) / 2, dy = (ch - vh * scale) / 2;
    const px = (i: number) => {
      const x = lms[i].x * vw * scale + dx;
      return { x: facingRef.current === 'user' ? cw - x : x, y: lms[i].y * vh * scale + dy };
    };
    const { lines, joint } = skeletonLines(side);
    const color = amber ? AMBER : YELLOW;
    ctx.lineCap = 'round';
    ctx.strokeStyle = color; ctx.fillStyle = color;
    ctx.shadowColor = color; ctx.shadowBlur = 12;
    ctx.lineWidth = 5;
    for (const [i, j] of lines) {
      const p = px(i), q = px(j);
      ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); ctx.stroke();
    }
    for (const i of new Set(lines.flat())) {
      const p = px(i);
      ctx.beginPath(); ctx.arc(p.x, p.y, i === joint ? 9 : 6, 0, Math.PI * 2); ctx.fill();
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

  const syncView = () => {
    const f = flowRef.current!, v = viewRef.current;
    if (v.phase === f.phase && v.active === f.activeIndex && v.provisional === f.provisional) return;
    if (v.phase !== f.phase) {
      // Lado do corpo fica fixo durante a série; fora dela volta a escolher.
      sideRef.current = f.phase === 'counting' ? lastSideRef.current : null;
      if (f.phase !== 'counting') { curveRef.current = []; stillRef.current = []; cadenceWaveRef.current.reset(); }
      if (f.phase === 'counting' && !f.provisional) { curveRef.current = []; cadenceWaveRef.current.reset(); }
      // Vídeo para o coach: grava enquanto a série conta; série vazia não guarda nada.
      if (f.phase === 'counting') startRecording();
      else if (f.phase === 'position') dropRecording();
      if (f.phase === 'counting' && f.counter.count === 0) {
        // Série nova: correções e motivação recomeçam.
        correctionRef.current = { lastAt: null, spokenOnce: new Set(), startedAt: new Date() };
        motivationRef.current?.resetSeries();
      }
      setLiveSummary(null);
      setLive({ count: f.counter.count, last: null, status: 'waiting', interval: null, curve: '', ampRatio: null, incomplete: 0 });
      if (pausedRef.current) { pausedTotalRef.current += performance.now() - pauseStartRef.current; pausedRef.current = false; setPaused(false); }
    }
    viewRef.current = { phase: f.phase, active: f.activeIndex, provisional: f.provisional };
    setView(viewRef.current);
  };

  const handleRepEvents = (events: RepEvent[]) => {
    const rep = events.find((e) => e.type === 'rep');
    const slow = events.find((e) => e.type === 'slow');
    const short = events.find((e) => e.type === 'short');
    const goal = targetRef.current;
    if (alertTimer.current) { window.clearTimeout(alertTimer.current); alertTimer.current = null; }
    const rc = ruleCounter();
    if (rc && rule && rep && isRuleRep(rep.rep)) {
      if (!corrections) {
        // Sem Premium: só conta (nenhum aviso de correção, nem na tela nem na voz).
        setAlert(null);
        say(repLine(rep.rep.n, goal));
        return;
      }
      const liveRep = rep.rep.live;
      const completeCount = rc.completeCount;
      const now = Date.now();
      const speech = ruleRepSpeech({
        rule, rep: liveRep, completeCount, target: goal,
        lastCorrectionAt: correctionRef.current.lastAt, now, spokenOnce: correctionRef.current.spokenOnce,
      });
      if (speech.correctionSpoken) correctionRef.current.lastAt = now;
      const cheer = motivationRef.current?.forRep({
        complete: liveRep.complete, hasErrors: liveRep.errors.length > 0, correctionSpoken: speech.correctionSpoken,
        completeCount, repIndex: rc.count, targetReps: goal,
      }) ?? null;
      sayClips(speech.clips, cheer ? [{ clip: cheer.key, text: cheer.text }] : [], liveRep.complete);
      if (speech.tone === 'error') {
        setAlert({ kind: 'correction', text: speech.text });
        alertTimer.current = window.setTimeout(() => setAlert((a) => (a?.kind === 'correction' ? null : a)), 3000);
      } else setAlert(null);
      showBubble(speech.text, speech.tone === 'error' ? 3000 : 1200);
      return;
    }
    if (slow && slow.type === 'slow') {
      setAlert({ kind: 'slow', concentricS: slow.concentricS, baselineS: slow.baselineS });
      say(slowLine(slow.rep.n, goal, !!rep));
    } else if (rep) {
      if (short) {
        setAlert({ kind: 'short' });
        alertTimer.current = window.setTimeout(() => setAlert((a) => (a?.kind === 'short' ? null : a)), 3000);
        say(repLine(rep.rep.n, goal), false);
        showBubble('Rep curta · vai até o fim');
      } else {
        setAlert(null);
        say(repLine(rep.rep.n, goal));
      }
    }
  };

  const runActions = (actions: FlowAction[]) => {
    for (const a of actions) {
      if (a.type === 'speak') {
        // Motivação de início/fim de série entra depois da fala do sistema (só com correções).
        const saved = actions.some((x) => x.type === 'save');
        say(a.line, true, corrections ? motivation(saved ? 'fim_serie' : 'inicio_serie') : []);
      }
      else if (a.type === 'events') handleRepEvents(a.events);
      else if (a.type === 'skipRest') propsRef.current.onRestSkip();
      else if (a.type === 'empty') showBubble('Nenhuma rep contada. Confere a posição e tenta de novo.', 4000);
      else if (a.type === 'discard') { setAlert(null); dropRecording(); }
      else if (a.type === 'save') {
        // Salva sozinho, com as reps contadas e a carga já preenchida da série.
        const rc = rule && a.counter instanceof RuleSeriesCounter ? a.counter : null;
        const timed = rc ? rc.timed : true;
        const summary = summarizeSeries(a.reps, rc ? rc.concentric : config!.concentric);
        const weight = (propsRef.current.sets[a.setIndex]?.weight ?? '').trim();
        const metrics = rc ? buildRuleCameraMetrics(rc, a.count) : buildCameraMetrics(a.reps, config!, a.count);
        const saved: LastSet = {
          setIndex: a.setIndex, records: a.reps, summary, reps: a.count, weight, metrics, timed,
          correction: rc && rc.corrections ? { summary: rc.summary(), levelLabel: DEPTH_LEVELS[rc.level].label } : null,
        };
        lastRef.current = saved;
        setLast(saved);
        setEdit(null);
        setAlert(null);
        deliverRecording(a.setIndex, a.reps);
        propsRef.current.onSave(a.setIndex, { reps: saved.reps, weight, rir: timed ? summary.rir?.value ?? null : null, metrics });
        // Com correções, a série também fica em camera_sessions (o personal vê na ficha do aluno), como antes.
        if (rc && rc.corrections && studentId) {
          const row = cameraSessionRow({
            studentId, exerciseName, counter: rc, side: lastSideRef.current,
            startedAt: correctionRef.current.startedAt ?? new Date(), endedAt: new Date(),
          });
          void supabase.from('camera_sessions').insert(row as never).then(() => undefined, () => undefined);
        }
      }
    }
    syncView();
  };

  /** Segundos que faltam no descanso da série que a câmera acabou de salvar. */
  const restRemaining = (): number | null => {
    const r = propsRef.current.rest;
    return r && lastRef.current && r.setIndex === lastRef.current.setIndex ? r.remaining : null;
  };

  const refreshLive = (now: number, force = false) => {
    if (!force && now - lastUiRef.current < 120) return;
    lastUiRef.current = now;
    const c = flowRef.current!.counter;
    const pts = curveRef.current;
    let curve = '';
    if (pts.length > 1) {
      const t0 = pts[pts.length - 1].t - CURVE_MS;
      let lo = Infinity, hi = -Infinity;
      for (const p of pts) { if (p.a < lo) lo = p.a; if (p.a > hi) hi = p.a; }
      const span = Math.max(20, hi - lo);
      curve = pts.map((p) => `${(((p.t - t0) / CURVE_MS) * 100).toFixed(1)},${(4 + ((hi - p.a) / span) * 32).toFixed(1)}`).join(' ');
    }
    const rc = ruleCounter();
    if (rc) curve = cadenceWaveRef.current.points(now - pausedTotalRef.current);
    const s = !rc && c.count ? summarizeSeries(c.reps, config!.concentric) : null;
    setLiveSummary(s);
    setLive({
      // Com correções o número grande é o das reps completas (o mesmo que a voz fala).
      count: rc && rc.corrections ? rc.completeCount : c.count,
      incomplete: rc && rc.corrections ? rc.count - rc.completeCount : 0,
      last: c.reps[c.reps.length - 1] ?? null,
      status: c.status(now - pausedTotalRef.current),
      interval: c.meanIntervalS(),
      curve,
      ampRatio: s ? s.amplitudeRatio[s.amplitudeRatio.length - 1] : null,
    });
  };

  const processFrame = (raw: PosePoint[] | undefined, now: number, video: HTMLVideoElement) => {
    const flow = flowRef.current!;
    const stabilizer = stabilizerRef.current;
    const aspect = video.videoWidth / Math.max(1, video.videoHeight);
    const lms = raw && raw.length ? stabilizer.push(raw, now, aspect) as PosePoint[] : undefined;
    if (!lms) stabilizer.reset();
    const rc = ruleCounter();
    const w = video.videoWidth || 1, h = video.videoHeight || 1;
    const picked = !lms ? lastSideRef.current : rc ? rc.live.measureSide(lms as Landmark[]) : pickRepSide(config!, lms);
    // Búlgaro/afundo: o lado medido é a perna da frente escolhida.
    const side = rule?.needsFrontLeg && frontLegRef.current ? frontLegRef.current : sideRef.current ?? picked;
    lastSideRef.current = side;
    let visible: boolean;
    if (rule) {
      // Mesmas condições da Correção ao vivo: pontos da regra visíveis, vista certa e posição da regra.
      const body = lms as Landmark[] | undefined;
      const full = !!body && (rule.isBodyVisible ? rule.isBodyVisible(body, side) : isFullBodyVisible(body, side));
      const facingCamera = facingGateRef.current.update(!!body && isFacingCamera(body, w, h), now);
      const wrong = isWrongView(rule.view, facingCamera, !!body);
      const notReady = body && full && rule.notReadyMessage ? rule.notReadyMessage(body, side, w, h) : null;
      const legMissing = rule.needsFrontLeg && !frontLegRef.current;
      visible = full && !wrong && notReady == null && !legMissing;
      const hint = !body ? null : legMissing ? 'Escolhe a perna da frente' : wrong ? wrongViewMessage(rule.view) : !full ? rule.lostMessage ?? 'Corpo inteiro na câmera' : notReady;
      setPositionHint((prev) => (prev === hint ? prev : hint));
    } else visible = isRepBodyVisible(config!, lms, side);

    if (flow.phase === 'position') {
      // Checklist só informa; a série arma sozinha com o corpo visível por 2 s.
      let still = false;
      if (lms && visible) {
        const b = rule ? SIDE_POINTS[side].hip : config!.landmarks[side][1];
        const hist = stillRef.current;
        hist.push({ t: now, x: lms[b].x, y: lms[b].y });
        while (hist.length > 1 && now - hist[0].t > 700) hist.shift();
        if (now - hist[0].t >= 500) {
          const xs = hist.map((h) => h.x), ys = hist.map((h) => h.y);
          still = Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) < 0.04;
        }
      } else stillRef.current = [];
      // Parado e visível: mede os segmentos do corpo para a trava de pontos da série.
      if (lms && visible && still) stabilizer.observeStill(lms, aspect); else stabilizer.clearCalibration();
      const light = checkLight(video, now);
      setChecks((prev) => (prev.body === visible && prev.light === light && prev.still === still ? prev : { body: visible, light, still }));
    }
    if (flow.phase === 'finished' || pausedRef.current) { drawSkeleton(lms && visible ? lms : null, side, false); return; }

    if (flow.phase === 'counting') stabilizer.lockCalibration();
    const tc = now - pausedTotalRef.current;
    const angle = config ? repSignal(config, lms, side, aspect) : null;
    // Regra: a amostra leva os pontos (e o ângulo do contador simples, só para os tempos).
    const sample: RuleSample | number | null = rule
      ? (visible && lms ? { lms: lms as Landmark[], width: w, height: h, side, angle } : null)
      : angle;
    const actions = [...flow.frame(tc, visible, sample), ...flow.rest(tc, restRemaining())];
    if (rule && lms && visible && flow.phase === 'counting') cadenceWaveRef.current.push(lms as Landmark[], side, w, h, tc);
    if (angle != null && flow.phase === 'counting') {
      curveRef.current.push({ t: tc, a: flow.counter.smoothed });
      while (curveRef.current.length > 1 && tc - curveRef.current[0].t > CURVE_MS) curveRef.current.shift();
    }
    if (actions.length) runActions(actions);
    // Últimos segundos do descanso: a gravação já roda para pegar a 1ª rep da próxima série.
    if (flow.phase === 'rest' && recordOnRef.current) { const left = restRemaining(); if (left != null && left <= PREPARE_AT_S) startRecording(); }
    const counting = flow.phase === 'counting';
    const lastRep = counting ? flow.counter.reps[flow.counter.reps.length - 1] : undefined;
    const flagged = !!lastRep && (lastRep.slow || lastRep.short || (corrections && isRuleRep(lastRep) && lastRep.live.errors.length > 0));
    drawSkeleton(lms && visible ? lms : null, side, flagged);
    if (counting) refreshLive(now, actions.some((a) => a.type === 'events'));
  };

  processRef.current = processFrame;

  const loop = useCallback(() => {
    scheduleNext();
    const video = videoRef.current, lm = landmarkerRef.current;
    if (!video || !lm || video.readyState < 2 || !video.videoWidth) return;
    const now = performance.now();
    // Com requestVideoFrameCallback já vem um quadro novo por chamada; o limite só segura câmeras acima de 30 qps.
    if (now - lastDetectRef.current < (usingVfcRef.current ? 28 : 33)) return;
    lastDetectRef.current = now;
    try {
      frameDrawnRef.current = drawVideoFrame(video);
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
      if (modelRef.current.frame(now, cost)) {
        // Aparelho não acompanha o modelo completo: troca para o leve sem parar a câmera.
        rememberLiteTier();
        void createPoseLandmarker('lite').then((lite) => {
          const old = landmarkerRef.current;
          if (!aliveRef.current) { try { lite.close(); } catch { /* ignore */ } return; }
          landmarkerRef.current = lite;
          try { old?.close(); } catch { /* ignore */ }
        }).catch(() => {});
      }
      processRef.current(res.landmarks?.[0] as PosePoint[] | undefined, now, video);
    } catch { /* quadro perdido */ }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  loopRef.current = loop;

  const begin = useCallback(async (mode: Facing) => {
    setStage('loading');
    try {
      const cameraPromise = startCamera(mode);
      if (!landmarkerRef.current) landmarkerRef.current = await createPoseLandmarker(modelRef.current.tier);
      await cameraPromise;
      if (!aliveRef.current) return;
      sideRef.current = null;
      stillRef.current = [];
      stabilizerRef.current.reset();
      stabilizerRef.current.clearCalibration();
      facingGateRef.current.reset();
      setStage('ready');
      stopLoop();
      scheduleNext();
    } catch (e: any) {
      stopLoop(); stopStream();
      if (!aliveRef.current) return;
      const name = e?.name ?? '';
      if (name === 'NotAllowedError' || name === 'SecurityError') { onCameraDenied('Sem acesso à câmera. Registre a série manualmente.'); return; }
      if (name === 'NotFoundError' || name === 'OverconstrainedError' || name === 'NotReadableError') { onCameraDenied('Não deu para abrir a câmera. Registre a série manualmente.'); return; }
      setErrorText(navigator.onLine
        ? 'Não foi possível carregar o contador. Tente de novo.'
        : 'O contador precisa de internet no primeiro uso. Depois funciona sem internet.');
      setStage('error');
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
      try { coachRef.current.cancel(); } catch { /* ignore */ }
      recorderRef.current.cancel();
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

  // O treino mudou (série salva, corrigida, carga nova): o fluxo acompanha.
  useEffect(() => {
    flowRef.current!.setSets(sets);
    syncView();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sets]);

  // O descanso do app manda: acabou (ou foi pulado) → a próxima série arma.
  useEffect(() => {
    if (stage !== 'ready') return;
    runActions(flowRef.current!.rest(flowNow(), restRemaining()));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage, rest?.remaining, rest?.setIndex, last?.setIndex]);

  // Gravações do personal: baixa ao abrir a câmera e reativa o áudio ao voltar para o app.
  useEffect(() => {
    const voice = coachRef.current;
    void voice.preload(rule && corrections ? [...REP_VOICE_PRIORITY, ...ruleVoiceKeys(rule)] : REP_VOICE_PRIORITY);
    const onVisible = () => { if (document.visibilityState === 'visible') void voice.prepare(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, []);
  /** Qualquer toque na tela libera o áudio no iPhone (síncrono, dentro do toque). */
  const unlockVoice = () => { try { coachRef.current.unlock(); } catch { /* ignore */ } };

  /** Carga da série que vai ser contada: − / + no degrau do equipamento, ou digitada. */
  const weightStep = loadStepFor(exerciseName);
  const stepWeight = (setIndex: number, delta: number) => {
    const n = parseFloat((propsRef.current.sets[setIndex]?.weight ?? '').replace(',', '.'));
    const next = Math.max(0, Math.round(((Number.isFinite(n) ? n : 0) + delta) * 2) / 2);
    onWeightChange(setIndex, String(next).replace('.', ','));
  };
  const typeWeight = (setIndex: number, raw: string) => {
    const v = raw.replace('.', ',');
    if (/^\d{0,3}(,\d{0,2})?$/.test(v)) onWeightChange(setIndex, v);
  };
  const weightField = (setIndex: number) => {
    const value = sets[setIndex]?.weight ?? '';
    const btn = 'flex h-14 w-16 shrink-0 items-center justify-center rounded-2xl bg-white/10 active:bg-white/20';
    return (
      <div className="flex items-center gap-2" data-testid="rep-weight-field">
        <button type="button" aria-label={`Diminuir carga ${String(weightStep).replace('.', ',')} kg`} onClick={() => stepWeight(setIndex, -weightStep)} className={btn}><Minus className="h-6 w-6" /></button>
        <label className="flex h-14 min-w-0 flex-1 items-center justify-center gap-1.5 rounded-2xl border border-white/15 bg-black/50 px-2">
          <input
            aria-label="Carga da série em kg" type="text" inputMode="decimal" value={value} placeholder="—"
            onChange={(e) => typeWeight(setIndex, e.target.value)}
            className={cn('w-24 min-w-0 bg-transparent text-right text-4xl font-black text-white outline-none placeholder:text-white/30', mono)}
          />
          <span className="text-lg font-bold text-white/60">kg</span>
        </label>
        <button type="button" aria-label={`Aumentar carga ${String(weightStep).replace('.', ',')} kg`} onClick={() => stepWeight(setIndex, weightStep)} className={btn}><Plus className="h-6 w-6" /></button>
      </div>
    );
  };

  // Nível definido pelo personal chegou depois de abrir a câmera: vale já para a série atual.
  useEffect(() => {
    if (depthLevel) ruleCounter()?.live.setDepthLevel(depthLevel);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [depthLevel]);

  /** Búlgaro/afundo: perna da frente (antes de começar) e "Trocar perna" no meio da série. */
  const chooseFrontLeg = (leg: BodySide) => {
    frontLegRef.current = leg;
    setFrontLeg(leg);
    sideRef.current = leg;
    ruleCounter()?.live.setFrontLeg?.(leg);
  };
  const switchLeg = () => {
    const rc = ruleCounter();
    if (!rc) return;
    const next: BodySide = (rc.live.frontLeg ?? frontLegRef.current ?? 'left') === 'left' ? 'right' : 'left';
    chooseFrontLeg(next);
    rc.live.waitForStanding();
    const text = legSwitchMessage(next);
    showBubble(text, 3000);
    sayClips([voicePhraseKey(text)]);
  };

  /** Atalho: não é preciso tocar, a série começa sozinha. */
  const startNow = () => runActions(flowRef.current!.begin());
  const endSeries = () => runActions(flowRef.current!.end(flowNow()));

  const togglePause = () => {
    const now = performance.now();
    if (pausedRef.current) { pausedTotalRef.current += now - pauseStartRef.current; pausedRef.current = false; setPaused(false); recorderRef.current.resume(); }
    else { pauseStartRef.current = now; pausedRef.current = true; setPaused(true); recorderRef.current.pause(); }
  };

  const saveCorrection = () => {
    if (!last || !edit) return;
    const reps = Math.max(1, edit.reps);
    const fixed: LastSet = { ...last, reps, weight: edit.weight.trim() };
    lastRef.current = fixed;
    setLast(fixed);
    setEdit(null);
    onCorrect(last.setIndex, { reps, weight: fixed.weight, metrics: { ...last.metrics, reps_salvas: reps } });
    showBubble('Série corrigida');
  };

  const phase: FlowPhase | Stage = stage === 'ready' ? view.phase : stage;
  const isAlert = phase === 'counting' && !!alert;
  const accent = isAlert ? AMBER : YELLOW;
  const left = target != null ? Math.max(0, target - live.count) : null;
  const shortName = exerciseName.length > 22 ? `${exerciseName.slice(0, 21)}…` : exerciseName;
  const closingS = live.last?.closingS ?? null;
  const openingS = live.last?.openingS ?? null;
  const activeRest = rest && last && rest.setIndex === last.setIndex ? rest : null;
  const doneSets = sets.map((s, i) => ({ ...s, i })).filter((s) => s.completed);
  const iconBtn = 'flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-black/60 backdrop-blur';

  /** Resumo da série que acabou de ser salva, com "Corrigir". */
  const lastCard = last && (
    <div className="rounded-2xl border border-white/10 p-3" style={{ background: 'rgba(11,13,16,.9)' }} data-testid="rep-last-set">
      <div className="flex items-center justify-between gap-2">
        <p className="text-lg uppercase leading-tight" style={{ ...anton, color: YELLOW }}>Série {last.setIndex + 1} salva</p>
        <p className={cn('text-[11px] text-white/55', mono)}>{Math.round(last.summary.durationS)} s de série</p>
      </div>
      {record?.status && <p className="mt-1 flex items-center gap-1.5 text-[12px] font-semibold" style={{ color: YELLOW }} data-testid="rep-video-status"><Video className="h-3.5 w-3.5" /> {record.status}</p>}
      {edit ? (
        <>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <div className="rounded-xl bg-white/5 p-2">
              <p className="text-[9px] font-bold uppercase tracking-[0.18em] text-white/55">Reps</p>
              <div className="mt-1 flex items-center justify-between gap-1">
                <button type="button" aria-label="Diminuir reps" onClick={() => setEdit((e) => e && { ...e, reps: Math.max(1, e.reps - 1) })} className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/10"><Minus className="h-4 w-4" /></button>
                <span className={cn('text-3xl font-black', mono)} style={{ color: YELLOW }} data-testid="rep-edit-reps">{edit.reps}</span>
                <button type="button" aria-label="Aumentar reps" onClick={() => setEdit((e) => e && { ...e, reps: Math.min(100, e.reps + 1) })} className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/10"><Plus className="h-4 w-4" /></button>
              </div>
              <p className="mt-1 text-[10px] text-white/45">câmera contou {last.summary.reps}</p>
            </div>
            <label className="rounded-xl bg-white/5 p-2">
              <span className="text-[9px] font-bold uppercase tracking-[0.18em] text-white/55">Carga (kg)</span>
              <input
                aria-label="Carga em kg" type="text" inputMode="decimal" value={edit.weight}
                onChange={(e) => { const v = e.target.value.replace('.', ','); if (/^\d{0,3}(,\d{0,2})?$/.test(v)) setEdit((cur) => cur && { ...cur, weight: v }); }}
                placeholder="kg"
                className={cn('mt-1 h-11 w-full rounded-xl bg-white/10 text-center text-2xl font-black text-white outline-none focus:ring-2 focus:ring-[#F5C400]', mono)}
              />
            </label>
          </div>
          <div className="mt-2 flex gap-2">
            <button type="button" onClick={() => setEdit(null)} className="min-h-11 flex-1 rounded-xl bg-white/10 text-sm font-semibold text-white/80">Cancelar</button>
            <button type="button" onClick={saveCorrection} className="min-h-11 flex-[2] rounded-xl text-base uppercase text-black" style={{ ...anton, background: YELLOW }}>Salvar correção</button>
          </div>
        </>
      ) : (
        <>
          <div className="mt-2 grid grid-cols-3 gap-2 text-center">
            <div className="rounded-xl bg-white/5 p-2">
              <p className="text-[9px] font-bold uppercase tracking-[0.14em] text-white/50">Reps</p>
              <p className={cn('text-2xl font-black', mono)} style={{ color: YELLOW }} data-testid="rep-saved-reps">{last.reps}</p>
            </div>
            <div className="rounded-xl bg-white/5 p-2">
              <p className="text-[9px] font-bold uppercase tracking-[0.14em] text-white/50">Carga</p>
              <p className={cn('whitespace-nowrap text-xl font-black leading-8', mono)} data-testid="rep-saved-weight">{last.weight ? `${last.weight} kg` : '—'}</p>
            </div>
            <div className="rounded-xl bg-white/5 p-2">
              <p className="text-[9px] font-bold uppercase tracking-[0.14em] text-white/50">RIR estim.</p>
              <p className={cn('text-2xl font-black', mono)}>{last.summary.rir?.label ?? '—'}</p>
            </div>
          </div>
          {last.timed && <div className="mt-2"><SpeedBars summary={last.summary} height={32} /></div>}
          {last.correction && (
            <div className="mt-2 rounded-xl bg-white/5 p-2 text-[12px]" data-testid="rep-correction-summary">
              <p className={cn('font-semibold text-white/85', mono)}>
                <span style={{ color: YELLOW }}>{last.correction.summary.complete}</span> completas · {last.correction.summary.incomplete} incompletas · Nível: {last.correction.levelLabel}
              </p>
              {last.correction.summary.errors.length ? (
                <ul className="mt-1 space-y-0.5 text-white/75">
                  {last.correction.summary.errors.slice(0, 4).map((e) => (
                    <li key={e.key} className="flex justify-between gap-2"><span className="min-w-0 truncate">{e.label}</span><span className={cn('shrink-0', mono)} style={{ color: AMBER }}>{e.count}×</span></li>
                  ))}
                </ul>
              ) : <p className="mt-1 text-white/75">Sem correções nesta série. Boa!</p>}
            </div>
          )}
          <div className="mt-2 flex items-center gap-2">
            <p className="min-w-0 flex-1 text-[12px] text-white/75" data-testid="rep-target-comparison">{targetComparison(last.reps, targetRepRange(sets[last.setIndex]?.targetLabel))}</p>
            <button type="button" onClick={() => setEdit({ reps: last.reps, weight: last.weight })} className="flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl border border-white/20 px-3 text-sm font-semibold"><Pencil className="h-4 w-4" /> Corrigir</button>
          </div>
        </>
      )}
    </div>
  );

  /** Chave "Gravar série para o coach" (só aparece onde o aparelho consegue gravar). */
  const recordSwitch = canRecord && (
    <button type="button" role="switch" aria-checked={recordOn} aria-label="Gravar série para o coach" onClick={toggleRecord} className="flex min-h-11 w-full items-center justify-between gap-2 rounded-xl border px-3 text-left" style={{ borderColor: recordOn ? YELLOW : 'rgba(255,255,255,.1)', background: 'rgba(255,255,255,.05)' }} data-testid="rep-record-switch">
      <span className="flex min-w-0 items-center gap-2 text-sm">
        <Video className="h-4 w-4 shrink-0" style={recordOn ? { color: YELLOW } : undefined} />
        <span className="min-w-0">
          <span className="block leading-tight">Gravar série para o coach</span>
          {record?.requested && <span className="block text-[10px] font-bold uppercase tracking-[0.12em]" style={{ color: AMBER }}>Coach pediu vídeo</span>}
        </span>
      </span>
      <span className="relative h-6 w-11 shrink-0 rounded-full transition-colors" style={{ background: recordOn ? YELLOW : 'rgba(255,255,255,.18)' }}>
        <span className={cn('absolute top-0.5 h-5 w-5 rounded-full bg-black transition-all', recordOn ? 'left-[22px]' : 'left-0.5 bg-white')} />
      </span>
    </button>
  );

  const content = (
    <div className="fixed inset-0 z-[130] flex flex-col overflow-hidden text-white" style={{ background: '#0B0D10' }} data-testid="rep-counter-screen" data-phase={phase} onPointerDownCapture={unlockVoice}>
      {stage !== 'error' && (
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
              <p className="text-[11px] font-bold uppercase tracking-[0.2em]" style={{ color: YELLOW }}>Série {setNumber} de {sets.length}</p>
            </div>
            <div className="flex shrink-0 gap-2">
              <button type="button" aria-label="Trocar câmera" onClick={switchCamera} className={iconBtn}><SwitchCamera className="h-5 w-5" /></button>
              <button type="button" aria-label="Fechar" onClick={onClose} className={iconBtn}><X className="h-5 w-5" /></button>
            </div>
          </div>
          <div className="relative mx-6 min-h-0 flex-1">
            <div className="absolute inset-0 rounded-3xl border-2 border-dashed" style={{ borderColor: checks.body ? YELLOW : 'rgba(245,196,0,.55)' }} />
            {bubble && <p className="absolute inset-x-3 bottom-3 rounded-xl bg-white px-3 py-2 text-center text-sm font-semibold text-black">{bubble}</p>}
          </div>
          <div className="mt-3 max-h-[78%] shrink-0 space-y-3 overflow-y-auto rounded-t-3xl border-t border-white/10 px-4 pt-4" style={{ background: 'rgba(11,13,16,.94)', paddingBottom: 'calc(env(safe-area-inset-bottom) + 14px)' }}>
            {corrections && rule && (
              <p className="text-[11px] font-bold uppercase tracking-[0.16em]" style={{ color: YELLOW }} data-testid="rep-correction-badge">
                Correção ao vivo · {rule.label} · Nível {DEPTH_LEVELS[ruleCounter()?.level ?? 'intermediario'].label}
              </p>
            )}
            <p className="text-[13px] leading-snug text-white/80" data-testid="rep-position-instruction">
              {rule ? `${rule.instruction(exerciseName)}.` : config?.instruction ?? 'Celular no chão ou no banco, de lado, a 2–3 m. Corpo inteiro dentro da moldura.'}
            </p>
            {rule?.needsFrontLeg && (
              <div data-testid="rep-front-leg-picker">
                <p className="mb-1.5 text-[10px] font-bold uppercase tracking-[0.18em] text-white/70">Perna da frente</p>
                <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Perna da frente">
                  {(['left', 'right'] as BodySide[]).map((leg) => (
                    <button key={leg} type="button" role="radio" aria-checked={frontLeg === leg} onClick={() => chooseFrontLeg(leg)} className="min-h-11 rounded-xl border text-sm font-bold" style={frontLeg === leg ? { background: YELLOW, borderColor: YELLOW, color: '#000' } : { borderColor: 'rgba(255,255,255,.2)' }}>
                      {LEG_LABELS[leg]}
                    </button>
                  ))}
                </div>
              </div>
            )}
            <div className="grid grid-cols-1 gap-1.5" data-testid="rep-checklist">
              <CheckRow ok={checks.body} label={rule ? 'Na posição certa' : 'Corpo inteiro visível'} />
              <CheckRow ok={checks.light} label="Luz boa" />
              <CheckRow ok={checks.still} label="Celular parado" />
            </div>
            <p className="text-center text-sm font-bold uppercase tracking-[0.12em]" data-testid="rep-set-info">
              <span style={{ color: YELLOW }}>{activeSet?.typeLabel ?? 'Trabalho'}</span>
              <span className="text-white/85"> · meta {activeSet?.targetLabel ? `${activeSet.targetLabel} reps` : '—'} · descanso {activeSet ? clock(activeSet.restSeconds) : '—'}</span>
            </p>
            {view.active != null && weightField(view.active)}
            <button type="button" role="switch" aria-checked={voiceOn} onClick={toggleVoice} className="flex min-h-11 w-full items-center justify-between rounded-xl border border-white/10 bg-white/5 px-3">
              <span className="flex items-center gap-2 text-sm">{voiceOn ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />} Voz contando as reps</span>
              <span className="relative h-6 w-11 rounded-full transition-colors" style={{ background: voiceOn ? YELLOW : 'rgba(255,255,255,.18)' }}>
                <span className={cn('absolute top-0.5 h-5 w-5 rounded-full bg-black transition-all', voiceOn ? 'left-[22px]' : 'left-0.5 bg-white')} />
              </span>
            </button>
            {voiceOn && (
              <div className="space-y-1.5" data-testid="rep-voice-extra">
                <div className="flex gap-1.5">
                  <button type="button" role="switch" aria-checked={silentVoice} onClick={toggleSilentVoice} className="flex min-h-11 flex-1 items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/5 px-3 text-left" data-testid="rep-voice-silent">
                    <span className="text-[13px] leading-tight">Som mesmo no silencioso<span className="block text-[11px] text-white/55">pausa a música enquanto fala</span></span>
                    <span className="relative h-6 w-11 shrink-0 rounded-full transition-colors" style={{ background: silentVoice ? YELLOW : 'rgba(255,255,255,.18)' }}>
                      <span className={cn('absolute top-0.5 h-5 w-5 rounded-full transition-all', silentVoice ? 'left-[22px] bg-black' : 'left-0.5 bg-white')} />
                    </span>
                  </button>
                  <button type="button" onClick={testVoice} className="min-h-11 shrink-0 rounded-xl border border-white/10 bg-white/5 px-3 text-sm font-semibold" data-testid="rep-voice-test">Testar voz</button>
                </div>
                <p className="text-center text-[11px] text-white/60" data-testid="rep-voice-status">{voiceStatusText}</p>
              </div>
            )}
            {recordSwitch}
            <p className="text-center text-sm font-semibold" style={{ color: YELLOW }} data-testid="rep-auto-hint">
              {checks.body ? 'Corpo visível · a série começa sozinha em 2 s' : positionHint ?? 'Sem tocar: a série começa sozinha quando o corpo inteiro aparecer'}
            </p>
            <button type="button" onClick={startNow} disabled={!!rule?.needsFrontLeg && !frontLeg} className="min-h-12 w-full rounded-2xl border border-white/20 text-base uppercase text-white disabled:opacity-40" style={anton}>
              Começar agora
            </button>
            <p className="text-center text-[11px] text-white/50" data-testid="rep-privacy-note">{recordOn ? 'O vídeo vai só para o teu coach.' : 'O vídeo fica só no celular. Nada é gravado nem enviado.'}</p>
          </div>
        </div>
      )}

      {phase === 'counting' && (
        <div className="relative z-10 flex h-full flex-col" style={{ paddingTop: 'env(safe-area-inset-top)' }}>
          <div className="flex items-center gap-2 bg-gradient-to-b from-black/85 to-transparent px-3 pb-5 pt-3">
            <span className="flex min-w-0 flex-1 items-center gap-2 rounded-full bg-black/60 px-3 py-2 text-[11px] font-bold uppercase tracking-[0.14em] backdrop-blur">
              <span className="h-2 w-2 shrink-0 animate-pulse rounded-full" style={{ background: paused ? 'rgba(255,255,255,.5)' : '#FF3B30' }} />
              <span className="truncate">{paused ? 'Pausado' : 'Ao vivo'} · {shortName} · S{setNumber}</span>
              {recording && <span className="shrink-0 rounded-full px-1.5 py-0.5 text-[9px] text-black" style={{ background: AMBER }} data-testid="rep-recording-badge">REC</span>}
            </span>
            <button type="button" aria-label={voiceOn ? 'Silenciar' : 'Ligar som'} onClick={toggleVoice} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-black/60 backdrop-blur">{voiceOn ? <Volume2 className="h-5 w-5" /> : <VolumeX className="h-5 w-5" />}</button>
            <button type="button" aria-label={paused ? 'Continuar' : 'Pausar'} onClick={togglePause} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-black/60 backdrop-blur">{paused ? <Play className="h-5 w-5" /> : <Pause className="h-5 w-5" />}</button>
            <button type="button" aria-label="Fechar" onClick={onClose} className={iconBtn}><X className="h-5 w-5" /></button>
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
              <p className="mt-1.5 text-[11px] text-white/60">
                {left == null ? 'sem meta de reps' : left === 0 ? 'meta batida' : left === 1 ? 'falta 1' : `faltam ${left}`}
                {live.incomplete > 0 && <span style={{ color: AMBER }} data-testid="rep-incomplete-count"> · {live.incomplete} {live.incomplete === 1 ? 'incompleta' : 'incompletas'}</span>}
              </p>
            </div>

            {alert?.kind === 'slow' && liveSummary ? (
              <div className="rounded-2xl border bg-black/60 p-3 backdrop-blur" style={{ borderColor: AMBER }} data-testid="rep-speed-card">
                <p className="text-[9px] font-bold uppercase tracking-[0.18em]" style={{ color: AMBER }}>Velocidade por rep</p>
                <div className="mt-1.5"><SpeedBars summary={liveSummary} height={40} /></div>
                <p className={cn('mt-1.5 text-[11px] text-white/75', mono)}>queda de {Math.round((liveSummary.velocityDrop ?? 0) * 100)}%</p>
              </div>
            ) : rule ? (
              <div className="rounded-2xl border bg-black/60 p-3 backdrop-blur" style={{ borderColor: alert?.kind === 'correction' ? AMBER : 'rgba(255,255,255,.1)' }} data-testid="rep-correction-card">
                <p className="text-[9px] font-bold uppercase tracking-[0.18em] text-white/55">{corrections ? 'Correção ao vivo' : rule.label}</p>
                <p className="mt-1 text-base font-bold leading-tight" style={{ color: alert?.kind === 'correction' ? AMBER : '#fff' }}>
                  {alert?.kind === 'correction' ? alert.text : live.count + live.incomplete === 0 ? 'esperando a 1ª rep' : corrections ? 'Boa!' : 'Contando'}
                </p>
                <p className={cn('mt-1.5 text-[11px] text-white/55', mono)}>
                  {corrections ? `Nível ${DEPTH_LEVELS[ruleCounter()?.level ?? 'intermediario'].label}` : live.interval != null ? `${formatSecondsPt(live.interval)} por rep` : ' '}
                </p>
                <div className="mt-2 border-t border-white/10 pt-1.5" data-testid="rep-rule-cadence">
                  <p className="text-[9px] font-bold uppercase tracking-[0.18em] text-white/55">Cadência</p>
                  <svg viewBox="0 0 100 40" preserveAspectRatio="none" className="mt-1 h-9 w-full" aria-hidden>
                    {live.curve && <polyline points={live.curve} fill="none" stroke={accent} strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />}
                  </svg>
                  <p className={cn('text-[11px] text-white/75', mono)}>
                    {live.last && live.last.closingS > 0 ? `ida ${formatSecondsPt(live.last.closingS).replace(' s', 's')}${live.last.openingS != null ? ` · volta ${formatSecondsPt(live.last.openingS).replace(' s', 's')}` : ''}` : live.curve ? 'acompanhando o ritmo' : 'esperando o movimento'}
                  </p>
                </div>
              </div>
            ) : (
              <div className="rounded-2xl border border-white/10 bg-black/60 p-3 backdrop-blur" data-testid="rep-cadence-card">
                <p className="text-[9px] font-bold uppercase tracking-[0.18em] text-white/55">Cadência</p>
                <svg viewBox="0 0 100 40" preserveAspectRatio="none" className="mt-1 h-10 w-full">
                  {live.curve && <polyline points={live.curve} fill="none" stroke={accent} strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />}
                </svg>
                <p className={cn('mt-1 text-[11px] text-white/85', mono)}>
                  {live.last && config ? `${config.verbs.closing} ${formatSecondsPt(closingS).replace(' s', 's')} · ${config.verbs.opening} ${formatSecondsPt(openingS).replace(' s', 's')}` : 'esperando a 1ª rep'}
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
                    <p className={cn('text-xs text-white/80', mono)}>{config?.verbs.concentricPast ?? 'subiu'} em {formatSecondsPt(alert.concentricS)}, nas primeiras foi {formatSecondsPt(alert.baselineS)}</p>
                    {liveSummary?.rir && <p className="text-xs text-white/60">Estimativa: RIR {liveSummary.rir.label}</p>}
                  </>
                ) : alert?.kind === 'short' ? (
                  <>
                    <p className="text-lg uppercase leading-tight" style={{ ...anton, color: AMBER }}>Rep curta</p>
                    <p className="text-xs text-white/80">Vai até o fim</p>
                  </>
                ) : alert?.kind === 'correction' ? (
                  <p className="text-lg uppercase leading-tight" style={{ ...anton, color: AMBER }} data-testid="rep-correction-alert">{alert.text}</p>
                ) : paused ? (
                  <p className="text-sm font-semibold text-white/85">Pausado · toque em continuar</p>
                ) : live.status === 'paused' ? (
                  <p className="text-sm font-semibold text-white/85">Pausou · contagem segura</p>
                ) : live.count === 0 ? (
                  <p className="text-sm font-semibold text-white/85">{live.incomplete ? 'Contando · só as completas valem' : 'Valendo · pode começar'}</p>
                ) : (
                  <p className={cn('text-sm font-semibold text-white/90', mono)}>
                    Contando · rep {live.count}{target != null ? ` de ${target}` : ''}{live.interval != null ? ` · ${formatSecondsPt(live.interval)} por rep` : ''}
                  </p>
                )}
              </div>
              {rule?.needsFrontLeg && <button type="button" onClick={switchLeg} className="min-h-12 shrink-0 rounded-xl border border-white/25 px-3 text-sm font-semibold" data-testid="rep-switch-leg">Trocar perna</button>}
              <button type="button" onClick={endSeries} className="min-h-12 shrink-0 rounded-xl px-4 text-base uppercase text-black" style={{ ...anton, background: accent }}>Encerrar</button>
            </div>
          </div>
        </div>
      )}

      {phase === 'rest' && (
        <div className="relative z-10 flex h-full flex-col" style={{ paddingTop: 'env(safe-area-inset-top)' }}>
          <div className="flex items-center gap-2 bg-gradient-to-b from-black/85 to-transparent px-3 pb-4 pt-3">
            <span className="flex min-w-0 flex-1 items-center gap-2 rounded-full bg-black/60 px-3 py-2 text-[11px] font-bold uppercase tracking-[0.14em] backdrop-blur">
              <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: YELLOW }} />
              <span className="truncate">Descanso · {shortName}</span>
            </span>
            <button type="button" aria-label={voiceOn ? 'Silenciar' : 'Ligar som'} onClick={toggleVoice} className={iconBtn}>{voiceOn ? <Volume2 className="h-5 w-5" /> : <VolumeX className="h-5 w-5" />}</button>
            <button type="button" aria-label="Fechar" onClick={onClose} className={iconBtn}><X className="h-5 w-5" /></button>
          </div>

          <div className="mx-3 rounded-2xl border border-white/10 bg-black/70 p-4 text-center backdrop-blur" data-testid="rep-rest-card">
            <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-white/55">Descanso{activeRest?.label ? ` · ${activeRest.label}` : ''}</p>
            <p role="timer" className={cn('text-[5.5rem] font-black leading-none', mono)} style={{ color: YELLOW }}>{activeRest ? clock(activeRest.remaining) : '0:00'}</p>
            {activeSet && view.active != null && (
              <>
                <p className="mb-2 mt-2 text-base font-bold text-white" data-testid="rep-next-set">
                  Próxima: Série {view.active + 1} · {activeSet.typeLabel}{activeSet.targetLabel ? ` · meta ${activeSet.targetLabel}` : ''}
                </p>
                {weightField(view.active)}
              </>
            )}
            <p className="mt-1 text-[12px] text-white/60">Começa sozinha no fim do descanso, ou antes se você já começar.</p>
            {recordSwitch && <div className="mt-2">{recordSwitch}</div>}
            {recordOn && <p className="mt-1 text-[11px] text-white/50">O vídeo vai só para o teu coach.</p>}
            <div className="mt-3 flex gap-2">
              <button type="button" onClick={() => onRestAdd(15)} disabled={!activeRest} className="min-h-11 flex-1 rounded-xl bg-white/10 text-sm font-semibold disabled:opacity-40">+15s</button>
              <button type="button" onClick={onRestSkip} disabled={!activeRest} className="min-h-11 flex-1 rounded-xl bg-white/10 text-sm font-semibold disabled:opacity-40">Pular descanso</button>
            </div>
          </div>

          <div className="flex min-h-0 flex-1 items-end justify-center px-6 pb-3">
            {bubble && <p className="max-w-full rounded-2xl rounded-bl-sm bg-white px-4 py-2.5 text-center text-lg font-bold text-black shadow-xl" data-testid="rep-bubble">{bubble}</p>}
          </div>

          <div className="mx-3" style={{ marginBottom: 'calc(env(safe-area-inset-bottom) + 12px)' }}>{lastCard}</div>
        </div>
      )}

      {phase === 'finished' && (
        <div className="relative z-10 flex h-full flex-col overflow-y-auto bg-[#0B0D10]/80 px-4" style={{ paddingTop: 'calc(env(safe-area-inset-top) + 12px)', paddingBottom: 'calc(env(safe-area-inset-bottom) + 16px)' }}>
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-3xl uppercase leading-tight" style={{ ...anton, color: YELLOW }}>Exercício concluído</p>
              <p className="truncate text-sm text-white/70">{exerciseName}</p>
            </div>
            <button type="button" aria-label="Fechar" onClick={onClose} className={iconBtn}><X className="h-5 w-5" /></button>
          </div>

          <div className="mt-4 rounded-2xl border border-white/10 p-3" style={{ background: 'rgba(11,13,16,.9)' }} data-testid="rep-exercise-summary">
            <p className="mb-1 text-[10px] font-bold uppercase tracking-[0.2em] text-white/55">{doneSets.length} {doneSets.length === 1 ? 'série' : 'séries'}</p>
            {doneSets.map((s) => (
              <p key={s.i} className={cn('flex items-baseline justify-between border-t border-white/5 py-1.5 text-base first:border-t-0', mono)}>
                <span className="text-white/60">Série {s.i + 1}</span>
                <span className="font-bold">{s.reps || '—'} reps × {s.weight.trim() ? `${s.weight} kg` : 'sem carga'}</span>
              </p>
            ))}
          </div>

          {last && <div className="mt-3">{lastCard}</div>}
          {activeRest && <p className={cn('mt-3 text-center text-sm text-white/70', mono)}>Descanso {clock(activeRest.remaining)}</p>}
          {bubble && <p className="mt-3 rounded-xl bg-white px-3 py-2 text-center text-sm font-semibold text-black">{bubble}</p>}

          <div className="mt-auto space-y-2 pt-4">
            {nextExercise && (
              <button type="button" onClick={onNextExercise} className="flex min-h-14 w-full items-center justify-center gap-2 rounded-2xl px-3 text-xl uppercase text-black" style={{ ...anton, background: YELLOW }}>
                {nextExercise.camera && <Camera className="h-5 w-5 shrink-0" />} Próximo exercício <ChevronRight className="h-5 w-5 shrink-0" />
              </button>
            )}
            {nextExercise && <p className="truncate text-center text-[12px] text-white/55">{nextExercise.name} · {nextExercise.camera ? 'abre já na câmera' : 'registro manual'}</p>}
            <button type="button" onClick={onClose} className="min-h-12 w-full rounded-2xl border border-white/20 text-sm font-semibold text-white/85">Fechar</button>
          </div>
        </div>
      )}
    </div>
  );

  return createPortal(content, document.body);
};

export default RepCounterScreen;
