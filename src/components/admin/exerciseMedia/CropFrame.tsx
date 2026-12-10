import React, { useRef } from 'react';
import { moveCrop, resizeCrop, zoomCrop, type Corner, type CropRect } from '@/lib/exerciseMedia/core';

const YELLOW = '#F5C400';
const pct = (v: number) => `${v * 100}%`;

interface Props {
  /** Tamanho do vídeo de origem. */
  videoW: number;
  videoH: number;
  /** Formato da moldura (largura ÷ altura). */
  aspect: number;
  crop: CropRect;
  onChange: (crop: CropRect) => void;
  disabled?: boolean;
  children: React.ReactNode;
}

/** Palco do vídeo com a moldura de recorte: arrastar move, cantos redimensionam, pinça aproxima. */
export function CropFrame({ videoW, videoH, aspect, crop, onChange, disabled, children }: Props) {
  const stageRef = useRef<HTMLDivElement>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<null | { kind: 'move' | Corner; x: number; y: number; rect: CropRect } | { kind: 'pinch'; dist: number; rect: CropRect }>(null);
  const norm = (e: React.PointerEvent) => {
    const r = stageRef.current!.getBoundingClientRect();
    return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height };
  };
  const pinchDist = () => {
    const [a, b] = [...pointers.current.values()];
    return Math.hypot(a.x - b.x, a.y - b.y) || 0.0001;
  };
  const onDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (disabled) return;
    const p = norm(e);
    pointers.current.set(e.pointerId, p);
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* noop */ }
    if (pointers.current.size === 2) { gesture.current = { kind: 'pinch', dist: pinchDist(), rect: crop }; return; }
    const target = e.target as HTMLElement;
    const corner = target.closest('[data-corner]')?.getAttribute('data-corner') as Corner | null;
    if (corner) gesture.current = { kind: corner, x: p.x, y: p.y, rect: crop };
    else if (target.closest('[data-crop]')) gesture.current = { kind: 'move', x: p.x, y: p.y, rect: crop };
    else gesture.current = null;
  };
  const onMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const g = gesture.current;
    if (!g || !pointers.current.has(e.pointerId)) return;
    const p = norm(e);
    pointers.current.set(e.pointerId, p);
    if (g.kind === 'pinch') {
      if (pointers.current.size >= 2) onChange(zoomCrop(g.rect, pinchDist() / g.dist, videoW, videoH, aspect));
    } else if (g.kind === 'move') onChange(moveCrop(g.rect, p.x - g.x, p.y - g.y));
    else onChange(resizeCrop(g.rect, g.kind, p.x, p.y, videoW, videoH, aspect));
  };
  const onUp = (e: React.PointerEvent<HTMLDivElement>) => {
    pointers.current.delete(e.pointerId);
    gesture.current = null;
  };

  return (
    <div
      ref={stageRef}
      data-testid="merge-crop-stage"
      className="relative touch-none select-none"
      style={{ aspectRatio: `${videoW} / ${videoH}`, width: `min(100%, calc(min(46vh, 480px) * ${videoW / videoH}))` }}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onUp}
    >
      {children}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="absolute" style={{ left: pct(crop.x), top: pct(crop.y), width: pct(crop.w), height: pct(crop.h), boxShadow: '0 0 0 9999px rgba(0,0,0,.62)' }} />
      </div>
      <div
        data-crop
        data-testid="merge-crop-frame"
        className="absolute cursor-move"
        style={{ left: pct(crop.x), top: pct(crop.y), width: pct(crop.w), height: pct(crop.h), border: `2px solid ${YELLOW}` }}
      >
        {(['nw', 'ne', 'sw', 'se'] as Corner[]).map((c) => (
          <div
            key={c}
            data-corner={c}
            className="absolute flex h-11 w-11 items-center justify-center"
            style={{
              left: c.endsWith('w') ? -22 : undefined, right: c.endsWith('e') ? -22 : undefined,
              top: c.startsWith('n') ? -22 : undefined, bottom: c.startsWith('s') ? -22 : undefined,
              cursor: c === 'nw' || c === 'se' ? 'nwse-resize' : 'nesw-resize',
            }}
          >
            <span className="h-4 w-4 rounded-sm border-2 border-black" style={{ background: YELLOW }} />
          </div>
        ))}
      </div>
    </div>
  );
}

interface StripProps {
  duration: number;
  start: number;
  end: number;
  time: number;
  thumbs: string[];
  slots?: number;
  disabled?: boolean;
  onStart: (t: number) => void;
  onEnd: (t: number) => void;
  onSeek: (t: number) => void;
}

/** Faixa do vídeo com as alças de início e fim do corte. */
export function TrimStrip({ duration, start, end, time, thumbs, slots = 10, disabled, onStart, onEnd, onSeek }: StripProps) {
  const ref = useRef<HTMLDivElement>(null);
  const drag = useRef<null | 'start' | 'end' | 'seek'>(null);
  const at = (e: React.PointerEvent) => {
    const r = ref.current!.getBoundingClientRect();
    return Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * duration;
  };
  const apply = (kind: 'start' | 'end' | 'seek', t: number) => (kind === 'start' ? onStart(t) : kind === 'end' ? onEnd(t) : onSeek(t));
  return (
    <div
      ref={ref}
      data-testid="merge-strip"
      className="relative h-[54px] touch-none select-none overflow-hidden rounded-lg border border-[#23262D] bg-[#111318]"
      onPointerDown={(e) => {
        if (disabled || !duration) return;
        const handle = (e.target as HTMLElement).closest('[data-handle]')?.getAttribute('data-handle') as 'start' | 'end' | null;
        drag.current = handle ?? 'seek';
        try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* noop */ }
        if (!handle) apply('seek', at(e));
      }}
      onPointerMove={(e) => { if (drag.current) apply(drag.current, at(e)); }}
      onPointerUp={() => { drag.current = null; }}
      onPointerCancel={() => { drag.current = null; }}
    >
      <div className="absolute inset-0 flex">
        {Array.from({ length: slots }).map((_, i) => (
          <div key={i} className="h-full flex-1 bg-[#15181D] bg-cover bg-center" style={thumbs[i] ? { backgroundImage: `url(${thumbs[i]})` } : undefined} />
        ))}
      </div>
      {duration > 0 && (
        <>
          <div className="absolute inset-y-0 left-0 bg-black/70" style={{ width: pct(start / duration) }} />
          <div className="absolute inset-y-0 right-0 bg-black/70" style={{ width: pct(1 - end / duration) }} />
          <div className="pointer-events-none absolute inset-y-0 border-y-2" style={{ left: pct(start / duration), width: pct((end - start) / duration), borderColor: YELLOW }} />
          {(['start', 'end'] as const).map((h) => (
            <div
              key={h}
              data-handle={h}
              role="slider"
              aria-label={h === 'start' ? 'Início do corte' : 'Fim do corte'}
              aria-valuenow={Math.round((h === 'start' ? start : end) * 10) / 10}
              className={`absolute inset-y-0 flex w-11 cursor-ew-resize ${h === 'start' ? 'justify-start' : '-translate-x-full justify-end'}`}
              style={{ left: pct((h === 'start' ? start : end) / duration) }}
            >
              <span className="flex h-full w-3 items-center justify-center rounded-sm" style={{ background: YELLOW }}>
                <span className="h-5 w-0.5 rounded bg-black/70" />
              </span>
            </div>
          ))}
          <div className="pointer-events-none absolute inset-y-0 w-0.5 -translate-x-1/2 bg-white shadow-[0_0_4px_rgba(0,0,0,.8)]" style={{ left: pct(Math.min(1, time / duration)) }} />
        </>
      )}
    </div>
  );
}
