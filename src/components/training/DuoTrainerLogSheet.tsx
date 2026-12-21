import { isFilledUnconfirmed } from '@/lib/filledSetAutoConfirm';
import { MethodExerciseCard } from './MethodExerciseCard';
import { optionalRirValue } from '@/lib/finalWorkingSetRir';
import { useInlineWorkoutRest } from '@/hooks/useInlineWorkoutRest';
import { RestOffscreenIndicator } from './WorkoutSetCard';
import { exerciseBlocks, seriesMethod, methodLogFields, type MethodSetEntry } from '@/lib/workoutExecutionMethods';
import type { GroupPause } from '@/hooks/useWorkoutGroupFlow';
import { getSafeWorkoutDays } from '@/lib/planMigrationUtils';
import React, { useEffect, useState, useMemo } from 'react';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from '@/components/ui/sheet';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Loader2, Dumbbell, Check, Timer, X, Users, UserPlus, Play, Plus, Save, ListOrdered } from 'lucide-react';
import { DndContext, closestCenter, type DragEndEvent } from '@dnd-kit/core';
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';
import { parseTrainingSections, type ParsedTrainingDay } from '@/lib/trainingResultParser';
import { useRestTimer } from '@/hooks/useRestTimer';
import ExerciseLogCard from './ExerciseLogCard';
import type { ParsedExercise } from '@/lib/trainingResultParser';
import { 
  ExerciseNamePicker, 
  HistoryPopover,
  SortableExerciseRow,
  useExerciseDndSensors,
} from './TrainerLogSheet';
import {
  normalizeExName, 
  buildSetPlan, 
  makeDaySignature, 
  loadDraft, 
  saveDraft, 
  draftKey,
  parsePauseSeconds
} from './TrainerLogSheetUtils';
import { useAuth } from '@/contexts/AuthContext';
import { useAdminTrainerSession } from '@/contexts/AdminTrainerSessionContext';
import { useSessionProgression } from '@/hooks/useSessionProgression';
import { readProgressionSnapshot, type ProgressionSnapshot, getRecommendationFor } from '@/lib/sessionProgression';
import { resolveCurrentTrainingPhase } from '@/lib/currentPhase';
import { persistSessionDayEditsToPlan } from '@/lib/sessionPlanPersistence';
import { isPrefillOnlySet } from '@/lib/setLoadPrefill';
import { adminPrefillSets } from '@/lib/adminSetLoadPrefill';
import { restoreSessionVariation, toggleSessionVariation } from '@/lib/sessionVariation';
import { EMPTY_LAST_LOAD, fetchExerciseLastLoad } from './exerciseLastLoad';
import { isPreparationLogSetType, kindToSetType, SET_TYPE_BADGE_CLASS, SET_TYPE_LABEL, SET_TYPE_TAG } from '@/lib/setTypes';
import { executedRepsForLog, repsInputValue, requiresExecutedReps, sanitizeResumedSetReps } from '@/lib/setRepsInput';
import {
  buildExerciseUids,
  makeExerciseUid,
  reorderExercisesByUid,
} from '@/lib/sessionExerciseOrder';


import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';

interface Props {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  studentAId: string;
  planA: any;
}

interface StudentSessionState {
  studentId: string;
  nome: string;
  days: ParsedTrainingDay[];
  activeDayIdx: number;
  state: Record<number, any>;
  plan: any;
  loading: boolean;
  snapshot?: ProgressionSnapshot | null;
  phase?: import('@/lib/trainingPhase').TrainingPhase | null;
  /** Identidade estável por exercício (key React + id do sortable). */
  uids: string[];
  orderDirty?: boolean;
  savingOrder?: boolean;
}

export const DuoTrainerLogSheet: React.FC<Props> = ({ open, onOpenChange, studentAId, planA }) => {
  const { user } = useAuth();
  const { active, finish, cancel, setPairedStudent, patchSessionState, remoteRev } = useAdminTrainerSession();
  const [studentA, setStudentA] = useState<StudentSessionState | null>(null);
  const [studentB, setStudentB] = useState<StudentSessionState | null>(null);
  // Outro aparelho mexeu na sessão: recarrega os registros dos dois alunos.
  useEffect(() => {
    if (!remoteRev) return;
    setStudentA((s) => (s ? { ...s, loading: true } : s));
    setStudentB((s) => (s ? { ...s, loading: true } : s));
  }, [remoteRev]);
  const [allStudents, setAllStudents] = useState<{ user_id: string; nome: string }[]>([]);
  const [selectingStudentB, setSelectingStudentB] = useState(false);
  const [studentBQuery, setStudentBQuery] = useState('');
  const [exercisesList, setExercisesList] = useState<any[]>([]);
  const dndSensors = useExerciseDndSensors();
  const { restTimer, startTimer: setRestTimer, stopTimer, adjustTimer, setTimerExerciseIndex } = useRestTimer();

  const [restSlot, setRestSlot] = useState<'A' | 'B' | null>(null);
  const startRestFor = (slot: 'A' | 'B') => (secs: number, exIdx: number) => {
    setRestSlot(slot);
    setRestTimer(secs, exIdx);
  };
  const sessionId = active?.id || '';
  const inlineRestA = useInlineWorkoutRest(sessionId && studentA ? `mw_inline_rest:admin:${sessionId}:${studentA.studentId}` : undefined);
  const inlineRestB = useInlineWorkoutRest(sessionId && studentB ? `mw_inline_rest:admin:${sessionId}:${studentB.studentId}` : undefined);
  const sessionStartedAt = active?.startedAtReal || new Date().toISOString();
  const [now, setNow] = useState(() => Date.now());
  const durationSeconds = Math.max(0, Math.floor((now - new Date(sessionStartedAt).getTime()) / 1000));
  const [finishing, setFinishing] = useState(false);
  const [cancelling, setCancelling] = useState(false);

  // Timer interval
  useEffect(() => {
    if (!open) return;
    const i = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(i);
  }, [open]);

  // Load exercises list
  useEffect(() => {
    if (!open) return;
    (async () => {
      const { data } = await supabase.from('exercises').select('id, nome, grupo_muscular, imagem_url, imagem_loop_url, video_embed').order('nome');
      if (data) setExercisesList(data);
      
      const { data: students } = await supabase
        .from('profiles')
        .select('user_id, nome')
        .neq('user_id', studentAId);
      if (students) setAllStudents(students);
      
      // Get last paired student for studentA
      const { data: lastSession } = await supabase
        .from('workout_sessions')
        .select('paired_student_id, counts_as_workout, completion_source')
        .eq('student_id', studentAId)
        .eq('session_mode', 'duo')
        .order('created_at', { ascending: false })
        .limit(1);
        
      if (lastSession?.[0]?.paired_student_id) {
        const pairedId = lastSession[0].paired_student_id;
        const student = students?.find(s => s.user_id === pairedId);
        if (student) {
          loadStudentData(pairedId, student.nome, 'B');
        }
      }
    })();
  }, [open, studentAId]);

  // Hook de progressão para Aluno A
  const { snapshot: snapshotA } = useSessionProgression({
    studentId: studentA?.studentId,
    sessionId: active?.id ?? null,
    exercises: studentA?.days[studentA?.activeDayIdx]?.exercises ?? [],
    phase: studentA?.phase as any,
    planId: studentA?.plan?.id || null,
    restoredSnapshot: readProgressionSnapshot(active?.sessionState?.progressionRecommendationsByStudent?.[studentA?.studentId || ''])
  });

  // Hook de progressão para Aluno B
  const { snapshot: snapshotB } = useSessionProgression({
    studentId: studentB?.studentId,
    sessionId: active?.id ?? null,
    exercises: studentB?.days[studentB?.activeDayIdx]?.exercises ?? [],
    phase: studentB?.phase as any,
    planId: studentB?.plan?.id || null,
    restoredSnapshot: readProgressionSnapshot(active?.sessionState?.progressionRecommendationsByStudent?.[studentB?.studentId || ''])
  });

  // Persistir snapshots no session_state (Duo)
  useEffect(() => {
    if (!active?.id) return;
    
    const byStudent = active.sessionState?.progressionRecommendationsByStudent || {};
    let changed = false;
    const nextByStudent = { ...byStudent };

    if (studentA?.studentId && snapshotA && !byStudent[studentA.studentId]) {
      nextByStudent[studentA.studentId] = snapshotA;
      changed = true;
    }
    if (studentB?.studentId && snapshotB && !byStudent[studentB.studentId]) {
      nextByStudent[studentB.studentId] = snapshotB;
      changed = true;
    }

    if (changed) {
      patchSessionState(prev => ({
        ...prev,
        progressionRecommendationsByStudent: nextByStudent
      }));
    }
  }, [active?.id, snapshotA, snapshotB, studentA?.studentId, studentB?.studentId, patchSessionState, active?.sessionState]);

  // Load student A data
  useEffect(() => {
    if (open && planA && !studentA) {
      (async () => {
        const { data: profile } = await supabase.from('profiles').select('nome').eq('user_id', studentAId).single();
        const { days } = getSafeWorkoutDays(planA);
        
        // Find best day for today
        const weekdays = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
        const today = weekdays[new Date().getDay()];
        const idx = days.findIndex((d) => d.day.toLowerCase().includes(today));
        const activeIdx = idx >= 0 ? idx : 0;
        
        const resolvedPhase = resolveCurrentTrainingPhase(planA).phase;
        setStudentA({
          studentId: studentAId,
          nome: profile?.nome || 'Aluno A',
          days,
          activeDayIdx: activeIdx,
          state: {},
          plan: planA,
          phase: resolvedPhase,
          uids: buildExerciseUids(days[activeIdx]?.exercises.length || 0),
          loading: true

        });
      })();
    }
  }, [open, planA]);

  const loadStudentData = async (studentId: string, nome: string, slot: 'A' | 'B') => {
    const { data: plans } = await supabase
      .from('ai_plans')
      .select('*')
      .eq('student_id', studentId)
      .eq('tipo', 'treino')
      .eq('is_draft', false)
      .order('created_at', { ascending: false })
      .limit(1);
      
    if (!plans?.[0]) {
      toast.error(`Nenhum treino encontrado para ${nome}`);
      return;
    }
    
    const plan = plans[0];
    const { days } = getSafeWorkoutDays(plan);
    const weekdays = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
    const today = weekdays[new Date().getDay()];
    const idx = days.findIndex((d) => d.day.toLowerCase().includes(today));
    const activeIdx = idx >= 0 ? idx : 0;

    const resolvedPhase = resolveCurrentTrainingPhase(plan).phase;
    const data: StudentSessionState = {
      studentId,
      nome,
      days,
      activeDayIdx: activeIdx,
      state: {},
      plan,
      phase: resolvedPhase,
      uids: buildExerciseUids(days[activeIdx]?.exercises.length || 0),
      loading: true

    };

    if (slot === 'A') {
      setStudentA(data);
    } else {
      setStudentB(data);
      try {
        await setPairedStudent({
          id: studentId,
          nome,
          planId: plan.id,
          dayName: days[activeIdx]?.day || null,
          phase: resolvedPhase,
        });
      } catch (e) {
        console.error('setPairedStudent failed', e);
      }
    }
  };

  // Initialize/Hydrate state when student data is loaded or day changes
  useEffect(() => {
    const hydrate = async (st: StudentSessionState, setSt: React.Dispatch<React.SetStateAction<StudentSessionState | null>>) => {
      if (!st.loading) return;
      const day = st.days[st.activeDayIdx];
      if (!day) return;
      
      const daySignature = makeDaySignature(day);
      const initial: Record<number, any> = {};
      const draft = active?.sessionState?.methodExecution?.[st.studentId]?.[day.day] ?? loadDraft(st.studentId, day.day, daySignature);
      // Troca para a variação feita nesta sessão sobrevive a fechar/reabrir.
      const dayExercises = day.exercises.map((ex, i) => restoreSessionVariation(ex, draft?.exercises?.[i], draft?.exerciseNames?.[i]));

      dayExercises.forEach((ex, i) => {
        const setPlan = buildSetPlan(ex.series, ex.series2, ex.reps, ex.setScheme);
        initial[i] = {
          sets: setPlan.map(() => ({ weight: '', reps: '' })),
          plan: setPlan,
          notes: '',
          saving: false,
          lastWeight: null,
          lastReps: null,
          lastDate: null,
          savedSets: 0,
          exerciseName: ex.exercise || '',
        };
      });

      if (draft) {
        Object.keys(initial).forEach((k) => {
          const idx = Number(k);
          if (draft.sets?.[idx]) initial[idx].sets = initial[idx].sets.map((s: any, i: number) => sanitizeResumedSetReps(draft.sets[idx][i] || s));
          if (draft.notes?.[idx]) initial[idx].notes = draft.notes[idx];
          if (draft.savedSets?.[idx]) initial[idx].savedSets = draft.savedSets[idx];
          if (draft.exerciseNames?.[idx]) initial[idx].exerciseName = draft.exerciseNames[idx];
        });
      }

      await Promise.all(
        dayExercises.map(async (ex, i) => {
          if (!ex.exercise) return;
          // Última sessão → maior carga das séries de TRABALHO (nulo = legado = trabalho);
          // aquecimento/preparatória/reconhecimento nunca viram a "última carga".
          // Variação ativa: histórico da própria variação.
          const info = await fetchExerciseLastLoad(st.studentId, ex.exercise);
          if (info.lastDate != null) Object.assign(initial[i], info);
        })
      );

      setSt(prev =>
        prev
          ? {
              ...prev,
              days: prev.days.map((d, di) => (di === prev.activeDayIdx ? { ...d, exercises: dayExercises } : d)),
              state: initial,
              uids: buildExerciseUids(day.exercises.length),
              orderDirty: false,
              loading: false,
            }
          : null,
      );

    };

    if (studentA?.loading) hydrate(studentA, setStudentA);
    if (studentB?.loading) hydrate(studentB, setStudentB);
  }, [studentA?.loading, studentB?.loading, studentA?.activeDayIdx, studentB?.activeDayIdx]);

  const updateSet = (slot: 'A' | 'B', exIdx: number, setIdx: number, field: 'weight' | 'reps' | 'rir', value: string) => {
    if (field === 'reps') {
      const accepted = repsInputValue(value);
      if (accepted == null) return;
      value = accepted;
    }
    if (field === 'rir') {
      const entry = (slot === 'A' ? studentA : studentB)?.state[exIdx]?.sets[setIdx];
      if (entry) changeMethodSet(slot, exIdx, setIdx, { ...entry, rir: value });
      return;
    }
    const setFn = slot === 'A' ? setStudentA : setStudentB;
    setFn(prev => {
      if (!prev) return null;
      const nextState = { ...prev.state };
      nextState[exIdx].sets[setIdx][field] = value;
      saveDraft(prev.studentId, prev.days[prev.activeDayIdx].day, makeDaySignature(prev.days[prev.activeDayIdx]), nextState);
      return { ...prev, state: nextState };
    });
  };

  const prefillSets = (slot: 'A' | 'B', exIdx: number, apply: (sets: any[]) => any[] | null) => {
    const setFn = slot === 'A' ? setStudentA : setStudentB;
    setFn(prev => {
      const cur = prev?.state[exIdx];
      const sets = cur ? apply(cur.sets) : null;
      if (!prev || !cur || !sets) return prev;
      const nextState = { ...prev.state, [exIdx]: { ...cur, sets } };
      saveDraft(prev.studentId, prev.days[prev.activeDayIdx].day, makeDaySignature(prev.days[prev.activeDayIdx]), nextState);
      return { ...prev, state: nextState };
    });
  };

  // Bi-set/superset: cada exercício do grupo recebe o mesmo pré-preenchimento
  // dos exercícios normais (o cartão de grupo não tem o ExerciseLogCard).
  useEffect(() => {
    const run = (slot: 'A' | 'B', st: StudentSessionState | null, snap: typeof snapshotA) => {
      const exercises = st?.days[st.activeDayIdx]?.exercises;
      if (!st || st.loading || !exercises) return;
      const grouped = exerciseBlocks(exercises).filter((b) => b.indices.length === 2).flatMap((b) => b.indices);
      for (const idx of grouped) {
        const cur = st.state[idx], ex = exercises[idx];
        if (cur && ex && adminPrefillSets(ex, cur, cur.sets, snap)) prefillSets(slot, idx, (sets) => adminPrefillSets(ex, cur, sets, snap));
      }
    };
    run('A', studentA, snapshotA);
    run('B', studentB, snapshotB);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [studentA?.state, studentA?.days, studentA?.loading, studentB?.state, studentB?.days, studentB?.loading, snapshotA, snapshotB]);

  /** Troca original ⇄ variação do plano só nesta sessão (nome, vídeo, histórico e registro). */
  const toggleVariation = (slot: 'A' | 'B', exIdx: number) => {
    const st = slot === 'A' ? studentA : studentB;
    const day = st?.days[st.activeDayIdx];
    const next = day?.exercises[exIdx] ? toggleSessionVariation(day.exercises[exIdx]) : null;
    if (!st || !next) return;
    const name = next.exercise;
    mutateSlot(slot, (prev) => {
      const d = prev.days[prev.activeDayIdx];
      const cur = prev.state[exIdx];
      if (!d || !cur) return prev;
      const newExercises = d.exercises.map((e, i) => (i === exIdx ? next : e));
      const out = {
        ...prev,
        days: prev.days.map((dd, i) => (i === prev.activeDayIdx ? { ...dd, exercises: newExercises } : dd)),
        state: { ...prev.state, [exIdx]: { ...cur, exerciseName: name, ...EMPTY_LAST_LOAD } },
      };
      persistSlot(out);
      return out;
    });
    void fetchExerciseLastLoad(st.studentId, name).then((info) => mutateSlot(slot, (prev) => {
      const cur = prev.state[exIdx];
      if (!cur || cur.exerciseName !== name) return prev;
      return { ...prev, state: { ...prev.state, [exIdx]: { ...cur, ...info } } };
    }));
  };

  const changeMethodSet = (slot: 'A' | 'B', exIdx: number, setIdx: number, entry: MethodSetEntry) => {
    const setFn = slot === 'A' ? setStudentA : setStudentB;
    setFn(prev => {
      if (!prev) return prev;
      const current = prev.state[exIdx];
      const next = { ...prev.state, [exIdx]: { ...current, sets: current.sets.map((set: MethodSetEntry, i: number) => i === setIdx ? entry : set), savedSets: current.sets.filter((set: MethodSetEntry, i: number) => i === setIdx ? entry.completed : set.completed).length } };
      saveDraft(prev.studentId, prev.days[prev.activeDayIdx].day, makeDaySignature(prev.days[prev.activeDayIdx]), next);
      return { ...prev, state: next };
    });
    const st = slot === 'A' ? studentA : studentB;
    const day = st?.days[st.activeDayIdx], ex = day?.exercises[exIdx];
    if (st && day && ex && sessionId && (entry.completed || entry.subRecords?.some(part => part.completed))) {
      void import('@/lib/offlineQueue').then(({ writeWithFallback }) => writeWithFallback({ table: 'exercise_set_logs', op: 'upsert', onConflict: 'session_id,student_id,exercise_name,set_number', payload: { ...methodLogFields(ex, entry), rir: optionalRirValue(entry.rir), student_id: st.studentId, session_id: sessionId, exercise_name: normalizeExName(ex.exercise), set_number: setIdx + 1, weight_kg: Number(entry.weight.replace(',', '.')) || null, reps: executedRepsForLog(entry.reps), set_type: kindToSetType(st.state[exIdx]?.plan[setIdx]?.kind), day_name: day.day, phase: st.phase ?? null, source: 'admin' } }));
    }
  };
  const saveMethodSet = async (slot: 'A' | 'B', exIdx: number, setIdx: number, entry: MethodSetEntry) => {
    changeMethodSet(slot, exIdx, setIdx, entry);
    const st = slot === 'A' ? studentA : studentB;
    if (!st || !sessionId) return;
    const day = st.days[st.activeDayIdx], ex = day.exercises[exIdx];
    const { writeWithFallback } = await import('@/lib/offlineQueue');
    const result = await writeWithFallback({ table: 'exercise_set_logs', op: 'upsert', onConflict: 'session_id,student_id,exercise_name,set_number', payload: {
      ...methodLogFields(ex, entry), rir: optionalRirValue(entry.rir), student_id: st.studentId, session_id: sessionId,
      exercise_name: normalizeExName(ex.exercise), set_number: setIdx + 1,
      weight_kg: Number(entry.weight.replace(',', '.')) || null, reps: executedRepsForLog(entry.reps),
      set_type: kindToSetType(st.state[exIdx]?.plan[setIdx]?.kind), day_name: day.day,
      phase: st.phase ?? null, source: 'admin', performed_at: new Date().toISOString(),
    } });
    if (result.queued) toast.info('Registro guardado para sincronizar quando a conexão voltar.');
  };
  useEffect(() => {
    for (const st of [studentA, studentB]) {
      const day = st?.days[st.activeDayIdx];
      if (!st || !day || st.loading) continue;
      const form = { sets: Object.fromEntries(Object.entries(st.state).map(([i, ex]) => [i, ex.sets])), plans: Object.fromEntries(Object.entries(st.state).map(([i, ex]) => [i, ex.plan])), exercises: day.exercises, savedSets: Object.fromEntries(Object.entries(st.state).map(([i, ex]) => [i, ex.savedSets])) };
      patchSessionState((prev: any) => ({ ...prev, methodExecution: { ...prev.methodExecution, [st.studentId]: { ...prev.methodExecution?.[st.studentId], [day.day]: form } } }));
    }
  }, [studentA?.state, studentB?.state, patchSessionState]);
  const saveMethodPause = (studentId: string, blockId: string, pause: GroupPause | null) => patchSessionState((prev: any) => ({ ...prev, methodPauses: { ...prev.methodPauses, [studentId]: { ...prev.methodPauses?.[studentId], [blockId]: pause } } }));

  const updateNotes = (slot: 'A' | 'B', exIdx: number, value: string) => {
    const setFn = slot === 'A' ? setStudentA : setStudentB;
    setFn(prev => {
      if (!prev) return null;
      const nextState = { ...prev.state };
      nextState[exIdx].notes = value;
      saveDraft(prev.studentId, prev.days[prev.activeDayIdx].day, makeDaySignature(prev.days[prev.activeDayIdx]), nextState);
      return { ...prev, state: nextState };
    });
  };

  // helper wrappers
  const mutateSlot = (
    slot: 'A' | 'B',
    mutator: (st: StudentSessionState) => StudentSessionState,
  ) => {
    const setFn = slot === 'A' ? setStudentA : setStudentB;
    setFn((prev) => (prev ? mutator(prev) : prev));
  };

  const persistSlot = (st: StudentSessionState) => {
    const day = st.days[st.activeDayIdx];
    if (!day) return;
    saveDraft(st.studentId, day.day, makeDaySignature(day), st.state);
  };

  const addSet = (slot: 'A' | 'B', exIdx: number) => {
    mutateSlot(slot, (prev) => {
      const cur = prev.state[exIdx];
      if (!cur) return prev;
      const lastPlan = cur.plan[cur.plan.length - 1];
      const newPlan = [...cur.plan, { kind: 'work', targetReps: lastPlan?.targetReps || '' }];
      const newSets = [...cur.sets, { weight: '', reps: '' }];
      const nextState = { ...prev.state, [exIdx]: { ...cur, plan: newPlan, sets: newSets } };
      const next = { ...prev, state: nextState };
      persistSlot(next);
      return next;
    });
  };

  const removeSet = (slot: 'A' | 'B', exIdx: number, setIdx: number) => {
    mutateSlot(slot, (prev) => {
      const cur = prev.state[exIdx];
      if (!cur || cur.sets.length <= 1) return prev;
      const newPlan = cur.plan.filter((_: any, i: number) => i !== setIdx);
      const newSets = cur.sets.filter((_: any, i: number) => i !== setIdx);
      const nextState = { ...prev.state, [exIdx]: { ...cur, plan: newPlan, sets: newSets } };
      const next = { ...prev, state: nextState };
      persistSlot(next);
      return next;
    });
  };

  const removeExercise = (slot: 'A' | 'B', exIdx: number) => {
    mutateSlot(slot, (prev) => {
      const day = prev.days[prev.activeDayIdx];
      const newExercises = day.exercises.filter((_, i) => i !== exIdx);
      const newState: Record<number, any> = {};
      day.exercises.forEach((_, i) => {
        if (i < exIdx) newState[i] = prev.state[i];
        else if (i > exIdx) newState[i - 1] = prev.state[i];
      });
      const newDays = prev.days.map((d, i) => (i === prev.activeDayIdx ? { ...d, exercises: newExercises } : d));
      const next = {
        ...prev,
        days: newDays,
        state: newState,
        uids: (prev.uids || []).filter((_, i) => i !== exIdx),
      };

      persistSlot(next);
      return next;
    });
  };

  const updateExerciseMeta = (
    slot: 'A' | 'B',
    exIdx: number,
    patch: Partial<Pick<ParsedExercise, 'pause' | 'variation' | 'reps' | 'rir'>>,
  ) => {
    mutateSlot(slot, (prev) => {
      const day = prev.days[prev.activeDayIdx];
      const newExercises = day.exercises.map((e, i) => (i === exIdx ? { ...e, ...patch } : e));
      let nextState = prev.state;
      if (patch.reps !== undefined) {
        const ex = newExercises[exIdx];
        const newPlan = buildSetPlan(ex.series, ex.series2, ex.reps);
        const cur = prev.state[exIdx];
        if (cur) {
          const sets = newPlan.map((_, i) => cur.sets[i] ?? { weight: '', reps: '' });
          nextState = { ...prev.state, [exIdx]: { ...cur, plan: newPlan, sets } };
        }
      }
      const newDays = prev.days.map((d, i) => (i === prev.activeDayIdx ? { ...d, exercises: newExercises } : d));
      const next = { ...prev, days: newDays, state: nextState };
      persistSlot(next);
      return next;
    });
  };

  const addExercise = (slot: 'A' | 'B') => {
    mutateSlot(slot, (prev) => {
      const day = prev.days[prev.activeDayIdx];
      const newEx: ParsedExercise = {
        exercise: '',
        series: '3',
        series2: '',
        reps: '8-12',
        rir: '',
        pause: '60s',
        description: '',
        variation: '',
      };
      const newExercises = [...day.exercises, newEx];
      const newIdx = newExercises.length - 1;
      const plan = buildSetPlan(newEx.series, newEx.series2, newEx.reps);
      const nextState = {
        ...prev.state,
        [newIdx]: {
          sets: plan.map(() => ({ weight: '', reps: '' })),
          plan,
          notes: '',
          saving: false,
          lastWeight: null,
          lastReps: null,
          lastDate: null,
          savedSets: 0,
          exerciseName: '',
        },
      };
      const newDays = prev.days.map((d, i) => (i === prev.activeDayIdx ? { ...d, exercises: newExercises } : d));
      const next = {
        ...prev,
        days: newDays,
        state: nextState,
        uids: [...(prev.uids || []), makeExerciseUid()],
      };
      persistSlot(next);
      return next;
    });
  };

  /**
   * Reordena os exercícios do dia ativo de um aluno. Exercício + estado
   * (séries, cargas, notas, séries salvas) + identidade (uid) são movidos
   * JUNTOS — os dados seguem o exercício, nunca a posição.
   */
  const handleReorderEnd = (slot: 'A' | 'B') => (event: DragEndEvent) => {
    const { active: dragged, over } = event;
    if (!over || dragged.id === over.id) return;
    mutateSlot(slot, (prev) => {
      const day = prev.days[prev.activeDayIdx];
      const timerUid = restTimer && restSlot === slot ? (prev.uids || [])[restTimer.exIdx] : null;
      const inlineRest = slot === 'A' ? inlineRestA : inlineRestB;
      const inlineUid = inlineRest.rest ? prev.uids[inlineRest.rest.exIdx] : null;
      const res = reorderExercisesByUid(
        day.exercises,
        prev.state,
        prev.uids || [],
        String(dragged.id),
        String(over.id),
      );
      if (!res) return prev;
      if (inlineUid) {
        const index = res.uids.indexOf(inlineUid);
        if (index >= 0) inlineRest.reindex(index);
        else inlineRest.cancel();
      }
      if (timerUid) {
        const nextIdx = res.uids.indexOf(timerUid);
        if (nextIdx >= 0) setTimerExerciseIndex(nextIdx);
        else stopTimer();
      }
      const newDays = prev.days.map((d, i) =>
        i === prev.activeDayIdx ? { ...d, exercises: res.exercises } : d,
      );
      const next = { ...prev, days: newDays, state: res.states, uids: res.uids, orderDirty: true };
      persistSlot(next);
      return next;
    });
  };

  /** Salva a nova sequência no plano ativo do aluno (somente o dia editado). */
  const saveOrder = async (slot: 'A' | 'B') => {
    const st = slot === 'A' ? studentA : studentB;
    if (!st) return;
    const day = st.days[st.activeDayIdx];
    if (!day || !st.plan?.id) return;
    mutateSlot(slot, (prev) => ({ ...prev, savingOrder: true }));
    const res = await persistSessionDayEditsToPlan({
      planId: st.plan.id,
      dayName: day.day,
      dayIndex: st.activeDayIdx,
      exercises: day.exercises,
      states: st.state,
      fallbackDays: st.days,
      studentId: st.studentId,
    });
    mutateSlot(slot, (prev) => ({ ...prev, savingOrder: false, orderDirty: res.success ? false : prev.orderDirty }));
    if (res.success) toast.success(`Nova sequência salva no treino de ${st.nome}`);
    else toast.error('Não foi possível salvar a sequência');
  };



  const saveExerciseImpl = async (slot: 'A' | 'B', exIdx: number) => {
    const st = slot === 'A' ? studentA : studentB;
    const setFn = slot === 'A' ? setStudentA : setStudentB;
    if (!st) return;
    
    const day = st.days[st.activeDayIdx];
    const ex = day.exercises[exIdx];
    const exState = st.state[exIdx];
    const exerciseName = (exState.exerciseName || ex.exercise || '').trim();

    // Série só com a carga pré-preenchida (sem reps) não é registro.
    const repsRequired = requiresExecutedReps(exerciseName, ex.reps);
    const validSets = exState.sets
      .map((s: any, idx: number) => ({ idx, weight: parseFloat(s.weight), reps: executedRepsForLog(s.reps), prefillOnly: isPrefillOnlySet(s) }))
      .filter((s: any) => !s.prefillOnly && (!repsRequired || s.reps != null) && (!Number.isNaN(s.weight) || s.reps != null));

    if (validSets.length === 0) {
      toast.error(repsRequired && exState.sets.some((s: any) => s.weight.trim()) ? 'Coloca quantas repetições fez.' : 'Preencha ao menos uma série');
      return;
    }

    setFn(prev => {
      if (!prev) return null;
      return { ...prev, state: { ...prev.state, [exIdx]: { ...prev.state[exIdx], saving: true } } };
    });

    const rows = validSets.map((s: any) => {
      const p = exState.plan?.[s.idx];
      return {
        ...methodLogFields(ex, exState.sets[s.idx]),
        rir: optionalRirValue(exState.sets[s.idx].rir),
        student_id: st.studentId,
        session_id: sessionId,
        exercise_name: normalizeExName(exerciseName),
        set_number: s.idx + 1,
        weight_kg: Number.isNaN(s.weight) ? null : s.weight,
        reps: s.reps,
        set_type: kindToSetType(p?.kind),
        day_name: day.day,
        phase: st.phase || null,
        performed_at: new Date().toISOString(),
        source: 'admin',
      };
    });

    const { error } = await supabase.from('exercise_set_logs').upsert(rows, { onConflict: 'session_id,student_id,exercise_name,set_number' });

    setFn(prev => {
      if (!prev) return null;
      const cur = prev.state[exIdx];
      const savedIdx = new Set(validSets.map((s: any) => s.idx));
      const nextSets = cur.sets.map((s: any, i: number) => (savedIdx.has(i) ? { weight: '', reps: '' } : s));
      const nextState = { 
        ...prev.state, 
        [exIdx]: { ...cur, saving: false, sets: nextSets, savedSets: cur.savedSets + rows.length } 
      };
      saveDraft(prev.studentId, day.day, makeDaySignature(day), nextState);
      return { ...prev, state: nextState };
    });

    if (error) toast.error('Erro ao salvar série: ' + error.message);
    else toast.success(`Série(s) salva(s) para ${st.nome}`);
  };

  const handleFinishDuoSession = async () => {
    setFinishing(true);
    try {
      const totals: Record<string, { exercisesCompleted: number; totalExercises: number }> = {};
      const cleanup: Array<() => void> = [];
      for (const [slot, st] of [['A', studentA], ['B', studentB]] as const) {
        if (!st) continue;
        const day = st.days[st.activeDayIdx];
        // Séries preenchidas sem ✓ contam como feitas e são gravadas junto.
        const autoDone = new Set<number>();
        for (const [k, ex] of Object.entries(st.state) as Array<[string, any]>) {
          for (let i = 0; i < (ex.sets?.length ?? 0); i++) {
            if (!isFilledUnconfirmed(ex.sets[i], ex.exerciseName || day?.exercises[Number(k)]?.exercise || '', ex.plan?.[i]?.targetReps)) continue;
            await saveMethodSet(slot, Number(k), i, { ...ex.sets[i], completed: true });
            autoDone.add(Number(k));
          }
        }
        totals[st.studentId] = {
          exercisesCompleted: Object.entries(st.state).filter(([k, ex]: [string, any]) => ex.savedSets > 0 || autoDone.has(Number(k))).length,
          totalExercises: day?.exercises.length || 0,
        };
        if (day) {
          cleanup.push(() =>
            localStorage.removeItem(draftKey(st.studentId, day.day, makeDaySignature(day))),
          );
          // Persistir edições do modal no plano do aluno
          if (st.plan?.id) {
            try {
              const res = await persistSessionDayEditsToPlan({
                planId: st.plan.id,
                dayName: day.day,
                dayIndex: st.activeDayIdx,
                exercises: day.exercises,
                states: st.state,
                fallbackDays: st.days,
                studentId: st.studentId,
              });
              if (res.success === false) {
                toast.error(`Edições de ${st.nome} não foram salvas no plano: ${res.error}`);
              }
            } catch (e) {
              console.warn('[DuoTrainerLogSheet] falha ao salvar edições no plano', e);
            }
          }
        }
      }
      inlineRestA.cancel(); inlineRestB.cancel();
      await finish(totals);
      cleanup.forEach((fn) => fn());
    } catch (err: any) {
      toast.error('Erro ao finalizar: ' + err.message);
    } finally {
      setFinishing(false);
    }
  };


  const formatDuration = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${String(secs).padStart(2, '0')}`;
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full sm:max-w-[95vw] overflow-y-auto p-0">
        <div className="flex flex-col h-full">
          <div className="p-4 border-b bg-background sticky top-0 z-20 flex items-center justify-between">
            <div className="flex items-center gap-4">
              <SheetTitle className="flex items-center gap-2">
                <Users className="h-5 w-5 text-violet-500" />
                Treino Duo
              </SheetTitle>
              <div className="flex items-center gap-2 px-3 py-1 bg-violet-500/10 rounded-full border border-violet-500/20">
                <Timer className="h-4 w-4 text-violet-500 animate-pulse" />
                <span className="text-sm font-mono font-bold text-violet-500">
                  {formatDuration(durationSeconds)}
                </span>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button variant="ghost" size="sm" className="h-8 text-destructive hover:text-destructive">
                    Cancelar
                  </Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>Cancelar sessão duo?</AlertDialogTitle>
                    <AlertDialogDescription>
                      A sessão será marcada como abandonada. Não vai concluir aulas na Agenda nem descontar créditos.
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>Voltar</AlertDialogCancel>
                    <AlertDialogAction
                      className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                      disabled={cancelling}
                      onClick={async () => {
                        setCancelling(true);
                        try { inlineRestA.cancel(); inlineRestB.cancel(); await cancel(); } finally { setCancelling(false); }
                      }}
                    >
                      Cancelar sessão
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
              <Button 
                size="sm" 
                onClick={handleFinishDuoSession} 
                disabled={finishing}
                className="h-8 bg-violet-600 hover:bg-violet-700"
              >
                {finishing ? <Loader2 className="h-3 w-3 animate-spin mr-1" /> : <Check className="h-3 w-3 mr-1" />}
                Finalizar
              </Button>
              <Button variant="ghost" size="icon" onClick={() => onOpenChange(false)} className="h-8 w-8">
                <X className="h-5 w-5" />
              </Button>
            </div>
          </div>

          <div className="flex-1 grid grid-cols-1 md:grid-cols-2 divide-x">
            {/* Aluno A */}
            <div className="p-4 space-y-4">
              {studentA ? (
                <div className="space-y-4">
                  <div className="flex items-center justify-between bg-secondary/30 p-3 rounded-lg">
                    <div className="flex items-center gap-2">
                      <div className="w-8 h-8 rounded-full bg-primary/20 flex items-center justify-center font-bold text-primary">A</div>
                      <div>
                        <p className="font-bold text-sm">{studentA.nome}</p>
                        <p className="text-[10px] text-muted-foreground uppercase tracking-wider">{studentA.days[studentA.activeDayIdx]?.day}</p>
                      </div>
                    </div>
                    {studentA.days.length > 1 && (
                      <select 
                        className="bg-transparent text-xs border-none focus:ring-0 cursor-pointer"
                        value={studentA.activeDayIdx}
                        onChange={(e) => setStudentA(p => p ? { ...p, activeDayIdx: parseInt(e.target.value), loading: true } : null)}
                      >
                        {studentA.days.map((d, i) => <option key={i} value={i}>{d.day}</option>)}
                      </select>
                    )}
                  </div>
                  {studentA.loading ? (
                    <div className="flex justify-center py-12"><Loader2 className="animate-spin" /></div>
                  ) : (
                    <div className="space-y-3">
                      {studentA.orderDirty && (
                        <Button
                          type="button"
                          size="sm"
                          className="w-full gap-2"
                          disabled={studentA.savingOrder}
                          onClick={() => saveOrder('A')}
                        >
                          {studentA.savingOrder ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                          Salvar nova sequência
                        </Button>
                      )}
                      <DndContext sensors={dndSensors} collisionDetection={closestCenter} onDragEnd={handleReorderEnd('A')}>
                        <SortableContext items={studentA.uids || []} strategy={verticalListSortingStrategy}>
                          <div className="space-y-3">
                            {exerciseBlocks(studentA.days[studentA.activeDayIdx].exercises).map(block => {
                              const i = block.indices[0], ex = studentA.days[studentA.activeDayIdx].exercises[i];
                              if (!studentA.uids?.[i]) return null;
                              const methodCard = (block.indices.length === 2 || seriesMethod(ex) !== 'nenhum') ? <MethodExerciseCard key={block.id} embedded={block.indices.length === 1} exercises={studentA.days[studentA.activeDayIdx].exercises} indices={block.indices} sets={Object.fromEntries(Object.entries(studentA.state).map(([i, st]) => [i, st.sets]))} onChange={(idx, setIdx, entry) => changeMethodSet('A', idx, setIdx, entry)} onComplete={(idx, setIdx, entry) => saveMethodSet('A', idx, setIdx, entry)} media={exercisesList} snapshot={snapshotA} studentId={studentA.studentId} inlineRest={inlineRestA} savedPause={active?.sessionState?.methodPauses?.[studentA.studentId]?.[block.id]} onPauseChange={pause => saveMethodPause(studentA.studentId, block.id, pause)} onToggleVariation={block.indices.length === 2 ? (idx) => toggleVariation('A', idx) : undefined} /> : null;
                              if (methodCard && block.indices.length === 2) return methodCard;
                              return (
                              <SortableExerciseRow key={studentA.uids[i]} id={studentA.uids[i]} position={i + 1}>
                                <ExerciseLogCard
                                  exIdx={i}
                                  ex={ex}
                                  st={studentA.state[i]}
                                  exercisesList={exercisesList}
                                  studentId={studentA.studentId}
                                  onUpdateSet={(idx, sIdx, f, v) => updateSet('A', idx, sIdx, f, v)}
                                  onUpdateNotes={(idx, v) => updateNotes('A', idx, v)}
                                  onSaveExercise={(idx) => saveExerciseImpl('A', idx)}
                                  onPrefillSets={(idx, apply) => prefillSets('A', idx, apply)}
                                  onToggleVariation={(idx) => toggleVariation('A', idx)}
                                  onStartRestTimer={startRestFor('A')}
                                  inlineRest={inlineRestA}
                                  onCompleteSet={(idx, setIdx, entry) => saveMethodSet('A', idx, setIdx, entry)}
                                  onChangeSetEntry={(idx, setIdx, entry) => changeMethodSet('A', idx, setIdx, entry)}
                                  onExerciseNameChange={(name) => setStudentA(p => {
                                    if (!p) return null;
                                    const ns = { ...p.state, [i]: { ...p.state[i], exerciseName: name } };
                                    saveDraft(p.studentId, p.days[p.activeDayIdx].day, makeDaySignature(p.days[p.activeDayIdx]), ns);
                                    return { ...p, state: ns };
                                  })}
                                  onAddSet={(idx) => addSet('A', idx)}
                                  onRemoveSet={(idx, sIdx) => removeSet('A', idx, sIdx)}
                                  onRemoveExercise={(idx) => removeExercise('A', idx)}
                                  onUpdateMeta={(patch) => updateExerciseMeta('A', i, patch)}
                                  ExerciseNamePicker={ExerciseNamePicker}
                                  HistoryPopover={HistoryPopover}
                                  parsePauseSeconds={parsePauseSeconds}
                                  dayExercises={studentA.days[studentA.activeDayIdx].exercises}
                                  progressionSnapshot={snapshotA}
                                  methodBody={methodCard ?? undefined}
                                />
                              </SortableExerciseRow>
                            ); })}
                          </div>
                        </SortableContext>
                      </DndContext>
                      <Button
                        type="button"
                        variant="outline"
                        className="w-full gap-2 h-10 border-dashed border-primary/40 text-primary hover:bg-primary/10"
                        onClick={() => addExercise('A')}
                      >
                        <Plus className="h-4 w-4" />
                        Adicionar exercício
                      </Button>
                    </div>

                  )}
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center h-64 text-muted-foreground">
                  <Loader2 className="animate-spin mb-2" />
                  <p>Carregando Aluno A...</p>
                </div>
              )}
            </div>

            {/* Aluno B */}
            <div className="p-4 space-y-4 bg-muted/10">
              {studentB ? (
                <div className="space-y-4">
                   <div className="flex items-center justify-between bg-secondary/30 p-3 rounded-lg">
                    <div className="flex items-center gap-2">
                      <div className="w-8 h-8 rounded-full bg-violet-500/20 flex items-center justify-center font-bold text-violet-600">B</div>
                      <div>
                        <div className="flex items-center gap-2">
                          <p className="font-bold text-sm">{studentB.nome}</p>
                          <Button variant="ghost" size="icon" className="h-4 w-4" onClick={() => { setStudentB(null); setPairedStudent(null).catch(() => undefined); }}>
                            <X className="h-3 w-3" />
                          </Button>
                        </div>
                        <p className="text-[10px] text-muted-foreground uppercase tracking-wider">{studentB.days[studentB.activeDayIdx]?.day}</p>
                      </div>
                    </div>
                    {studentB.days.length > 1 && (
                      <select 
                        className="bg-transparent text-xs border-none focus:ring-0 cursor-pointer"
                        value={studentB.activeDayIdx}
                        onChange={(e) => setStudentB(p => p ? { ...p, activeDayIdx: parseInt(e.target.value), loading: true } : null)}
                      >
                        {studentB.days.map((d, i) => <option key={i} value={i}>{d.day}</option>)}
                      </select>
                    )}
                  </div>
                  {studentB.loading ? (
                    <div className="flex justify-center py-12"><Loader2 className="animate-spin" /></div>
                  ) : (
                    <div className="space-y-3">
                      {studentB.orderDirty && (
                        <Button
                          type="button"
                          size="sm"
                          className="w-full gap-2"
                          disabled={studentB.savingOrder}
                          onClick={() => saveOrder('B')}
                        >
                          {studentB.savingOrder ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                          Salvar nova sequência
                        </Button>
                      )}
                      <DndContext sensors={dndSensors} collisionDetection={closestCenter} onDragEnd={handleReorderEnd('B')}>
                        <SortableContext items={studentB.uids || []} strategy={verticalListSortingStrategy}>
                          <div className="space-y-3">
                            {exerciseBlocks(studentB.days[studentB.activeDayIdx].exercises).map(block => {
                              const i = block.indices[0], ex = studentB.days[studentB.activeDayIdx].exercises[i];
                              if (!studentB.uids?.[i]) return null;
                              const methodCard = (block.indices.length === 2 || seriesMethod(ex) !== 'nenhum') ? <MethodExerciseCard key={block.id} embedded={block.indices.length === 1} exercises={studentB.days[studentB.activeDayIdx].exercises} indices={block.indices} sets={Object.fromEntries(Object.entries(studentB.state).map(([i, st]) => [i, st.sets]))} onChange={(idx, setIdx, entry) => changeMethodSet('B', idx, setIdx, entry)} onComplete={(idx, setIdx, entry) => saveMethodSet('B', idx, setIdx, entry)} media={exercisesList} snapshot={snapshotB} studentId={studentB.studentId} inlineRest={inlineRestB} savedPause={active?.sessionState?.methodPauses?.[studentB.studentId]?.[block.id]} onPauseChange={pause => saveMethodPause(studentB.studentId, block.id, pause)} onToggleVariation={block.indices.length === 2 ? (idx) => toggleVariation('B', idx) : undefined} /> : null;
                              if (methodCard && block.indices.length === 2) return methodCard;
                              return (
                              <SortableExerciseRow key={studentB.uids[i]} id={studentB.uids[i]} position={i + 1}>
                                <ExerciseLogCard
                                  exIdx={i}
                                  ex={ex}
                                  st={studentB.state[i]}
                                  exercisesList={exercisesList}
                                  studentId={studentB.studentId}
                                  onUpdateSet={(idx, sIdx, f, v) => updateSet('B', idx, sIdx, f, v)}
                                  onUpdateNotes={(idx, v) => updateNotes('B', idx, v)}
                                  onSaveExercise={(idx) => saveExerciseImpl('B', idx)}
                                  onPrefillSets={(idx, apply) => prefillSets('B', idx, apply)}
                                  onToggleVariation={(idx) => toggleVariation('B', idx)}
                                  onStartRestTimer={startRestFor('B')}
                                  inlineRest={inlineRestB}
                                  onCompleteSet={(idx, setIdx, entry) => saveMethodSet('B', idx, setIdx, entry)}
                                  onChangeSetEntry={(idx, setIdx, entry) => changeMethodSet('B', idx, setIdx, entry)}
                                  onExerciseNameChange={(name) => setStudentB(p => {
                                    if (!p) return null;
                                    const ns = { ...p.state, [i]: { ...p.state[i], exerciseName: name } };
                                    saveDraft(p.studentId, p.days[p.activeDayIdx].day, makeDaySignature(p.days[p.activeDayIdx]), ns);
                                    return { ...p, state: ns };
                                  })}
                                  onAddSet={(idx) => addSet('B', idx)}
                                  onRemoveSet={(idx, sIdx) => removeSet('B', idx, sIdx)}
                                  onRemoveExercise={(idx) => removeExercise('B', idx)}
                                  onUpdateMeta={(patch) => updateExerciseMeta('B', i, patch)}
                                  ExerciseNamePicker={ExerciseNamePicker}
                                  HistoryPopover={HistoryPopover}
                                  parsePauseSeconds={parsePauseSeconds}
                                  dayExercises={studentB.days[studentB.activeDayIdx].exercises}
                                  progressionSnapshot={snapshotB}
                                  methodBody={methodCard ?? undefined}
                                />
                              </SortableExerciseRow>
                            ); })}
                          </div>
                        </SortableContext>
                      </DndContext>
                      <Button
                        type="button"
                        variant="outline"
                        className="w-full gap-2 h-10 border-dashed border-primary/40 text-primary hover:bg-primary/10"
                        onClick={() => addExercise('B')}
                      >
                        <Plus className="h-4 w-4" />
                        Adicionar exercício
                      </Button>
                    </div>

                  )}
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center h-64 border-2 border-dashed border-muted rounded-xl">
                  <UserPlus className="h-8 w-8 text-muted-foreground mb-4" />
                  <p className="text-sm font-medium mb-4">Selecione o segundo aluno</p>
                  <div className="w-full max-w-xs space-y-2">
                    <Input
                      placeholder="Buscar aluno..."
                      className="h-9"
                      value={studentBQuery}
                      onChange={(e) => setStudentBQuery(e.target.value)}
                    />
                    <div className="max-h-48 overflow-y-auto border rounded-lg bg-background">
                      {allStudents
                        .filter((s) => {
                          const q = studentBQuery.trim().toLowerCase();
                          if (!q) return true;
                          return (s.nome || '').toLowerCase().includes(q);
                        })
                        .map((s) => (
                          <button
                            key={s.user_id}
                            className="w-full text-left px-3 py-2 text-sm hover:bg-muted transition-colors"
                            onClick={() => loadStudentData(s.user_id, s.nome, 'B')}
                          >
                            {s.nome}
                          </button>
                        ))}
                      {allStudents.filter((s) =>
                        (s.nome || '').toLowerCase().includes(studentBQuery.trim().toLowerCase()),
                      ).length === 0 && (
                        <p className="px-3 py-4 text-xs text-muted-foreground text-center">
                          Nenhum aluno encontrado.
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Rest timer modal */}
        <RestOffscreenIndicator rest={inlineRestA.rest ?? inlineRestB.rest} />
        {restTimer && (
          <div
            className="fixed inset-0 z-[100] bg-background/95 backdrop-blur-sm flex flex-col items-center justify-center"
            onPointerDown={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => { stopTimer(); setRestSlot(null); }}
              className="absolute top-4 right-4 p-2 rounded-full bg-secondary hover:bg-secondary/80"
              aria-label="Fechar"
            >
              <X className="h-5 w-5" />
            </button>
            <p className="text-xs uppercase tracking-widest text-muted-foreground mb-2 font-semibold">
              Descanso {restSlot ? `· Aluno ${restSlot}` : ''}
            </p>
            <div className="relative w-40 h-40 flex items-center justify-center">
              <svg className="absolute inset-0 -rotate-90 pointer-events-none" viewBox="0 0 100 100">
                <circle cx="50" cy="50" r="46" fill="none" stroke="hsl(var(--secondary))" strokeWidth="6" />
                <circle
                  cx="50"
                  cy="50"
                  r="46"
                  fill="none"
                  stroke="hsl(var(--primary))"
                  strokeWidth="6"
                  strokeLinecap="round"
                  strokeDasharray={2 * Math.PI * 46}
                  strokeDashoffset={
                    2 * Math.PI * 46 * (1 - (restTimer.total > 0 ? restTimer.remaining / restTimer.total : 0))
                  }
                  style={{ transition: 'stroke-dashoffset 1s linear' }}
                />
              </svg>
              {restTimer.remaining > 0 ? (
                <span className="text-4xl font-bold tabular-nums">
                  {Math.floor(restTimer.remaining / 60)}:
                  {String(restTimer.remaining % 60).padStart(2, '0')}
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => setRestTimer(restTimer.total, restTimer.exIdx)}
                  className="relative z-10 flex items-center justify-center w-16 h-16 rounded-full bg-primary/20 hover:bg-primary/30 transition-colors"
                  aria-label="Reiniciar descanso"
                >
                  <Play className="h-8 w-8 text-primary ml-1" />
                </button>
              )}
            </div>
            <div className="mt-4 flex gap-2">
              <Button variant="outline" size="sm" onClick={() => adjustTimer(-15)}>-15s</Button>
              <Button variant="outline" size="sm" onClick={() => adjustTimer(15)}>+15s</Button>
              <Button size="sm" onClick={() => { stopTimer(); setRestSlot(null); }}>Pular</Button>
            </div>

            {/* Campos de registro de séries do exercício atual */}
            {(() => {
              const st = restSlot === 'A' ? studentA : restSlot === 'B' ? studentB : null;
              if (!st) return null;
              const day = st.days[st.activeDayIdx];
              const timerExIdx = restTimer.exIdx;
              const timerSt = st.state[timerExIdx];
              const timerEx = day?.exercises[timerExIdx];
              if (!timerSt || !timerEx) return null;
              return (
                <div className="mt-6 w-full max-w-sm px-4 space-y-2">
                  <p className="text-[11px] font-semibold text-center text-muted-foreground truncate">
                    {timerSt.exerciseName || timerEx.exercise}
                  </p>
                  <div className="space-y-1.5 max-h-[30vh] overflow-y-auto">
                    {timerSt.sets.map((s: any, setIdx: number) => {
                      const p = timerSt.plan?.[setIdx] ?? { kind: 'work' as const, targetReps: '' };
                      const tType = kindToSetType(p?.kind);
                      return (
                        <div key={setIdx} className="grid grid-cols-[60px_1fr_1fr] items-center gap-2">
                          <span
                            className={`text-[9px] font-bold text-center px-1 py-0.5 rounded ${
                              tType !== 'work' ? SET_TYPE_BADGE_CLASS[tType] : 'bg-secondary text-foreground'
                            }`}
                            title={SET_TYPE_LABEL[tType]}
                          >
                            {tType !== 'work' ? `${SET_TYPE_TAG[tType]} #${setIdx + 1}` : `#${setIdx + 1}`}
                          </span>
                          <Input
                            type="text"
                            inputMode="decimal"
                            placeholder="kg"
                            value={s.weight}
                            onChange={(e) => updateSet(restSlot!, timerExIdx, setIdx, 'weight', e.target.value)}
                            className="h-8 text-xs"
                          />
                          <Input
                            type="number"
                            inputMode="numeric"
                            pattern="[0-9]*"
                            placeholder={p?.targetReps ? `${p.targetReps}` : 'reps'}
                            value={s.reps}
                            onChange={(e) => updateSet(restSlot!, timerExIdx, setIdx, 'reps', e.target.value)}
                            className="h-8 text-xs"
                          />
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })()}
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
};

export default DuoTrainerLogSheet;
