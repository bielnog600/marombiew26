/** Grava o MESMO stream da câmera (sem áudio) com MediaRecorder: mp4 quando dá, senão webm. */
import { MAX_RECORD_S, VIDEO_BITRATE, WARN_RECORD_S, baseMime, pickRecorderMime } from './core';

export interface RecordedVideo { blob: Blob; mime: string; durationS: number; truncated: boolean }

export const setRecorderSupported = (): boolean =>
  typeof window !== 'undefined' && typeof (window as any).MediaRecorder === 'function'
  && !!pickRecorderMime((m) => (window as any).MediaRecorder.isTypeSupported(m));

export class SetRecorder {
  private rec: MediaRecorder | null = null;
  private chunks: Blob[] = [];
  private mime = 'video/mp4';
  private startedAt = 0;
  private pausedMs = 0;
  private pauseAt: number | null = null;
  private timer: number | null = null;
  private warned = false;
  private truncated = false;
  private cancelled = false;
  private done: Promise<RecordedVideo | null> | null = null;
  /** Relógio de quem chamou (o do contador) no instante em que a gravação começou. */
  startedAtClock = 0;

  get active(): boolean { return !!this.rec && this.rec.state !== 'inactive'; }
  /** Há gravação rodando ou um vídeo já fechado pelo limite à espera de ser entregue. */
  get hasVideo(): boolean { return !!this.done && !this.cancelled; }

  elapsedS(): number {
    if (!this.startedAt) return 0;
    const now = performance.now();
    return (now - this.startedAt - this.pausedMs - (this.pauseAt != null ? now - this.pauseAt : 0)) / 1000;
  }

  start(stream: MediaStream, clock: number, hooks: { onWarn?: () => void; onLimit?: () => void } = {}): boolean {
    if (this.active) return true;
    try {
      const MR = (window as any).MediaRecorder as typeof MediaRecorder;
      const picked = pickRecorderMime((m) => MR.isTypeSupported(m));
      if (!picked) return false;
      const video = stream.getVideoTracks();
      if (!video.length) return false;
      // Só a imagem: nunca áudio.
      const rec = new MR(new MediaStream(video), { mimeType: picked, videoBitsPerSecond: VIDEO_BITRATE });
      this.rec = rec;
      this.chunks = [];
      this.mime = baseMime(rec.mimeType || picked);
      this.cancelled = false; this.truncated = false; this.warned = false;
      this.pausedMs = 0; this.pauseAt = null;
      this.startedAt = performance.now();
      this.startedAtClock = clock;
      rec.ondataavailable = (e) => { if (e.data && e.data.size) this.chunks.push(e.data); };
      this.done = new Promise((resolve) => {
        const finish = () => {
          this.clearTimer();
          const durationS = Math.min(MAX_RECORD_S, Math.max(0, this.elapsedS()));
          if (this.cancelled || !this.chunks.length) { resolve(null); return; }
          resolve({ blob: new Blob(this.chunks, { type: this.mime }), mime: this.mime, durationS: Math.round(durationS * 10) / 10, truncated: this.truncated });
        };
        rec.onstop = finish;
        rec.onerror = () => { this.cancelled = true; finish(); };
      });
      rec.start(1000);
      this.timer = window.setInterval(() => {
        const s = this.elapsedS();
        if (!this.warned && s >= WARN_RECORD_S) { this.warned = true; hooks.onWarn?.(); }
        if (s >= MAX_RECORD_S) { this.truncated = true; this.halt(); hooks.onLimit?.(); }
      }, 250);
      return true;
    } catch {
      this.rec = null; this.done = null;
      return false;
    }
  }

  pause() { if (this.rec?.state === 'recording') { try { this.rec.pause(); this.pauseAt = performance.now(); } catch { /* ignore */ } } }
  resume() {
    if (this.rec?.state === 'paused') {
      try { this.rec.resume(); if (this.pauseAt != null) this.pausedMs += performance.now() - this.pauseAt; this.pauseAt = null; } catch { /* ignore */ }
    }
  }

  private clearTimer() { if (this.timer != null) { window.clearInterval(this.timer); this.timer = null; } }
  private halt() {
    this.clearTimer();
    try { if (this.rec && this.rec.state !== 'inactive') this.rec.stop(); } catch { /* ignore */ }
  }

  /** Fecha a gravação e devolve o vídeo (ou o que o limite de tempo já tinha fechado). */
  async stop(): Promise<RecordedVideo | null> {
    const done = this.done;
    if (!done) return null;
    this.halt();
    const out = await done;
    this.done = null; this.rec = null;
    return out;
  }

  /** Descarta sem guardar nada. */
  cancel() {
    this.cancelled = true;
    this.halt();
    this.done = null; this.rec = null; this.chunks = [];
  }
}
