import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { exerciseKey } from '@/lib/setVideo/core';
import { fetchOpenVideoRequests, fetchStudentFeedback, type SetVideoReview } from '@/lib/setVideo/api';
import { getSetVideoQueue, startSetVideoSync } from '@/lib/setVideo/queue';

const cacheKey = (uid: string) => `mw_video_requests:${uid}`;
const readCached = (uid: string): string[] => {
  try { const v = JSON.parse(localStorage.getItem(cacheKey(uid)) ?? '[]'); return Array.isArray(v) ? v.filter((k) => typeof k === 'string') : []; } catch { return []; }
};

/** Estado da fila de vídeos (enviando / enviado). */
export function useSetVideoQueueState() {
  const q = getSetVideoQueue();
  return useSyncExternalStore(q.subscribe, q.state, q.state);
}

/** Aluno: exercícios com vídeo pedido pelo coach e os feedbacks já respondidos. */
export function useSetVideoStudent(userId: string | null | undefined) {
  const [requested, setRequested] = useState<string[]>(() => (userId ? readCached(userId) : []));
  const [feedback, setFeedback] = useState<SetVideoReview[]>([]);

  const reload = useCallback(async () => {
    if (!userId) return;
    try {
      const [reqs, fb] = await Promise.all([fetchOpenVideoRequests(userId), fetchStudentFeedback(userId)]);
      const keys = [...new Set(reqs.map((r) => r.exercise_key))];
      setRequested(keys);
      setFeedback(fb);
      try { localStorage.setItem(cacheKey(userId), JSON.stringify(keys)); } catch { /* ignore */ }
    } catch { /* sem internet: fica o que estava guardado */ }
  }, [userId]);

  useEffect(() => {
    if (!userId) return;
    setRequested(readCached(userId));
    startSetVideoSync();
    void reload();
  }, [userId, reload]);

  const requestedKeys = useMemo(() => new Set(requested), [requested]);
  /** Vídeo gravado atende o pedido: o selo some na hora. */
  const markRecorded = useCallback((exerciseName: string) => {
    const key = exerciseKey(exerciseName);
    setRequested((prev) => {
      if (!prev.includes(key)) return prev;
      const next = prev.filter((k) => k !== key);
      if (userId) { try { localStorage.setItem(cacheKey(userId), JSON.stringify(next)); } catch { /* ignore */ } }
      return next;
    });
  }, [userId]);
  const feedbackFor = useCallback((exerciseName: string) => {
    const key = exerciseKey(exerciseName);
    return key ? feedback.filter((f) => f.exercise_key === key) : [];
  }, [feedback]);

  return { requestedKeys, feedbackFor, markRecorded, reload };
}
