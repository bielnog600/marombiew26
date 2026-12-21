import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';
import { useAuth } from './AuthContext';
import {
  linkOrCreateAgendaEventForSession,
  completeAgendaEventForSession,
} from '@/lib/agendaAutoLink';
import { getStudentActivePackage, deductClassCredit } from '@/hooks/useFinancial';

export type AdminSessionMode = 'individual' | 'duo';

export interface AdminSessionStudent {
  id: string;
  nome: string;
  planId?: string | null;
  dayName?: string | null;
  phase?: string | null;
}

export interface AdminActiveSession {
  id: string;
  mode: AdminSessionMode;
  startedAtReal: string;
  students: AdminSessionStudent[];
  calendarEventIds: Record<string, string>;
  sessionState: any;
}

interface Ctx {
  active: AdminActiveSession | null;
  isOpen: boolean;
  loading: boolean;
  start: (params: { mode: AdminSessionMode; students: AdminSessionStudent[] }) => Promise<AdminActiveSession>;
  open: () => void;
  close: () => void;
  finish: (totalsByStudent: Record<string, { exercisesCompleted: number; totalExercises: number }>) => Promise<void>;
  cancel: () => Promise<void>;
  patchState: (updater: (prev: any) => any) => void;
  patchSessionState: (updater: (prev: any) => any) => void;
  refresh: () => Promise<void>;
  /** Sobe quando o estado da sessão chegou de outro aparelho (tablet → celular). */
  remoteRev: number;
  setPairedStudent: (student: AdminSessionStudent | null) => Promise<void>;
}

/** Identifica este aparelho/aba: só recarrega o Modo Treino quando OUTRO aparelho gravou. */
const DEVICE_ID = (() => {
  try {
    const k = 'mw_trainer_device_id';
    const v = sessionStorage.getItem(k);
    if (v) return v;
    const n = Math.random().toString(36).slice(2) + Date.now().toString(36);
    sessionStorage.setItem(k, n);
    return n;
  } catch {
    return Math.random().toString(36).slice(2);
  }
})();

const ORPHAN_MAX_AGE_MS = 12 * 60 * 60 * 1000;
const ORPHAN_COMPLETED_WINDOW_MS = 10 * 60 * 1000;

/** Ids (entre os informados) que já têm alguma série registrada. */
async function sessionIdsWithLogs(ids: string[]): Promise<Set<string>> {
  if (ids.length === 0) return new Set();
  const { data } = await supabase.from('exercise_set_logs').select('session_id').in('session_id', ids);
  return new Set(((data as any[]) || []).map((r) => r.session_id));
}

async function markAbandoned(ids: string[]) {
  if (ids.length === 0) return;
  await supabase.from('workout_sessions').update({ status: 'abandoned' }).in('id', ids).eq('status', 'in_progress');
}

const AdminTrainerSessionContext = createContext<Ctx | null>(null);

export const useAdminTrainerSessionOptional = () => useContext(AdminTrainerSessionContext);

export const useAdminTrainerSession = () => {
  const v = useContext(AdminTrainerSessionContext);
  if (!v) throw new Error('AdminTrainerSessionProvider missing');
  return v;
};

export const AdminTrainerSessionProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, role } = useAuth();
  const [active, setActive] = useState<AdminActiveSession | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const activeIdRef = useRef<string | null>(null);
  const saveTimer = useRef<number | null>(null);
  const pendingState = useRef<any>(null);
  const startingRef = useRef<Promise<AdminActiveSession> | null>(null);
  const [remoteRev, setRemoteRev] = useState(0);
  /** Momento da última gravação conhecida (nossa ou de outro aparelho). */
  const lastSyncAtRef = useRef<number>(0);

  const flushNow = useCallback(async () => {
    if (saveTimer.current) {
      window.clearTimeout(saveTimer.current);
      saveTimer.current = null;
    }
    const id = activeIdRef.current;
    const payload = pendingState.current;
    if (!id || payload == null) return;
    pendingState.current = null;
    const at = Date.now();
    const stamped = { ...payload, _sync: { device: DEVICE_ID, at } };
    try {
      await supabase.from('workout_sessions').update({ session_state: stamped }).eq('id', id);
      lastSyncAtRef.current = at;
    } catch (e) {
      console.error('flush session_state failed', e);
    }
  }, []);

  const refresh = useCallback(async () => {
    if (!user || role !== 'admin') {
      setActive(null);
      activeIdRef.current = null;
      setLoading(false);
      return;
    }
    setLoading(true);
    const { data } = await supabase
      .from('workout_sessions')
      .select(
        'id, student_id, paired_student_id, started_at_real, started_at, session_mode, session_state, calendar_event_id, status, source, counts_as_workout, completion_source',
      )
      .eq('status', 'in_progress')
      .eq('source', 'admin')
      .order('started_at_real', { ascending: false })
      .limit(30);

    const mine = ((data as any[]) || []).filter((r: any) => {
      const ss = r.session_state as any;
      return ss && typeof ss === 'object' && ss.meta?.admin_id === user.id;
    });
    let row: any = null;
    if (mine.length > 0) {
      try {
        const withLogs = await sessionIdsWithLogs(mine.map((r) => r.id));
        const studentIds = Array.from(new Set(mine.map((r) => r.student_id)));
        const { data: done } = await supabase
          .from('workout_sessions')
          .select('student_id, started_at_real, started_at, counts_as_workout, completion_source')
          .eq('counts_as_workout', true)
          .in('student_id', studentIds)
          .gte('started_at', new Date(Date.now() - 14 * 86400000).toISOString());
        const now = Date.now();
        const orphans: string[] = [];
        for (const r of mine) {
          if (withLogs.has(r.id)) continue;
          const t = new Date(r.started_at_real || r.started_at).getTime();
          const old = now - t > ORPHAN_MAX_AGE_MS;
          const superseded = ((done as any[]) || []).some((d) => {
            if (d.student_id !== r.student_id) return false;
            const dt = new Date(d.started_at_real || d.started_at).getTime();
            return dt >= t && dt - t <= ORPHAN_COMPLETED_WINDOW_MS;
          });
          if (old || superseded) orphans.push(r.id);
        }
        if (orphans.length) await markAbandoned(orphans);
        row = mine.find((r) => !orphans.includes(r.id)) || null;
      } catch (e) {
        console.error('[AdminTrainerSession] orphan check failed', e);
        row = mine[0];
      }
    }
    if (row) {
      const ss = (row.session_state as any) || {};
      const meta = ss.meta || {};
      // session_state é JSON livre: valida o formato antes de confiar,
      // para que uma sessão corrompida não derrube o app no render.
      const students: AdminSessionStudent[] = (
        Array.isArray(meta.students) ? meta.students : []
      ).filter((s: any) => s && typeof s === 'object' && typeof s.id === 'string');
      if (students.length === 0) {
        console.warn('[AdminTrainerSession] sessão ativa sem alunos válidos; ignorando', row.id);
        activeIdRef.current = null;
        setActive(null);
        setLoading(false);
        return;
      }
      const calendarEventIds: Record<string, string> = { ...(meta.calendar_event_ids || {}) };
      if (row.calendar_event_id && students[0] && !calendarEventIds[students[0].id]) {
        calendarEventIds[students[0].id] = row.calendar_event_id;
      }
      const a: AdminActiveSession = {
        id: row.id,
        mode: row.session_mode === 'duo' ? 'duo' : 'individual',
        startedAtReal: row.started_at_real || row.started_at,
        students,
        calendarEventIds,
        sessionState: ss,
      };
      activeIdRef.current = a.id;
      lastSyncAtRef.current = Number(ss?._sync?.at) || 0;
      setActive(a);
    } else {
      activeIdRef.current = null;
      setActive(null);
    }
    setLoading(false);
  }, [user, role]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  // Troca de aparelho (tablet → celular): ao esconder o app grava na hora o que
  // falta; ao voltar busca a sessão e, se outro aparelho mexeu, recarrega.
  const pullRemote = useCallback(async () => {
    if (!user || role !== 'admin') return;
    if (pendingState.current != null) return;
    const id = activeIdRef.current;
    if (!id) {
      await refresh();
      if (activeIdRef.current) setRemoteRev((n) => n + 1);
      return;
    }
    const { data } = await supabase
      .from('workout_sessions')
      .select('session_state, status')
      .eq('id', id)
      .maybeSingle();
    if (!data || pendingState.current != null || activeIdRef.current !== id) return;
    if ((data as any).status !== 'in_progress') {
      await refresh();
      setRemoteRev((n) => n + 1);
      return;
    }
    const ss = (data as any).session_state || {};
    // Só recarrega se OUTRO aparelho gravou depois da última gravação conhecida.
    // (Desbloquear o mesmo iPad ou abrir uma lista não recarrega nada.)
    const sync = ss?._sync;
    const at = Number(sync?.at) || 0;
    if (!sync || sync.device === DEVICE_ID || at <= lastSyncAtRef.current) return;
    lastSyncAtRef.current = at;
    setActive((prev) => (prev && prev.id === id ? { ...prev, sessionState: ss } : prev));
    setRemoteRev((n) => n + 1);
  }, [user, role, refresh]);

  useEffect(() => {
    const onVis = () => {
      if (document.visibilityState === 'hidden') void flushNow();
      else void pullRemote();
    };
    const onHide = () => { void flushNow(); };
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('pagehide', onHide);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('pagehide', onHide);
    };
  }, [flushNow, pullRemote]);

  const start: Ctx['start'] = useCallback(
    async (params) => {
      if (startingRef.current) return startingRef.current;
      const p = startInner(params);
      startingRef.current = p;
      try {
        return await p;
      } finally {
        startingRef.current = null;
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [user],
  );

  const startInner = async ({ mode, students }: { mode: AdminSessionMode; students: AdminSessionStudent[] }): Promise<AdminActiveSession> => {
      if (!user) throw new Error('Sem usuário');
      if (students.length === 0) throw new Error('Nenhum aluno');
      // Reutiliza sessão admin em andamento do mesmo aluno (últimas 12 h)
      const { data: existingRows } = await supabase
        .from('workout_sessions')
        .select('id, session_mode, started_at_real, started_at, session_state, calendar_event_id, counts_as_workout, completion_source')
        .eq('status', 'in_progress')
        .eq('source', 'admin')
        .eq('student_id', students[0].id)
        .gte('started_at', new Date(Date.now() - ORPHAN_MAX_AGE_MS).toISOString())
        .order('started_at', { ascending: false })
        .limit(10);
      const reuse = ((existingRows as any[]) || []).find(
        (r) => (r.session_state as any)?.meta?.admin_id === user.id,
      );
      if (reuse) {
        const ss = (reuse.session_state as any) || {};
        const metaStudents = (Array.isArray(ss.meta?.students) ? ss.meta.students : []).filter(
          (x: any) => x && typeof x.id === 'string',
        );
        const a: AdminActiveSession = {
          id: reuse.id,
          mode: reuse.session_mode === 'duo' ? 'duo' : 'individual',
          startedAtReal: reuse.started_at_real || reuse.started_at,
          students: metaStudents.length ? metaStudents : students,
          calendarEventIds: { ...(ss.meta?.calendar_event_ids || {}) },
          sessionState: ss.meta ? ss : { ...ss, meta: { admin_id: user.id } },
        };
        activeIdRef.current = a.id;
        setActive(a);
        setIsOpen(true);
        return a;
      }
      const startedAt = new Date();
      const calendarEventIds: Record<string, string> = {};
      
      const studentsWithContext = students.map(s => {
        // Se a fase ou plano não vierem do botão "Treinar" (ex: agenda ou lista),
        // eles podem estar ausentes. Precisamos garantir integridade.
        return {
          ...s,
          planId: s.planId ?? null,
          phase: s.phase ?? null
        };
      });

      for (const s of studentsWithContext) {
        try {
          const { calendarEventId } = await linkOrCreateAgendaEventForSession({
            studentId: s.id,
            adminId: user.id,
            startedAtReal: startedAt,
            dayName: s.dayName || null,
            phase: s.phase || null,
          });
          calendarEventIds[s.id] = calendarEventId;
        } catch (e) {
          console.error('agenda link failed', e);
        }
      }
      const first = studentsWithContext[0];
      const second = studentsWithContext[1];
      const meta = {
        admin_id: user.id,
        mode,
        students: studentsWithContext.map((s) => ({
          id: s.id,
          nome: s.nome,
          planId: s.planId ?? null,
          dayName: s.dayName ?? null,
          phase: s.phase ?? null,
        })),
        calendar_event_ids: calendarEventIds,
      };
      
      const session_state = { meta, form: {} };
      const insertPayload: any = {
        student_id: first.id,
        plan_id: first.planId,
        day_name: first.dayName || null,
        phase: first.phase || null,
        started_at: startedAt.toISOString(),
        started_at_real: startedAt.toISOString(),
        completed_at: startedAt.toISOString(),
        calendar_event_id: calendarEventIds[first.id] || null,
        status: 'in_progress',
        source: 'admin',
        executed_by: 'coach',
        session_mode: mode,
        paired_student_id: second?.id || null,
        session_state,
        total_exercises: 0,
        exercises_completed: 0,
        duration_minutes: 0,
      };
      const { data, error } = await supabase
        .from('workout_sessions')
        .insert(insertPayload)
        .select('id')
        .single();
      if (error || !data) throw error || new Error('Falha ao iniciar sessão');
      const a: AdminActiveSession = {
        id: data.id,
        mode,
        startedAtReal: startedAt.toISOString(),
        students: studentsWithContext,
        calendarEventIds,
        sessionState: session_state,
      };
      activeIdRef.current = a.id;
      setActive(a);
      setIsOpen(true);
      return a;
  };

  const open = useCallback(() => setIsOpen(true), []);
  const close = useCallback(() => setIsOpen(false), []);

  const patchState: Ctx['patchState'] = useCallback(
    (updater) => {
      setActive((prev) => {
        if (!prev) return prev;
        const currentForm = prev.sessionState?.form ?? {};
        const nextForm = updater(currentForm);
        const nextState = { ...prev.sessionState, form: nextForm };
        pendingState.current = nextState;
        if (saveTimer.current) window.clearTimeout(saveTimer.current);
        saveTimer.current = window.setTimeout(() => {
          flushNow();
        }, 1500);
        return { ...prev, sessionState: nextState };
      });
    },
    [flushNow],
  );
  
  const patchSessionState: Ctx['patchSessionState'] = useCallback(
    (updater) => {
      setActive((prev) => {
        if (!prev) return prev;
        const nextState = updater(prev.sessionState);
        pendingState.current = nextState;
        if (saveTimer.current) window.clearTimeout(saveTimer.current);
        saveTimer.current = window.setTimeout(() => {
          flushNow();
        }, 1500);
        return { ...prev, sessionState: nextState };
      });
    },
    [flushNow],
  );

  const finish: Ctx['finish'] = useCallback(
    async (totalsByStudent) => {
      if (!active || !user) return;
      await flushNow();
      const completedAt = new Date();
      const startedAt = new Date(active.startedAtReal);
      const durationMinutes = Math.max(1, Math.round((completedAt.getTime() - startedAt.getTime()) / 60000));
      const first = active.students[0];
      const firstTotals = totalsByStudent[first.id] || { exercisesCompleted: 0, totalExercises: 0 };
      
      // Regra 1: Individual vs Duo snapshot persistence
      let firstStudentSnapshot = null;
      if (active.mode === 'individual') {
        firstStudentSnapshot = active.sessionState?.progressionRecommendations || null;
      } else {
        const studentSnapshots = active.sessionState?.progressionRecommendationsByStudent || {};
        const storedSnapshot = studentSnapshots[first.id];
        // Recuperar snapshot restaurado do cache local se o estado em memória estiver vazio por race condition
        firstStudentSnapshot = active.sessionState?.progressionRecommendations ?? storedSnapshot ?? null;
      }
      
      await supabase
        .from('workout_sessions')
        .update({
          status: 'completed',
          completion_source: 'manual',
          last_active_at: completedAt.toISOString(),
          completed_at: completedAt.toISOString(),
          completed_at_real: completedAt.toISOString(),
          duration_minutes: durationMinutes,
          exercises_completed: firstTotals.exercisesCompleted,
          total_exercises: firstTotals.totalExercises,
          session_state: {
            progressionRecommendations: firstStudentSnapshot
          }
        })
        .eq('id', active.id);

      if (active.mode === 'duo' && active.students[1]) {
        const second = active.students[1];
        const t = totalsByStudent[second.id] || { exercisesCompleted: 0, totalExercises: 0 };
        const studentSnapshots = active.sessionState?.progressionRecommendationsByStudent || {};
        
        // Regra 2: Find or Create Sessão B para Idempotência
        const { data: existingSecond } = await supabase
          .from('workout_sessions')
          .select('id, status, counts_as_workout, completion_source')
          .eq('student_id', second.id)
          .eq('started_at_real', active.startedAtReal)
          .eq('session_mode', 'duo')
          .eq('paired_student_id', first.id)
          .maybeSingle();

        let secondSessionId = existingSecond?.id;

        if (!secondSessionId) {
          const { data: newSecond, error: createError } = await supabase.from('workout_sessions').insert({
            student_id: second.id,
            day_name: second.dayName || null,
            phase: second.phase || null,
            started_at: active.startedAtReal,
            started_at_real: active.startedAtReal,
            completed_at: completedAt.toISOString(),
            completed_at_real: completedAt.toISOString(),
            calendar_event_id: active.calendarEventIds[second.id] || null,
            duration_minutes: durationMinutes,
            exercises_completed: t.exercisesCompleted,
            total_exercises: t.totalExercises,
            status: 'completed',
            completion_source: 'manual',
            last_active_at: completedAt.toISOString(),
            source: 'admin',
            executed_by: 'coach',
            session_mode: 'duo',
            paired_student_id: first.id,
            plan_id: second.planId || null,
            session_state: {
              progressionRecommendations: null
            }
          } as any).select('id').single();

          if (createError || !newSecond) {
             toast.error(`Erro ao criar sessão para ${second.nome}. Tente novamente.`);
             return; // Interrompe para permitir retry
          }
          secondSessionId = newSecond.id;
        }

        // DEPOIS, independentemente de ser nova ou existente: REPARAR/CANONICALIZAR ALWAYS
        
        // Regra 3: Reassociar logs do aluno B ao ID da sessão definitiva dele
        const { error: moveLogsError } = await supabase
          .from('exercise_set_logs')
          .update({ session_id: secondSessionId })
          .eq('student_id', second.id)
          .eq('session_id', active.id);

        if (moveLogsError) {
          toast.error(`Erro ao vincular logs de ${second.nome}. Tente novamente.`);
          return;
        }

        await supabase.from('workout_sessions').update({ status: 'completed', completion_source: 'manual', last_active_at: completedAt.toISOString() }).eq('id', secondSessionId);

        // Regra 4: Salvar snapshot canônico de B
        const snapB = studentSnapshots[second.id];
        if (snapB) {
          const { error: snapError } = await supabase
            .from('workout_sessions')
            .update({
              session_state: {
                progressionRecommendations: { ...snapB, sessionId: secondSessionId }
              }
            })
            .eq('id', secondSessionId);
          
          if (snapError) {
            toast.error(`Erro ao salvar telemetria de ${second.nome}. Tente novamente.`);
            return;
          }
        }
      }

      for (const s of active.students) {
        const { data: counted } = await supabase.from('workout_sessions').select('counts_as_workout')
          .eq('student_id', s.id).eq('started_at_real', active.startedAtReal).eq('counts_as_workout', true).limit(1);
        if (!counted?.length) { toast.info(`${s.nome}: curto, não contou.`); continue; }
        const evId = active.calendarEventIds[s.id];
        if (evId) {
          try {
            await completeAgendaEventForSession({
              calendarEventId: evId,
              studentId: s.id,
              adminId: user.id,
              startedAtReal: startedAt,
              completedAtReal: completedAt,
            });
          } catch (e) {
            console.error('agenda complete failed', e);
          }
        } else {
          // Sem evento de agenda vinculado — ainda assim tentar descontar crédito
          try {
            const pkg = await getStudentActivePackage(s.id);
            if (pkg && pkg.remaining_classes > 0) {
              await deductClassCredit({
                student_id: s.id,
                package_id: pkg.id,
                reason: 'Aula concluída (sessão de treino do admin)',
                created_by: user.id,
                action_type: 'use_credit',
              });
            }
          } catch (e) {
            console.error('deduct credit (no event) failed', e);
          }
        }
        // Feedback explícito por aluno
        try {
          const pkgAfter = await getStudentActivePackage(s.id);
          if (pkgAfter) {
            toast.success(`${s.nome}: 1 aula descontada — restam ${pkgAfter.remaining_classes}.`);
          } else {
            toast.info(`${s.nome}: sem pacote ativo para descontar.`);
          }
        } catch {
          // ignore
        }
      }

      // Fecha sessões admin vazias (toques duplos) do mesmo admin/alunos.
      try {
        const ids = active.students.map((s) => s.id);
        const { data: others } = await supabase
          .from('workout_sessions')
          .select('id, session_state, counts_as_workout, completion_source')
          .eq('status', 'in_progress')
          .eq('source', 'admin')
          .in('student_id', ids)
          .neq('id', active.id);
        const cand = ((others as any[]) || [])
          .filter((r) => (r.session_state as any)?.meta?.admin_id === user.id)
          .map((r) => r.id);
        const withLogs = await sessionIdsWithLogs(cand);
        await markAbandoned(cand.filter((id) => !withLogs.has(id)));
      } catch (e) {
        console.error('[AdminTrainerSession] orphan cleanup failed', e);
      }

      activeIdRef.current = null;
      setActive(null);
      setIsOpen(false);
      toast.success('Treino finalizado!');
    },
    [active, user, flushNow],
  );

  const cancel: Ctx['cancel'] = useCallback(async () => {
    if (!active) return;
    if (saveTimer.current) {
      window.clearTimeout(saveTimer.current);
      saveTimer.current = null;
    }
    pendingState.current = null;
    await supabase.from('workout_sessions').update({ status: 'abandoned' }).eq('id', active.id);
    activeIdRef.current = null;
    setActive(null);
    setIsOpen(false);
    toast.success('Sessão cancelada.');
  }, [active]);

  const setPairedStudent: Ctx['setPairedStudent'] = useCallback(
    async (student) => {
      if (!active || active.mode !== 'duo' || !user) return;
      let calendarEventIds = { ...active.calendarEventIds };
      const students: AdminSessionStudent[] = student
        ? [active.students[0], student]
        : [active.students[0]];
      if (student && !calendarEventIds[student.id]) {
        try {
          const { calendarEventId } = await linkOrCreateAgendaEventForSession({
            studentId: student.id,
            adminId: user.id,
            startedAtReal: new Date(active.startedAtReal),
            dayName: student.dayName || null,
            phase: student.phase || null,
          });
          calendarEventIds[student.id] = calendarEventId;
        } catch (e) {
          console.error('agenda link (B) failed', e);
        }
      }
      const nextMeta = {
        ...(active.sessionState?.meta || {}),
        students: students.map((s) => ({
          id: s.id,
          nome: s.nome,
          planId: s.planId ?? null,
          dayName: s.dayName ?? null,
          phase: s.phase ?? null,
        })),
        calendar_event_ids: calendarEventIds,
      };
      const nextState = { ...active.sessionState, meta: nextMeta };
      await supabase
        .from('workout_sessions')
        .update({
          paired_student_id: student?.id || null,
          session_state: nextState,
        })
        .eq('id', active.id);
      setActive({
        ...active,
        students,
        calendarEventIds,
        sessionState: nextState,
      });
    },
    [active, user],
  );

  return (
    <AdminTrainerSessionContext.Provider
      value={{ active, isOpen, loading, start, open, close, finish, cancel, patchState, patchSessionState, refresh, remoteRev, setPairedStudent }}
    >
      {children}
    </AdminTrainerSessionContext.Provider>
  );
};