import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Loader2, Play, Scissors } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Slider } from '@/components/ui/slider';
import { defaultCrop } from '@/lib/exerciseMedia/core';
import { mergeAspect, type MergeFormat } from '@/lib/exerciseMedia/merge';
import { recordMerged } from '@/lib/exerciseMedia/mergeRecord';
import {
  EXEC_VIDEO_MAX_S, clampTrim, fmtClock, initialTrim, trimSeconds, type TrimRange,
} from '@/lib/executionVideoTrim';

interface Props {
  file: File | null;
  onCancel: () => void;
  /** Vídeo cortado pronto para enviar (duração em segundos). */
  onDone: (file: File, duration: number) => void;
}

/**
 * iPhone ignora o salto (currentTime) de um vídeo que nunca tocou e recomeça do 0 no play.
 * Um play/pause mudo logo que carrega (e no toque de cortar) resolve.
 */
function primeVideo(v: HTMLVideoElement) {
  try {
    v.muted = true;
    const t = v.currentTime;
    const p = v.play();
    if (p && typeof p.then === 'function') p.then(() => { v.pause(); v.currentTime = t; }, () => {});
    else v.pause();
  } catch { /* sem play: segue */ }
}

/** Corte do vídeo de execução (até 60 s): o aluno escolhe o trecho e o app grava só ele, sem som. */
const ExecutionVideoTrimDialog: React.FC<Props> = ({ file, onCancel, onDone }) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const cancelRef = useRef({ cancelled: false });
  const url = useMemo(() => (file ? URL.createObjectURL(file) : null), [file]);
  const [duration, setDuration] = useState(0);
  const [trim, setTrim] = useState<TrimRange>({ start: 0, end: 0 });
  const [cutting, setCutting] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);
  useEffect(() => { setDuration(0); setError(null); setCutting(false); setProgress(0); }, [file]);

  const onMeta = () => {
    const v = videoRef.current;
    if (!v || !Number.isFinite(v.duration)) return;
    setDuration(v.duration);
    setTrim(initialTrim(v.duration));
    primeVideo(v);
  };

  const seek = (t: number) => { const v = videoRef.current; if (v) { v.pause(); v.currentTime = t; } };

  const onSlide = (vals: number[]) => {
    const next = clampTrim({ start: vals[0], end: vals[1] }, trim, duration);
    if (next.start !== trim.start) seek(next.start);
    else if (next.end !== trim.end) seek(next.end);
    setTrim(next);
  };

  // "Ver trecho" toca só a parte escolhida. No iPhone o vídeo volta pro início no primeiro play,
  // então o salto pro início do trecho vem depois do play.
  const preview = () => {
    const v = videoRef.current;
    if (!v) return;
    const { start, end } = trim;
    const stop = () => { if (v.currentTime >= end - 0.05) { v.pause(); v.removeEventListener('timeupdate', stop); } };
    v.addEventListener('timeupdate', stop);
    void v.play().then(() => { if (Math.abs(v.currentTime - start) > 0.3) v.currentTime = start; }).catch(() => {});
  };

  const cut = async () => {
    const v = videoRef.current;
    if (!v || !file) return;
    primeVideo(v); // ainda dentro do toque: libera o vídeo no iPhone antes de cortar
    setError(null);
    setCutting(true);
    setProgress(0);
    cancelRef.current = { cancelled: false };
    try {
      const format: MergeFormat = v.videoWidth > v.videoHeight ? '16:9' : '9:16';
      const crop = defaultCrop(v.videoWidth, v.videoHeight, mergeAspect(format));
      const { blob, ext } = await recordMerged(
        [{ video: v, crop, segment: { id: 'trecho', start: trim.start, end: trim.end, offset: 0, label: '' } }],
        format, setProgress, cancelRef.current,
      );
      const base = file.name.replace(/\.[^.]+$/, '') || 'execucao';
      onDone(new File([blob], `${base}-cortado.${ext}`, { type: blob.type }), trimSeconds(trim));
    } catch (e) {
      if (!cancelRef.current.cancelled) setError((e as Error)?.message || 'Não deu para cortar. Tente de novo.');
    } finally {
      setCutting(false);
    }
  };

  const close = () => { cancelRef.current.cancelled = true; onCancel(); };
  const len = trimSeconds(trim);

  return (
    <Dialog open={!!file} onOpenChange={(o) => { if (!o) close(); }}>
      <DialogContent className="max-w-md" data-testid="execution-video-trim">
        <DialogHeader>
          <DialogTitle>Cortar vídeo</DialogTitle>
          <DialogDescription>
            {duration > 0
              ? `Seu vídeo tem ${fmtClock(duration)}. Escolha até ${EXEC_VIDEO_MAX_S} s da execução para enviar.`
              : 'Carregando o vídeo…'}
          </DialogDescription>
        </DialogHeader>
        {url && (
          <video
            ref={videoRef}
            src={url}
            playsInline
            muted
            preload="auto"
            onLoadedMetadata={onMeta}
            className="max-h-[45vh] w-full rounded-lg bg-black object-contain"
          />
        )}
        {duration > 0 && (
          <div className="space-y-3">
            <Slider
              min={0}
              max={duration}
              step={0.1}
              value={[trim.start, trim.end]}
              onValueChange={onSlide}
              disabled={cutting}
              aria-label="Trecho do vídeo"
            />
            <div className="flex items-center justify-between text-xs tabular-nums text-muted-foreground">
              <span>Início {fmtClock(trim.start)}</span>
              <span className="font-semibold text-foreground">{Math.round(len)} s</span>
              <span>Fim {fmtClock(trim.end)}</span>
            </div>
            {cutting ? (
              <div className="space-y-1.5">
                <div className="flex items-center gap-2 text-xs font-medium">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" />
                  Cortando… {Math.round(progress * 100)}% (deixe esta tela aberta)
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                  <div className="h-full bg-primary transition-[width]" style={{ width: `${Math.round(progress * 100)}%` }} />
                </div>
              </div>
            ) : (
              <div className="flex gap-2">
                <Button type="button" variant="outline" className="flex-1 gap-1.5" onClick={preview}>
                  <Play className="h-4 w-4" /> Ver trecho
                </Button>
                <Button type="button" className="flex-1 gap-1.5" onClick={cut} data-testid="execution-video-trim-send">
                  <Scissors className="h-4 w-4" /> Cortar e enviar
                </Button>
              </div>
            )}
            {error && <p className="text-xs text-destructive">{error}</p>}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
};

export default ExecutionVideoTrimDialog;
