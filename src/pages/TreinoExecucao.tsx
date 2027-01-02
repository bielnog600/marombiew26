import { workoutSessionMetrics } from '@/lib/workoutSessionCounts';
import { autoConfirmFilledSets, autoConfirmToast } from '@/lib/filledSetAutoConfirm';
import { nudgeBeforeSet, pendingBefore, shakeSetRow, buzz, missingSetToast, partialSets, partialSetToast, flagMissingFields, missingByExercise, type MissingExercise, type SkipReason } from '@/lib/pendingSetNudge';
import { MissingSetsDialog } from '@/components/training/MissingSetsDialog';
import { applyWorkoutVisibleHeight } from '@/lib/workoutViewport';
import { FinalSetRir } from '@/components/training/FinalSetRir';
import { lazyWithRetry } from '@/lib/appUpdate/lazyWithRetry';
import { useHoldAppUpdate } from '@/hooks/useHoldAppUpdate';
import { finalWorkingSetIndex } from '@/lib/finalWorkingSetRir';
import { MethodSetRows } from '@/components/training/MethodSetRows';
import { WorkoutSetCard, RestOffscreenIndicator } from '@/components/training/WorkoutSetCard';
import { useInlineWorkoutRest } from '@/hooks/useInlineWorkoutRest';
import { WorkoutGroupTabs } from '@/components/training/WorkoutGroupTabs';
import { GroupFinishedOverlay, GroupTransitionOverlay } from '@/components/training/GroupTransitionOverlay';
import { useWorkoutGroupFlow, type GroupPause } from '@/hooks/useWorkoutGroupFlow';
import { hasSeenGroupIntro, markGroupIntroSeen, type GroupIntroMethod } from '@/lib/groupIntroSeen';
import { exerciseBlocks, splitGroupsOf, seriesMethod, methodOnSet, methodLogFields, subRecordVolume, type MethodSetEntry } from '@/lib/workoutExecutionMethods';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import Hls from 'hls.js';
import { ExerciseLoopMedia } from '@/components/training/ExerciseLoopMedia';
import { ArrowLeft, Play, Pause, Check, ChevronLeft, ChevronRight, X, Clock } from 'lucide-react';
import { toast } from 'sonner';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import ForgottenWorkoutDialog from '@/components/training/ForgottenWorkoutDialog';
import { decideWorkoutStart, isSessionForgotten, isSameWorkoutDay, shouldShowWorkoutLoading, workoutDayLabel } from '@/lib/activeWorkoutSession';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Input } from '@/components/ui/input';
import { supabase } from '@/integrations/supabase/client';
import { useDailyTracking } from '@/hooks/useDailyTracking';
import { useAuth } from '@/contexts/AuthContext';
import { mergeResumedState } from '@/lib/workoutResumeMerge';
import { useActiveWorkoutSession } from '@/hooks/useActiveWorkoutSession';
import { type ParsedExercise, type ParsedTrainingDay, parseTrainingSections } from '@/lib/trainingResultParser';
import { PROVISIONAL_TIPO } from '@/lib/provisionalWorkout';
import { buildSetPlan, type PlannedSet } from '@/lib/setPlanBuilder';
import { hasTypedSets, logSetTypeFor, SET_TYPE_LABEL, SET_TYPE_TAG, SET_TYPE_TEXT_CLASS } from '@/lib/setTypes';
import { findBestExerciseMatch } from '@/lib/exerciseMatcher';
import { PHASE_SHORT_LABELS, getPhaseByMonthDay, type TrainingPhase } from '@/lib/trainingPhase';
import { resolveCurrentTrainingPhase } from '@/lib/currentPhase';
import { getSafeWorkoutDays, trackPlanAccess } from '@/lib/planMigrationUtils';
import { WorkoutSummaryShare } from '@/components/training/WorkoutSummaryShare';
import { PhaseInfoSheet } from '@/components/training/PhaseInfoSheet';
import { MachineAdjustSheet } from '@/components/training/MachineAdjustSheet';
import { ExerciseLoadHistorySheet } from '@/components/training/ExerciseLoadHistorySheet';
import { SessionRpeDialog } from '@/components/training/SessionRpeDialog';
import ExerciseVideoCapture from '@/components/training/ExerciseVideoCapture';
import { Settings2, Info, BarChart3, Camera, Maximize2, Video } from 'lucide-react';
import { PainChip, PainReportSheet, PainStrip, useExercisePain } from '@/components/training/ExercisePain';
import { usePremiumCameraProfile } from '@/hooks/usePremiumCamera';
const LiveCorrectionScreen = lazyWithRetry(() => import('@/components/liveCorrection/LiveCorrectionScreen'));
const RepCounterScreen = lazyWithRetry(() => import('@/components/repCounter/RepCounterScreen'));
import { cameraModeFor } from '@/lib/repCounter/ruleCounter';
import type { CameraMetrics } from '@/lib/repCounter/counter';
import type { RepCounterCorrection, RepCounterResult } from '@/components/repCounter/RepCounterScreen';
import { primeRepVoice } from '@/lib/repCounter/voice';
const SetVideoRecorderScreen = lazyWithRetry(() => import('@/components/setVideo/SetVideoRecorderScreen'));
import { SetVideoStrip, uploadStatusLabel } from '@/components/setVideo/CoachFeedback';
import { useSetVideoQueueState, useSetVideoStudent } from '@/hooks/useSetVideoStudent';
import { parseKg, parseRepsInt, recordDefaultOn, type RepMarks } from '@/lib/setVideo/core';
import { setRecorderSupported, type RecordedVideo } from '@/lib/setVideo/recorder';
import { getSetVideoQueue, queueSetVideo } from '@/lib/setVideo/queue';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { methodExplanation } from '@/lib/workoutExecutionMethods';
import { canSeeVoiceDiagnostic } from '@/lib/liveCorrection/voice/status';
import { parseTargetReps } from '@/lib/liveCorrection/voice/motivation';
import { fetchWithCache, getCached, setCache } from '@/lib/offlineCache';
import { useRestTimer } from '@/hooks/useRestTimer';
import { useSessionProgression } from '@/hooks/useSessionProgression';
import { getRecommendationFor, type ProgressionSnapshot } from '@/lib/sessionProgression';
import { StudentLoadSummaryCard } from '@/components/training/StudentLoadSummaryCard';
import { lastWorkSetLine, setLoadDefaults, setTypeContexts, studentSuggestionLine, studentWeightPlaceholder, type PreviousExerciseSet } from '@/lib/studentExerciseLoadPresentation';
import { applyLoadPrefill } from '@/lib/setLoadPrefill';
import MethodBadge from '@/components/training/MethodBadge';
import { variationPrefKey, backendVariationPref } from '@/lib/exerciseVariationPref';
import { WorkoutViewportDebug } from '@/components/training/WorkoutViewportDebug';
import { parsePauseSeconds } from '@/components/training/TrainerLogSheetUtils';
import { restAfterSet } from '@/lib/setTypeRest';
import { mergeLivePlanUpdate, shouldApplyLivePlan, type LiveSetsByIndex } from '@/lib/livePlanUpdate';
import { useStudentPlanRealtime } from '@/hooks/useStudentPlanRealtime';
import { currentCyclePlans } from '@/lib/currentCyclePlans';
import { writeWithFallback } from '@/lib/offlineQueue';
import { getCachedPreviousExerciseSets } from '@/lib/offlineWorkoutHistory';
import { executedRepsForLog, executedRepsInteger, repsInputValue, requiresExecutedReps, sanitizeResumedSetReps } from '@/lib/setRepsInput';


import {
  resolveStaleWorkoutSessionsThrottled,
  cancelWorkoutSession,
  finishWorkoutSessionWithRecorded,
} from '@/lib/workoutSessionResolution';

const normalizeExName = (name: string) => name.trim().replace(/\s+/g, ' ').toUpperCase();

const VARIATION_PREF_KEY = 'mw_exercise_variation_pref';
const VARIATION_PREF_FIELD = '__preferred_variation';

const normalizeExerciseKey = (exerciseName: string) => exerciseName.toUpperCase().trim();
const VARIATION_NAME_FIELD = '__preferred_variation_name';

const loadVariationPref = (userId: string | undefined, prefKey: string): boolean => {
  if (!userId || !prefKey) return false;
  try {
    const raw = localStorage.getItem(`${VARIATION_PREF_KEY}:${userId}`);
    if (!raw) return false;
    const map = JSON.parse(raw) as Record<string, boolean>;
    return map[prefKey] === true;
  } catch {
    return false;
  }
};

const saveVariationPref = (userId: string | undefined, prefKey: string, value: boolean) => {
  if (!userId || !prefKey) return;
  try {
    const key = `${VARIATION_PREF_KEY}:${userId}`;
    const raw = localStorage.getItem(key);
    const map = raw ? (JSON.parse(raw) as Record<string, boolean>) : {};
    map[prefKey] = value;
    localStorage.setItem(key, JSON.stringify(map));
  } catch {
    /* ignore */
  }
};

interface ExerciseSet extends MethodSetEntry {
  reps: string;
  weight: string;
  completed: boolean;
  /**
   * RIR (reps na reserva) informado pelo aluno para ESTA série.
   * Totalmente opcional: nunca bloqueia o registro da série. Vazio => null.
   */
  rir?: string;
  /** Medições do "Contar com câmera" desta série; ausente = registro manual. */
  cameraMetrics?: CameraMetrics;
}

/** Câmera + reconhecimento no aparelho; sem suporte o botão "Câmera" não aparece. */
const repCameraSupported = (): boolean =>
  typeof navigator !== 'undefined' && typeof navigator.mediaDevices?.getUserMedia === 'function' && typeof WebAssembly === 'object';


interface ExerciseDBData {
  id?: string;
  nome: string;
  imagem_url: string | null;
  imagem_loop_url?: string | null;
  video_embed: string | null;
  grupo_muscular: string;
  ajustes?: string[] | null;
}

interface ExerciseMediaMap {
  [key: string]: {
    id?: string;
    imageUrl?: string;
    loopUrl?: string;
    videoEmbed?: string;
    muscleGroup?: string;
    ajustes?: string[] | null;
  };
}

const extractStreamVideoId = (embed: string | null | undefined): string | null => {
  if (!embed) return null;
  // Aceita tanto o domínio antigo (customer-*.cloudflarestream.com/<uid>/...)
  // quanto o iframe novo do Direct Creator Upload (iframe.videodelivery.net/<uid>).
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

/** Card flutuante compacto de descanso: tempo restante, +15s e Pular. Vibra ao zerar. */
const RestTimerOverlay = ({ timeLeft, totalSeconds, onClose, onAddTime }: { timeLeft: number; totalSeconds: number; onClose: () => void; onAddTime: (secs: number) => void }) => {
  useEffect(() => {
    if (timeLeft === 0 && navigator.vibrate) navigator.vibrate([200, 100, 200]);
  }, [timeLeft]);

  const safeTime = Math.max(timeLeft, 0);
  const mins = Math.floor(Math.abs(timeLeft) / 60);
  const secs = Math.abs(timeLeft) % 60;
  const progress = totalSeconds > 0 ? Math.min(1, Math.max(0, safeTime / totalSeconds)) : 0;

  return (
    <div className="fixed left-1/2 -translate-x-1/2 z-[100] w-[calc(100%-2rem)] max-w-sm animate-fade-in" style={{ bottom: 'calc(env(safe-area-inset-bottom, 0px) + 84px)' }} data-testid="rest-timer-card">
      <div className="rounded-xl border border-primary/40 bg-card/95 backdrop-blur shadow-xl p-3 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[10px] uppercase tracking-widest text-muted-foreground font-semibold">Descanso</span>
          <span className={`text-2xl font-mono font-bold tabular-nums ${timeLeft < 0 ? 'text-destructive' : 'text-primary'}`}>
            {timeLeft < 0 ? '+' : ''}{mins.toString().padStart(2, '0')}:{secs.toString().padStart(2, '0')}
          </span>
        </div>
        <div className="h-1 rounded-full bg-secondary overflow-hidden">
          <div className="h-full bg-primary transition-[width] duration-200 ease-linear" style={{ width: `${progress * 100}%` }} />
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" className="flex-1 h-9" onClick={() => onAddTime(15)}>+15s</Button>
          <Button variant="ghost" size="sm" className="flex-1 h-9" onClick={onClose}>Pular</Button>
        </div>
      </div>
    </div>
  );
};

const TreinoExecucaoInner = () => {
  // Versão nova do app nunca recarrega no meio do treino.
  useHoldAppUpdate(true);
  const location = useLocation();
  const navigate = useNavigate();
  const { user, isAdmin } = useAuth();
  const { completeWorkout } = useDailyTracking();
  const { session: activeSession, refresh: refreshActiveSession, clear: clearActiveSession, setLocal: setLocalActiveSession } = useActiveWorkoutSession();
  const stateData = location.state as {
    exercises?: ParsedExercise[];
    dayName?: string;
    exerciseMedia?: ExerciseMediaMap;
    phase?: TrainingPhase;
    planId?: string | null;
  } | null;

  const [loadedExercises, setLoadedExercises] = useState<ParsedExercise[]>(stateData?.exercises || []);
  const [loadedDayName, setLoadedDayName] = useState(stateData?.dayName || 'Treino');
  const [loadedMedia, setLoadedMedia] = useState<ExerciseMediaMap>(stateData?.exerciseMedia || {});
  const [phase, setPhase] = useState<TrainingPhase | null>(stateData?.phase || null);
  const [sessionPlanId, setSessionPlanId] = useState<string | null>(stateData?.planId || null);
  // Item 4: Flag explícita para aguardar o contexto do treino antes de criar uma nova sessão
  const workoutContextReady = stateData?.exercises ? true : false;
  const [contextReady, setContextReady] = useState(workoutContextReady);
  // Plano/sessão/dia ainda carregando (retomada ou link direto): bloqueia o
  // estado vazio até tudo terminar de carregar.
  const [planLoading, setPlanLoading] = useState(!stateData?.exercises);

  // "Fazer separado": o aluno desfaz um bi-set/superset só nesta sessão (A completo com
  // descanso, depois B). O plano não muda; só a execução trata os dois como exercícios normais.
  const [splitGroups, setSplitGroups] = useState<string[]>([]);
  const exercises = useMemo(() => splitGroupsOf(loadedExercises, splitGroups), [loadedExercises, splitGroups]);
  const dayName = loadedDayName;
  const exerciseMedia = loadedMedia;

  const [currentIndex, setCurrentIndex] = useState(0);
  const [sets, setSets] = useState<Record<number, ExerciseSet[]>>({});
  // Cache of last performed values per exercise name (from previous sessions)
  const [lastLogsByExercise, setLastLogsByExercise] = useState<Record<string, PreviousExerciseSet[]>>({});
  const [descriptionOpen, setDescriptionOpen] = useState(false);
  useEffect(() => {
    // Classe no <html> e no <body>: o CSS ajusta html/body/#root só nesta tela.
    document.documentElement.classList.add('student-workout-open');
    document.body.classList.add('student-workout-open');
    const stopVisibleHeight = applyWorkoutVisibleHeight();
    return () => {
      stopVisibleHeight();
      document.documentElement.classList.remove('student-workout-open');
      document.body.classList.remove('student-workout-open');
    };
  }, []);
  const debugViewport = useMemo(() => new URLSearchParams(window.location.search).get('debug') === '1', []);
  const [loadedLogsForIndex, setLoadedLogsForIndex] = useState<Set<number>>(new Set());
  const [exerciseDB, setExerciseDB] = useState<ExerciseDBData[]>([]);
  const { restTimer, startTimer: startRestTimer, stopTimer: stopRestTimer, adjustTimer: adjustRestTimer } = useRestTimer();
  const [showPlayFallback, setShowPlayFallback] = useState(false);
  const [zoomOpen, setZoomOpen] = useState(false);
  const [showingVariation, setShowingVariation] = useState(false);
  // Nome do exercício ao qual a preferência de variação carregada pertence.
  // Evita mostrar a variação do exercício anterior ao trocar de aba no superset.
  const [showingVariationFor, setShowingVariationFor] = useState<string | null>(null);
  const [variationPrefs, setVariationPrefs] = useState<Record<string, boolean>>({});
  // Sessão persistida: started_at vem do banco (ou agora se ainda não existe)
  const [sessionId, setSessionId] = useState<string | null>(null);
  const inlineRest = useInlineWorkoutRest(user && sessionId ? `mw_inline_rest:${user.id}:${sessionId}` : undefined);
  const pendingRestRestore = useRef<import('@/hooks/useInlineWorkoutRest').InlineRestState | null>(null);
  useEffect(() => {
    if (!sessionId || !pendingRestRestore.current) return;
    // The session-scoped cache initializes first; do not replace newer local edits.
    const key = user ? `mw_inline_rest:${user.id}:${sessionId}` : null;
    if (!key || !localStorage.getItem(key)) inlineRest.restore(pendingRestRestore.current);
    pendingRestRestore.current = null;
  }, [sessionId, inlineRest.restore, user]);
  const [sessionStartAt, setSessionStartAt] = useState<number>(() => Date.now());
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [isFinishing, setIsFinishing] = useState(false);
  const [showSessionRpe, setShowSessionRpe] = useState(false);
  const [shortWorkoutOpen, setShortWorkoutOpen] = useState(false);
  const finishQualifies = useRef(false);
  const finishActivityAt = useRef<string | null>(null);
  const [summary, setSummary] = useState<{ duration: number; completed: number } | null>(null);
  const [showPhaseInfo, setShowPhaseInfo] = useState(false);
  const [showAdjust, setShowAdjust] = useState(false);
  const [showVideoCapture, setShowVideoCapture] = useState(false);
  const [showPain, setShowPain] = useState(false);
  const [missingItems, setMissingItems] = useState<MissingExercise[] | null>(null);
  const [skipReasons, setSkipReasons] = useState<Record<number, SkipReason>>({});
  const [liveCorrectionName, setLiveCorrectionName] = useState<string | null>(null);
  /** Série que estava ativa quando a câmera abriu (destino do "Salvar na série"). */
  const [liveCorrectionTarget, setLiveCorrectionTarget] = useState<{ exIdx: number; setIdx: number } | null>(null);
  const { enabled: premiumCamera, depthLevel: cameraDepthLevel } = usePremiumCameraProfile(user?.id);
  /** Série aberta no "Contar com câmera" (mesmo exercício da tela). */
  const [repCamera, setRepCamera] = useState<{ exIdx: number } | null>(null);
  /** Vídeo da série para o coach: pedidos, feedbacks, envio e a tela só de gravação. */
  const setVideo = useSetVideoStudent(user?.id);
  const videoQueueState = useSetVideoQueueState();
  const [recordOnly, setRecordOnly] = useState<{ exIdx: number; setIdx: number } | null>(null);
  const videoBySet = useRef<Record<string, { id: string; sig: string }>>({});
  const [showLoadHistory, setShowLoadHistory] = useState(false);
  // Snapshot consultivo de progressão restaurado do session_state (retomada).
  const [restoredSnapshot, setRestoredSnapshot] = useState<ProgressionSnapshot | null>(null);
  // Item 7: Flag para impedir que a fase seja sobrescrita na retomada
  const resumedSessionRef = useRef(false);
  const currentPhase = phase ?? getPhaseByMonthDay();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hlsRef = useRef<Hls | null>(null);
  const zoomVideoRef = useRef<HTMLVideoElement | null>(null);
  const zoomHlsRef = useRef<Hls | null>(null);
  /** Refs dos campos de carga por série — para focar a próxima ao confirmar. */
  const setWeightRefs = useRef<Record<number, HTMLInputElement | null>>({});
  const lastNudgeAt = useRef(0);
  const partialBlockRef = useRef<{ exIdx: number; at: number } | null>(null);

  // Mantém a tela ligada durante o treino (Screen Wake Lock; fallback silencioso).
  useEffect(() => {
    let lock: { release: () => Promise<void> } | null = null;
    let released = false;
    const request = async () => {
      try {
        const wl = (navigator as any).wakeLock;
        if (!wl?.request) return;
        lock = await wl.request('screen');
        released = false;
        lock?.release && (lock as any).addEventListener?.('release', () => { released = true; });
      } catch { /* não suportado/permissão negada — ignora */ }
    };
    request();
    const onVisible = () => { if (document.visibilityState === 'visible' && released) request(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      lock?.release().catch(() => {});
    };
  }, []);

  // Combined Session timer tick & visibility sync
  useEffect(() => {
    const sync = () => setElapsedSeconds(Math.floor((Date.now() - sessionStartAt) / 1000));
    
    sync();
    const id = setInterval(sync, 1000);

    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        sync();
      }
    };

    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);
    
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
    };
  }, [sessionStartAt]);

  // Diálogos de sessão: outro dia em andamento ou sessão esquecida (> 6 h).
  const [sessionConflict, setSessionConflict] = useState<{ id: string; message: string; dayName: string | null } | null>(null);
  const [forgottenSession, setForgottenSession] = useState<{ id: string; day_name: string | null; started_at: string } | null>(null);
  const [sessionDialogBusy, setSessionDialogBusy] = useState(false);

  // Cria ou retoma a sessão em andamento (de QUALQUER dia do plano). A sessão
  // in_progress no banco é a fonte de verdade: nunca é encerrada sozinha aqui.
  const sessionInitRef = useRef(false);
  const sessionInitRunningRef = useRef(false);
  useEffect(() => {
    if (!user || sessionInitRef.current || sessionInitRunningRef.current) return;
    sessionInitRunningRef.current = true;
    (async () => {
      try {
      const applyState = (state: any, existingSession?: any) => {
        if (Array.isArray(state?.splitGroups)) setSplitGroups(state.splitGroups.filter((g: unknown) => typeof g === 'string'));
        if (state?.currentIndex != null) {
          // O índice é limitado ao tamanho do treino quando os exercícios carregarem.
          setCurrentIndex(Math.max(0, state.currentIndex));
        }
        if (state?.sets) {
          const resumedSets = Object.fromEntries(Object.entries(state.sets).map(([idx, rows]) => [
            idx,
            Array.isArray(rows) ? rows.map(row => sanitizeResumedSetReps(row as ExerciseSet)) : rows,
          ])) as Record<number, ExerciseSet[]>;
          setSets(resumedSets);
          const idxs = new Set<number>(Object.keys(resumedSets).map((k) => Number(k)));
          setLoadedLogsForIndex(idxs);
        }
        if (state?.inlineRest) pendingRestRestore.current = state.inlineRest;
        // Retomada: reaproveita o snapshot já calculado (nunca recalcula).
        if (state?.progressionRecommendations) {
          setRestoredSnapshot(state.progressionRecommendations as ProgressionSnapshot);
        }
        // Regra 22: Fase e PlanId congelados na retomada
        if (existingSession?.phase) setPhase(existingSession.phase as TrainingPhase);
        if (existingSession?.plan_id) setSessionPlanId(existingSession.plan_id);
        resumedSessionRef.current = true;
      };
      // Dia pedido explicitamente (veio da prévia/lista). Sem state = retomar.
      const requestedDay = stateData?.dayName ?? null;

      // 0. Fecha só sessões abandonadas há muito tempo (resolução de segundo plano).
      if (navigator.onLine) await resolveStaleWorkoutSessionsThrottled(user.id, true);

      // 1. Verifica se já existe sessão em andamento
      const { data: existingRow, error: existingError } = await supabase
        .from('workout_sessions')
        .select('id, started_at, created_at, last_active_at, day_name, phase, session_state, plan_id, counts_as_workout, completion_source')
        .eq('student_id', user.id)
        .eq('status', 'in_progress')
        .order('started_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      let existing = existingRow;
      if (existing && requestedDay && existing.day_name && !isSameWorkoutDay(existing.day_name, requestedDay)) {
        const closed = await cancelWorkoutSession(existing.id);
        if (!closed) { toast.error('Não foi possível encerrar o treino anterior.'); return; }
        clearActiveSession();
        existing = null;
      }

      const resume = (row: any, state: any) => {
        setSessionId(row.id);
        setSessionStartAt(new Date(row.started_at).getTime());
        if (row.day_name) setLoadedDayName((cur) => (stateData?.dayName ? cur : row.day_name));
        applyState(state, row);
        setLocalActiveSession({
          id: row.id,
          student_id: user.id,
          plan_id: row.plan_id,
          day_name: row.day_name,
          phase: row.phase,
          started_at: row.started_at,
          last_active_at: row.last_active_at ?? null,
          session_state: state,
        });
        sessionInitRef.current = true;
      };

      if (existing && existing.started_at) {
        if (isSessionForgotten(existing as any)) {
          setForgottenSession({ id: existing.id, day_name: existing.day_name, started_at: existing.started_at });
          sessionInitRef.current = true;
          return;
        }
        const decision = decideWorkoutStart(existing as any, requestedDay);
        if (decision.kind === 'conflict') {
          setSessionConflict({ id: existing.id, message: decision.message, dayName: existing.day_name });
          sessionInitRef.current = true;
          return;
        }
        // Rascunho local da mesma sessão + servidor: fica a versão mais preenchida de cada série
        // (o app pode ter fechado com uma das cópias atrasada).
        const state = activeSession?.id === existing.id
          ? mergeResumedState(activeSession.session_state, existing.session_state)
          : existing.session_state;
        resume(existing, state);
        return;
      }

      // Offline: retoma pelo rascunho local da sessão.
      if (existingError && activeSession?.id && activeSession.started_at) {
        const decision = decideWorkoutStart(activeSession as any, requestedDay);
        if (decision.kind !== 'conflict' && !isSessionForgotten(activeSession as any)) {
          resume(activeSession, activeSession.session_state);
          return;
        }
      }

      // 2. Cria nova sessão em andamento - APENAS se o contexto estiver pronto (Regra 4)
      if (!contextReady) return;
      sessionInitRef.current = true;

      const startedAtIso = new Date().toISOString();
      const newSession = {
        id: crypto.randomUUID(),
        student_id: user.id,
        day_name: dayName,
        plan_id: sessionPlanId,
        phase: phase ?? null,
        status: 'in_progress',
        started_at: startedAtIso,
        last_active_at: startedAtIso,
        duration_minutes: 0,
        exercises_completed: 0,
        total_exercises: exercises.length,
      };
      const createResult = await writeWithFallback({ table: 'workout_sessions', op: 'insert', payload: newSession });

      if (!('failed' in createResult && createResult.failed)) {
        setSessionId(newSession.id);
        setSessionStartAt(new Date(newSession.started_at).getTime());
        setLocalActiveSession({
          id: newSession.id,
          student_id: user.id,
          plan_id: sessionPlanId,
          day_name: dayName,
          phase: phase ?? null,
          started_at: newSession.started_at,
          last_active_at: newSession.started_at,
          session_state: null,
        });

        await writeWithFallback({
          table: 'student_events',
          op: 'insert',
          payload: {
            id: crypto.randomUUID(),
            student_id: user.id,
            event_type: 'workout_started',
            metadata: { day_name: dayName ?? null, session_id: newSession.id },
          },
        });
      }
      } finally {
        sessionInitRunningRef.current = false;
      }
    })();
  }, [user, dayName, phase, exercises.length, setLocalActiveSession, activeSession, contextReady, sessionPlanId]);

  // Limita o exercício retomado ao tamanho do treino assim que ele carrega.
  useEffect(() => {
    if (exercises.length === 0) return;
    setCurrentIndex((i) => Math.min(Math.max(0, i), exercises.length - 1));
  }, [exercises.length]);

  const handleContinueOtherSession = () => {
    // Remonta a tela sem "state": retoma a sessão aberta (dia dela).
    setSessionConflict(null);
    navigate('/treino-execucao', { replace: true });
  };

  const handleEndOtherAndStart = async () => {
    if (!sessionConflict) return;
    setSessionDialogBusy(true);
    await cancelWorkoutSession(sessionConflict.id);
    clearActiveSession();
    setSessionDialogBusy(false);
    setSessionConflict(null);
    navigate('/treino-execucao', { replace: true, state: location.state });
  };

  const handleForgottenChoice = async (choice: 'finish' | 'cancel') => {
    if (!forgottenSession) return;
    setSessionDialogBusy(true);
    if (choice === 'finish') await finishWorkoutSessionWithRecorded(forgottenSession.id);
    else await cancelWorkoutSession(forgottenSession.id);
    clearActiveSession();
    setSessionDialogBusy(false);
    setForgottenSession(null);
    toast.success(choice === 'finish' ? 'Treino finalizado com o que foi registrado.' : 'Treino cancelado.');
    if (stateData?.exercises) navigate('/treino-execucao', { replace: true, state: location.state });
    else navigate('/minha-area', { replace: true });
  };

  const sessionDialogs = (
    <>
      <AlertDialog open={!!sessionConflict}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Treino em andamento</AlertDialogTitle>
            <AlertDialogDescription>{sessionConflict?.message}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={sessionDialogBusy} onClick={handleEndOtherAndStart}>
              Encerrar e começar o de {workoutDayLabel(stateData?.dayName, 'short')}
            </AlertDialogCancel>
            <AlertDialogAction disabled={sessionDialogBusy} onClick={handleContinueOtherSession}>
              Continuar o de {workoutDayLabel(sessionConflict?.dayName, 'short')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <ForgottenWorkoutDialog
        session={forgottenSession}
        busy={sessionDialogBusy}
        onFinish={() => handleForgottenChoice('finish')}
        onCancel={() => handleForgottenChoice('cancel')}
      />
    </>
  );

  // Recomendações consultivas da sessão (congeladas no início; nunca
  // recalculadas durante o treino e nunca gravadas em exercise_set_logs).
  const { snapshot: progressionSnapshot } = useSessionProgression({
    studentId: user?.id ?? null,
    sessionId,
    exercises,
    phase: phase ?? null,
    planId: sessionPlanId,
    restoredSnapshot,
  });

  // Metadados do treino gravados no session_state: permitem classificar e
  // recuperar as séries mesmo quando o aluno não finaliza manualmente.
  const [groupPause, setGroupPause] = useState<GroupPause | null>(null);
  const groupFlow = useWorkoutGroupFlow(exercises, currentIndex, setCurrentIndex, groupPause, setGroupPause);
  useEffect(() => {
    const restored = activeSession?.session_state as { groupPause?: GroupPause } | undefined;
    if (restored?.groupPause) setGroupPause(restored.groupPause);
  }, [activeSession?.id]);

  // Aviso "Entendi" uma única vez por usuário e por tipo de método
  // (persistido em localStorage por user_id; explicação continua no "Ver mais").
  const [groupIntro, setGroupIntro] = useState<{ tipo: string; metodo: GroupIntroMethod; pausa: number; rest: number; series: number } | null>(null);
  useEffect(() => {
    if (groupFlow.indices.length !== 2) return;
    const a = exercises[groupFlow.indices[0]];
    const metodo: GroupIntroMethod = a?.tipo_grupo === 'biset' ? 'biset' : 'superset';
    if (hasSeenGroupIntro(user?.id, metodo)) return;
    setGroupIntro({
      tipo: metodo === 'biset' ? 'Bi-set' : 'Superset',
      metodo,
      pausa: a?.pausa_grupo_s ?? 0,
      rest: parsePauseSeconds(exercises[groupFlow.indices[1]]?.pause),
      series: (sets[groupFlow.indices[0]] ?? []).length || buildSetPlan(a?.series, a?.series2, a?.reps, a?.setScheme).length || 3,
    });
  }, [currentIndex, exercises, groupFlow.indices.length, user?.id]);

  /** Desfaz o grupo atual só nesta sessão: cada exercício com as próprias séries e descanso. */
  const splitCurrentGroup = () => {
    const gid = exercises[groupFlow.indices[0]]?.grupo_id;
    if (!gid) return;
    groupFlow.cancel();
    setSplitGroups((prev) => (prev.includes(gid) ? prev : [...prev, gid]));
    toast.success('Agora cada exercício é feito separado, com descanso normal entre as séries.');
  };

  const dismissGroupIntro = () => {
    if (groupIntro) markGroupIntroSeen(user?.id, groupIntro.metodo);
    setGroupIntro(null);
  };

  // "Superset concluído ✓" por 2s, depois segue para o próximo exercício
  // (mostrando o descanso normal antes dele, conforme a pausa configurada).
  useEffect(() => {
    if (!groupFlow.finished) return;
    const t = window.setTimeout(() => {
      groupFlow.dismissFinished();
      const next = groupFlow.indices[1] + 1;
      const restSecs = parsePauseSeconds(exercises[groupFlow.indices[1]]?.pause);
      if (next < exercises.length) setCurrentIndex(next);
      if (restSecs > 0) startRestTimer(restSecs, groupFlow.indices[1]);
    }, 2000);
    return () => window.clearTimeout(t);
  }, [groupFlow.finished]);

  // Pausa A→B = 0s: troca direto com aviso rápido "Agora: B — …".
  useEffect(() => {
    if (groupFlow.notice) { toast(groupFlow.notice); groupFlow.clearNotice(); }
  }, [groupFlow.notice]);

  // Ao trocar de aba (automático ou manual), foca a carga da série pendente.
  const prevIndexRef = useRef(currentIndex);
  useEffect(() => {
    if (prevIndexRef.current === currentIndex) return;
    prevIndexRef.current = currentIndex;
    const pending = (sets[currentIndex] ?? []).findIndex(s => !s.completed);
    if (pending >= 0) window.setTimeout(() => setWeightRefs.current[pending]?.focus(), 200);
  }, [currentIndex]);
  // A mesma identidade ativa alimenta apresentação, histórico e estado persistido.
  const effectiveNameFor = useCallback((ex?: ParsedExercise | null, prefs = variationPrefs) => {
    if (!ex) return '';
    const useVar = !!ex.variation && (prefs[variationPrefKey(ex)] ?? loadVariationPref(user?.id, variationPrefKey(ex)));
    return useVar && ex.variation ? ex.variation : (ex.exercise || '');
  }, [variationPrefs, user?.id]);
  const isVariationActive = useCallback((ex?: ParsedExercise | null) =>
    !!ex?.variation && effectiveNameFor(ex) === ex.variation, [effectiveNameFor]);

  const sessionMeta = useMemo(() => ({
    groupPause,
    ...(splitGroups.length ? { splitGroups } : {}),
    inlineRest: inlineRest.snapshot,
    exerciseSlotIds: exercises.map(ex => ex.id),
    executionMethods: exercises.map(ex => seriesMethod(ex)),
    exerciseNames: exercises.map(ex => effectiveNameFor(ex)),
    plannedSets: exercises.map((ex: any) =>
      buildSetPlan(ex?.series, ex?.series2, ex?.reps, ex?.setScheme).length || 3,
    ),
    /** Tipo estrutural planejado de cada série (warmup | preparatory | recognition | work). */
    plannedSetTypes: exercises.map((ex: any) =>
      buildSetPlan(ex?.series, ex?.series2, ex?.reps, ex?.setScheme).map((p) => p.type),
    ),
    ...(progressionSnapshot ? { progressionRecommendations: progressionSnapshot } : {}),
  }), [exercises, effectiveNameFor, progressionSnapshot, groupPause, inlineRest.snapshot, splitGroups]);


  const formatElapsed = (totalSec: number) => {
    const h = Math.floor(totalSec / 3600);
    const m = Math.floor((totalSec % 3600) / 60);
    const s = totalSec % 60;
    const pad = (n: number) => n.toString().padStart(2, '0');
    return h > 0 ? `${pad(h)}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
  };

  const syncLocalActiveSession = useCallback((nextSets: Record<number, ExerciseSet[]>, nextIndex: number, targetSessionId = sessionId, targetStartedAt = sessionStartAt) => {
    if (!targetSessionId || !user) return;
    setLocalActiveSession({
      id: targetSessionId,
      student_id: user.id,
      plan_id: sessionPlanId,
      day_name: dayName,
      phase: phase ?? null,
      started_at: new Date(targetStartedAt).toISOString(),
      session_state: { sets: nextSets, currentIndex: nextIndex, ...sessionMeta },
    });
  }, [sessionId, sessionStartAt, user, setLocalActiveSession, dayName, phase, sessionMeta]);

  useEffect(() => {
    syncLocalActiveSession(sets, currentIndex);
  }, [sets, currentIndex, syncLocalActiveSession]);

  // Auto-save de progresso (sets + currentIndex) na sessão em andamento — debounced
  useEffect(() => {
    if (!sessionId) return;
    const t = setTimeout(() => {
      void writeWithFallback({
        table: 'workout_sessions',
        op: 'update',
        matchId: sessionId,
        payload: { session_state: { sets, currentIndex, ...sessionMeta } as any, last_active_at: new Date().toISOString() },
      });
    }, 800);
    return () => clearTimeout(t);
  }, [sets, currentIndex, sessionId, sessionMeta]);

  // Flush imediato ao backgrounded/fechar app — evita perder reps/cargas digitadas
  // que ainda não foram persistidas pelo debounce.
  useEffect(() => {
    if (!sessionId) return;
    const flush = () => {
      void writeWithFallback({
        table: 'workout_sessions',
        op: 'update',
        matchId: sessionId,
        payload: { session_state: { sets, currentIndex, ...sessionMeta } as any },
      });
    };
    const onHide = () => {
      if (document.visibilityState === 'hidden') flush();
    };
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', onHide);
    return () => {
      window.removeEventListener('pagehide', flush);
      document.removeEventListener('visibilitychange', onHide);
    };
  }, [sets, currentIndex, sessionId, sessionMeta]);


  // O coach salvou o treino no admin: aplica na hora, mesmo com o treino em
  // andamento, mantendo as séries já feitas (regras em livePlanUpdate).
  const livePlanRef = useRef({ exercises, sets, currentIndex, dayName, rest: inlineRest.rest, finished: false });
  livePlanRef.current = { exercises, sets, currentIndex, dayName, rest: inlineRest.rest, finished: isFinishing || !!summary };
  const sessionPlanIdRef = useRef(sessionPlanId);
  sessionPlanIdRef.current = sessionPlanId;
  const applyCoachPlanUpdate = useCallback(async () => {
    if (!user || livePlanRef.current.finished || livePlanRef.current.exercises.length === 0) return;
    // Só o MESMO plano da sessão é aplicado ao vivo; um plano novo vale no próximo treino.
    const planId = sessionPlanIdRef.current;
    if (!planId) return;
    const { data: plan, error } = await supabase
      .from('ai_plans')
      .select('id, conteudo, conteudo_json, migration_status, fase, fase_inicio_data')
      .eq('id', planId)
      .eq('student_id', user.id)
      .eq('tipo', 'treino')
      .maybeSingle();
    const cur = livePlanRef.current;
    if (error || !plan || cur.finished || !shouldApplyLivePlan(planId, plan.id)) return;
    const { days } = getSafeWorkoutDays({ ...plan, tipo: 'treino' } as any);
    const day = days.find((d) => isSameWorkoutDay(d.day, cur.dayName));
    if (!day) return;
    const merged = mergeLivePlanUpdate({
      current: cur.exercises,
      next: day.exercises,
      sets: cur.sets as unknown as LiveSetsByIndex,
      currentIndex: cur.currentIndex,
      setCount: (ex) => buildSetPlan(ex.series, ex.series2, ex.reps, ex.setScheme).length || 3,
    });
    if (!merged.changed) return;
    setLoadedExercises(merged.exercises as ParsedExercise[]);
    setSets(merged.sets as unknown as Record<number, ExerciseSet[]>);
    setLoadedLogsForIndex(new Set(Object.keys(merged.sets).map(Number)));
    setCurrentIndex(merged.currentIndex);
    if (cur.rest) {
      const moved = merged.indexMap[cur.rest.exIdx];
      if (moved == null) inlineRest.cancel();
      else if (moved !== cur.rest.exIdx) inlineRest.reindex(moved);
    }
    setGroupPause((gp) => {
      if (!gp) return gp;
      const moved = merged.indexMap[gp.nextIndex];
      return moved == null ? null : { ...gp, nextIndex: moved };
    });
    toast('Seu treino foi atualizado pelo coach', { id: 'coach-workout-update', duration: 4000 });
  }, [user, inlineRest.cancel, inlineRest.reindex]);
  useStudentPlanRealtime(user?.id, 'treino', applyCoachPlanUpdate, !!sessionId);

  // Auto-load training plan from DB when accessed directly (no state)
  useEffect(() => {
    if (loadedExercises.length > 0 || !user) {
      setPlanLoading(false);
      return;
    }
    const loadPlan = async () => {
      // Usa o mesmo cache offline da lista de treinos: se estiver sem internet,
      // o plano vem do IndexedDB em vez de falhar.
      const { data: plans } = await fetchWithCache(`plans:treino:all:${user.id}`, async () => {
        const { data } = await supabase
          .from('ai_plans')
          .select('id, conteudo, conteudo_json, migration_status, fase, fase_inicio_data, block_start_date, is_draft')
          .eq('student_id', user.id)
          .eq('tipo', 'treino')
          .order('created_at', { ascending: false });
        return data;
      });
      const treino = Array.isArray(plans) ? currentCyclePlans(plans as any[])[0] ?? null : null;
      // Retomada de um treino provisório: os exercícios vêm da linha provisória da sessão.
      let provisionalDay: ParsedTrainingDay | null = null;
      let provisionalId: string | null = null;
      if (navigator.onLine) {
        try {
          const { data: openRow } = await supabase
            .from('workout_sessions')
            .select('plan_id')
            .eq('student_id', user.id)
            .eq('status', 'in_progress')
            .order('started_at', { ascending: false })
            .limit(1)
            .maybeSingle();
          if (openRow?.plan_id) {
            const { data: prow } = await supabase
              .from('ai_plans')
              .select('id, conteudo_json')
              .eq('id', openRow.plan_id)
              .eq('tipo', PROVISIONAL_TIPO)
              .maybeSingle();
            const pj = (prow as any)?.conteudo_json;
            if (prow && Array.isArray(pj?.exercises) && pj.exercises.length > 0) {
              provisionalDay = { day: String(pj.day || 'Treino provisório'), exercises: pj.exercises };
              provisionalId = (prow as any).id;
            }
          }
        } catch { /* offline: segue o plano normal */ }
      }
      if (treino || provisionalDay) {
        // Bug 2: Definir PlanId ao carregar diretamente
        setSessionPlanId(provisionalId ?? treino!.id);

        // Fase da sessão vem da FONTE CENTRAL (timeline do plano), nunca de
        // um cálculo local — garante paridade com weeklyTraining e com o admin.
        if (!resumedSessionRef.current && treino) {
          setPhase(resolveCurrentTrainingPhase({
            id: treino.id,
            fase: (treino as any).fase ?? null,
            fase_inicio_data: (treino as any).fase_inicio_data ?? null,
          }).phase);
        }
        const { days: allDays, isFromJSON } = provisionalDay
          ? { days: [provisionalDay], isFromJSON: true }
          : getSafeWorkoutDays({ ...treino!, tipo: 'treino' });
        if (!provisionalDay) trackPlanAccess({ ...treino!, tipo: 'treino' }, isFromJSON);
        if (allDays.length > 0) {
          // Se há uma sessão em andamento, prioriza o day_name dela
          // (evita carregar o treino "de hoje" quando a sessão foi iniciada
          // ontem à noite e o usuário reabre o app no dia seguinte).
          let today = null as (typeof allDays)[number] | null;
          let activeDayName = activeSession?.day_name?.trim();
          // Fonte de verdade: sessão in_progress no banco (de qualquer dia).
          try {
            const { data: openSession } = await supabase
              .from('workout_sessions')
              .select('day_name, counts_as_workout, completion_source')
              .eq('student_id', user.id)
              .eq('status', 'in_progress')
              .order('started_at', { ascending: false })
              .limit(1)
              .maybeSingle();
            if (openSession?.day_name) activeDayName = openSession.day_name.trim();
          } catch { /* offline: usa o rascunho local */ }
          if (activeDayName) {
            today = allDays.find((d) => isSameWorkoutDay(d.day, activeDayName)) ?? null;
          }
          if (!today) {
            const todayIndex = (new Date().getDay() + 6) % 7 % allDays.length;
            today = allDays[todayIndex];
          }
          setLoadedExercises(today.exercises);
          setLoadedDayName(today.day);
          setContextReady(true);

          // Load exercise media
          const names = today.exercises
            .flatMap((e) => [e.exercise, e.variation])
            .map((name) => name?.toUpperCase().trim())
            .filter(Boolean) as string[];
          const uniqueNames = [...new Set(names)];
          const { data: dbEx } = await fetchWithCache('exercises:all', async () => {
            const { data } = await supabase.from('exercises').select('id, nome, imagem_url, imagem_loop_url, video_embed, grupo_muscular, ajustes');
            return data;
          });
          if (dbEx) {
            const mediaMap: ExerciseMediaMap = {};
            for (const name of uniqueNames) {
              const match = findBestExerciseMatch(name, dbEx);
              if (match) {
                mediaMap[name] = {
                  id: match.id,
                  imageUrl: match.imagem_url || undefined,
                  loopUrl: (match as { imagem_loop_url?: string | null }).imagem_loop_url || undefined,
                  videoEmbed: match.video_embed || undefined,
                  muscleGroup: match.grupo_muscular || undefined,
                  ajustes: match.ajustes ?? null,
                };
              }
            }
            setLoadedMedia(mediaMap);
          }
          return;
        }
      }

      // Último recurso offline: retoma o treino salvo da última execução.
      const lastWorkout = await getCached<{ exercises: ParsedExercise[]; dayName: string; media: ExerciseMediaMap; phase: TrainingPhase | null; planId: string | null }>(
        `workout:last:${user.id}`,
      );
      if (lastWorkout?.exercises?.length) {
        setLoadedExercises(lastWorkout.exercises);
        setLoadedDayName(lastWorkout.dayName || 'Treino');
        setLoadedMedia(lastWorkout.media || {});
        if (lastWorkout.phase) setPhase(lastWorkout.phase);
        if (lastWorkout.planId) setSessionPlanId(lastWorkout.planId);
        setContextReady(true);
      }
    };
    loadPlan().finally(() => setPlanLoading(false));
  }, [user, loadedExercises.length, activeSession?.day_name]);

  // Guarda o treino atual para permitir retomar totalmente offline.
  useEffect(() => {
    if (!user || loadedExercises.length === 0) return;
    setCache(`workout:last:${user.id}`, {
      exercises: loadedExercises,
      dayName: loadedDayName,
      media: loadedMedia,
      phase: phase ?? null,
      planId: sessionPlanId,
    });
  }, [user, loadedExercises, loadedDayName, loadedMedia, phase]);

  const exercise = exercises[currentIndex];
  const { get: painFor, save: savePain } = useExercisePain(user?.id, sessionId, sessionPlanId);
  const setPlan: PlannedSet[] = useMemo(
    () => (exercise ? buildSetPlan(exercise.series, exercise.series2, exercise.reps, exercise.setScheme) : []),
    [exercise],
  );
  const totalSeries = setPlan.length || 3;

  useEffect(() => {
    const loadExercises = async () => {
      const { data: dbData } = await fetchWithCache('exercises:all', async () => {
        const { data } = await supabase.from('exercises').select('id, nome, imagem_url, imagem_loop_url, video_embed, grupo_muscular, ajustes');
        return data;
      });
      if (dbData) setExerciseDB(dbData as ExerciseDBData[]);
    };

    loadExercises();
  }, []);

  const matchedExercise = useMemo(() => {
    if (!exercise) return null;
    const name = exercise.exercise.toUpperCase().trim();

    if (exerciseMedia[name]) {
      return {
        id: exerciseMedia[name].id,
        nome: name,
        imagem_url: exerciseMedia[name].imageUrl ?? null,
        imagem_loop_url: exerciseMedia[name].loopUrl ?? null,
        video_embed: exerciseMedia[name].videoEmbed ?? null,
        grupo_muscular: exerciseMedia[name].muscleGroup ?? '',
        ajustes: exerciseMedia[name].ajustes ?? null,
      } as ExerciseDBData;
    }

    if (!exerciseDB.length) return null;
    let match = exerciseDB.find((e) => e.nome.toUpperCase().trim() === name);
    if (match) return match;
    // Prefer the most-specific (longest) partial match to avoid e.g. "ESCADA" matching "PRANCHA ESCADA"
    const partials = exerciseDB
      .filter((e) => {
        const n = e.nome.toUpperCase().trim();
        return name.includes(n) || n.includes(name);
      })
      .sort((a, b) => b.nome.trim().length - a.nome.trim().length);
    return partials[0] || null;
  }, [exercise, exerciseDB, exerciseMedia]);

  const matchedVariation = useMemo(() => {
    if (!exercise?.variation || !showingVariation || showingVariationFor !== variationPrefKey(exercise)) return null;
    const name = exercise.variation.toUpperCase().trim();

    if (exerciseMedia[name]) {
      return {
        id: exerciseMedia[name].id,
        nome: name,
        imagem_url: exerciseMedia[name].imageUrl ?? null,
        imagem_loop_url: exerciseMedia[name].loopUrl ?? null,
        video_embed: exerciseMedia[name].videoEmbed ?? null,
        grupo_muscular: exerciseMedia[name].muscleGroup ?? '',
        ajustes: exerciseMedia[name].ajustes ?? null,
      } as ExerciseDBData;
    }

    if (!exerciseDB.length) return null;
    let match = exerciseDB.find((e) => e.nome.toUpperCase().trim() === name);
    if (match) return match;
    const partials = exerciseDB
      .filter((e) => {
        const n = e.nome.toUpperCase().trim();
        return name.includes(n) || n.includes(name);
      })
      .sort((a, b) => b.nome.trim().length - a.nome.trim().length);
    return partials[0] || null;
  }, [exercise, exerciseDB, exerciseMedia, showingVariation, showingVariationFor]);

  // Só vale a variação se a preferência foi carregada para o exercício da aba ativa
  // (matchedVariation já retorna null quando a preferência é de outro exercício).
  // A variação vale mesmo sem cadastro no banco de exercícios (aí fica sem vídeo):
  // nome, histórico e registro são sempre da variação, como no salvamento.
  const effectiveShowingVariation = !!exercise?.variation && showingVariation && showingVariationFor === variationPrefKey(exercise);
  const activeExercise = effectiveShowingVariation ? matchedVariation : matchedExercise;
  const selectedExerciseName = effectiveShowingVariation && exercise?.variation ? exercise.variation : exercise?.exercise || '';
  const currentVariationPref = exercise ? variationPrefs[variationPrefKey(exercise)] : undefined;

  // Carrega a preferência de variação salva por exercício ao trocar de exercício
  useEffect(() => {
    if (!exercise) return;
    const cacheKey = variationPrefKey(exercise);
    if (!exercise.variation) {
      setShowingVariation(false);
      setShowingVariationFor(cacheKey);
      return;
    }
    const localPref = loadVariationPref(user?.id, cacheKey);
    setShowingVariation(currentVariationPref ?? localPref);
    setShowingVariationFor(cacheKey);

    if (!user || !matchedExercise?.id) return;

    let cancelled = false;

    supabase
      .from('student_exercise_adjustments')
      .select('valores')
      .eq('student_id', user.id)
      .eq('exercise_id', matchedExercise.id)
      .maybeSingle()
      .then(({ data, error }) => {
        if (cancelled || error) return;
        const stored = (data?.valores as Record<string, any> | null) ?? {};
        // Só vale a preferência salva para ESTA variação (registros antigos sem
        // nome da variação são ignorados — evitavam mostrar outro exercício).
        const backendPref = backendVariationPref(stored, exercise.variation) ?? localPref;
        setVariationPrefs((prev) => (prev[cacheKey] === backendPref ? prev : { ...prev, [cacheKey]: backendPref }));
        setShowingVariation(backendPref);
        setShowingVariationFor(cacheKey);
      });

    return () => {
      cancelled = true;
    };
  }, [exercise, user, matchedExercise?.id, currentVariationPref]);

  // Persiste a escolha sempre que mudar
  const toggleVariation = async () => {
    if (!exercise) return;
    const next = !effectiveShowingVariation;
    const cacheKey = variationPrefKey(exercise);
    const persistVariationState = (value: boolean) => {
      if (!sessionId) return;
      const nextPrefs = { ...variationPrefs, [cacheKey]: value };
      void supabase.from('workout_sessions').update({
        session_state: {
          sets, currentIndex, ...sessionMeta,
          exerciseNames: exercises.map(ex => effectiveNameFor(ex, nextPrefs)),
        } as any,
        last_active_at: new Date().toISOString(),
      }).eq('id', sessionId).then(() => {});
    };
    setShowingVariation(next);
    setShowingVariationFor(cacheKey);
    setVariationPrefs((prev) => ({ ...prev, [cacheKey]: next }));
    saveVariationPref(user?.id, cacheKey, next);
    persistVariationState(next);

    if (!user || !matchedExercise?.id) return;

    const { data: existing } = await supabase
      .from('student_exercise_adjustments')
      .select('valores')
      .eq('student_id', user.id)
      .eq('exercise_id', matchedExercise.id)
      .maybeSingle();

    const payload = {
      ...((existing?.valores as Record<string, any> | null) ?? {}),
      [VARIATION_PREF_FIELD]: next,
      [VARIATION_NAME_FIELD]: normalizeExerciseKey(exercise.variation || ''),
    };

    const result = await writeWithFallback({
      table: 'student_exercise_adjustments',
      op: 'upsert',
      payload: { student_id: user.id, exercise_id: matchedExercise.id, valores: payload },
      onConflict: 'student_id,exercise_id',
    });

    if ('failed' in result && result.failed) {
      setShowingVariation(!next);
      setShowingVariationFor(cacheKey);
      setVariationPrefs((prev) => ({ ...prev, [cacheKey]: !next }));
      saveVariationPref(user?.id, cacheKey, !next);
      persistVariationState(!next);
      toast.error('Não foi possível salvar a troca de exercício.');
      return;
    }

    toast.success(next ? 'Variação salva para este exercício.' : 'Exercício original restaurado.');
  };

  // Última vez de TODOS os exercícios do dia numa busca só (antes: 2 buscas em série a cada exercício aberto).
  const batchLogsFor = useRef<string | null>(null);
  useEffect(() => {
    if (!user || !sessionId || exercises.length === 0) return;
    const names = Array.from(new Set(exercises.flatMap((ex) => [effectiveNameFor(ex), ex?.exercise]).filter(Boolean) as string[]));
    const sig = `${sessionId}|${names.join('|')}`;
    if (batchLogsFor.current === sig || !navigator.onLine) return;
    batchLogsFor.current = sig;
    const LIMIT = 600;
    void (async () => {
      const { data, error } = await supabase
        .from('workout_progression_logs')
        .select('session_id, exercise_name, set_number, reps, weight_kg, set_type, performed_at')
        .eq('student_id', user.id)
        .neq('session_id', sessionId)
        .order('performed_at', { ascending: false })
        .limit(LIMIT);
      if (error || !data) return;
      const complete = data.length < LIMIT;
      const found: Record<string, PreviousExerciseSet[]> = {};
      for (const name of names) {
        const key = normalizeExerciseKey(name);
        const mine = data.filter((r) => normalizeExerciseKey(r.exercise_name ?? '') === key);
        if (mine.length === 0) { if (complete) found[name.toUpperCase().trim()] = []; continue; }
        const last = mine[0].session_id;
        found[name.toUpperCase().trim()] = mine
          .filter((r) => r.session_id === last)
          .sort((a, b) => (a.set_number ?? 0) - (b.set_number ?? 0))
          .map(({ set_number, reps, weight_kg, set_type, performed_at }) => ({ set_number, reps, weight_kg, set_type, performed_at }) as PreviousExerciseSet);
      }
      // Só preenche o que ainda não chegou por outro caminho (cache, busca do exercício aberto).
      setLastLogsByExercise((prev) => {
        const next = { ...prev };
        for (const [k, v] of Object.entries(found)) if (!(k in next)) next[k] = v;
        return next;
      });
    })();
  }, [user, sessionId, exercises, effectiveNameFor]);

  useEffect(() => {
    if (!exercise || !user) return;

    const exName = selectedExerciseName;
    const cached = lastLogsByExercise[exName.toUpperCase().trim()];

    const buildEmpty = (): ExerciseSet[] =>
      setPlan.length > 0
        // Sem "última vez": campo vazio; a faixa planejada aparece só como placeholder.
        ? setPlan.map(() => ({ reps: '', weight: '', completed: false }))
        : Array.from({ length: totalSeries }, () => ({ reps: '', weight: '', completed: false }));

    const applyPrefill = (prevSets: PreviousExerciseSet[] | undefined) => {
      const base = buildEmpty();
      if (!prevSets || prevSets.length === 0) return base;
      return base.map((s, i) => {
        const prev = prevSets.find((row) => row.set_number === i + 1);
        if (!prev) return s;
        const targetReps = setPlan[i]?.reps || exercise?.reps || '';
        return {
          // Reps executadas não vêm do histórico; tempo/mobilidade mantêm o prefill legado.
          reps: !requiresExecutedReps(exName, targetReps) && prev.reps != null ? String(prev.reps) : '',
          weight: '',
          completed: false,
        };
      });
    };

    const ensureSets = (prefill?: PreviousExerciseSet[]) => {
      setSets((prev) => {
        const cur = prev[currentIndex];
        if (cur) {
          // Linhas mostradas vazias antes do histórico chegar: completa só se o aluno ainda não mexeu.
          const pristine = cur.every((r) => !r.completed && !String(r.reps ?? '').trim() && !String(r.weight ?? '').trim());
          if (!prefill?.length || !pristine) return prev;
          const filled = applyPrefill(prefill);
          if (filled.every((r) => !r.reps)) return prev;
          return { ...prev, [currentIndex]: filled };
        }
        return { ...prev, [currentIndex]: applyPrefill(prefill) };
      });
      setLoadedLogsForIndex((prev) => {
        const next = new Set(prev);
        next.add(currentIndex);
        return next;
      });
    };

    if (cached) {
      ensureSets(cached);
      return;
    }

    // Campos aparecem na hora; o histórico (placeholder/"última vez") completa quando chegar.
    ensureSets();
    if (!sessionId) return;

    // Fetch last session logs for this exercise
    (async () => {
      if (!navigator.onLine) {
        const cachedRows = await getCachedPreviousExerciseSets(user.id, exName, sessionId);
        if (cachedRows) {
          setLastLogsByExercise(prev => ({ ...prev, [exName.toUpperCase().trim()]: cachedRows }));
          ensureSets(cachedRows);
          return;
        }
      }
      // Uma busca só: as séries mais recentes do exercício; fica com as da última sessão.
      const { data: recent } = await supabase
        .from('workout_progression_logs')
        .select('session_id, set_number, reps, weight_kg, set_type, performed_at')
        .eq('student_id', user.id)
        .neq('session_id', sessionId)
        .ilike('exercise_name', normalizeExName(exName))
        .order('performed_at', { ascending: false })
        .limit(40);

      const lastId = recent?.[0]?.session_id ?? null;
      const prefill: PreviousExerciseSet[] = lastId
        ? (recent ?? [])
          .filter((r) => r.session_id === lastId)
          .sort((a, b) => (a.set_number ?? 0) - (b.set_number ?? 0))
          .map(({ set_number, reps, weight_kg, set_type, performed_at }) => ({ set_number, reps, weight_kg, set_type, performed_at }) as PreviousExerciseSet)
        : [];

      setLastLogsByExercise((prev) => ({ ...prev, [exName.toUpperCase().trim()]: prefill }));
      ensureSets(prefill);
    })();
  }, [currentIndex, totalSeries, exercise, user, lastLogsByExercise, sessionId, selectedExerciseName]);

  const updateSet = (setIndex: number, field: 'reps' | 'weight' | 'rir', value: string) => {
    if (field === 'reps') {
      const accepted = repsInputValue(value);
      if (accepted == null) return;
      value = accepted;
    }
    setSets((prev) => {
      const current = [...(prev[currentIndex] || [])];
      current[setIndex] = { ...current[setIndex], [field]: value };
      const next = { ...prev, [currentIndex]: current };
      // syncLocalActiveSession já será disparado pelo useEffect que observa `sets`,
      // mas chamamos aqui também para garantir gravação síncrona em localStorage
      // antes que o app possa ser fechado/backgrounded.
      syncLocalActiveSession(next, currentIndex);
      return next;
    });
  };
  /** Carga mantém o fallback atual; reps de exercícios por repetição nunca são assumidas. */
  const assumedSetValues = (setIndex: number): { weight: string; reps: string } => {
    const prevRows = lastLogsByExercise[selectedExerciseName.toUpperCase().trim()] ?? [];
    const prev = prevRows.find((row) => row.set_number === setIndex + 1);
    const weightPh = studentWeightPlaceholder(setIndex + 1, prevRows, effectiveShowingVariation ? {} : { kg: exercise?.targetLoadKg, note: exercise?.targetLoadNote, perSet: exercise?.targetLoadPerSet }, getRecommendationFor(progressionSnapshot, selectedExerciseName), setTypeContexts(setPlan.map((p) => p.type), selectedExerciseName)[setIndex]);
    const weight = weightPh !== 'kg' ? weightPh : (prev?.weight_kg != null ? String(prev.weight_kg).replace('.', ',') : '');
    const plannedReps = setPlan[setIndex]?.reps || exercise?.reps || '';
    const reps = requiresExecutedReps(selectedExerciseName, plannedReps)
      ? ''
      : plannedReps || (prev?.reps != null ? String(prev.reps) : '');
    return { weight, reps };
  };

  /**
   * Confirma/desmarca a série. `camera` = valores conferidos no "Contar com câmera":
   * entram na série e seguem o mesmo caminho do ✓ manual (sessão, fila offline, descanso).
   */
  const toggleSetComplete = (setIndex: number, camera?: RepCounterResult) => {
    const parsePauseSeconds = (raw?: string | null): number => {
      if (!raw) return 60;
      const s = String(raw).trim().toLowerCase();
      const match = s.match(/(\d+)/);
      return match ? parseInt(match[1], 10) : 60;
    };

    const completing = !sets[currentIndex]?.[setIndex]?.completed;
    const targetReps = setPlan[setIndex]?.reps || exercise?.reps || '';
    const currentReps = camera ? String(camera.reps) : sets[currentIndex]?.[setIndex]?.reps ?? '';
    if (completing && requiresExecutedReps(selectedExerciseName, targetReps) && executedRepsInteger(currentReps) == null) {
      toast.error('Coloca quantas repetições fez.');
      return;
    }
    const assumed = completing ? assumedSetValues(setIndex) : null;
    // Avançar para esta série contabiliza as anteriores preenchidas sem ✓.
    const earlier = completing ? autoConfirmFilledSets(sets[currentIndex] ?? [], selectedExerciseName, (i) => setPlan[i]?.reps || exercise?.reps || '', setIndex) : null;
    if (earlier?.confirmed.length) toast.success(autoConfirmToast(earlier.confirmed));
    if (completing && groupFlow.indices.length !== 2 && earlier) nudgeMissing(pendingBefore(earlier.sets, setIndex));

    setSets((prev) => {
      const base = completing ? autoConfirmFilledSets(prev[currentIndex] ?? [], selectedExerciseName, (i) => setPlan[i]?.reps || exercise?.reps || '', setIndex).sets : (prev[currentIndex] || []);
      const current = [...base];
      let row = current[setIndex] ?? { weight: '', reps: '', completed: false };
      if (camera && completing) {
        row = {
          ...row,
          reps: String(camera.reps),
          weight: camera.weight || row.weight,
          // RIR estimado só entra se o aluno ainda não informou o dele.
          rir: (row.rir ?? '').trim() || (camera.rir != null ? String(camera.rir) : row.rir),
          cameraMetrics: camera.metrics,
        };
      }
      current[setIndex] = {
        ...row,
        completed: !row.completed,
        // Carga vazia mantém o fallback; reps normais já foram validadas acima.
        ...(assumed ? { weight: row.weight.trim() || assumed.weight, reps: row.reps.trim() || assumed.reps } : {}),
      };
      const next = { ...prev, [currentIndex]: current };
      syncLocalActiveSession(next, currentIndex);
      // Persist imediatamente para não perder a série marcada se o app fechar
      // antes do auto-save debounced disparar.
      if (sessionId) {
        void writeWithFallback({
          table: 'workout_sessions',
          op: 'update',
          matchId: sessionId,
          payload: {
            session_state: { sets: next, currentIndex, ...sessionMeta } as any,
            last_active_at: new Date().toISOString(),
          },
        });
      }
      return next;
    });
    const secs = parsePauseSeconds(exercise?.pause);
    const current = [...(sets[currentIndex] || [])];
    current[setIndex] = { ...current[setIndex], completed: !current[setIndex]?.completed };
    // Fora de grupo: descanso pelo tipo da série confirmada (sem tipos = pausa do plano).
    const typedRest = groupFlow.indices.length === 2 ? { seconds: secs, label: null } : restAfterSet({ setTypes: setPlan.map((p) => p.type), setIndex, planPauseSeconds: secs, method: exercise?.method });
    if (completing && !groupFlow.complete(setIndex, { ...sets, [currentIndex]: current }, parsePauseSeconds(exercises[groupFlow.indices[1]]?.pause))) inlineRest.start(typedRest.seconds, currentIndex, setIndex, typedRest.label);
    // Group transitions retain their existing focus behavior; normal sets scroll on rest completion.
  };

  /** "Corrigir" na câmera: regrava a MESMA série já salva, sem duplicar nem reiniciar o descanso. */
  const correctCameraSet = (setIndex: number, fix: RepCounterCorrection) => {
    const row = sets[currentIndex]?.[setIndex];
    if (!row?.completed) return;
    const current = [...(sets[currentIndex] ?? [])];
    current[setIndex] = { ...row, reps: String(fix.reps), weight: fix.weight, cameraMetrics: fix.metrics };
    const next = { ...sets, [currentIndex]: current };
    setSets(next); syncLocalActiveSession(next, currentIndex);
    if (sessionId) void writeWithFallback({ table: 'workout_sessions', op: 'update', matchId: sessionId, payload: { session_state: { sets: next, currentIndex, ...sessionMeta } as any, last_active_at: new Date().toISOString() } });
  };

  /** Vídeo da série pronto: guarda no aparelho e envia em segundo plano. Nunca bloqueia nem desfaz a série. */
  const saveSetVideo = (exIdx: number, setIdx: number, name: string, setType: string, video: RecordedVideo, repMarks: RepMarks | null) => {
    if (!user) return;
    const row = sets[exIdx]?.[setIdx];
    const reps = row?.reps ?? '', weight = row?.weight ?? '';
    setVideo.markRecorded(name);
    void queueSetVideo(video, {
      studentId: user.id, sessionId, exerciseName: name, setNumber: setIdx + 1, setType, weight, reps, repMarks: repMarks ?? {},
    }).then((id) => {
      if (id) videoBySet.current[`${exIdx}:${setIdx}`] = { id, sig: `${reps}|${weight}` };
      else toast.error('Não deu para guardar o vídeo neste aparelho. O treino segue normal.');
    });
  };
  // Série confirmada ou corrigida depois de gravar: o vídeo acompanha reps e carga.
  useEffect(() => {
    for (const [key, v] of Object.entries(videoBySet.current)) {
      const [e, i] = key.split(':').map(Number);
      const row = sets[e]?.[i];
      if (!row?.completed) continue;
      const sig = `${row.reps}|${row.weight}`;
      if (sig === v.sig) continue;
      v.sig = sig;
      void getSetVideoQueue().patch(v.id, { reps: parseRepsInt(row.reps), load_kg: parseKg(row.weight) });
    }
  }, [sets]);

  /** Sair do exercício contabiliza as séries preenchidas sem ✓. */
  const confirmFilledOnLeave = (exIdx: number) => {
    const ex = exercises[exIdx];
    if (!ex) return;
    const plan = buildSetPlan(ex.series, ex.series2, ex.reps, ex.setScheme);
    const res = autoConfirmFilledSets(sets[exIdx] ?? [], effectiveNameFor(ex), (i) => plan[i]?.reps || ex.reps || '');
    if (!res.confirmed.length) return;
    toast.success(autoConfirmToast(res.confirmed));
    const next = { ...sets, [exIdx]: res.sets };
    setSets(next); syncLocalActiveSession(next, currentIndex);
    if (sessionId) void writeWithFallback({ table: 'workout_sessions', op: 'update', matchId: sessionId, payload: { session_state: { sets: next, currentIndex, ...sessionMeta } as any, last_active_at: new Date().toISOString() } });
  };
  /** Próximo com série só com carga ou só com reps: treme o campo que falta e segura; 2º toque em até 5 s passa. */
  const blockPartialOnLeave = (exIdx: number): boolean => {
    if (groupFlow.indices.length === 2) return false;
    const ex = exercises[exIdx];
    if (!ex) return false;
    const plan = buildSetPlan(ex.series, ex.series2, ex.reps, ex.setScheme);
    const partial = partialSets((sets[exIdx] ?? []) as any[], effectiveNameFor(ex), (i) => plan[i]?.reps || ex.reps || '');
    if (!partial.length) { partialBlockRef.current = null; return false; }
    const last = partialBlockRef.current;
    if (last && last.exIdx === exIdx && Date.now() - last.at < 5000) { partialBlockRef.current = null; return false; }
    partialBlockRef.current = { exIdx, at: Date.now() };
    buzz();
    partial.forEach((p) => flagMissingFields(document.querySelector(`[data-set-row="${exIdx}-${p.index}"]`), p.missing));
    toast.warning(partialSetToast(partial));
    return true;
  };
  /** Focar uma série: registra as anteriores preenchidas; as vazias tremem + vibram. */
  const nudgeMissing = (missing: number[]) => {
    if (!missing.length || Date.now() - lastNudgeAt.current < 1500) return;
    lastNudgeAt.current = Date.now();
    buzz();
    missing.forEach((i) => shakeSetRow(document.querySelector(`[data-set-row="${currentIndex}-${i}"]`)));
    toast.warning(missingSetToast(missing));
  };
  const onSetFieldFocus = (setIndex: number) => {
    if (groupFlow.indices.length === 2) return;
    const arr = sets[currentIndex] ?? [];
    if (!arr.slice(0, setIndex).some((s) => !s.completed)) return;
    const res = nudgeBeforeSet(arr, selectedExerciseName, (i) => setPlan[i]?.reps || exercise?.reps || '', setIndex);
    if (res.confirmed.length) {
      toast.success(autoConfirmToast(res.confirmed));
      const next = { ...sets, [currentIndex]: res.sets };
      setSets(next); syncLocalActiveSession(next, currentIndex);
      if (sessionId) void writeWithFallback({ table: 'workout_sessions', op: 'update', matchId: sessionId, payload: { session_state: { sets: next, currentIndex, ...sessionMeta } as any, last_active_at: new Date().toISOString() } });
    }
    nudgeMissing(res.missing);
  };

  const finalizeFilledSets = (all: typeof sets): typeof sets => {
    let changed = false;
    const out: typeof sets = { ...all };
    Object.entries(all).forEach(([k, arr]) => {
      const ex = exercises[Number(k)];
      if (!ex || !arr) return;
      const plan = buildSetPlan(ex.series, ex.series2, ex.reps, ex.setScheme);
      const res = autoConfirmFilledSets(arr, effectiveNameFor(ex), (i) => plan[i]?.reps || ex.reps || '');
      if (res.confirmed.length) { out[Number(k)] = res.sets; changed = true; }
    });
    return changed ? out : all;
  };

  /** Botões rápidos ±: carga em passos de 2,5 kg (arredonda em 0,5), reps em 1. */
  const stepSetValue = (setIndex: number, field: 'weight' | 'reps', delta: number) => {
    onSetFieldFocus(setIndex);
    const row = sets[currentIndex]?.[setIndex];
    // Carga vazia parte da sugestão; reps normais partem de zero, nunca da meta.
    const raw = ((row?.[field] ?? '').trim() || assumedSetValues(setIndex)[field]).replace(',', '.');
    const n = parseFloat(raw);
    const base = Number.isFinite(n) ? n : 0;
    const next = field === 'weight'
      ? Math.max(0, Math.round((base + delta) * 2) / 2)
      : Math.max(0, Math.round(base + delta));
    updateSet(setIndex, field, String(next).replace('.', ','));
  };

  const changeMethodSet = (index: number, entry: MethodSetEntry) => {
    const updated = [...(sets[currentIndex] ?? [])];
    updated[index] = { ...entry, completed: !!entry.completed };
    const next = { ...sets, [currentIndex]: updated };
    setSets(next); syncLocalActiveSession(next, currentIndex);
    if (sessionId) void writeWithFallback({ table: 'workout_sessions', op: 'update', matchId: sessionId, payload: { session_state: { sets: next, currentIndex, ...sessionMeta } as any, last_active_at: new Date().toISOString() } });
  };
  const completeMethodSet = (index: number, entry: MethodSetEntry) => {
    const updated = [...(sets[currentIndex] ?? [])]; updated[index] = { ...entry, completed: true };
    const next = { ...sets, [currentIndex]: updated };
    setSets(next); syncLocalActiveSession(next, currentIndex);
    const rest = parsePauseSeconds(exercises[groupFlow.indices[1]]?.pause ?? exercise?.pause);
    const planPause = parsePauseSeconds(exercise?.pause);
    const typedRest = groupFlow.indices.length === 2 ? { seconds: planPause, label: null } : restAfterSet({ setTypes: setPlan.map((p) => p.type), setIndex: index, planPauseSeconds: planPause, method: exercise?.method });
    if (!groupFlow.complete(index, next, rest)) inlineRest.start(typedRest.seconds, currentIndex, index, typedRest.label);
  };
  const currentSets = sets[currentIndex] || [];
  const previousSets = lastLogsByExercise[selectedExerciseName.toUpperCase().trim()] ?? [];
  const recommendation = getRecommendationFor(progressionSnapshot, selectedExerciseName);
  // Carga alvo do plano é do exercício ORIGINAL; a variação usa só o próprio histórico.
  const loadTarget = effectiveShowingVariation ? {} : { kg: exercise?.targetLoadKg, note: exercise?.targetLoadNote, perSet: exercise?.targetLoadPerSet };
  const previousLine = lastWorkSetLine(previousSets, setPlan.map((set) => set.type));
  // Tipo de cada série: aquecimento ~50% e preparatória ~85% da carga de trabalho sugerida.
  const setTypeCtx = setTypeContexts(setPlan.map((set) => set.type), selectedExerciseName);
  const showSetTypes = hasTypedSets(setPlan.map((set) => ({ set_type: set.type })));

  // Pré-preenche a carga das séries vazias (valor real no campo, editável).
  // Não registra nada: a série só é gravada ao ser confirmada.
  const historyLoaded = selectedExerciseName.toUpperCase().trim() in lastLogsByExercise;
  useEffect(() => {
    if (!exercise || !historyLoaded) return;
    setSets((prev) => {
      const cur = prev[currentIndex];
      if (!cur?.length) return prev;
      const types = setPlan.length ? setPlan.map((p) => p.type) : [];
      const defaults = setLoadDefaults(types, cur.length, previousSets, loadTarget, recommendation, selectedExerciseName);
      const filled = applyLoadPrefill(cur, defaults, types, 'comma');
      if (!filled) return prev;
      const next = { ...prev, [currentIndex]: filled };
      syncLocalActiveSession(next, currentIndex);
      return next;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentIndex, currentSets, historyLoaded, previousSets, recommendation, setPlan, selectedExerciseName, effectiveShowingVariation, exercise?.targetLoadKg, exercise?.targetLoadPerSet]);
  const suggestionLine = studentSuggestionLine(loadTarget, recommendation, exercise?.reps ?? '', setPlan.map((set) => set.type), selectedExerciseName);

  const streamVideoId = extractStreamVideoId(activeExercise?.video_embed);
  const imageUrl = activeExercise?.imagem_url;
  const loopUrl = activeExercise?.imagem_loop_url;
  const hlsUrl = streamVideoId ? `https://customer-vqfal80lir76xyf0.cloudflarestream.com/${streamVideoId}/manifest/video.m3u8` : null;
  const posterUrl = streamVideoId ? `https://customer-vqfal80lir76xyf0.cloudflarestream.com/${streamVideoId}/thumbnails/thumbnail.jpg?height=600` : imageUrl || undefined;

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !hlsUrl) return;

    setShowPlayFallback(false);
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
    // iOS: silence/disable embedded audio track so it doesn't steal the
    // audio session from Spotify/Apple Music playing in the background.
    const disableAudioTracks = () => {
      const tracks = (video as any).audioTracks;
      if (tracks && tracks.length) {
        for (let i = 0; i < tracks.length; i++) {
          try { tracks[i].enabled = false; } catch { /* noop */ }
        }
      }
    };
    video.addEventListener('loadedmetadata', disableAudioTracks);

    if (hlsRef.current) {
      hlsRef.current.destroy();
      hlsRef.current = null;
    }

    if (video.canPlayType('application/vnd.apple.mpegurl')) {
      video.src = hlsUrl;
      const tryPlay = () => {
        video.play().catch(() => setShowPlayFallback(true));
      };
      video.addEventListener('loadedmetadata', tryPlay, { once: true });
      return () => video.removeEventListener('loadedmetadata', tryPlay);
    }

    if (Hls.isSupported()) {
      const hls = new Hls({ autoStartLoad: true, startLevel: -1, enableWorker: true });
      hlsRef.current = hls;
      hls.loadSource(hlsUrl);
      hls.attachMedia(video);
      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        video.play().catch(() => setShowPlayFallback(true));
      });
      hls.on(Hls.Events.ERROR, (_, data) => {
        if (data.fatal) setShowPlayFallback(true);
      });
      return () => {
        hls.destroy();
        hlsRef.current = null;
      };
    }

    setShowPlayFallback(true);
  }, [hlsUrl, currentIndex]);

  const handleManualPlay = () => {
    const video = videoRef.current;
    if (!video) return;
    video.play().then(() => setShowPlayFallback(false)).catch(() => setShowPlayFallback(true));
  };

  // Player do modo ampliado (tela cheia)
  useEffect(() => {
    if (!zoomOpen || !hlsUrl) return;
    const video = zoomVideoRef.current;
    if (!video) return;

    video.muted = true;
    video.playsInline = true;
    video.setAttribute('playsinline', '');
    video.setAttribute('webkit-playsinline', '');

    if (video.canPlayType('application/vnd.apple.mpegurl')) {
      video.src = hlsUrl;
      video.play().catch(() => {});
      return;
    }
    if (Hls.isSupported()) {
      const hls = new Hls({ autoStartLoad: true, startLevel: -1, enableWorker: true });
      zoomHlsRef.current = hls;
      hls.loadSource(hlsUrl);
      hls.attachMedia(video);
      hls.on(Hls.Events.MANIFEST_PARSED, () => video.play().catch(() => {}));
      return () => {
        hls.destroy();
        zoomHlsRef.current = null;
      };
    }
  }, [zoomOpen, hlsUrl]);

  useEffect(() => {
    if (!zoomOpen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setZoomOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [zoomOpen]);

  const requestWorkoutFinish = async () => {
    const pendingList = missingByExercise(finalizeFilledSets(sets), exercises, (i) => effectiveNameFor(exercises[i]));
    if (pendingList.length) { buzz(); setMissingItems(pendingList); return; }
    await continueWorkoutFinish();
  };

  const continueWorkoutFinish = async () => {
    setMissingItems(null);
    const final = finalizeFilledSets(sets);
    const rows = Object.entries(final).flatMap(([key, arr]) => {
      const ex = exercises[Number(key)];
      if (!ex) return [];
      const plan = buildSetPlan(ex.series, ex.series2, ex.reps, ex.setScheme);
      return arr.filter(row => row.completed).map((row) => ({ set_type: logSetTypeFor(plan[arr.indexOf(row)]?.type), exercise_name: ex.exercise }));
    });
    let lastActive = new Date().toISOString();
    let savedLogs: any[] = [];
    if (sessionId && navigator.onLine) {
      const [sessionResult, logsResult] = await Promise.all([
        supabase.from('workout_sessions').select('last_active_at').eq('id', sessionId).maybeSingle(),
        supabase.from('exercise_set_logs').select('performed_at, set_type, exercise_name').eq('session_id', sessionId),
      ]);
      if (sessionResult.error || logsResult.error) { toast.error('Não foi possível conferir o treino. Tente novamente.'); return; }
      lastActive = sessionResult.data?.last_active_at ?? lastActive;
      savedLogs = logsResult.data ?? [];
    }
    // Use current rows for counts and durable timestamps for the actual duration.
    const metrics = workoutSessionMetrics({ started_at: new Date(sessionStartAt).toISOString(), last_active_at: lastActive }, rows);
    const stored = workoutSessionMetrics({ started_at: new Date(sessionStartAt).toISOString(), last_active_at: lastActive }, savedLogs);
    finishActivityAt.current = lastActive;
    finishQualifies.current = metrics.counts || stored.counts;
    if (finishQualifies.current) setShowSessionRpe(true);
    else setShortWorkoutOpen(true);
  };

  const finishWorkout = async (sessionRpe: number | null) => {
          if (isFinishing) return;
          setIsFinishing(true);

          const totalSec = Math.floor((Date.now() - sessionStartAt) / 1000);
          const durationMinutes = Math.max(1, Math.round(totalSec / 60));
          // Séries preenchidas sem ✓ contam como feitas ao finalizar.
          const finalSets = finalizeFilledSets(sets);
          if (finalSets !== sets) setSets(finalSets);
          const exercisesCompleted = Object.values(finalSets).filter(arr => arr?.some(s => s.completed)).length;

          let totalVolumeKg = 0;
          let totalSets = 0;
          const setLogRows: any[] = [];

          if (user) {
            Object.entries(finalSets).forEach(([exIdxStr, arr]) => {
              const exIdx = Number(exIdxStr);
              const ex = exercises[exIdx];
              if (!ex) return;
               const exName = effectiveNameFor(ex);
              const muscle = exerciseDB.find((d) => d.nome.toLowerCase() === exName.toLowerCase())?.grupo_muscular || null;
              // Tipo estrutural da série vem do plano (reconhecimento vs trabalho).
              const plannedTypes = buildSetPlan(ex?.series, ex?.series2, ex?.reps, ex?.setScheme).map((p) => p.type);
              arr.forEach((s, i) => {
                if (!s.completed && !s.subRecords?.some(part => part.completed)) return;
                const reps = executedRepsForLog(s.reps) ?? 0;
                const weight = parseFloat(s.weight.replace(',', '.')) || 0;
                const rirRaw = (s.rir ?? '').trim();
                const rirNum = rirRaw === '' ? null : Number(rirRaw);
                totalSets += 1;
                // Volume total só soma séries de trabalho.
                if (logSetTypeFor(plannedTypes[i]) === 'work') totalVolumeKg += s.subRecords?.length ? subRecordVolume(s) : reps * weight;
                setLogRows.push({
                  ...methodLogFields(ex, s),
                  student_id: user.id,
                  exercise_name: normalizeExName(exName),
                  muscle_group: muscle,
                  set_number: i + 1,
                  reps: reps || null,
                  weight_kg: weight || null,
                  rpe: null,
                  // RIR é opcional: ausência grava null (desconhecido), nunca 0.
                  rir: rirNum != null && Number.isFinite(rirNum) ? rirNum : null,
                  camera_metrics: s.cameraMetrics ? { ...s.cameraMetrics, reps_salvas: reps } : null,
                  set_type: logSetTypeFor(plannedTypes[i]),
                  phase: phase ?? null,
                  day_name: dayName,
                });
              });
            });

          }

          try {
            if (user) {
              let finalSessionId = sessionId;

              const completedAt = new Date().toISOString();
              const finalSnapshot = progressionSnapshot ?? restoredSnapshot ?? activeSession?.session_state?.progressionRecommendations ?? null;
              const finalFields = {
                status: finishQualifies.current ? 'completed' : 'abandoned',
                completion_source: finishQualifies.current ? 'manual' : 'too_short',
                completed_at: completedAt,
                last_active_at: finishActivityAt.current ?? completedAt,
                duration_minutes: durationMinutes,
                exercises_completed: exercisesCompleted,
                total_exercises: exercises.length,
                avg_rpe: sessionRpe,
                total_volume_kg: totalVolumeKg || null,
                total_sets: totalSets,
                session_state: {
                  progressionRecommendations: finalSnapshot,
                  skippedExercises: missingByExercise(finalSets, exercises, (i) => effectiveNameFor(exercises[i]))
                    .map((m) => ({ exercise: normalizeExName(m.name), reason: skipReasons[m.exIdx] ?? null, missing_sets: m.missing, total_sets: m.total })),
                } as any,
              };
              let finalWrite;
              if (finalSessionId) {
                finalWrite = await writeWithFallback({
                  table: 'workout_sessions', op: 'update', matchId: finalSessionId, payload: finalFields,
                });
              } else {
                finalSessionId = crypto.randomUUID();
                finalWrite = await writeWithFallback({
                  table: 'workout_sessions',
                  op: 'insert',
                  payload: {
                    id: finalSessionId,
                    student_id: user.id,
                    plan_id: sessionPlanId,
                    day_name: dayName,
                    phase: phase ?? null,
                    started_at: new Date(sessionStartAt).toISOString(),
                    ...finalFields,
                  },
                });
              }
              if ('failed' in finalWrite && finalWrite.failed) throw new Error('Não foi possível guardar a finalização.');

              if (setLogRows.length > 0 && finalSessionId) {
                const logsWrite = await writeWithFallback({
                  table: 'exercise_set_logs',
                  op: 'upsert',
                  onConflict: 'session_id,student_id,exercise_name,set_number',
                  payload: setLogRows.map((r) => ({ ...r, id: crypto.randomUUID(), session_id: finalSessionId, performed_at: completedAt })),
                });
                if ('failed' in logsWrite && logsWrite.failed) throw new Error('Não foi possível guardar as séries.');
                await writeWithFallback({
                  table: 'student_events',
                  op: 'insert',
                  payload: {
                    id: crypto.randomUUID(),
                    student_id: user.id,
                    event_type: 'workout_load_logged',
                    metadata: { sets: setLogRows.length, session_id: finalSessionId },
                  },
                });
              }
              if (finalSessionId) {
                const finalResult = await writeWithFallback({ table: 'workout_sessions', op: 'update', matchId: finalSessionId, payload: finalFields });
                if ('failed' in finalResult && finalResult.failed) throw new Error('Não foi possível guardar a finalização.');
              }
              if (finishQualifies.current) await writeWithFallback({
                table: 'student_events',
                op: 'insert',
                payload: {
                  id: crypto.randomUUID(),
                  student_id: user.id,
                  event_type: 'workout_completed',
                  metadata: {
                    day_name: dayName,
                    duration_minutes: durationMinutes,
                    exercises_completed: exercisesCompleted,
                    session_rpe: sessionRpe,
                  },
                },
              });

              // Push aos admins (best-effort) — endpoint dedicado valida a sessão do próprio aluno
              try {
                if (finishQualifies.current) supabase.functions.invoke('notify-workout-completed', {
                  body: { session_id: finalSessionId ?? undefined },
                }).catch(() => {});
              } catch {}

              const finishedSummary = {
                id: finalSessionId,
                duration_minutes: durationMinutes,
                exercises_completed: exercisesCompleted,
                total_exercises: exercises.length,
                completed_at: completedAt,
                day_name: dayName,
                phase: phase ?? null,
              };
              if (finishQualifies.current) {
              const cachedRecent = await getCached<any[]>(`sessions:recent:${user.id}`) ?? [];
              await setCache(`sessions:recent:${user.id}`, [finishedSummary, ...cachedRecent.filter(row => row.id !== finalSessionId)].slice(0, 5));
              await setCache(`workout:last-finished:${user.id}`, finishedSummary);
              }
              inlineRest.cancel();
              clearActiveSession();
            }
          } catch (e) {
            console.error('Erro salvando sessão:', e);
            toast.error('Erro ao salvar sessão.');
            setIsFinishing(false);
            return;
          }


          if (finishQualifies.current) completeWorkout();
          setShortWorkoutOpen(false);
          setShowSessionRpe(false);
          if (finishQualifies.current) setSummary({ duration: totalSec, completed: exercisesCompleted });
          else navigate('/minha-area');
          setIsFinishing(false);
  };

  if (shouldShowWorkoutLoading(planLoading, !!exercise)) {
    return (
      <div className="student-workout-screen bg-background flex items-center justify-center">
        {sessionDialogs}
        <div className="w-full max-w-sm space-y-3 px-6">
          <Skeleton className="h-4 w-28" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-2/3" />
          <Skeleton className="h-12 w-full rounded-md" />
        </div>
      </div>
    );
  }

  if (!exercise) {
    const isOffline = typeof navigator !== 'undefined' && !navigator.onLine;
    return (
      <div className="student-workout-screen bg-background flex items-center justify-center">
        {sessionDialogs}
        <div className="text-center space-y-4 px-6 max-w-sm">
          {isOffline ? (
            <>
              <p className="font-semibold text-foreground">Você está sem internet</p>
              <p className="text-sm text-muted-foreground">
                Não foi possível carregar o treino agora. Assim que a conexão voltar, ele aparece automaticamente — seus registros feitos offline são salvos e sincronizados depois.
              </p>
            </>
          ) : (
            <p className="text-muted-foreground">Nenhum exercício encontrado.</p>
          )}
          <div className="flex items-center justify-center gap-2">
            <Button variant="secondary" onClick={() => window.location.reload()}>Tentar novamente</Button>
            <Button onClick={() => navigate(-1)}>Voltar</Button>
          </div>
        </div>
      </div>
    );
  }

  const workoutBlocks = exerciseBlocks(exercises);
  const completedBlocks = workoutBlocks.filter(b => b.indices.every(idx => {
    const arr = sets[idx] ?? [];
    return arr.length > 0 && arr.every(s => s.completed);
  })).length;

  return (
    <div className="student-workout-screen bg-background flex flex-col" data-testid="student-workout-screen">
      {debugViewport && <WorkoutViewportDebug />}
      {sessionDialogs}
      {/* Barra de progresso fina: exercícios/grupos concluídos. */}
      <div className="relative z-30 shrink-0 h-0.5 bg-secondary/60" data-testid="workout-progress">
        <div className="h-full bg-primary transition-[width] duration-300" style={{ width: `${workoutBlocks.length ? (completedBlocks / workoutBlocks.length) * 100 : 0}%` }} />
      </div>
      {zoomOpen && (
        <div className="fixed inset-0 z-[100] bg-black flex items-center justify-center">
          {hlsUrl ? (
            <video
              ref={zoomVideoRef}
              className="max-h-full max-w-full w-full h-full object-contain"
              muted
              autoPlay
              loop
              playsInline
              controls
              poster={posterUrl}
              onPlaying={() => setShowPlayFallback(false)}
            />
          ) : imageUrl ? (
            <img src={imageUrl} alt={selectedExerciseName} className="max-h-full max-w-full object-contain" />
          ) : null}
          <button
            type="button"
            onClick={() => setZoomOpen(false)}
            aria-label="Fechar"
            className="fixed right-4 z-[110] h-12 w-12 rounded-full bg-background/90 backdrop-blur border border-border/60 flex items-center justify-center shadow-lg touch-manipulation"
            style={{ top: 'calc(env(safe-area-inset-top, 0px) + 16px)' }}
          >
            <X className="h-6 w-6 text-foreground" />
          </button>
        </div>
      )}
      {restTimer && exerciseBlocks(exercises).find(block => block.indices.includes(restTimer.exIdx))?.indices.length === 2 && (
        <RestTimerOverlay
          timeLeft={restTimer.remaining}
          totalSeconds={restTimer.total}
          onClose={stopRestTimer}
          onAddTime={adjustRestTimer}
        />
      )}
      {groupFlow.pause && groupFlow.indices.length === 2 && (() => {
        const pause = groupFlow.pause;
        const target = exercises[pause.nextIndex];
        const peer = exercises[groupFlow.indices[0]];
        const isBiset = peer?.tipo_grupo === 'biset';
        const count = (sets[groupFlow.indices[0]] ?? []).length || buildSetPlan(peer?.series, peer?.series2, peer?.reps, peer?.setScheme).length || 3;
        const media = exerciseMedia[(target?.exercise ?? '').toUpperCase().trim()];
        const streamId = extractStreamVideoId((target as { video_embed?: string | null } | undefined)?.video_embed ?? media?.videoEmbed);
        const thumbnail = streamId
          ? `https://customer-vqfal80lir76xyf0.cloudflarestream.com/${streamId}/thumbnails/thumbnail.jpg?height=200`
          : ((target as { imagem_url?: string | null } | undefined)?.imagem_url ?? media?.imageUrl ?? null);
        const suggested = target?.targetLoadKg ? ` · carga sugerida ${String(target.targetLoadKg).replace('.', ',')} kg` : '';
        const isSwap = pause.kind === 'swap';
        return (
          <GroupTransitionOverlay
            groupLabel={isBiset ? 'BI-SET' : 'SUPERSET'}
            pause={pause}
            remaining={groupFlow.remaining}
            title={isSwap ? `Agora: ${target?.ordem_grupo ?? 'B'} — ${effectiveNameFor(target)}` : `Descanso do ${isBiset ? 'bi-set' : 'superset'}`}
            subtitle={isSwap
              ? `Série ${(pause.setIndex ?? 0) + 1} de ${count} · alvo ${target?.reps ?? ''} reps${suggested}`
              : `Próximo: ${target?.ordem_grupo ?? 'A'} — ${effectiveNameFor(target)} · Série ${(pause.setIndex ?? 0) + 1} de ${count}`}
            thumbnail={thumbnail}
            onSkip={groupFlow.skip}
            onAdd={groupFlow.adjust}
          />
        );
      })()}
      {groupFlow.finished && <GroupFinishedOverlay label={groupFlow.finished} />}
      <AlertDialog open={!!groupIntro} onOpenChange={open => { if (!open) dismissGroupIntro(); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{groupIntro?.tipo}</AlertDialogTitle>
            <AlertDialogDescription>
              {groupIntro?.tipo === 'Bi-set'
                ? `Bi-set: dois exercícios do mesmo músculo em sequência. Faça A e B com só ${groupIntro?.pausa ?? 0}s entre eles. Descanse ${groupIntro?.rest ?? 0}s só depois do B. Repita por ${groupIntro?.series ?? 3} séries.`
                : `Superset: faça A e B em sequência, com só ${groupIntro?.pausa ?? 0}s entre eles. Descanse ${groupIntro?.rest ?? 0}s só depois do B. Repita por ${groupIntro?.series ?? 3} séries.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogAction onClick={dismissGroupIntro}>Entendi</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <PhaseInfoSheet open={showPhaseInfo} onOpenChange={setShowPhaseInfo} phase={currentPhase} />
      {matchedExercise?.id && user && (
        <MachineAdjustSheet
          open={showAdjust}
          onOpenChange={setShowAdjust}
          exerciseId={activeExercise?.id || matchedExercise.id}
          exerciseName={selectedExerciseName}
          studentId={user.id}
          fields={activeExercise?.ajustes ?? matchedExercise.ajustes ?? []}
        />
      )}
      {user && exercise && (
        <ExerciseLoadHistorySheet
          open={showLoadHistory}
          onOpenChange={setShowLoadHistory}
          studentId={user.id}
          exerciseName={selectedExerciseName}
        />
      )}
      {summary && (
        <WorkoutSummaryShare
          dayName={dayName}
          durationSeconds={summary.duration}
          exercisesCompleted={summary.completed}
          totalExercises={exercises.length}
          phase={phase}
          onClose={() => { setSummary(null); navigate('/minha-area'); }}
        />
      )}

      <div className="student-workout-media absolute top-0 left-0 right-0 z-20 w-full bg-secondary/30 overflow-hidden" data-testid="workout-header" style={{ marginTop: 'env(safe-area-inset-top, 0px)' }}>
        {hlsUrl ? (
          <>
            <video
              key={streamVideoId ?? currentIndex}
              ref={videoRef}
              className="absolute inset-0 w-full h-full object-cover object-center pointer-events-none"
              muted
              autoPlay
              loop
              playsInline
              preload="auto"
              poster={posterUrl}
              onPlaying={() => setShowPlayFallback(false)}
              onTimeUpdate={(e) => { if (!e.currentTarget.paused) setShowPlayFallback(false); }}
            />
            {showPlayFallback && (
              <button
                type="button"
                onClick={handleManualPlay}
                aria-label="Reproduzir vídeo"
                data-testid="video-play-fallback"
                className="absolute inset-0 z-20 touch-manipulation"
              >
                {!navigator.onLine && (
                  <span className="absolute inset-x-4 bottom-4 rounded-lg bg-background/85 px-3 py-2 text-center text-xs text-foreground backdrop-blur">
                    Este vídeo precisa de internet. O treino continua normalmente.
                  </span>
                )}
                <span className="absolute bottom-3 right-3 h-8 w-8 rounded-full bg-background/60 backdrop-blur flex items-center justify-center">
                  <Play className="h-4 w-4 ml-0.5 text-foreground" />
                </span>
              </button>
            )}
          </>
        ) : imageUrl || loopUrl ? (
          <ExerciseLoopMedia loopUrl={loopUrl} imageUrl={imageUrl} alt={selectedExerciseName} className="w-full h-full object-cover object-center" imgProps={{ loading: 'eager' }} />
        ) : (
          <div className="w-full h-full flex items-center justify-center">
            <span className="text-muted-foreground text-sm">Sem mídia disponível</span>
          </div>
        )}

        <div className="absolute inset-0 bg-gradient-to-t from-background via-transparent to-transparent pointer-events-none" />

        <Button variant="ghost" size="icon" aria-label="Voltar para o início" onClick={() => navigate('/minha-area')} className="absolute top-3 left-3 z-30 h-9 w-9 rounded-full bg-background/80 backdrop-blur flex items-center justify-center">
          <ArrowLeft className="h-5 w-5 text-foreground" />
        </Button>

        <div className="absolute top-3 right-3 z-30 flex items-center gap-2">
          <span className="bg-background/80 backdrop-blur rounded-full px-2.5 py-1 text-xs font-mono font-semibold text-primary tabular-nums flex items-center gap-1">
            <Clock className="h-3 w-3" />
            {formatElapsed(elapsedSeconds)}
          </span>
          <span className="bg-background/80 backdrop-blur rounded-full px-3 py-1 text-xs font-medium text-foreground">{(() => { const blocks = exerciseBlocks(exercises); const bi = blocks.findIndex(b => b.indices.includes(currentIndex)); return `${bi + 1}/${blocks.length}`; })()}</span>
        </div>

        <div className="absolute bottom-0 left-0 right-0 p-3 z-30">
          <div className="flex items-start justify-between gap-2">
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 mb-1 flex-wrap">
                <p className="text-[10px] uppercase tracking-widest text-primary font-semibold" style={{ textShadow: '0 1px 4px rgba(0,0,0,0.6)' }}>{activeExercise?.grupo_muscular || dayName}</p>
              </div>
              <h1 data-no-translate className="text-lg font-bold text-foreground leading-tight line-clamp-1" style={{ textShadow: '0 1px 6px rgba(0,0,0,0.7)' }}>{selectedExerciseName}</h1>
              {exercise.description && (
                <button
                  type="button"
                  onClick={() => setDescriptionOpen(true)}
                  className="mt-1 text-left"
                  aria-label="Ver descrição completa"
                >
                  <span className="text-xs text-foreground/85 leading-snug line-clamp-1" style={{ textShadow: '0 1px 4px rgba(0,0,0,0.6)' }}>{exercise.description.trim()}</span>
                  <span className="text-xs text-primary font-semibold">Ver mais</span>
                </button>
              )}
            </div>
            <div className="relative z-10 shrink-0 mt-1 flex flex-col items-end gap-1.5">
              {exercise.variation && (
                <button
                  type="button"
                  onClick={toggleVariation}
                  className={`touch-manipulation rounded-full px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider backdrop-blur transition-colors ${effectiveShowingVariation ? 'bg-primary text-primary-foreground' : 'bg-background/80 text-foreground border border-border/50'}`}
                >
                  {effectiveShowingVariation ? 'Original' : 'Variação'}
                </button>
              )}
              {(hlsUrl || imageUrl) && (
                <button
                  type="button"
                  onClick={() => setZoomOpen(true)}
                  aria-label="Ampliar vídeo"
                  className="touch-manipulation rounded-full px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider backdrop-blur bg-background/80 text-foreground border border-border/50 flex items-center gap-1"
                >
                  <Maximize2 className="h-3 w-3" />
                  Zoom
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Degradê na borda inferior do vídeo: o conteúdo que rola "some" sob ele. */}
      <div
        className="absolute left-0 right-0 h-12 z-20 pointer-events-none bg-gradient-to-b from-transparent to-background"
        style={{ top: 'calc(var(--workout-media-h) + env(safe-area-inset-top, 0px) - 48px)' }}
        aria-hidden
      />
      {/* Área rolável: chips em diante, com espaço no topo igual à altura do vídeo fixo. */}
      <div className="relative z-0 flex-1 min-h-0 flex flex-col overflow-hidden" style={{ paddingTop: 'var(--workout-media-h)' }}>
      {/* Só o selo do método (ex.: Cluster, Rest-pause). O resumo de séries, o RIR e o descanso não aparecem mais aqui. */}
      {(() => {
        const method = (exercise as { method?: { slug: string; params?: Record<string, string | number> } }).method;
        return method?.slug ? (
          <div className="shrink-0 px-4 pt-0.5 flex items-center justify-center gap-1.5">
            <MethodBadge method={method} dayExercises={exercises} className="py-1" />
          </div>
        ) : null;
      })()}

      {groupFlow.indices.length === 2
        ? <div className="shrink-0 px-4 pt-1.5"><WorkoutGroupTabs exercises={exercises} indices={groupFlow.indices} currentIndex={currentIndex} sets={sets} onSelect={setCurrentIndex} nameOf={effectiveNameFor} variationOf={isVariationActive} onSplit={splitCurrentGroup} /></div>
        : currentSets.length > 0 && <p className="shrink-0 pt-1.5 text-[13px] text-foreground text-center font-medium" data-testid="set-indicator">Série {Math.min(currentSets.length, (currentSets.findIndex(s => !s.completed) + 1) || currentSets.length)} de {currentSets.length}</p>}
      <div className="shrink-0 px-4 py-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden [&_button]:text-[11px] [&_button]:py-1">
        <div className="flex items-center gap-1.5 flex-nowrap w-max mx-auto">
          <button
            type="button"
            onClick={() => setShowPhaseInfo(true)}
            className="inline-flex items-center gap-1 rounded-full bg-primary/10 border border-primary/25 px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-wider text-primary hover:bg-primary/15 transition-colors whitespace-nowrap"
          >
            <Info className="h-3 w-3" />
            {PHASE_SHORT_LABELS[currentPhase]}
          </button>
          {user && exercise && (
            <button
              type="button"
              onClick={() => setShowLoadHistory(true)}
              className="inline-flex items-center gap-1 rounded-full bg-accent/15 border border-accent/30 px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-wider text-foreground hover:bg-accent/25 transition-colors whitespace-nowrap"
            >
              <BarChart3 className="h-3 w-3" />
              Cargas
            </button>
          )}
          {matchedExercise?.id && user && (
            <button
              type="button"
              onClick={() => setShowAdjust(true)}
              className="inline-flex items-center gap-1 rounded-full bg-secondary/70 border border-border/60 px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-wider text-foreground hover:bg-secondary transition-colors whitespace-nowrap"
            >
              <Settings2 className="h-3 w-3" />
              Ajuste
            </button>
          )}
          {user && (
            <button
              type="button"
              onClick={() => setShowVideoCapture(true)}
              className="inline-flex items-center gap-1 rounded-full bg-primary/10 border border-primary/30 px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-wider text-primary hover:bg-primary/20 transition-colors whitespace-nowrap"
            >
              <Camera className="h-3 w-3" />
              Execução
            </button>
          )}
          {user && exercise && (
            <PainChip active={!!painFor(effectiveNameFor(exercise))} onClick={() => setShowPain(true)} />
          )}
        </div>

      </div>
      {user && exercise && painFor(effectiveNameFor(exercise)) && (
        <PainStrip entry={painFor(effectiveNameFor(exercise))!} onEdit={() => setShowPain(true)} />
      )}
      {user && exercise && (
        <PainReportSheet
          open={showPain}
          onOpenChange={setShowPain}
          exerciseName={effectiveNameFor(exercise)}
          muscleGroup={(matchedVariation ?? matchedExercise)?.grupo_muscular}
          initial={painFor(effectiveNameFor(exercise))}
          onSave={(region, intensity) => savePain(effectiveNameFor(exercise), region, intensity)}
        />
      )}
      <SetVideoStrip
        exerciseName={selectedExerciseName}
        requested={recordDefaultOn(setVideo.requestedKeys, selectedExerciseName)}
        feedback={setVideo.feedbackFor(selectedExerciseName)}
        uploadLabel={uploadStatusLabel(videoQueueState, typeof navigator === 'undefined' ? true : navigator.onLine)}
      />
      <div className="shrink-0 mx-4 grid grid-cols-[32px_1fr_1fr_44px] gap-1.5 px-2 pb-1.5 border-b border-border" data-testid="workout-table-header">
        <span className="text-[10px] uppercase text-muted-foreground font-semibold text-center">Série</span>
        <span className="text-[10px] uppercase text-muted-foreground font-semibold text-center">Carga (kg)</span>
        <span className="text-[10px] uppercase text-muted-foreground font-semibold text-center">Reps</span>
        <span className="text-[10px] uppercase text-muted-foreground font-semibold text-center">✓</span>
      </div>
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 pt-2 pb-3" data-testid="workout-set-list">
        <div className="space-y-2">
          {(() => {
            const nextPendingIndex = currentSets.findIndex((s) => !s.completed);
            const repCameraConfig = user && repCameraSupported() ? cameraModeFor(selectedExerciseName, premiumCamera) : null;
            const canRecordForCoach = !!user && setRecorderSupported();
            const coachAskedVideo = recordDefaultOn(setVideo.requestedKeys, selectedExerciseName);
            return currentSets.map((set, i) => {
            const planned = setPlan[i];
            const plannedType = planned?.type ?? 'work';
            const isRecognition = plannedType === 'recognition';
            const isPrepType = plannedType !== 'work';
            const isNextPending = i === nextPendingIndex && (!inlineRest.rest || inlineRest.rest.exIdx !== currentIndex);
            const restProps = groupFlow.indices.length === 2 ? undefined : { exIdx: currentIndex, rest: inlineRest.rest, completion: inlineRest.completion, next: isNextPending, onAdd: inlineRest.adjust, onSkip: () => inlineRest.skip() };
            if (methodOnSet(exercise, i, currentSets.length, isPrepType)) return <MethodSetRows key={i} exercise={exercise} set={set} index={i} count={currentSets.length} finalWork={i === finalWorkingSetIndex(currentSets.map((_, idx) => setPlan[idx]?.type ?? 'work'))} recognition={isRecognition} setType={plannedType} restPresentation={restProps} disabled={!!groupFlow.pause || (groupFlow.indices.length === 2 && !set.completed && (sets[currentIndex] ?? []).slice(0, i).some(prior => !prior.completed))} targetReps={planned?.reps} weightPlaceholder={studentWeightPlaceholder(i + 1, previousSets, loadTarget, recommendation, setTypeCtx[i])} onChange={entry => changeMethodSet(i, entry)} onComplete={entry => completeMethodSet(i, entry)} onFieldFocus={() => onSetFieldFocus(i)} rowKey={`${currentIndex}-${i}`} />;
            const repsPlaceholder = planned?.reps || exercise?.reps || 'reps';
            const repsRequired = requiresExecutedReps(selectedExerciseName, repsPlaceholder);
            const repsMissing = repsRequired && executedRepsInteger(set.reps) == null;
            return (
              <WorkoutSetCard key={i} index={i} exIdx={currentIndex} {...restProps} done={!!set.completed} className={set.completed ? 'bg-secondary/40' : isRecognition ? 'bg-accent/10' : 'bg-secondary/50'}>
                {showSetTypes && (
                  <div className={`px-2 pt-1.5 -mb-1 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider ${SET_TYPE_TEXT_CLASS[plannedType]}`} data-testid="set-type-label">
                    {SET_TYPE_LABEL[plannedType]}
                    {planned?.reps && <span className="normal-case tracking-normal font-medium text-muted-foreground">· {planned.reps} reps</span>}
                  </div>
                )}
                <div className="grid grid-cols-[32px_1fr_1fr_44px] gap-1.5 items-center p-2" data-set-row={`${currentIndex}-${i}`}>
                  <div className="flex flex-col items-center justify-center">
                    <span className={`text-sm font-bold text-center leading-none ${isNextPending ? 'text-primary' : 'text-foreground'}`}>{i + 1}</span>
                    {isNextPending && groupFlow.indices.length !== 2 && <span className="text-[8px] font-bold text-primary mt-1">AGORA</span>}
                    {isPrepType && <span className={`text-[8px] uppercase tracking-wider font-semibold mt-0.5 ${SET_TYPE_TEXT_CLASS[plannedType]}`}>{SET_TYPE_TAG[plannedType]}</span>}
                  </div>
                  <div className="flex items-center gap-0.5 min-w-0">
                    <button type="button" aria-label={`Série ${i + 1} diminuir carga`} disabled={set.completed} onClick={() => stepSetValue(i, 'weight', -2.5)} className="h-11 w-6 shrink-0 rounded-md text-muted-foreground hover:text-foreground hover:bg-background/60 disabled:opacity-30 text-xs font-bold touch-manipulation">−</button>
                    <Input ref={(el) => { setWeightRefs.current[i] = el; }} data-set-field="weight" type="text" inputMode="decimal" value={set.weight} onChange={(e) => updateSet(i, 'weight', e.target.value)} onFocus={(e) => { e.currentTarget.scrollIntoView({ block: 'center', behavior: 'smooth' }); onSetFieldFocus(i); }} placeholder={studentWeightPlaceholder(i + 1, previousSets, loadTarget, recommendation, setTypeCtx[i])} className="h-11 text-center bg-background/50 border-border/50 min-w-0 px-1" disabled={set.completed} />
                    <button type="button" aria-label={`Série ${i + 1} aumentar carga`} disabled={set.completed} onClick={() => stepSetValue(i, 'weight', 2.5)} className="h-11 w-6 shrink-0 rounded-md text-muted-foreground hover:text-foreground hover:bg-background/60 disabled:opacity-30 text-xs font-bold touch-manipulation">+</button>
                  </div>
                  <div className="flex items-center gap-0.5 min-w-0">
                    <button type="button" aria-label={`Série ${i + 1} diminuir reps`} disabled={set.completed} onClick={() => stepSetValue(i, 'reps', -1)} className="h-11 w-6 shrink-0 rounded-md text-muted-foreground hover:text-foreground hover:bg-background/60 disabled:opacity-30 text-xs font-bold touch-manipulation">−</button>
                    <Input data-no-translate data-set-field="reps" aria-label={`Série ${i + 1} repetições`} type="text" inputMode="numeric" value={set.reps} onChange={(e) => updateSet(i, 'reps', e.target.value)} onFocus={(e) => { e.currentTarget.scrollIntoView({ block: 'center', behavior: 'smooth' }); onSetFieldFocus(i); }} placeholder={repsPlaceholder} className="h-11 text-center bg-background/50 border-border/50 min-w-0 px-1" disabled={set.completed} />
                    <button type="button" aria-label={`Série ${i + 1} aumentar reps`} disabled={set.completed} onClick={() => stepSetValue(i, 'reps', 1)} className="h-11 w-6 shrink-0 rounded-md text-muted-foreground hover:text-foreground hover:bg-background/60 disabled:opacity-30 text-xs font-bold touch-manipulation">+</button>
                    {repCameraConfig && (repsRequired || repCameraConfig.kind === 'timed') && !set.completed && i === nextPendingIndex && (
                      <button type="button" aria-label={`Contar série ${i + 1} com câmera`} title="Contar com câmera" onClick={() => {
                        // Prancha (tempo): a tela de tempo da correção, aberta pelo mesmo botão de câmera.
                        if (repCameraConfig.kind === 'timed') {
                          if (!navigator.onLine) { toast.error('A correção da prancha precisa de internet.'); return; }
                          setLiveCorrectionTarget({ exIdx: currentIndex, setIdx: i });
                          setLiveCorrectionName(selectedExerciseName);
                          return;
                        }
                        primeRepVoice(user?.id, repCameraConfig.kind === 'rule' && repCameraConfig.corrections);
                        setRepCamera({ exIdx: currentIndex });
                      }} className="h-11 w-9 shrink-0 rounded-md bg-primary/15 border border-primary/40 text-primary flex items-center justify-center touch-manipulation" data-testid="rep-camera-button">
                        <Camera className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                  <Button size="icon" aria-label={`Confirmar série ${i + 1}`} title={repsMissing ? 'Coloca quantas repetições fez' : undefined} disabled={!set.completed && repsMissing} variant="outline" className={`h-11 w-11 mx-auto rounded-full ${set.completed ? 'bg-chart-3/15 border-chart-3/50 text-chart-3 hover:bg-chart-3/20 hover:text-chart-3' : isNextPending ? 'border-primary/40 text-primary' : ''}`} onClick={() => toggleSetComplete(i)}>
                    <Check className="h-4 w-4" />
                  </Button>
                </div>
                {/* Exercício sem contagem pela câmera: só grava a série para o coach. */}
                {canRecordForCoach && !(repCameraConfig && repCameraConfig.kind !== 'timed' && repsRequired) && !set.completed && i === nextPendingIndex && (
                  <button type="button" onClick={() => setRecordOnly({ exIdx: currentIndex, setIdx: i })} className={`mx-2 mb-2 flex h-9 w-[calc(100%-1rem)] items-center justify-center gap-1.5 rounded-md border text-xs font-semibold touch-manipulation ${coachAskedVideo ? 'border-[#FF9F1C] bg-[#FF9F1C]/15 text-[#FF9F1C]' : 'border-border/60 text-muted-foreground'}`} data-testid="set-video-button">
                    <Video className="h-3.5 w-3.5" /> Gravar para o coach
                  </button>
                )}
                {set.completed && i === finalWorkingSetIndex(currentSets.map((_, idx) => setPlan[idx]?.type ?? 'work')) && <FinalSetRir value={set.rir} onChange={v => updateSet(i, 'rir', v)} />}
              </WorkoutSetCard>
            );

            });
          })()}
        </div>
        <StudentLoadSummaryCard previousLine={previousLine} suggestionLine={suggestionLine} perSet={loadTarget.perSet} />
      </div>
      </div>

      <Sheet open={descriptionOpen} onOpenChange={setDescriptionOpen}>
        <SheetContent side="bottom" className="max-h-[80dvh] overflow-y-auto rounded-t-2xl">
          <SheetHeader><SheetTitle>{selectedExerciseName}</SheetTitle></SheetHeader>
          <div className="space-y-3 pt-2">
            {exercise.description && (
              <p className="text-sm text-muted-foreground whitespace-pre-wrap">{exercise.description}</p>
            )}
            {methodExplanation(exercise).map((line, i) => (
              <p key={i} className="text-sm text-foreground bg-primary/10 border border-primary/25 rounded-lg p-3">{line}</p>
            ))}
          </div>
        </SheetContent>
      </Sheet>

      {repCamera && user && exercise && repCamera.exIdx === currentIndex && (() => {
        const cfg = cameraModeFor(selectedExerciseName, premiumCamera);
        if (!cfg || cfg.kind === 'timed' || !currentSets.length) return null;
        const planSecs = parseInt(String(exercise.pause ?? '').match(/(\d+)/)?.[1] ?? '60', 10);
        const inGroup = groupFlow.indices.length === 2;
        const types = setPlan.map((p) => p.type);
        // As séries como o treino as tem agora: carga pré-preenchida, meta e descanso de cada uma.
        const cameraSets = currentSets.map((s, i) => {
          const targetLabel = setPlan[i]?.reps || exercise.reps || null;
          return {
            completed: !!s.completed,
            countable: requiresExecutedReps(selectedExerciseName, targetLabel ?? '') && !methodOnSet(exercise, i, currentSets.length, (types[i] ?? 'work') !== 'work'),
            reps: s.reps ?? '',
            weight: (s.weight ?? '').trim() || assumedSetValues(i).weight,
            targetLabel,
            typeLabel: SET_TYPE_LABEL[types[i] ?? 'work'],
            restSeconds: inGroup ? planSecs : restAfterSet({ setTypes: types, setIndex: i, planPauseSeconds: planSecs, method: exercise.method }).seconds,
          };
        });
        const blocks = exerciseBlocks(exercises);
        const nextBlock = blocks[blocks.findIndex((b) => b.indices.includes(currentIndex)) + 1];
        const nextEx = nextBlock ? exercises[nextBlock.indices[0]] : null;
        const nextName = nextEx ? effectiveNameFor(nextEx) : '';
        const nextPlan = nextEx ? buildSetPlan(nextEx.series, nextEx.series2, nextEx.reps, nextEx.setScheme) : [];
        const nextMode = cameraModeFor(nextName, premiumCamera);
        const nextCamera = !!nextEx && nextBlock.indices.length === 1 && !!nextMode && nextMode.kind !== 'timed'
          && Array.from({ length: nextPlan.length || 3 }).some((_, i) => requiresExecutedReps(nextName, nextPlan[i]?.reps || nextEx.reps || '') && !methodOnSet(nextEx, i, nextPlan.length || 3, (nextPlan[i]?.type ?? 'work') !== 'work'));
        const rest = inlineRest.rest && inlineRest.rest.exIdx === currentIndex ? inlineRest.rest : null;
        return (
          <React.Suspense fallback={null}>
            <RepCounterScreen
              key={repCamera.exIdx}
              studentId={user.id}
              exerciseName={selectedExerciseName}
              mode={cfg}
              depthLevel={cameraDepthLevel}
              sets={cameraSets}
              rest={rest ? { remaining: rest.remaining, total: rest.total, setIndex: rest.setIndex, label: rest.label } : null}
              nextExercise={nextEx ? { name: nextName, camera: nextCamera } : null}
              onClose={() => setRepCamera(null)}
              onCameraDenied={(message) => { setRepCamera(null); toast.error(message); }}
              onSave={(setIdx, result) => {
                // Mesmo caminho do ✓ manual: valida, grava a sessão e inicia o descanso.
                toggleSetComplete(setIdx, result);
                // Bi-set/superset: a transição do grupo assume, como antes.
                if (inGroup) { setRepCamera(null); toast.success('Série salva'); }
              }}
              onCorrect={correctCameraSet}
              record={setRecorderSupported() ? {
                requested: recordDefaultOn(setVideo.requestedKeys, selectedExerciseName),
                status: uploadStatusLabel(videoQueueState, navigator.onLine),
                onVideo: (setIdx, video, repMarks) => saveSetVideo(currentIndex, setIdx, selectedExerciseName, types[setIdx] ?? 'work', video, repMarks),
              } : undefined}
              // Carga mudada na câmera: mesma linha da lista (só enquanto a série não foi confirmada).
              onWeightChange={(setIdx, value) => { if (!currentSets[setIdx]?.completed) updateSet(setIdx, 'weight', value); }}
              onRestSkip={() => inlineRest.skip()}
              onRestAdd={inlineRest.adjust}
              onNextExercise={() => {
                if (!nextBlock) return;
                if (blockPartialOnLeave(currentIndex)) return;
                confirmFilledOnLeave(currentIndex);
                primeRepVoice(user.id, nextMode?.kind === 'rule' && nextMode.corrections);
                setCurrentIndex(nextBlock.indices[0]);
                setRepCamera(nextCamera ? { exIdx: nextBlock.indices[0] } : null);
              }}
            />
          </React.Suspense>
        );
      })()}
      {recordOnly && user && exercise && recordOnly.exIdx === currentIndex && (
        <React.Suspense fallback={null}>
          <SetVideoRecorderScreen
            exerciseName={selectedExerciseName}
            setNumber={recordOnly.setIdx + 1}
            typeLabel={SET_TYPE_LABEL[setPlan[recordOnly.setIdx]?.type ?? 'work']}
            requested={recordDefaultOn(setVideo.requestedKeys, selectedExerciseName)}
            onClose={() => setRecordOnly(null)}
            onCameraDenied={(message) => { setRecordOnly(null); toast.error(message); }}
            onSend={(video) => {
              saveSetVideo(recordOnly.exIdx, recordOnly.setIdx, selectedExerciseName, setPlan[recordOnly.setIdx]?.type ?? 'work', video, null);
              setRecordOnly(null);
              toast.success('Vídeo guardado. Vai para o coach em segundo plano.');
            }}
          />
        </React.Suspense>
      )}
      {liveCorrectionName && user && (
        <React.Suspense fallback={null}>
          <LiveCorrectionScreen
            studentId={user.id}
            exerciseName={liveCorrectionName}
            voiceDiagnostic={canSeeVoiceDiagnostic(user.id, isAdmin)}
            targetReps={liveCorrectionTarget ? parseTargetReps(setPlan[liveCorrectionTarget.setIdx]?.reps) : null}
            onClose={() => { setLiveCorrectionName(null); setLiveCorrectionTarget(null); }}
            targetSetLabel={liveCorrectionTarget ? `Série ${liveCorrectionTarget.setIdx + 1}` : undefined}
            onSaveToSet={liveCorrectionTarget ? (completeReps) => {
              const { exIdx, setIdx } = liveCorrectionTarget;
              setSets((prev) => {
                const current = [...(prev[exIdx] || [])];
                if (!current[setIdx]) return prev;
                current[setIdx] = { ...current[setIdx], reps: String(completeReps) };
                const next = { ...prev, [exIdx]: current };
                syncLocalActiveSession(next, currentIndex);
                return next;
              });
            } : undefined}
          />
        </React.Suspense>
      )}
      <Dialog open={showVideoCapture} onOpenChange={setShowVideoCapture}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              <Camera className="h-4 w-4 text-primary" />
              Vídeo de execução
            </DialogTitle>
          </DialogHeader>
          <p className="text-xs text-muted-foreground -mt-1">
            Grave um clipe curto (até 60s) do exercício{' '}
            <span className="font-semibold text-foreground">{selectedExerciseName}</span>{' '}
            para o Fabiew revisar.
          </p>
          {user && (
            <ExerciseVideoCapture
              studentId={user.id}
              sessionId={sessionId}
              exerciseName={selectedExerciseName}
              exerciseId={activeExercise?.id ?? matchedExercise?.id ?? null}
            />
          )}
        </DialogContent>
      </Dialog>

      <div className="student-workout-footer relative shrink-0 z-50 bg-background/95 backdrop-blur border-t border-border px-3 pt-2" data-testid="workout-footer">
        <RestOffscreenIndicator rest={inlineRest.rest} footer onReveal={() => { if (inlineRest.rest) { confirmFilledOnLeave(currentIndex); setCurrentIndex(inlineRest.rest.exIdx); } }} />
        <div className="flex items-center justify-between gap-2">
          <Button variant="outline" className="flex-1 h-11 whitespace-nowrap" onClick={() => { confirmFilledOnLeave(currentIndex); const blocks = exerciseBlocks(exercises); const i = blocks.findIndex(b => b.indices.includes(currentIndex)); setCurrentIndex(blocks[Math.max(0, i - 1)].indices[0]); }} disabled={exerciseBlocks(exercises)[0]?.indices.includes(currentIndex)}>
            <ChevronLeft className="h-4 w-4 mr-1 shrink-0" />
            Anterior
          </Button>
          {!exerciseBlocks(exercises).at(-1)?.indices.includes(currentIndex) ? (
            <Button className={`flex-[2] h-11 min-w-0 ${inlineRest.completion?.exIdx === currentIndex && currentSets.every(s => s.completed) && !inlineRest.rest ? 'workout-rest-pulse ring-2 ring-primary/50' : ''}`} onClick={() => { if (blockPartialOnLeave(currentIndex)) return; confirmFilledOnLeave(currentIndex); const blocks = exerciseBlocks(exercises); const i = blocks.findIndex(b => b.indices.includes(currentIndex)); setCurrentIndex(blocks[Math.min(blocks.length - 1, i + 1)].indices[0]); }}>
              <span className="flex items-center min-w-0 gap-0.5">
                <span className="shrink-0">Próximo:</span>
                <span className="truncate font-normal opacity-90">{(() => {
                // Dentro de um grupo, "Próximo" mostra o que vem de fato:
                // na aba A → B; na aba B → A na série seguinte (ou o exercício depois do grupo).
                if (groupFlow.indices.length === 2) {
                  const [ga, gb] = groupFlow.indices;
                  if (currentIndex === ga) return `B · ${effectiveNameFor(exercises[gb])}`;
                  const count = (sets[ga] ?? []).length;
                  const pending = Array.from({ length: count }, (_, i) => i).find(i => !sets[ga]?.[i]?.completed || !sets[gb]?.[i]?.completed);
                  if (pending !== undefined && pending < count - 1) return `A · Série ${pending + 2}`;
                  const blocks = exerciseBlocks(exercises);
                  const bi = blocks.findIndex(bl => bl.indices.includes(currentIndex));
                  return effectiveNameFor(exercises[blocks[bi + 1]?.indices[0] ?? -1]);
                }
                const blocks = exerciseBlocks(exercises);
                const i = blocks.findIndex(b => b.indices.includes(currentIndex));
                const next = blocks[Math.min(blocks.length - 1, i + 1)];
                return effectiveNameFor(exercises[next.indices[0]]);
              })()}</span>
                <ChevronRight className="h-4 w-4 ml-0.5 shrink-0" />
              </span>
            </Button>
          ) : (
            <Button className="flex-[2] h-11" disabled={isFinishing} onClick={() => void requestWorkoutFinish()}>
              Finalizar
              <Check className="h-4 w-4 ml-1" />
            </Button>
          )}
        </div>
      </div>

      <MissingSetsDialog
        open={!!missingItems}
        items={missingItems ?? []}
        reasons={skipReasons}
        onReason={(exIdx, reason) => setSkipReasons((prev) => ({ ...prev, [exIdx]: reason }))}
        onFill={(exIdx) => { setMissingItems(null); setCurrentIndex(exIdx); }}
        onBack={() => setMissingItems(null)}
        onFinish={() => void continueWorkoutFinish()}
        busy={isFinishing}
      />

      <AlertDialog open={shortWorkoutOpen} onOpenChange={setShortWorkoutOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Treino muito curto — não vai contar.</AlertDialogTitle>
            <AlertDialogDescription>Registre pelo menos 3 séries para contabilizar. O treino também precisa ter pelo menos 10 minutos de atividade.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isFinishing}>Continuar treinando</AlertDialogCancel>
            <AlertDialogAction disabled={isFinishing} onClick={() => void finishWorkout(null)}>Sair sem contar</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <SessionRpeDialog
        open={showSessionRpe}
        onOpenChange={(open) => {
          if (!isFinishing) setShowSessionRpe(open);
        }}
        isSaving={isFinishing}
        onConfirm={finishWorkout}
      />
    </div>
  );
};

/** Remonta a tela a cada navegação (ex.: "Continuar" o treino de outro dia). */
const TreinoExecucao = () => {
  const location = useLocation();
  return <TreinoExecucaoInner key={location.key} />;
};

export default TreinoExecucao;
