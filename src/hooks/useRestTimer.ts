import { setAmbientAudioSession, vibrateCue } from '@/lib/ambientAudio';
import { useState, useEffect, useCallback, useRef } from 'react';

/**
 * Rest-timer countdown beeps via Web Audio API.
 *
 * Importante (iOS): usamos Web Audio em vez de HTMLAudioElement de propósito.
 * HTMLAudio no iOS assume a sessão de áudio "playback" e PAUSA a música que o
 * usuário está ouvindo (Spotify/Apple Music). Web Audio usa a sessão "ambient",
 * que MISTURA com a música — a contrapartida é que o iOS suspende o
 * AudioContext quando o app vai pro background, então beeps com tela
 * bloqueada/app minimizado não são garantidos no Safari iOS.
 */
export interface RestTimerState { total: number; remaining: number; exIdx: number; startTime: number; endTime: number; setIndex?: number }

export function useRestTimer() {
  const [restTimer, setRestTimer] = useState<RestTimerState | null>(null);
  const intervalRef = useRef<number | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const scheduledNodesRef = useRef<{ osc: OscillatorNode; gain: GainNode }[]>([]);

  const getAudioCtx = useCallback((): AudioContext | null => {
    try {
      if (!audioCtxRef.current) {
        const Ctx = (window as any).AudioContext || (window as any).webkitAudioContext;
        if (!Ctx) return null;
        setAmbientAudioSession();
        audioCtxRef.current = new Ctx();
      }
      const ctx = audioCtxRef.current;
      if (!ctx) return null;
      if (ctx.state === 'suspended') ctx.resume().catch(() => { /* noop */ });
      return ctx;
    } catch { return null; }
  }, []);

  const clearScheduledBeeps = useCallback(() => {
    for (const { osc, gain } of scheduledNodesRef.current) {
      try { osc.stop(); } catch { /* noop */ }
      try { osc.disconnect(); } catch { /* noop */ }
      try { gain.disconnect(); } catch { /* noop */ }
    }
    scheduledNodesRef.current = [];
  }, []);

  const scheduleBeep = useCallback((ctx: AudioContext, atTime: number, freq: number, durSec: number, volume = 0.25) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, atTime);
    gain.gain.setValueAtTime(0.0001, atTime);
    gain.gain.exponentialRampToValueAtTime(volume, atTime + 0.01);
    gain.gain.setValueAtTime(volume, atTime + durSec - 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, atTime + durSec);
    osc.connect(gain).connect(ctx.destination);
    osc.start(atTime);
    osc.stop(atTime + durSec + 0.05);
    scheduledNodesRef.current.push({ osc, gain });
  }, []);

  const scheduleCountdownBeeps = useCallback((seconds: number) => {
    clearScheduledBeeps();
    if (seconds <= 0) return;
    const ctx = getAudioCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    if (seconds >= 3) scheduleBeep(ctx, now + (seconds - 3), 880, 0.12);
    if (seconds >= 2) scheduleBeep(ctx, now + (seconds - 2), 880, 0.12);
    if (seconds >= 1) scheduleBeep(ctx, now + (seconds - 1), 880, 0.12);
    scheduleBeep(ctx, now + seconds, 1320, 0.35, 0.3);
  }, [clearScheduledBeeps, getAudioCtx, scheduleBeep]);

  const startTimer = useCallback((seconds: number, exIdx: number, setIndex?: number) => {
    const now = Date.now();
    setRestTimer({
      total: seconds,
      remaining: seconds,
      exIdx,
      setIndex,
      startTime: now,
      endTime: now + seconds * 1000,
    });
    scheduleCountdownBeeps(seconds);
  }, [scheduleCountdownBeeps]);

  const stopTimer = useCallback(() => {
    setRestTimer(null);
    clearScheduledBeeps();
  }, [clearScheduledBeeps]);

  const restoreTimer = useCallback((state: RestTimerState) => {
    const remaining = Math.max(0, Math.ceil((state.endTime - Date.now()) / 1000));
    setRestTimer({ ...state, remaining });
    scheduleCountdownBeeps(remaining);
  }, [scheduleCountdownBeeps]);

  const playCompletionBeep = useCallback(() => {
    const ctx = getAudioCtx();
    if (ctx) scheduleBeep(ctx, ctx.currentTime, 1320, 0.35, 0.3);
  }, [getAudioCtx, scheduleBeep]);

  const adjustTimer = useCallback((seconds: number) => {
    setRestTimer(prev => {
      if (!prev) return null;
      const newTotal = prev.total + (seconds > 0 ? seconds : 0);
      const newRemaining = Math.max(0, prev.remaining + seconds);
      const elapsedSoFar = (newTotal - newRemaining) * 1000;
      const endTime = Date.now() + newRemaining * 1000;
      scheduleCountdownBeeps(newRemaining);
      return {
        ...prev,
        total: newTotal,
        remaining: newRemaining,
        startTime: Date.now() - elapsedSoFar,
        endTime
      };
    });
  }, [scheduleCountdownBeeps]);

  useEffect(() => {
    if (!restTimer || restTimer.remaining <= -60) {
      if (intervalRef.current) clearInterval(intervalRef.current);
      return;
    }

    const tick = () => {
      const remaining = Math.ceil((restTimer.endTime - Date.now()) / 1000);
      setRestTimer(prev => {
        if (!prev || prev.remaining === remaining) return prev;
        // Fim do descanso: vibra junto com o bipe (no silencioso o som 'ambient' não toca).
        if (prev.remaining > 0 && remaining <= 0) vibrateCue([200, 80, 200]);
        return { ...prev, remaining };
      });
      if (remaining <= -60 && intervalRef.current) {
        clearInterval(intervalRef.current);
      }
    };

    if (intervalRef.current) clearInterval(intervalRef.current);
    intervalRef.current = window.setInterval(tick, 200);
    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, [restTimer?.startTime, restTimer?.total]);

  useEffect(() => {
    const syncAfterBackground = () => {
      if (restTimer) {
        const remaining = Math.ceil((restTimer.endTime - Date.now()) / 1000);
        setRestTimer(prev => prev ? { ...prev, remaining } : null);
      }
    };
    document.addEventListener('visibilitychange', syncAfterBackground);
    window.addEventListener('pageshow', syncAfterBackground);
    window.addEventListener('focus', syncAfterBackground);
    return () => {
      document.removeEventListener('visibilitychange', syncAfterBackground);
      window.removeEventListener('pageshow', syncAfterBackground);
      window.removeEventListener('focus', syncAfterBackground);
    };
  }, [restTimer]);

  useEffect(() => {
    return () => {
      clearScheduledBeeps();
      if (audioCtxRef.current) {
        try { audioCtxRef.current.close(); } catch { /* noop */ }
        audioCtxRef.current = null;
      }
    };
  }, [clearScheduledBeeps]);

  /**
   * Reaponta o timer ativo para outro índice de exercício sem reiniciar a
   * contagem (usado após reordenar a lista: a identidade do exercício é a
   * mesma, apenas a posição mudou).
   */
  const setTimerExerciseIndex = useCallback((exIdx: number) => {
    setRestTimer(prev => (prev && prev.exIdx !== exIdx ? { ...prev, exIdx } : prev));
  }, []);

  return {
    restTimer,
    startTimer,
    stopTimer,
    adjustTimer,
    restoreTimer,
    playCompletionBeep,
    setTimerExerciseIndex
  };
}
