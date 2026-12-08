import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import Hls from 'hls.js';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
  X, Play, Pause, SkipForward, RotateCcw, Volume2, VolumeX, Share2, Check, Flame, Droplets, Square, Loader2,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { supabase } from '@/integrations/supabase/client';
import { parseTabata, type ParsedTabata } from '@/lib/tabataParser';
import { TabataSummaryShare } from '@/components/tabata/TabataSummaryShare';
import {
  tabataPlayerSteps, resolveWarmupBlock, warmupTotalSeconds, formatWarmupClock, type TabataPlayerStep,
  warmupSide, observationWithoutSide,
} from '@/lib/tabataProgression';
import {
  PREP_SECONDS, blockIntensities, clock, elapsedSeconds, estimateKcal, headerStepIndex, intensityChipText,
  intensityTone, pauseAfter, phaseTone, progressSegments, roundLabel, sessionCounts, stepIntensity,
  toneColor, totalSeconds, transitionChip, workPhrase, REST_CHIP,
  type PlayerPhase,
} from '@/lib/tabataPlayerView';
import {
  COUNTDOWN_VOICE_AT, countdownMode, createCuePlanner, momentCandidates, pickVariation, voiceBank,
  type PhaseCue, type TabataMoment,
} from '@/lib/tabataVoiceCues';
import { createTabataVoice, type TabataVoice } from '@/lib/tabataVoicePlayer';
import {
  abandonTabataSession, discardActiveTabata, findActiveTabata, finishTabataSession, loadRemoteActiveTabata,
  saveTabataProgress, saveTabataSession,
} from '@/lib/tabataSessionApi';
import {
  RESUME_COUNTDOWN_SECONDS, STALE_WARMUP_TEXT, buildTabataSnapshot, clearLocalTabataSnapshot, isTabataSnapshot,
  projectTabataSnapshot, readLocalTabataSnapshot, restoredPhaseStart, restoredSecondsLeft, resumeStatus, snapshotLabel, snapshotMatchesPlan,
  stoppedAgoText, writeLocalTabataSnapshot, type PauseReason, type TabataSnapshot,
} from '@/lib/tabataResume';
import { useScreenWakeLock } from '@/hooks/useScreenWakeLock';
import BackgroundBeepsSwitch from '@/components/cardio/BackgroundBeepsSwitch';
import {
  onBeepTrackChange, pauseBeepTrack, primeBeepTrack, readBgBeepsEnabled, segmentTones, setBeepTrackHandlers,
  setBeepTrackMeta, startBeepTrack, stopBeepTrack, syncBeepTrack, writeBgBeepsEnabled,
} from '@/lib/backgroundBeepTrack';
import { tabataPhaseSequence } from '@/lib/tabataPlayerView';

/** Fase que terminou há mais que isso (voltou do segundo plano): pula sem bipe até a fase certa. */
const LATE_PHASE_MS = 1500;
import { getLocalUserId } from '@/lib/offlineAuth';
import { setAmbientAudioSession, vibrateCue } from '@/lib/ambientAudio';
import {
  PhaseChip, RoundDots, RpePicker, SegmentedProgress, TimerRing,
} from '@/components/tabata/player/TabataPlayerParts';
import logoMarombiew from '@/assets/logo_marombiew.png';

type Phase = PlayerPhase;
type Step = TabataPlayerStep;

const extractStreamVideoId = (embed: string | null | undefined): string | null => {
  if (!embed) return null;
  const patterns = [
    /cloudflarestream\.com\/([a-f0-9]{32})/i,
    /videodelivery\.net\/([a-f0-9]{32})/i,
    /cloudflarestream\.com\/([a-f0-9]{32})\/iframe/i,
  ];
  for (const re of patterns) {
    const m = embed.match(re);
    if (m) return m[1];
  }
  return null;
};
const hlsUrlFor = (embed: string | null | undefined) => {
  const id = extractStreamVideoId(embed);
  return id ? `https://customer-vqfal80lir76xyf0.cloudflarestream.com/${id}/manifest/video.m3u8` : null;
};

const STOP_WORDS = new Set(['de', 'da', 'do', 'das', 'dos', 'com', 'em', 'na', 'no', 'a', 'o', 'e', 'para', 'pra']);

// Equipment markers — if one side has a marker the other doesn't, names are NOT compatible
const EQUIPMENT_MARKERS = ['barra', 'halter', 'halteres', 'maquina', 'smith', 'hack', 'polia', 'cabo',
  'cadeira', 'mesa', 'graviton', 'peck', 'crossover', 'kettlebell', 'bola', 'elastico', 'corda',
  'caixa', 'caixote', 'step', 'banco', 'solo'];

const normalizeName = (s: string) =>
  s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

const tokenize = (s: string) =>
  normalizeName(s).split(' ').filter(t => t.length > 1 && !STOP_WORDS.has(t));

const equipmentOf = (s: string) => {
  const tokens = new Set(tokenize(s));
  return new Set(EQUIPMENT_MARKERS.filter(m => tokens.has(m)));
};

const cleanName = (s: string | undefined) => (s || '').replace(/\*+/g, '').trim();
const cleanObs = (s: string | undefined) => {
  const t = cleanName(s);
  return t && t !== '...' && t !== '-' ? t : '';
};

/** Exercícios do bloco sem repetir (A-B-C-D). */
const uniqueExercises = (block: Step['block']) => {
  const seen = new Set<string>();
  return block.exercises.filter(ex => {
    const k = normalizeName(ex.name);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
};

const TabataExecucao: React.FC = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const navState = (location.state as any) || {};
  const navTabata = navState.tabata as ParsedTabata | undefined;
  const planId = (navState.planId as string | undefined) ?? null;
  const isPreview = navState.preview === true;
  /** Pré-visualização do admin: nada é salvo nem pausa ao sair (comportamento de antes). */
  const persistEnabled = !isPreview;
  /** "Continuar" do card da home: retoma direto neste ponto. */
  const navResume = isTabataSnapshot(navState.resumeSnapshot) ? (navState.resumeSnapshot as TabataSnapshot) : null;
  /** Plano exato da sessão retomada (pode ser diferente do plano aberto, se ele mudou). */
  const [tabataOverride, setTabataOverride] = useState<ParsedTabata | null>(null);
  const tabata = tabataOverride ?? navTabata;

  const [phase, setPhase] = useState<Phase>('idle');
  const [stepIndex, setStepIndex] = useState(0);
  const [secondsLeft, setSecondsLeft] = useState(PREP_SECONDS);
  const [fraction, setFraction] = useState(1);
  const [phaseStartTime, setPhaseStartTime] = useState<number>(Date.now());
  const [phaseTotalSeconds, setPhaseTotalSeconds] = useState<number>(PREP_SECONDS);
  const [paused, setPaused] = useState(false);
  const [muted, setMuted] = useState(false);
  const [mediaMap, setMediaMap] = useState<Record<string, { videoEmbed?: string | null; imageUrl?: string | null }>>({});
  const [sessionStartMs, setSessionStartMs] = useState<number | null>(null);
  const [sessionDurationSec, setSessionDurationSec] = useState<number>(0);
  const [showShare, setShowShare] = useState(false);
  const [doneSteps, setDoneSteps] = useState<number[]>([]);
  const [endedEarly, setEndedEarly] = useState(false);
  /** Onde o roteiro parou ao encerrar antes do fim (topo do resumo). */
  const [endElapsed, setEndElapsed] = useState<number | null>(null);
  const [rpe, setRpe] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [videoReady, setVideoReady] = useState(false);
  /** Card "TABATA em andamento" dentro do Player (voltou depois de 15 s ou abriu de novo). */
  const [resumeOffer, setResumeOffer] = useState<{ snapshot: TabataSnapshot; stale: boolean; restore: boolean } | null>(null);
  /** Contagem da retomada: 3, 2, 1 (0 = "Tá preparado?" antes dos números). */
  const [resumeCount, setResumeCount] = useState<number | null>(null);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const scheduledBeepTimeoutsRef = useRef<number[]>([]);
  const scheduledAudioNodesRef = useRef<{ osc: OscillatorNode; gain: GainNode; cancelable: boolean }[]>([]);
  const audioUnlockedRef = useRef(false);
  const lastBeepedSecondRef = useRef<number>(-1);
  const phaseRef = useRef<Phase>(phase);
  const stepIndexRef = useRef(stepIndex);
  const pausedRef = useRef(paused);
  const mutedRef = useRef(muted);
  const phaseStartTimeRef = useRef(phaseStartTime);
  const phaseTotalSecondsRef = useRef(phaseTotalSeconds);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hlsRef = useRef<Hls | null>(null);
  const pausedAtRef = useRef<number | null>(null);
  const totalPauseMsRef = useRef(0);
  const doneStepsRef = useRef<Set<number>>(new Set());
  /** Sobe a cada fase nova: cada fala toca uma vez por fase. */
  const phaseSeqRef = useRef(0);
  const firedCuesRef = useRef<Set<string>>(new Set());
  /** true = a contagem gravada cobre a contagem desta fase (sem bipes). */
  const voiceCountdownRef = useRef(false);
  /** true = tocou o "3, 2, 1…" separado: a largada sorteada toca quando o exercício começar. */
  const splitCountdownRef = useRef(false);
  const voiceRef = useRef<TabataVoice | null>(null);
  /** Sorteia o que é falado em cada fase (descanso/respira espaçados). */
  const cuePlannerRef = useRef(createCuePlanner());
  const phaseCuesRef = useRef<PhaseCue[]>([]);
  /** Última fala de cada momento, para não repetir a mesma duas vezes seguidas. */
  const lastVoiceRef = useRef<Partial<Record<TabataMoment, string>>>({});
  // Sessão em andamento (pausa ao sair / retomada).
  const sessionIdRef = useRef<string | null>(null);
  const sessionStartRef = useRef<number | null>(null);
  const studentIdRef = useRef<string | null>(null);
  const uidPromiseRef = useRef<Promise<string | null> | null>(null);
  /** Quando o roteiro terminou (pelo relógio real, mesmo com o app minimizado). */
  const finishAtRef = useRef<number | null>(null);
  // Bipes com o app minimizado (faixa de áudio da sessão que falta).
  const [bgBeeps, setBgBeeps] = useState<boolean>(() => readBgBeepsEnabled());
  const [trackOn, setTrackOn] = useState(false);
  const trackOnRef = useRef(false);
  trackOnRef.current = trackOn;
  /** Sobe quando o aluno pula/reinicia: a faixa é refeita a partir do ponto novo. */
  const [timelineEpoch, setTimelineEpoch] = useState(0);
  const bumpTimeline = () => setTimelineEpoch(n => n + 1);
  useEffect(() => onBeepTrackChange(setTrackOn), []);
  const toggleBgBeeps = (on: boolean) => {
    writeBgBeepsEnabled(on);
    setBgBeeps(on);
    if (on) primeBeepTrack(); // dentro do toque: libera o <audio> no iPhone
  };
  const resumeTimersRef = useRef<number[]>([]);
  const lastRemoteSaveRef = useRef(0);
  const finishedSessionRef = useRef<string | null>(null);
  const tabataRef = useRef<ParsedTabata | undefined>(tabata);
  tabataRef.current = tabata;

  useEffect(() => {
    phaseRef.current = phase;
    stepIndexRef.current = stepIndex;
    pausedRef.current = paused;
    mutedRef.current = muted;
    phaseStartTimeRef.current = phaseStartTime;
    phaseTotalSecondsRef.current = phaseTotalSeconds;
  }, [phase, stepIndex, paused, muted, phaseStartTime, phaseTotalSeconds]);

  // Voz do Fabiew: baixa só as falas do TABATA (aprovadas na tela de voz).
  useEffect(() => {
    try {
      const v = createTabataVoice();
      voiceRef.current = v;
      void v.preload().catch(() => { /* sem voz: bipes */ });
    } catch { voiceRef.current = null; }
    return () => { voiceRef.current?.stop(); };
  }, []);

  // Freeze the total session duration once TABATA is done
  useEffect(() => {
    if (phase === 'done' && sessionStartMs) {
      const endAt = finishAtRef.current ?? Date.now();
      const pausedMs = totalPauseMsRef.current + (pausedAtRef.current ? Date.now() - pausedAtRef.current : 0);
      setSessionDurationSec(Math.max(1, Math.round((endAt - sessionStartMs - pausedMs) / 1000)));
    }
  }, [phase, sessionStartMs]);

  const steps: Step[] = useMemo(() => tabataPlayerSteps(tabata), [tabata]);
  const stepsRef = useRef(steps);
  stepsRef.current = steps;
  const warmupBlock = useMemo(() => (tabata ? resolveWarmupBlock(tabata) : null), [tabata]);
  const levels = useMemo(() => blockIntensities(tabata), [tabata]);
  const planTotal = useMemo(() => totalSeconds(steps), [steps]);

  const currentStep = steps[stepIndex];
  const totalSteps = steps.length;

  // Load exercise media from DB and fuzzy-match by name
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data } = await supabase.from('exercises').select('nome, imagem_url, video_embed');
      if (cancelled || !data) return;
      const map: Record<string, { videoEmbed?: string | null; imageUrl?: string | null }> = {};
      data.forEach((row: any) => {
        map[normalizeName(row.nome)] = { videoEmbed: row.video_embed, imageUrl: row.imagem_url };
      });
      setMediaMap(map);
    })();
    return () => { cancelled = true; };
  }, []);

  const findMedia = useMemo(() => {
    return (exName: string) => {
      if (!exName || !Object.keys(mediaMap).length) return null;
      const key = normalizeName(exName);
      if (mediaMap[key]) return mediaMap[key];

      const queryTokens = tokenize(exName);
      if (!queryTokens.length) return null;
      const queryEquip = equipmentOf(exName);

      let best: { score: number; key: string; matches: number } | null = null;
      for (const candidateKey of Object.keys(mediaMap)) {
        const candTokens = candidateKey.split(' ').filter(t => t.length > 1 && !STOP_WORDS.has(t));
        if (!candTokens.length) continue;

        const candEquip = equipmentOf(candidateKey);
        if (queryEquip.size > 0 || candEquip.size > 0) {
          const equipMatches = [...queryEquip].some(e => candEquip.has(e));
          const equipDiffers = (queryEquip.size > 0 && candEquip.size > 0 && !equipMatches) ||
            (queryEquip.size === 0 && candEquip.size > 0) ||
            (queryEquip.size > 0 && candEquip.size === 0);
          if (equipDiffers) continue;
        }

        const matches = queryTokens.filter(t => candTokens.some(c => c === t)).length;
        if (!matches) continue;
        const score = matches / Math.max(queryTokens.length, candTokens.length);
        if (!best || score > best.score) best = { score, key: candidateKey, matches };
      }

      return best && best.matches >= 1 && best.score >= 0.3 ? mediaMap[best.key] : null;
    };
  }, [mediaMap]);

  const isResting = phase === 'rest' || phase === 'block_rest';
  const nextStep = isResting ? steps[stepIndex + 1] : null;
  const nextMedia = nextStep ? findMedia(nextStep.exercise.name) : null;

  // Descanso e transição já carregam (e tocam) o vídeo do próximo exercício.
  const displayStep = isResting && nextStep ? nextStep : currentStep;
  const displayMedia = useMemo(
    () => displayStep ? findMedia(displayStep.exercise.name) : null,
    [displayStep, findMedia]
  );

  const hlsUrl = hlsUrlFor(displayMedia?.videoEmbed);
  const fallbackImage = displayMedia?.imageUrl || null;
  const showVideoArea = phase === 'prep' || phase === 'work' || phase === 'rest' || phase === 'block_rest';

  // Foto do exercício seguinte em cache, para nunca abrir tela preta.
  useEffect(() => {
    const upcoming = steps[stepIndex + 1] ?? null;
    const img = upcoming ? findMedia(upcoming.exercise.name)?.imageUrl : null;
    if (img && typeof Image !== 'undefined') { const i = new Image(); i.src = img; }
  }, [stepIndex, steps, findMedia]);

  useEffect(() => { setVideoReady(false); }, [hlsUrl]);

  // Mount HLS video when applicable
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !showVideoArea || !hlsUrl) return;

    video.muted = true;
    video.defaultMuted = true;
    video.autoplay = true;
    video.loop = true;
    video.playsInline = true;
    video.volume = 0;
    (video as any).disableRemotePlayback = true;
    video.setAttribute('muted', '');
    video.setAttribute('autoplay', '');
    video.setAttribute('playsinline', '');
    video.setAttribute('webkit-playsinline', '');
    video.setAttribute('disableRemotePlayback', '');
    const disableAudioTracks = () => {
      const tracks = (video as any).audioTracks;
      if (tracks && tracks.length) {
        for (let i = 0; i < tracks.length; i++) {
          try { tracks[i].enabled = false; } catch { /* noop */ }
        }
      }
    };
    const onPlaying = () => setVideoReady(true);
    video.addEventListener('loadedmetadata', disableAudioTracks);
    video.addEventListener('playing', onPlaying);

    if (hlsRef.current) {
      hlsRef.current.destroy();
      hlsRef.current = null;
    }

    if (video.canPlayType('application/vnd.apple.mpegurl')) {
      video.src = hlsUrl;
      video.preload = 'auto';
      try { video.load(); } catch { /* noop */ }
      const tryPlay = () => {
        video.muted = true;
        video.defaultMuted = true;
        video.volume = 0;
        disableAudioTracks();
        video.play().catch(() => {});
      };
      video.addEventListener('loadedmetadata', tryPlay);
      video.addEventListener('loadeddata', tryPlay);
      video.addEventListener('canplay', tryPlay);
      return () => {
        video.removeEventListener('loadedmetadata', tryPlay);
        video.removeEventListener('loadeddata', tryPlay);
        video.removeEventListener('canplay', tryPlay);
        video.removeEventListener('playing', onPlaying);
      };
    }

    if (Hls.isSupported()) {
      // Começa na qualidade mais leve: o vídeo aparece rápido e sobe a qualidade depois.
      const hls = new Hls({ autoStartLoad: true, startLevel: 0, enableWorker: true, lowLatencyMode: false, maxBufferLength: 10 });
      hlsRef.current = hls;
      hls.loadSource(hlsUrl);
      hls.attachMedia(video);
      const tryPlay = () => {
        video.muted = true;
        video.defaultMuted = true;
        video.volume = 0;
        disableAudioTracks();
        video.play().catch(() => {});
      };
      hls.on(Hls.Events.MANIFEST_PARSED, tryPlay);
      hls.on(Hls.Events.LEVEL_LOADED, tryPlay);
      hls.on(Hls.Events.FRAG_LOADED, tryPlay);
      hls.on(Hls.Events.ERROR, (_ev, data) => {
        if (data?.fatal) {
          try { hls.startLoad(); } catch { /* noop */ }
        }
      });
      video.addEventListener('loadeddata', tryPlay);
      video.addEventListener('canplay', tryPlay);
      return () => {
        video.removeEventListener('loadeddata', tryPlay);
        video.removeEventListener('canplay', tryPlay);
        video.removeEventListener('playing', onPlaying);
        hls.destroy();
        hlsRef.current = null;
      };
    }
    return () => { video.removeEventListener('playing', onPlaying); };
  }, [hlsUrl, showVideoArea]);

  // Pausado: o vídeo para junto.
  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    if (paused) v.pause(); else v.play().catch(() => {});
  }, [paused]);

  const stopScheduledAudioNodes = (onlyCancelable = true) => {
    const keepAlive: { osc: OscillatorNode; gain: GainNode; cancelable: boolean }[] = [];
    scheduledAudioNodesRef.current.forEach(({ osc, gain, cancelable }) => {
      if (onlyCancelable && !cancelable) {
        keepAlive.push({ osc, gain, cancelable });
        return;
      }
      try { osc.stop(); } catch { /* noop */ }
      try { osc.disconnect(); } catch { /* noop */ }
      try { gain.disconnect(); } catch { /* noop */ }
    });
    scheduledAudioNodesRef.current = keepAlive;
  };

  // Mesmo mecanismo do cronômetro de descanso da musculação: Web Audio simples,
  // sem HTMLAudioElement, para misturar com música no iPhone e evitar bloqueios.
  const getAudioContext = () => {
    try {
      if (!audioCtxRef.current || audioCtxRef.current.state === 'closed') {
        const AudioContextCtor = window.AudioContext || (window as any).webkitAudioContext;
        if (!AudioContextCtor) return null;
        setAmbientAudioSession();
        audioCtxRef.current = new AudioContextCtor();
      }
      const ctx = audioCtxRef.current!;
      if (ctx.state === 'suspended') ctx.resume().catch(() => { /* noop */ });
      return ctx;
    } catch {
      return null;
    }
  };

  const primeAudioContext = (ctx: AudioContext) => {
    try {
      const source = ctx.createBufferSource();
      source.buffer = ctx.createBuffer(1, 1, ctx.sampleRate || 44100);
      source.connect(ctx.destination);
      source.start(0);
      source.onended = () => {
        try { source.disconnect(); } catch { /* noop */ }
      };
    } catch { /* noop */ }
  };

  const scheduleAudioBeep = (ctx: AudioContext, atTime: number, freq: number, durSec: number, volume = 0.25, cancelable = true) => {
    try {
      const safeAtTime = Math.max(atTime, ctx.currentTime + 0.01);
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, safeAtTime);
      gain.gain.setValueAtTime(0.0001, safeAtTime);
      gain.gain.exponentialRampToValueAtTime(volume, safeAtTime + 0.01);
      gain.gain.setValueAtTime(volume, safeAtTime + Math.max(0.02, durSec - 0.02));
      gain.gain.exponentialRampToValueAtTime(0.0001, safeAtTime + durSec);
      osc.connect(gain).connect(ctx.destination);
      osc.start(safeAtTime);
      osc.stop(safeAtTime + durSec + 0.05);
      osc.onended = () => {
        try { osc.disconnect(); gain.disconnect(); } catch { /* noop */ }
        scheduledAudioNodesRef.current = scheduledAudioNodesRef.current.filter(node => node.osc !== osc);
      };
      scheduledAudioNodesRef.current.push({ osc, gain, cancelable });
      return true;
    } catch {
      return false;
    }
  };

  /** `direct`: toca mesmo com a faixa em segundo plano ativa (bipes que ela não tem, ex.: a voz falhou). */
  const beep = (frequency: number, duration: number, volume = 0.25, kind: 'countdown' | 'transition' = frequency >= 1000 ? 'transition' : 'countdown', direct = false) => {
    if (mutedRef.current) return;
    vibrateCue(kind === 'transition' ? [120, 60, 120] : 60);
    // Com a faixa tocando ela é a única fonte dos bipes: aqui só a vibração.
    if (trackOnRef.current && !direct) return;
    const ctx = getAudioContext();
    if (!ctx) return;
    scheduleAudioBeep(ctx, ctx.currentTime + 0.01, frequency, duration, volume, false);
  };

  const clearScheduledBeeps = () => {
    scheduledBeepTimeoutsRef.current.forEach(timeoutId => window.clearTimeout(timeoutId));
    scheduledBeepTimeoutsRef.current = [];
    stopScheduledAudioNodes();
  };

  const currentBank = () => voiceBank(voiceRef.current?.readyKeys() ?? []);
  const voiceCoversCountdown = (forPhase: Phase, seconds: number) =>
    !mutedRef.current
    && (forPhase === 'prep' || forPhase === 'rest' || forPhase === 'block_rest')
    && seconds >= COUNTDOWN_VOICE_AT
    && phaseCuesRef.current.some(c => c.moment === 'contagem')
    && countdownMode(currentBank()) !== 'beep';

  // Pré-agenda o 3-2-1 do mesmo jeito do descanso da musculação, direto no
  // relógio do Web Audio, com timer JS apenas como fallback visual/operacional.
  // Antes de um exercício, o "3, 2, 1… bora!" gravado substitui os bipes.
  const scheduleCountdownFor = (seconds: number, forPhase: Phase = phaseRef.current) => {
    clearScheduledBeeps();
    lastBeepedSecondRef.current = -1;
    voiceCountdownRef.current = voiceCoversCountdown(forPhase, seconds);
    if (mutedRef.current || seconds <= 0 || voiceCountdownRef.current) return;
    const ctx = getAudioContext();
    const now = ctx?.currentTime ?? 0;
    // A faixa em segundo plano já tem estes bipes: aqui fica só a vibração.
    const viaTrack = trackOnRef.current;

    const scheduleSecond = (remainingSecond: 3 | 2 | 1) => {
      if (seconds < remainingSecond) return;
      const delaySeconds = Math.max(0, seconds - remainingSecond);
      const delayMs = Math.round(delaySeconds * 1000);
      const scheduledOnAudioClock = viaTrack || (ctx ? scheduleAudioBeep(ctx, now + delaySeconds, 880, 0.12, 0.28, true) : false);
      const timeoutId = window.setTimeout(() => {
        if (mutedRef.current || pausedRef.current) return;
        if (phaseRef.current === 'idle' || phaseRef.current === 'done') return;
        if (lastBeepedSecondRef.current !== remainingSecond) {
          lastBeepedSecondRef.current = remainingSecond;
          if (scheduledOnAudioClock) vibrateCue(60);
          else beep(880, 0.12, 0.28, 'countdown');
        }
        scheduledBeepTimeoutsRef.current = scheduledBeepTimeoutsRef.current.filter(id => id !== timeoutId);
      }, delayMs);
      scheduledBeepTimeoutsRef.current.push(timeoutId);
    };

    scheduleSecond(3);
    scheduleSecond(2);
    scheduleSecond(1);
  };

  // iOS Safari: resume/recreate audio context when tab returns to foreground
  // or when audio route changes (headphones plugged/unplugged)
  useEffect(() => {
    const recover = () => {
      const ctx = audioCtxRef.current;
      if (!ctx) return;
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => { /* ignore */ });
      }
    };
    document.addEventListener('visibilitychange', recover);
    window.addEventListener('focus', recover);
    return () => {
      document.removeEventListener('visibilitychange', recover);
      window.removeEventListener('focus', recover);
      clearScheduledBeeps();
      stopScheduledAudioNodes(false);
      try { audioCtxRef.current?.close(); } catch { /* noop */ }
      audioCtxRef.current = null;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Unified Tick & Sync based on wall-clock time
  useEffect(() => {
    if (paused || phase === 'idle' || phase === 'done') {
      return;
    }

    const sync = () => {
      const elapsedMs = Math.max(0, Date.now() - phaseStartTime);
      const elapsed = Math.floor(elapsedMs / 1000);
      const remaining = Math.max(0, phaseTotalSeconds - elapsed);
      setSecondsLeft(remaining);
      setFraction(phaseTotalSeconds > 0 ? Math.max(0, 1 - elapsedMs / (phaseTotalSeconds * 1000)) : 0);
    };

    sync();
    const id = setInterval(sync, 200);

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        sync();
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('focus', handleVisibility);

    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('focus', handleVisibility);
    };
  }, [paused, phase, phaseStartTime, phaseTotalSeconds]);

  /** `startAt`: a fase começa exatamente quando a anterior terminou (relógio real, sem deriva). */
  const startPhase = (newPhase: Phase, secs: number, startAt = Date.now()) => {
    const now = startAt;
    phaseRef.current = newPhase;
    phaseStartTimeRef.current = now;
    phaseTotalSecondsRef.current = secs;
    phaseSeqRef.current += 1;
    phaseCuesRef.current = cuePlannerRef.current.plan(newPhase, secs);
    if (newPhase !== 'work') splitCountdownRef.current = false;
    setPhase(newPhase);
    setPhaseTotalSeconds(secs);
    setSecondsLeft(secs);
    setFraction(1);
    setPhaseStartTime(now);
    const remaining = secs - Math.max(0, Date.now() - startAt) / 1000;
    if (remaining > 0) scheduleCountdownFor(remaining, newPhase);
    else { clearScheduledBeeps(); voiceCountdownRef.current = false; }
  };

  const markDone = (i: number) => {
    if (doneStepsRef.current.has(i)) return;
    doneStepsRef.current.add(i);
    setDoneSteps([...doneStepsRef.current]);
  };

  /** `endAt`: o roteiro terminou nesse horário (com o app minimizado/fechado), não agora. */
  const finish = (early = false, endAt?: number) => {
    finishAtRef.current = endAt ?? Date.now();
    if (early) {
      const left = Math.max(0, phaseTotalSecondsRef.current - Math.floor((Date.now() - phaseStartTimeRef.current) / 1000));
      setEndElapsed(elapsedSeconds(steps, phaseRef.current, stepIndexRef.current, pausedRef.current ? secondsLeft : left));
    } else {
      setEndElapsed(null);
    }
    clearScheduledBeeps();
    voiceRef.current?.stop();
    if (pausedAtRef.current) {
      totalPauseMsRef.current += Date.now() - pausedAtRef.current;
      pausedAtRef.current = null;
    }
    pausedRef.current = false;
    setPaused(false);
    setEndedEarly(early);
    startPhase('done', 0);
  };

  const transitionToNextPhase = (
    sourcePhase = phaseRef.current, sourceStepIndex = stepIndexRef.current, opts: { startAt?: number; silent?: boolean } = {},
  ) => {
    if (!steps.length || sourcePhase === 'idle' || sourcePhase === 'done') return;
    const cue = () => { if (!opts.silent) beep(1320, 0.35, 0.3, 'transition'); };

    const step = steps[sourceStepIndex];
    if (!step) {
      cue();
      finish(false, opts.startAt);
      return;
    }

    if (sourcePhase === 'prep') {
      cue();
      startPhase('work', step.exercise.workSeconds, opts.startAt);
      return;
    }

    if (sourcePhase === 'work') {
      markDone(sourceStepIndex);
      const isLastInBlock = step.exerciseIndex === step.block.exercises.length - 1;
      const isLastStep = sourceStepIndex === totalSteps - 1;

      if (isLastStep) {
        cue();
        finish(false, opts.startAt);
        return;
      }

      const pause = pauseAfter(steps, sourceStepIndex);
      if (pause <= 0) {
        // Sem pausa (ex.: aquecimento antigo, 1 min seguido): vai direto ao próximo exercício.
        transitionToNextPhase('rest', sourceStepIndex, opts);
        return;
      }
      cue();
      startPhase(isLastInBlock ? 'block_rest' : 'rest', pause, opts.startAt);
      return;
    }

    if (sourcePhase === 'rest' || sourcePhase === 'block_rest') {
      const nextIndex = sourceStepIndex + 1;
      const next = steps[nextIndex];
      if (!next) {
        cue();
        finish(false, opts.startAt);
        return;
      }
      cue();
      stepIndexRef.current = nextIndex;
      setStepIndex(nextIndex);
      startPhase('work', next.exercise.workSeconds, opts.startAt);
    }
  };

  /**
   * Anda pelo relógio real: cada fase começa quando a anterior terminou. Se o app ficou minimizado
   * ou fechado, pula direto (sem bipes nem falas) para a fase de agora — ou termina o TABATA.
   */
  const advanceByClock = () => {
    for (let guard = 0; guard < 5000; guard++) {
      const p = phaseRef.current;
      if (p === 'idle' || p === 'done' || pausedRef.current) return;
      const endAt = phaseStartTimeRef.current + phaseTotalSecondsRef.current * 1000;
      const now = Date.now();
      if (now < endAt) return;
      const late = now - endAt > LATE_PHASE_MS;
      if (late) voiceRef.current?.stop();
      transitionToNextPhase(p, stepIndexRef.current, { startAt: endAt, silent: late });
    }
  };

  // Phase transitions when seconds hit 0
  useEffect(() => {
    if (phase === 'idle' || phase === 'done' || secondsLeft > 0 || paused) return;
    if (phaseRef.current !== phase || stepIndexRef.current !== stepIndex) return;
    advanceByClock();
  }, [secondsLeft, phase, paused]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Bipes 3-2-1 a partir de agora (o áudio gravado não tocou). */
  const fallbackCountdownBeeps = (fromSecond: number) => {
    voiceCountdownRef.current = false;
    const seq = phaseSeqRef.current;
    for (let s = Math.min(3, fromSecond); s >= 1; s--) {
      const delay = (Math.min(3, fromSecond) - s) * 1000;
      const id = window.setTimeout(() => {
        if (seq !== phaseSeqRef.current || pausedRef.current || mutedRef.current) return;
        if (lastBeepedSecondRef.current === s) return;
        lastBeepedSecondRef.current = s;
        beep(880, 0.12, 0.28, 'countdown', true);
      }, delay);
      scheduledBeepTimeoutsRef.current.push(id);
    }
  };

  // Falas do Fabiew nos momentos sorteados da fase (uma vez cada); som desligado = nada.
  // Nunca sobrepõe: com uma fala tocando, a próxima é pulada (a contagem cai no bipe).
  useEffect(() => {
    if (paused || mutedRef.current) return;
    const cue = phaseCuesRef.current.find(c => c.at === secondsLeft);
    if (!cue) return;
    const id = `${phaseSeqRef.current}:${cue.moment}`;
    if (firedCuesRef.current.has(id)) return;
    firedCuesRef.current.add(id);
    const voice = voiceRef.current;
    const bank = currentBank();
    const isCountdown = cue.moment === 'contagem';
    if (cue.moment === 'largada' && !splitCountdownRef.current) return;
    const from = stepIntensity(steps[stepIndexRef.current], levels);
    const to = stepIntensity(steps[stepIndexRef.current + 1], levels);
    const key = pickVariation(momentCandidates(bank, cue.moment, { from, to }), lastVoiceRef.current[cue.moment]);
    if (!voice || !key) {
      if (isCountdown && voiceCountdownRef.current) fallbackCountdownBeeps(secondsLeft);
      return;
    }
    if (isCountdown && voice.busy()) { fallbackCountdownBeeps(secondsLeft); return; }
    lastVoiceRef.current[cue.moment] = key;
    if (isCountdown) splitCountdownRef.current = countdownMode(bank) === 'split';
    if (cue.moment === 'largada') splitCountdownRef.current = false;
    const job = cue.moment === 'largada' ? voice.playNext(key, 1200) : voice.play(key);
    const seq = phaseSeqRef.current;
    job.catch(() => {
      if (isCountdown && seq === phaseSeqRef.current) {
        splitCountdownRef.current = false;
        fallbackCountdownBeeps(Math.max(1, secondsLeft - 1));
      }
    });
  }, [secondsLeft, phase, paused, phaseTotalSeconds]); // eslint-disable-line react-hooks/exhaustive-deps

  // Countdown beeps are pre-scheduled via native timers at each phase start
  // (scheduleCountdownFor). Kept as a defensive fallback in case scheduling
  // fails or gets cleared unexpectedly.
  useEffect(() => {
    if (phase === 'idle' || phase === 'done' || paused || voiceCountdownRef.current) return;
    if (secondsLeft > 0 && secondsLeft <= 3) {
      if (lastBeepedSecondRef.current !== secondsLeft) {
        lastBeepedSecondRef.current = secondsLeft;
        beep(660, 0.15, 0.25, 'countdown');
      }
    } else if (secondsLeft > 3) {
      lastBeepedSecondRef.current = -1;
    }
  }, [secondsLeft]); // eslint-disable-line react-hooks/exhaustive-deps

  // Safari/iOS unlock: must be called synchronously inside a user gesture.
  const unlockAudio = (forceSound = false) => {
    primeBeepTrack();
    try { voiceRef.current?.unlock(); } catch { /* noop */ }
    try {
      setAmbientAudioSession();
      const ctx = getAudioContext();
      if (!ctx) return;
      if (ctx.state === 'suspended') ctx.resume().catch(() => { /* noop */ });
      primeAudioContext(ctx);
      audioUnlockedRef.current = true;
      if (forceSound && !mutedRef.current) {
        scheduleAudioBeep(ctx, ctx.currentTime + 0.02, 880, 0.16, 0.35, false);
      }
    } catch {
      /* ignore */
    }
  };

  const armAudioFromGesture = () => {
    unlockAudio(false);
  };

  const start = () => {
    if (!steps.length) return;
    if (phaseRef.current !== 'idle') return;
    unlockAudio(false);
    const now = Date.now();
    setSessionStartMs(now);
    sessionStartRef.current = now;
    setSessionDurationSec(0);
    clearResumeTimers();
    setResumeCount(null);
    setResumeOffer(null);
    lastRemoteSaveRef.current = 0;
    bumpTimeline();
    if (persistEnabled) {
      // Sessão nova: qualquer outra em andamento (Recomeçar / outro plano) fecha como abandonada.
      const id = crypto.randomUUID();
      sessionIdRef.current = id;
      void closeOtherActiveSessions(id);
    }
    doneStepsRef.current = new Set();
    setDoneSteps([]);
    totalPauseMsRef.current = 0;
    pausedAtRef.current = null;
    setEndedEarly(false);
    setEndElapsed(null);
    setRpe(null);
    setSaved(false);
    stepIndexRef.current = 0;
    pausedRef.current = false;
    setStepIndex(0);
    setPaused(false);
    startPhase('prep', PREP_SECONDS);
  };

  const skip = () => {
    unlockAudio();
    clearScheduledBeeps();
    voiceRef.current?.stop();
    if (pausedRef.current) resume();
    transitionToNextPhase(phaseRef.current, stepIndexRef.current);
    bumpTimeline();
  };

  /** Recomeça a rodada (ou o descanso) atual do zero. */
  const restartRound = () => {
    unlockAudio();
    voiceRef.current?.stop();
    if (pausedAtRef.current) {
      totalPauseMsRef.current += Date.now() - pausedAtRef.current;
      pausedAtRef.current = null;
    }
    pausedRef.current = false;
    setPaused(false);
    const p = phaseRef.current;
    if (p === 'idle' || p === 'done') return;
    startPhase(p, phaseTotalSecondsRef.current);
    bumpTimeline();
  };

  const restartAll = () => {
    clearScheduledBeeps();
    voiceRef.current?.stop();
    phaseRef.current = 'idle';
    pausedRef.current = false;
    setPhase('idle');
    setStepIndex(0);
    setSecondsLeft(PREP_SECONDS);
    setPhaseTotalSeconds(PREP_SECONDS);
    setPhaseStartTime(Date.now());
    setPaused(false);
    setSessionStartMs(null);
    setSessionDurationSec(0);
    setShowShare(false);
  };

  const pause = () => {
    if (pausedRef.current) return;
    pausedRef.current = true;
    pausedAtRef.current = Date.now();
    clearScheduledBeeps();
    voiceRef.current?.stop();
    setPaused(true);
  };

  /** Retoma de onde parou: o relógio da fase anda o tempo da pausa para frente. */
  function resume() {
    if (!pausedRef.current) return;
    const pausedFor = pausedAtRef.current ? Date.now() - pausedAtRef.current : 0;
    totalPauseMsRef.current += pausedFor;
    pausedAtRef.current = null;
    const startAt = phaseStartTimeRef.current + pausedFor;
    phaseStartTimeRef.current = startAt;
    pausedRef.current = false;
    setPhaseStartTime(startAt);
    setPaused(false);
    const remaining = Math.max(0, phaseTotalSecondsRef.current - Math.floor((Date.now() - startAt) / 1000));
    scheduleCountdownFor(remaining, phaseRef.current);
  }

  const togglePause = () => {
    unlockAudio();
    if (pausedRef.current) {
      resume();
      persist('away', 'in_progress', true);
    } else {
      pause();
      persist('manual', 'paused', true);
    }
  };

  const toggleMute = () => {
    const willUnmute = muted;
    mutedRef.current = !muted;
    setMuted(!muted);
    if (willUnmute) {
      unlockAudio(true);
      if (!paused && phase !== 'idle' && phase !== 'done') {
        const elapsed = Math.floor((Date.now() - phaseStartTime) / 1000);
        const remaining = Math.max(0, phaseTotalSeconds - elapsed);
        scheduleCountdownFor(remaining, phase);
      }
    } else {
      clearScheduledBeeps();
      voiceRef.current?.stop();
    }
  };

  // ───────── TABATA em andamento: pausa ao sair e retomada ─────────

  useEffect(() => {
    if (!persistEnabled) return;
    const job = (async () => {
      try {
        const id = await getLocalUserId();
        if (id) studentIdRef.current = id;
        return id;
      } catch { return null; }
    })();
    uidPromiseRef.current = job;
  }, [persistEnabled]);

  /** Ponto exato agora (fase, passo, ms restantes). Rodando = como se parasse agora. */
  const currentSnapshot = (reason: PauseReason, now = Date.now()): TabataSnapshot | null => {
    const sid = sessionIdRef.current;
    const uid = studentIdRef.current;
    const plan = tabataRef.current;
    if (!persistEnabled || !sid || !uid || !plan) return null;
    const pausedAt = pausedAtRef.current ?? now;
    return buildTabataSnapshot({
      sessionId: sid,
      studentId: uid,
      planId,
      title: plan.title || 'TABATA',
      markdown: plan.rawMarkdown,
      phase: phaseRef.current,
      stepIndex: stepIndexRef.current,
      step: stepsRef.current[stepIndexRef.current],
      remainingMs: phaseTotalSecondsRef.current * 1000 - (pausedAt - phaseStartTimeRef.current),
      phaseTotalSeconds: phaseTotalSecondsRef.current,
      startedAt: sessionStartRef.current ?? now,
      totalPauseMs: totalPauseMsRef.current,
      doneSteps: doneStepsRef.current,
      pausedAt,
      reason,
      // Rodando: o retrato continua pelo relógio real se o app for minimizado ou fechado.
      running: !pausedRef.current,
    }, now);
  };

  /** Grava no aparelho (sempre) e no banco (agora, ou no máximo a cada 20 s enquanto roda). */
  function persist(reason: PauseReason, status: 'in_progress' | 'paused', remote: boolean | 'throttle') {
    if (!persistEnabled) return;
    if (!studentIdRef.current) {
      void uidPromiseRef.current?.then(uid => { if (uid) persist(reason, status, remote); });
      return;
    }
    const snap = currentSnapshot(reason);
    if (!snap) return;
    writeLocalTabataSnapshot(snap);
    if (!remote) return;
    const now = Date.now();
    if (remote === 'throttle' && now - lastRemoteSaveRef.current < 20_000) return;
    lastRemoteSaveRef.current = now;
    void saveTabataProgress(snap, status);
  }

  async function closeOtherActiveSessions(keep: string) {
    const uid = await (uidPromiseRef.current ?? Promise.resolve(studentIdRef.current));
    if (!uid) return;
    const local = readLocalTabataSnapshot(uid);
    if (local && local.sessionId !== keep) {
      clearLocalTabataSnapshot(local.sessionId);
      await abandonTabataSession(local.sessionId);
    }
    const remote = await loadRemoteActiveTabata(uid);
    for (const s of remote.snapshots ?? []) {
      if (s.sessionId !== keep) await abandonTabataSession(s.sessionId);
    }
  }

  function clearResumeTimers() {
    resumeTimersRef.current.forEach(id => window.clearTimeout(id));
    resumeTimersRef.current = [];
  }

  /** "Tá preparado?" (fala gravada) antes da contagem; sem áudio aprovado = só os bipes. */
  const playPreparado = (): boolean => {
    const voice = voiceRef.current;
    if (mutedRef.current || !voice) return false;
    const key = voice.ready('tabata_preparado')
      ? 'tabata_preparado'
      : pickVariation(momentCandidates(currentBank(), 'preparar'), lastVoiceRef.current.preparar);
    if (!key) return false;
    voice.stop();
    void voice.play(key).catch(() => { /* bipes seguem */ });
    return true;
  };

  /** Contagem 3, 2, 1 com bipes e segue de onde parou (o tempo parado não conta). */
  function runResumeCountdown(withVoice: boolean) {
    clearResumeTimers();
    clearScheduledBeeps();
    setResumeOffer(null);
    let lead = 0;
    if (withVoice) {
      lead = playPreparado() ? 1500 : 900;
      setResumeCount(0);
    }
    const at = (ms: number, fn: () => void) => { resumeTimersRef.current.push(window.setTimeout(fn, ms)); };
    for (let i = 0; i < RESUME_COUNTDOWN_SECONDS; i++) {
      const n = RESUME_COUNTDOWN_SECONDS - i;
      const tick = () => { setResumeCount(n); beep(880, 0.12, 0.28, 'countdown'); };
      if (lead + i * 1000 === 0) tick(); else at(lead + i * 1000, tick);
    }
    at(lead + RESUME_COUNTDOWN_SECONDS * 1000, () => {
      resumeTimersRef.current = [];
      setResumeCount(null);
      beep(1320, 0.35, 0.3, 'transition');
      resume();
      persist('away', 'in_progress', true);
    });
  }

  /** Coloca o Player parado exatamente no ponto salvo (sem tocar nada ainda). */
  const restoreSnapshot = (snap: TabataSnapshot): boolean => {
    const plan = snap.markdown === navTabata?.rawMarkdown ? navTabata : parseTabata(snap.markdown);
    if (tabataPlayerSteps(plan).length <= snap.stepIndex) return false;
    if (plan !== navTabata) setTabataOverride(plan);
    clearResumeTimers();
    clearScheduledBeeps();
    voiceRef.current?.stop();
    sessionIdRef.current = snap.sessionId;
    if (!studentIdRef.current) studentIdRef.current = snap.studentId;
    sessionStartRef.current = snap.startedAt;
    setSessionStartMs(snap.startedAt);
    setSessionDurationSec(0);
    doneStepsRef.current = new Set(snap.doneSteps);
    setDoneSteps([...doneStepsRef.current]);
    totalPauseMsRef.current = snap.totalPauseMs;
    // Retrato "rodando": o relógio não parou — o Player entra andando e pula para a fase de agora.
    const live = snap.running === true;
    pausedAtRef.current = live ? null : snap.pausedAt;
    setEndedEarly(false);
    setEndElapsed(null);
    setRpe(null);
    setSaved(false);
    const startAt = restoredPhaseStart(snap);
    phaseRef.current = snap.phase;
    stepIndexRef.current = snap.stepIndex;
    phaseStartTimeRef.current = startAt;
    phaseTotalSecondsRef.current = snap.phaseTotalSeconds;
    phaseSeqRef.current += 1;
    phaseCuesRef.current = cuePlannerRef.current.plan(snap.phase, snap.phaseTotalSeconds);
    splitCountdownRef.current = false;
    lastRemoteSaveRef.current = 0;
    pausedRef.current = !live;
    setPhase(snap.phase);
    setStepIndex(snap.stepIndex);
    setPhaseTotalSeconds(snap.phaseTotalSeconds);
    setSecondsLeft(restoredSecondsLeft(snap));
    setFraction(snap.phaseTotalSeconds > 0 ? snap.remainingMs / (snap.phaseTotalSeconds * 1000) : 0);
    setPhaseStartTime(startAt);
    setPaused(!live);
    bumpTimeline();
    return true;
  };

  const continueFromOffer = () => {
    const offer = resumeOffer;
    if (!offer) return;
    unlockAudio();
    if (offer.restore && !restoreSnapshot(offer.snapshot)) {
      setResumeOffer(null);
      void discardActiveTabata(offer.snapshot);
      toast.error('Não deu para retomar esse TABATA. Comece de novo.');
      return;
    }
    // Rodando pelo relógio: já entra na fase de agora, sem contagem. Pausado: 3, 2, 1 e segue.
    if (offer.snapshot.running && offer.restore) setResumeOffer(null);
    else runResumeCountdown(true);
  };

  /** Volta para a pré-tela, sem sessão (o retrato já foi descartado por quem chama). */
  const resetToIdle = () => {
    clearResumeTimers();
    setResumeCount(null);
    setResumeOffer(null);
    pausedAtRef.current = null;
    sessionIdRef.current = null;
    if (navTabata) setTabataOverride(null);
    restartAll();
  };

  const restartFromOffer = () => {
    const offer = resumeOffer;
    if (!offer) return;
    unlockAudio();
    clearLocalTabataSnapshot(offer.snapshot.sessionId);
    void abandonTabataSession(offer.snapshot.sessionId);
    resetToIdle();
    start();
  };

  const discardFromOffer = () => {
    const offer = resumeOffer;
    if (!offer) return;
    void discardActiveTabata(offer.snapshot);
    resetToIdle();
  };

  /** App minimizado, tela bloqueada ou app fechado: o tempo NÃO para — só guarda o ponto para continuar pelo relógio. */
  const handleHidden = () => {
    if (!persistEnabled) return;
    const p = phaseRef.current;
    if (p === 'idle' || p === 'done') return;
    if (resumeTimersRef.current.length > 0) { clearResumeTimers(); setResumeCount(null); }
    if (pausedRef.current) persist('manual', 'paused', true);
    else persist('away', 'in_progress', true);
  };

  /** Voltou para o app: recalcula pelo relógio e pula para a fase certa. */
  const handleVisible = () => {
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
    advanceByClock();
    syncBeepTrack();
  };

  /** Saiu do Player pelo app (X / voltar): fica pausado para continuar depois pelo card. */
  const handleLeave = () => {
    if (!persistEnabled) return;
    const p = phaseRef.current;
    if (p === 'idle' || p === 'done') return;
    clearResumeTimers();
    if (!pausedRef.current) pause();
    persist('manual', 'paused', true);
  };

  // Ouvintes fixos chamando sempre a versão mais nova das funções.
  const lifecycleRef = useRef({ hidden: handleHidden, visible: handleVisible, leave: handleLeave });
  lifecycleRef.current = { hidden: handleHidden, visible: handleVisible, leave: handleLeave };
  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') lifecycleRef.current.hidden();
      else lifecycleRef.current.visible();
    };
    const onHide = () => lifecycleRef.current.hidden();
    const onShow = () => lifecycleRef.current.visible();
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', onHide);
    window.addEventListener('beforeunload', onHide);
    window.addEventListener('pageshow', onShow);
    window.addEventListener('focus', onShow);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', onHide);
      window.removeEventListener('beforeunload', onHide);
      window.removeEventListener('pageshow', onShow);
      window.removeEventListener('focus', onShow);
      // Saiu do Player com o treino rodando (Fechar / voltar): fica pausado para continuar depois.
      lifecycleRef.current.leave();
      clearResumeTimers();
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Faixa de bipes em segundo plano: a sessão que falta, a partir do ponto de agora.
  // Refeita ao iniciar, retomar, pular ou reiniciar a rodada; troca natural de fase não mexe nela.
  // Onde a voz gravada faz a contagem ("3, 2, 1…"), a faixa não repete os bipes 3-2-1.
  const trackLive = phase !== 'idle' && phase !== 'done';
  useEffect(() => {
    if (!bgBeeps || !trackLive || muted) { stopBeepTrack(); return; }
    if (paused) { pauseBeepTrack(); return; }
    const list = stepsRef.current;
    const seq = tabataPhaseSequence(list, phaseRef.current, stepIndexRef.current, phaseTotalSecondsRef.current);
    if (!seq.length) return;
    const voiceCounts = countdownMode(currentBank()) !== 'beep';
    const { tones, durationSec } = segmentTones(seq.map((x, i) => ({
      durSec: x.durSec,
      countdown: i === 0
        ? !voiceCountdownRef.current
        : !(voiceCounts && x.phase !== 'work' && x.durSec >= COUNTDOWN_VOICE_AT),
    })), Math.max(0, (Date.now() - phaseStartTimeRef.current) / 1000));
    startBeepTrack({ tones, durationSec, meta: { title: 'TABATA Marombiew', artist: tabataRef.current?.title || 'TABATA' } });
  }, [bgBeeps, trackLive, paused, muted, timelineEpoch]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { stopBeepTrack(); setBeepTrackHandlers(null); }, []);

  // Tela bloqueada: título, fase atual e botões pausar/retomar.
  const togglePauseRef = useRef(togglePause);
  togglePauseRef.current = togglePause;
  useEffect(() => {
    setBeepTrackHandlers({
      onPause: () => { if (!pausedRef.current) togglePauseRef.current(); },
      onPlay: () => { if (pausedRef.current) togglePauseRef.current(); },
    });
  }, []);
  useEffect(() => {
    if (!trackOn) return;
    const step = stepsRef.current[stepIndex];
    const name = (step?.exercise.name || '').replace(/\*+/g, '').trim();
    setBeepTrackMeta({
      title: 'TABATA Marombiew',
      artist: phase === 'prep' ? 'Fique pronto' : phase === 'work' ? `${roundLabel(step)}${name ? ` · ${name}` : ''}` : 'Descanso',
    });
  }, [trackOn, phase, stepIndex]); // eslint-disable-line react-hooks/exhaustive-deps

  // Retomada vinda da home no iPhone: o primeiro toque em qualquer lugar libera o som.
  const unlockRef = useRef(unlockAudio);
  unlockRef.current = unlockAudio;
  useEffect(() => {
    const onTap = () => unlockRef.current(false);
    document.addEventListener('pointerdown', onTap, { once: true, capture: true });
    return () => document.removeEventListener('pointerdown', onTap, { capture: true });
  }, []);

  // Abriu o Player: retoma direto (Continuar da home) ou oferece o card se este plano está em andamento.
  useEffect(() => {
    if (!persistEnabled || !navTabata) return;
    if (navResume) {
      if (restoreSnapshot(navResume)) {
        unlockAudio();
        if (!navResume.running) runResumeCountdown(true);
      }
      return;
    }
    let off = false;
    (async () => {
      const uid = await (uidPromiseRef.current ?? Promise.resolve(null));
      if (!uid || off) return;
      const found = await findActiveTabata(uid);
      if (off || !found || phaseRef.current !== 'idle') return;
      if (!snapshotMatchesPlan(found, planId, navTabata.rawMarkdown)) return;
      setResumeOffer({ snapshot: found, stale: resumeStatus(found, Date.now()).stale, restore: true });
    })();
    return () => { off = true; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Rodando: grava o ponto a cada fase (aparelho sempre; banco no máximo a cada 20 s).
  useEffect(() => {
    if (!persistEnabled || paused || phase === 'idle' || phase === 'done') return;
    persist('away', 'in_progress', 'throttle');
  }, [phase, stepIndex, paused]); // eslint-disable-line react-hooks/exhaustive-deps

  const counts = useMemo(() => sessionCounts(steps, doneSteps), [steps, doneSteps]);
  const kcal = useMemo(() => estimateKcal(steps, doneSteps, levels, sessionDurationSec), [steps, doneSteps, levels, sessionDurationSec]);

  // Terminou: sai de "em andamento" (o RPE, se escolhido, completa a mesma linha).
  useEffect(() => {
    if (phase !== 'done') return;
    const sid = sessionIdRef.current;
    if (!persistEnabled || !sid) return;
    clearLocalTabataSnapshot(sid);
    if (!sessionDurationSec || finishedSessionRef.current === sid) return;
    finishedSessionRef.current = sid;
    const uid = studentIdRef.current;
    if (!uid || !tabata) return;
    void finishTabataSession(sid, uid, {
      planId,
      name: tabata.title || 'TABATA',
      startedAt: new Date(sessionStartMs ?? Date.now()),
      durationSeconds: sessionDurationSec,
      pauseMs: totalPauseMsRef.current,
      rounds: counts.rounds,
      totalRounds: counts.totalRounds,
      blocks: counts.blocks,
      totalBlocks: counts.totalBlocks,
      kcal,
      endedEarly,
    });
  }, [phase, sessionDurationSec]); // eslint-disable-line react-hooks/exhaustive-deps


  const handleSave = useCallback(async () => {
    if (!tabata || !rpe || saving || saved) return;
    setSaving(true);
    try {
      await saveTabataSession({
        planId,
        name: tabata.title || 'TABATA',
        startedAt: new Date(sessionStartMs ?? Date.now()),
        durationSeconds: sessionDurationSec,
        pauseMs: totalPauseMsRef.current,
        rounds: counts.rounds,
        totalRounds: counts.totalRounds,
        blocks: counts.blocks,
        totalBlocks: counts.totalBlocks,
        kcal,
        rpe,
        endedEarly,
      }, persistEnabled ? sessionIdRef.current : null);
      setSaved(true);
      toast.success('Enviado ao Fabiew!');
    } catch (e) {
      toast.error(e instanceof Error && e.message ? `Não foi possível salvar: ${e.message}` : 'Não foi possível salvar. Tente de novo.');
    } finally {
      setSaving(false);
    }
  }, [tabata, rpe, saving, saved, planId, sessionStartMs, sessionDurationSec, counts, kcal, endedEarly, persistEnabled]);

  // Tela ligada enquanto o treino roda (e na contagem de retomada); solta ao pausar/terminar.
  useScreenWakeLock(phase !== 'idle' && phase !== 'done' && (!paused || resumeCount !== null));

  if (!tabata) {
    return (
      <div className="fixed inset-0 bg-tabata-bg flex flex-col items-center justify-center p-4">
        <p className="text-tabata-soft mb-4">Nenhum TABATA carregado.</p>
        <Button onClick={() => navigate(-1)}>Voltar</Button>
      </div>
    );
  }

  const running = phase !== 'idle' && phase !== 'done';
  const headerStep = steps[headerStepIndex(phase, stepIndex, totalSteps)];
  const tone = phaseTone(phase, steps, stepIndex, levels);
  const elapsed = phase === 'done' && endElapsed != null ? endElapsed : elapsedSeconds(steps, phase, stepIndex, secondsLeft);
  const segments = progressSegments(steps, levels, elapsed);
  const level = stepIntensity(currentStep, levels);
  const nextLevel = stepIntensity(nextStep ?? undefined, levels);
  const mainBlocks = tabata.blocks;
  const warmupSec = warmupBlock ? warmupTotalSeconds(warmupBlock) : 0;
  const warmupMinutes = warmupSec % 60 === 0 ? String(warmupSec / 60) : formatWarmupClock(warmupSec);
  const exercisesPerBlock = mainBlocks.length ? uniqueExercises(mainBlocks[0]).length : 0;

  // ───────── Peças da tela ─────────

  const header = (
    <header className="shrink-0 px-3 pt-2 pb-2 space-y-2" style={{ background: 'hsl(var(--tabata-bg))' }}>
      <div className="flex items-center gap-2">
        <Button variant="ghost" size="icon" aria-label="Fechar" onClick={() => navigate(-1)} className="h-10 w-10 rounded-full text-foreground hover:bg-tabata-panel hover:text-foreground">
          <X className="h-5 w-5" />
        </Button>
        <div className="flex-1 min-w-0 text-center">
          {running && headerStep ? (
            <p className="text-sm font-black tracking-wide truncate" data-testid="tabata-player-block" style={{ color: toneColor(tone) }}>
              {roundLabel(headerStep)}
            </p>
          ) : (
            <p className="text-[11px] uppercase tracking-widest text-tabata-soft truncate">{tabata.title}</p>
          )}
        </div>
        <Button
          variant="ghost" size="icon" aria-label={muted ? 'Ligar som' : 'Desligar som'}
          onPointerDown={armAudioFromGesture} onTouchStart={armAudioFromGesture} onClick={toggleMute}
          className="h-10 w-10 rounded-full text-foreground hover:bg-tabata-panel hover:text-foreground"
        >
          {muted ? <VolumeX className="h-5 w-5" /> : <Volume2 className="h-5 w-5" />}
        </Button>
      </div>
      <SegmentedProgress segments={segments} />
      <div className="flex items-center justify-between text-[11px] tabular-nums text-tabata-soft" data-testid="tabata-total-time">
        <span>Total <span className="font-bold text-foreground">{clock(elapsed)}</span> / {clock(planTotal)}</span>
        <span>Faltam <span className="font-bold text-foreground">{clock(planTotal - elapsed)}</span></span>
      </div>
    </header>
  );

  const videoArea = (
    <div className="relative shrink-0 overflow-hidden" style={{ height: '44dvh', background: 'hsl(var(--tabata-panel))' }} data-testid="tabata-video-area">
      {fallbackImage && (
        <img key={fallbackImage} src={fallbackImage} alt="" className="absolute inset-0 h-full w-full object-cover" />
      )}
      {!fallbackImage && !hlsUrl && (
        <div className="absolute inset-0 flex items-center justify-center">
          <Flame className="h-16 w-16" style={{ color: toneColor(tone, 0.5) }} />
        </div>
      )}
      {hlsUrl && (
        <video
          key={hlsUrl}
          ref={videoRef}
          poster={fallbackImage || undefined}
          className={cn('absolute inset-0 h-full w-full object-cover transition-opacity duration-300', videoReady ? 'opacity-100' : 'opacity-0')}
          muted
          playsInline
          loop
          autoPlay
          preload="auto"
        />
      )}
      {hlsUrl && !videoReady && !fallbackImage && (
        <Loader2 className="absolute left-1/2 top-1/2 -ml-4 -mt-4 h-8 w-8 animate-spin text-tabata-soft" />
      )}
      {phase === 'rest' && (
        <div className="absolute inset-0" style={{ background: `linear-gradient(180deg, ${toneColor('rest', 0.12)}, ${toneColor('rest', 0.32)})` }} />
      )}
      <div className="absolute inset-x-0 bottom-0 h-24" style={{ background: 'linear-gradient(to top, hsl(var(--tabata-panel)), transparent)' }} />
    </div>
  );

  const nameOf = (s: Step | null | undefined) => cleanName(s?.exercise.name).toUpperCase();

  // Aquecimento em par: o lado ("Lado DIREITO.") sai da observação e aparece em destaque.
  const currentSide = warmupSide(currentStep?.exercise.observation);
  const currentObs = cleanObs(currentSide ? observationWithoutSide(currentStep?.exercise.observation) : currentStep?.exercise.observation);
  const nextSide = warmupSide(nextStep?.exercise.observation);
  const nextObs = cleanObs(nextSide ? observationWithoutSide(nextStep?.exercise.observation) : nextStep?.exercise.observation);

  const workPanel = currentStep && (
    <>
      <PhaseChip tone={tone} testId="tabata-player-intensity">
        {phase === 'prep' ? `Fique pronto · ${intensityChipText(level)}` : intensityChipText(level)}
      </PhaseChip>
      <p className="text-[11px] font-black uppercase tracking-[0.2em]" style={{ color: toneColor(tone) }} data-testid="tabata-phrase">
        {phase === 'prep' ? 'TÁ PREPARADO?' : workPhrase(level, stepIndex)}
      </p>
      <TimerRing seconds={secondsLeft} fraction={fraction} tone={tone} size={124} />
      <div className="w-full text-center space-y-1">
        <h2 className="text-xl font-black leading-tight line-clamp-2" data-testid="tabata-exercise-name">{nameOf(currentStep)}</h2>
        {currentSide && (
          <p
            className="mx-auto inline-flex items-center rounded-full px-3 py-1 text-sm font-black uppercase tracking-widest"
            style={{ color: toneColor(tone), background: toneColor(tone, 0.14), boxShadow: `inset 0 0 0 1.5px ${toneColor(tone, 0.6)}` }}
            data-testid="tabata-side"
          >
            Lado {currentSide}
          </p>
        )}
        {currentObs && (
          <p className="text-[13px] leading-snug text-tabata-soft line-clamp-2">{currentObs}</p>
        )}
      </div>
      <RoundDots total={currentStep.block.exercises.length} current={currentStep.exerciseIndex} tone={tone} includeCurrent={phase !== 'prep'} />
    </>
  );

  const restPanel = (
    <>
      <PhaseChip tone="rest" testId="tabata-player-intensity">{REST_CHIP}</PhaseChip>
      <TimerRing seconds={secondsLeft} fraction={fraction} tone="rest" size={112} caption="descanso" />
      {nextStep && (
        <div className="w-full flex items-center gap-3 rounded-2xl p-2.5" style={{ background: 'hsl(var(--tabata-bg))', boxShadow: 'inset 0 0 0 1px hsl(var(--tabata-border))' }} data-testid="tabata-next-card">
          <div className="h-14 w-14 shrink-0 overflow-hidden rounded-xl" style={{ background: 'hsl(var(--tabata-panel))' }}>
            {nextMedia?.imageUrl
              ? <img src={nextMedia.imageUrl} alt="" className="h-full w-full object-cover" />
              : <div className="h-full w-full flex items-center justify-center font-black" style={{ color: toneColor('rest') }}>→</div>}
          </div>
          <div className="min-w-0 flex-1 text-left">
            <p className="text-[10px] font-black uppercase tracking-widest" style={{ color: toneColor('rest') }}>
              A seguir · {nextStep.isWarmup ? `${nextStep.exerciseIndex + 1}/${nextStep.block.exercises.length}` : `Rodada ${nextStep.exerciseIndex + 1}/${nextStep.block.exercises.length}`}
            </p>
            <p className="text-sm font-black leading-tight truncate">{nameOf(nextStep)}</p>
            {(nextSide || nextObs) && (
              <p className="text-[11px] text-tabata-soft truncate">
                {nextSide && <span className="font-black uppercase" style={{ color: toneColor('rest') }} data-testid="tabata-next-side">Lado {nextSide}</span>}
                {nextSide && nextObs ? ' · ' : ''}{nextObs}
              </p>
            )}
          </div>
        </div>
      )}
      <p className="text-[10px] uppercase tracking-widest text-tabata-soft">Bipe nos últimos 3s</p>
    </>
  );

  const transitionOverlay = phase === 'block_rest' && currentStep && nextStep && (() => {
    const nextTone = intensityTone(nextLevel);
    const list = uniqueExercises(nextStep.block);
    const nb = nextStep.block;
    return (
      <div
        className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 px-5 text-center animate-fade-in"
        style={{
          backgroundColor: 'hsl(var(--tabata-bg))',
          backgroundImage: `radial-gradient(circle at 50% 30%, ${toneColor(nextTone, 0.28)}, transparent 70%)`,
        }}
        data-testid="tabata-block-transition"
      >
        <p className="text-xs font-black uppercase tracking-[0.2em] text-tabata-soft">
          {currentStep.isWarmup ? 'Aquecimento concluído ✓' : `Bloco ${currentStep.blockNumber} concluído ✓`}
        </p>
        <h2 className="text-4xl font-black" style={{ color: toneColor(nextTone) }}>BLOCO {nextStep.blockNumber}</h2>
        <PhaseChip tone={nextTone}>{transitionChip(stepIntensity(currentStep, levels), nextLevel)}</PhaseChip>
        <TimerRing seconds={secondsLeft} fraction={fraction} tone={nextTone} size={116} testId="tabata-transition-ring" />
        <ol className="w-full max-w-xs space-y-1.5 text-left">
          {list.map((ex, i) => (
            <li key={i} className="flex items-center gap-2 rounded-xl px-3 py-1.5" style={{ background: 'hsl(var(--tabata-panel))', boxShadow: 'inset 0 0 0 1px hsl(var(--tabata-border))' }}>
              <span className="w-5 text-sm font-black" style={{ color: toneColor(nextTone) }}>{String.fromCharCode(65 + i)}</span>
              <span className="text-[13px] font-bold truncate">{nameOf({ exercise: ex } as Step)}</span>
            </li>
          ))}
        </ol>
        <p className="flex items-center gap-1.5 text-[11px] text-tabata-soft">
          {nb.exercises.length} rodadas · {nb.exercises[0]?.workSeconds ?? nb.workSeconds}s / {nb.exercises[0]?.restSeconds ?? nb.restSeconds}s · <Droplets className="h-3 w-3" /> bebe água
        </p>
      </div>
    );
  })();

  const resumeUi = resumeOffer != null || resumeCount != null;
  const pauseOverlay = paused && running && !resumeUi && (
    <div className="absolute inset-0 z-30 flex flex-col items-center justify-center gap-3 px-6 text-center backdrop-blur-md" style={{ background: 'hsl(var(--tabata-bg) / 0.78)' }} data-testid="tabata-paused">
      <p className="text-xs font-black tracking-[0.2em]" style={{ color: toneColor(tone) }}>{roundLabel(headerStep)}</p>
      <h2 className="text-4xl font-black tracking-wide">PAUSADO</h2>
      <p className="text-sm text-tabata-soft">
        {phase === 'work'
          ? <>Faltam <span className="font-bold text-foreground">{secondsLeft}s</span> de {nameOf(currentStep)}</>
          : phase === 'prep'
            ? <>Faltam <span className="font-bold text-foreground">{secondsLeft}s</span> para começar</>
            : <>Faltam <span className="font-bold text-foreground">{secondsLeft}s</span> de descanso</>}
      </p>
      <div className="mt-2 w-full max-w-xs space-y-2">
        <Button onClick={togglePause} onPointerDown={armAudioFromGesture} className="h-12 w-full rounded-2xl font-black uppercase bg-tabata-brand text-tabata-bg hover:bg-tabata-brand/90">
          <Play className="h-5 w-5 fill-current" /> Continuar
        </Button>
        <Button variant="outline" onClick={restartRound} onPointerDown={armAudioFromGesture} className="h-11 w-full rounded-2xl font-bold border-tabata-border bg-tabata-panel">
          <RotateCcw className="h-4 w-4" /> Reiniciar rodada
        </Button>
        <Button variant="outline" onClick={() => finish(true)} className="h-11 w-full rounded-2xl font-bold border-destructive/50 bg-tabata-panel text-destructive hover:text-destructive">
          <Square className="h-4 w-4 fill-current" /> Encerrar treino
        </Button>
        <BackgroundBeepsSwitch checked={bgBeeps} onChange={toggleBgBeeps} />
      </div>
    </div>
  );

  const idleContent = (
    <div className="flex-1 min-h-0 overflow-y-auto px-4 pt-2 pb-4 space-y-3" data-testid="tabata-pre-screen">
      <div className="text-center space-y-1 pt-2">
        <h1 className="text-2xl font-black leading-tight">{tabata.title}</h1>
        <p className="text-[12px] text-tabata-soft">
          {warmupBlock ? `Aquecimento ${warmupMinutes} min + ` : ''}{mainBlocks.length} bloco{mainBlocks.length === 1 ? '' : 's'}
          {exercisesPerBlock ? ` · ${exercisesPerBlock} exercícios cada` : ''}
        </p>
        <p className="text-[11px] text-tabata-soft">Total {clock(planTotal)}</p>
      </div>
      {[...(warmupBlock ? [warmupBlock] : []), ...mainBlocks].map((block, listIndex) => {
        const bi = warmupBlock ? listIndex - 1 : listIndex;
        const isWarm = bi < 0;
        const lv = isWarm ? 'leve' : levels[bi];
        const t = intensityTone(lv);
        const list = uniqueExercises(block);
        const work = list[0]?.workSeconds ?? block.workSeconds;
        const rest = list[0]?.restSeconds ?? block.restSeconds;
        return (
          <div key={listIndex} className="rounded-2xl p-3" style={{ background: 'hsl(var(--tabata-panel))', boxShadow: `inset 0 0 0 1px hsl(var(--tabata-border)), inset 3px 0 0 ${toneColor(t)}` }}>
            <div className="mb-1 flex items-center justify-between gap-2">
              <p className="text-[11px] font-black uppercase tracking-widest" style={{ color: toneColor(t) }}>
                {isWarm ? 'Bloco 0 — Aquecimento' : `Bloco ${bi + 1}`}
              </p>
              <PhaseChip tone={t}>{intensityChipText(lv)}</PhaseChip>
            </div>
            <p className="mb-2 text-[11px] text-tabata-soft">
              {isWarm ? `${block.exercises.length} exercícios` : `${block.exercises.length} rodadas`} · {work}s / {rest > 0 ? `${rest}s` : 'sem pausa'}
            </p>
            <div className="space-y-1.5">
              {list.map((ex, ei) => {
                const img = findMedia(ex.name)?.imageUrl;
                return (
                  <div key={ei} className="flex items-center gap-2">
                    <div className="h-9 w-9 shrink-0 overflow-hidden rounded-lg flex items-center justify-center" style={{ background: 'hsl(var(--tabata-bg))' }}>
                      {img ? <img src={img} alt="" className="h-full w-full object-cover" />
                        : <span className="text-[11px] font-black" style={{ color: toneColor(t) }}>{isWarm ? ei + 1 : String.fromCharCode(65 + ei)}</span>}
                    </div>
                    <p className="flex-1 text-[12px] font-semibold leading-tight">{cleanName(ex.name)}</p>
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
      <BackgroundBeepsSwitch checked={bgBeeps} onChange={toggleBgBeeps} />
    </div>
  );

  const statCard = (label: string, value: string) => (
    <div className="rounded-2xl p-3 text-center" style={{ background: 'hsl(var(--tabata-panel))', boxShadow: 'inset 0 0 0 1px hsl(var(--tabata-border))' }}>
      <p className="text-[10px] uppercase tracking-widest text-tabata-soft">{label}</p>
      <p className="mt-1 text-xl font-black tabular-nums">{value}</p>
    </div>
  );

  const doneContent = (
    <div className="flex-1 min-h-0 overflow-y-auto px-4 pt-4 pb-4 space-y-4" data-testid="tabata-done">
      <div className="text-center space-y-1">
        <h1 className="text-2xl font-black">{endedEarly ? 'TABATA encerrado' : '🔥 TABATA concluído'}</h1>
        <p className="text-[12px] text-tabata-soft">{tabata.title}</p>
      </div>
      <div className="grid grid-cols-2 gap-2">
        {statCard('Tempo', clock(sessionDurationSec))}
        {statCard('Rodadas', `${counts.rounds}/${counts.totalRounds}`)}
        {statCard('Blocos', `${counts.blocks}/${counts.totalBlocks}`)}
        {statCard('kcal estimadas', `~${kcal}`)}
      </div>
      <div className="rounded-2xl p-3 space-y-2" style={{ background: 'hsl(var(--tabata-panel))', boxShadow: 'inset 0 0 0 1px hsl(var(--tabata-border))' }}>
        <p className="text-sm font-black text-center">Quão pesado foi?</p>
        <RpePicker value={rpe} onChange={setRpe} disabled={saved || saving} />
      </div>
      {isPreview && <p className="text-center text-[11px] text-tabata-soft">Pré-visualização: nada é salvo.</p>}
      <div className="flex justify-center gap-2">
        <Button variant="outline" size="sm" onClick={() => setShowShare(true)} className="rounded-xl border-tabata-border bg-tabata-panel">
          <Share2 className="h-4 w-4" /> Compartilhar
        </Button>
        <Button variant="outline" size="sm" onClick={restartAll} className="rounded-xl border-tabata-border bg-tabata-panel">
          <RotateCcw className="h-4 w-4" /> Repetir
        </Button>
      </div>
    </div>
  );

  const offerSnap = resumeOffer?.snapshot;
  const offerSecs = offerSnap ? restoredSecondsLeft(offerSnap) : 0;
  // Sessão que seguiu rodando com o app minimizado/fechado: mostra onde ela está agora pelo relógio.
  const offerLive = offerSnap?.running
    ? projectTabataSnapshot(offerSnap, tabataPlayerSteps(offerSnap.markdown === navTabata?.rawMarkdown ? navTabata : parseTabata(offerSnap.markdown)))
    : null;
  const resumeCard = resumeOffer && offerSnap && (
    <div
      className="absolute inset-0 z-40 flex items-center justify-center px-5 backdrop-blur-md animate-fade-in"
      style={{ background: 'hsl(var(--tabata-bg) / 0.9)', paddingTop: 'env(safe-area-inset-top)', paddingBottom: 'env(safe-area-inset-bottom)' }}
    >
      <div
        className="w-full max-w-sm overflow-hidden rounded-3xl"
        style={{ background: 'hsl(var(--tabata-panel))', boxShadow: '0 0 0 2px hsl(var(--tabata-brand) / 0.6)' }}
        data-testid="tabata-resume-card"
      >
        <div className="space-y-2 p-5 text-center">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-tabata-brand px-2.5 py-1 text-[10px] font-black uppercase tracking-wider text-tabata-bg">
            <span className="h-1.5 w-1.5 rounded-full bg-tabata-bg animate-pulse" /> Em andamento
          </span>
          <h2 className="text-xl font-black">TABATA em andamento</h2>
          <p className="text-sm font-bold" data-testid="tabata-resume-where">
            {offerSnap.title}, {snapshotLabel(offerLive?.snapshot ?? offerSnap)}
          </p>
          {offerLive ? (
            <p className="text-[12px] text-tabata-soft">
              {offerLive.finishedAt != null ? 'O tempo do TABATA já terminou · toque em Continuar para registrar' : 'Rodando pelo relógio'}
            </p>
          ) : (
          <p className="text-[12px] text-tabata-soft">
            Parou {stoppedAgoText(Date.now() - offerSnap.pausedAt)} · faltavam {offerSecs}s
            {offerSnap.phase === 'work' && offerSnap.exerciseName ? ` de ${offerSnap.exerciseName.toUpperCase()}` : offerSnap.phase === 'prep' ? ' para começar' : ' de descanso'}
          </p>
          )}
          {resumeOffer.stale && !offerLive && (
            <p className="rounded-xl px-3 py-2 text-[12px] font-bold" style={{ color: toneColor('forte'), background: toneColor('forte', 0.12) }} data-testid="tabata-resume-stale">
              {STALE_WARMUP_TEXT}
            </p>
          )}
        </div>
        <div className="space-y-2 px-5 pb-5">
          <Button onPointerDown={armAudioFromGesture} onClick={continueFromOffer} className="h-12 w-full rounded-2xl font-black uppercase bg-tabata-brand text-tabata-bg hover:bg-tabata-brand/90">
            <Play className="h-5 w-5 fill-current" /> Continuar
          </Button>
          <Button variant="outline" onPointerDown={armAudioFromGesture} onClick={restartFromOffer} className="h-11 w-full rounded-2xl font-bold border-tabata-border bg-tabata-panel">
            <RotateCcw className="h-4 w-4" /> Recomeçar
          </Button>
          <Button variant="ghost" onClick={discardFromOffer} className="h-10 w-full rounded-2xl text-[13px] font-semibold text-tabata-soft hover:bg-transparent hover:text-destructive">
            <X className="h-4 w-4" /> Descartar
          </Button>
        </div>
      </div>
    </div>
  );

  const resumeCountdownOverlay = resumeCount != null && running && (
    <div
      className="absolute inset-0 z-40 flex flex-col items-center justify-center gap-3 px-6 text-center backdrop-blur-md"
      style={{ background: 'hsl(var(--tabata-bg) / 0.82)' }}
      data-testid="tabata-resume-countdown"
    >
      <p className="text-xs font-black tracking-[0.2em]" style={{ color: toneColor(tone) }}>{roundLabel(headerStep)}</p>
      {resumeCount === 0 ? (
        <h2 className="text-4xl font-black tracking-wide" style={{ color: toneColor(tone) }}>TÁ PREPARADO?</h2>
      ) : (
        <h2 key={resumeCount} className="text-8xl font-black tabular-nums animate-fade-in" style={{ color: toneColor(tone) }}>{resumeCount}</h2>
      )}
      <p className="text-sm text-tabata-soft">
        {phase === 'work' ? <>Voltando · faltam <span className="font-bold text-foreground">{secondsLeft}s</span> de {nameOf(currentStep)}</> : 'Voltando ao treino'}
      </p>
    </div>
  );

  // Rodapé sempre com a mesma altura: botões nunca mudam de lugar entre as fases.
  const footer = (
    <footer className="shrink-0 h-24 px-6 flex items-center justify-center gap-6" style={{ background: 'hsl(var(--tabata-bg))' }}>
      {phase === 'idle' && (
        <Button
          size="lg" onPointerDown={armAudioFromGesture} onTouchStart={armAudioFromGesture} onClick={start}
          className="h-14 w-full max-w-sm rounded-2xl text-lg font-black uppercase tracking-wider bg-tabata-brand text-tabata-bg hover:bg-tabata-brand/90"
        >
          <Play className="!h-6 !w-6 fill-current" /> Iniciar
        </Button>
      )}
      {phase === 'done' && (
        isPreview || saved ? (
          <Button size="lg" onClick={() => navigate(-1)} className="h-14 w-full max-w-sm rounded-2xl font-black uppercase bg-tabata-brand text-tabata-bg hover:bg-tabata-brand/90">
            {saved ? <><Check className="h-5 w-5" /> Enviado · Voltar</> : 'Voltar'}
          </Button>
        ) : (
          <Button
            size="lg" onClick={handleSave} disabled={!rpe || saving}
            className="h-14 w-full max-w-sm rounded-2xl font-black uppercase bg-tabata-brand text-tabata-bg hover:bg-tabata-brand/90"
          >
            {saving ? <Loader2 className="h-5 w-5 animate-spin" /> : null}
            {rpe ? 'Salvar e enviar ao Fabiew' : 'Escolha o RPE para salvar'}
          </Button>
        )
      )}
      {running && (
        <>
          <Button
            variant="ghost" size="icon" aria-label="Reiniciar rodada"
            onPointerDown={armAudioFromGesture} onTouchStart={armAudioFromGesture} onClick={restartRound}
            className="h-14 w-14 rounded-full border border-tabata-border bg-tabata-panel text-foreground hover:bg-tabata-panel hover:text-foreground active:scale-95"
          >
            <RotateCcw className="!h-5 !w-5" />
          </Button>
          <Button
            size="icon" aria-label={paused ? 'Retomar' : 'Pausar'}
            onPointerDown={armAudioFromGesture} onTouchStart={armAudioFromGesture} onClick={togglePause}
            className="h-[72px] w-[72px] rounded-full bg-tabata-brand text-tabata-bg hover:bg-tabata-brand/90"
          >
            {paused ? <Play className="!h-8 !w-8 fill-current ml-1" /> : <Pause className="!h-8 !w-8 fill-current" />}
          </Button>
          <Button
            variant="ghost" size="icon" aria-label="Avançar"
            onPointerDown={armAudioFromGesture} onTouchStart={armAudioFromGesture} onClick={skip}
            className="h-14 w-14 rounded-full border border-tabata-border bg-tabata-panel text-foreground hover:bg-tabata-panel hover:text-foreground active:scale-95"
          >
            <SkipForward className="!h-6 !w-6 fill-current" />
          </Button>
        </>
      )}
    </footer>
  );

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col overflow-hidden text-foreground"
      style={{
        background: 'hsl(var(--tabata-bg))',
        height: '100dvh',
        paddingTop: 'env(safe-area-inset-top)',
        paddingBottom: 'env(safe-area-inset-bottom)',
      }}
    >
      <div className="mx-auto flex h-full w-full max-w-md flex-col min-h-0">
        {header}
        {running ? (
          <div className="relative flex flex-1 min-h-0 flex-col">
            {videoArea}
            <section
              className="relative -mt-3 flex flex-1 min-h-0 flex-col items-center justify-evenly gap-1.5 rounded-t-3xl px-4 pt-3 pb-1 overflow-hidden"
              style={{ background: 'hsl(var(--tabata-panel))', boxShadow: 'inset 0 1px 0 hsl(var(--tabata-border))' }}
            >
              <img src={logoMarombiew} alt="Marombiew" className="absolute right-3 top-2 h-4 w-auto opacity-60" />
              {phase === 'rest' ? restPanel : workPanel}
            </section>
            {transitionOverlay}
            {pauseOverlay}
            {resumeCountdownOverlay}
          </div>
        ) : phase === 'idle' ? idleContent : doneContent}
        {footer}
      </div>
      {resumeCard}

      {showShare && (
        <TabataSummaryShare
          title={tabata.title || 'Treino TABATA'}
          durationSeconds={sessionDurationSec}
          blocksCount={tabata.blocks.length}
          exercises={steps.filter(s => !s.isWarmup).map((s) => {
            const media = findMedia(s.exercise.name);
            return { name: s.exercise.name, imageUrl: media?.imageUrl || null };
          })}
          onClose={() => setShowShare(false)}
        />
      )}
    </div>
  );
};

export default TabataExecucao;
