import React, { useRef } from 'react';
import { timeFromPointer, type Cut } from '@/lib/exerciseMedia/timeline';

const YELLOW = '#F5C400';
type Drag = 'seek' | 'start' | 'end';

export interface VideoTimelineProps {
  duration: number;
  /** Onde o playhead aparece (durante o arrasto é a posição do dedo). */
  time: number;
  cut: Cut;
  /** Posição da capa (marcador). */
  cover: number;
  /** Miniaturas da faixa, na ordem; célula sem imagem fica lisa. */
  thumbs: (string | undefined)[];
  disabled?: boolean;
  /** Dedo na faixa: `final` = soltou (seek exato). */
  onScrub: (t: number, final: boolean) => void;
  /** Dedo numa alça amarela. */
  onCut: (kind: 'start' | 'end', t: number, final: boolean) => void;
  /** Toque no marcador da capa. */
  onCoverTap: () => void;
}

/**
 * Linha do tempo com toque: arrastar em qualquer ponto procura o quadro (scrub), as alças amarelas
 * cortam início e fim e o marcador mostra a capa. `touch-action: none` fica SÓ aqui, para o resto do
 * diálogo continuar rolando; o ponteiro é capturado, então o arrasto continua fora da faixa.
 */
export function VideoTimeline({ duration, time, cut, cover, thumbs, disabled, onScrub, onCut, onCoverTap }: VideoTimelineProps) {
  const stripRef = useRef<HTMLDivElement>(null);
  const drag = useRef<null | { kind: Drag; id: number; off: number }>(null);
  const pct = (t: number) => `${duration > 0 ? Math.min(1, Math.max(0, t / duration)) * 100 : 0}%`;
  /** `off` = distância em px entre o dedo e a borda da alça que ele pegou. */
  const at = (e: React.PointerEvent, off = 0) => {
    const r = stripRef.current!.getBoundingClientRect();
    return timeFromPointer(e.clientX - off, r.left, r.width, duration);
  };
  const send = (kind: Drag, t: number, final: boolean) => (kind === 'seek' ? onScrub(t, final) : onCut(kind, t, final));

  const onDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (disabled || !(duration > 0) || drag.current) return;
    const target = e.target as HTMLElement;
    if (target.closest('[data-cover]')) return; // o marcador da capa é um botão: toque normal
    const handle = target.closest('[data-handle]')?.getAttribute('data-handle') as 'start' | 'end' | null;
    // Na alça, o dedo pega a aba (fora da borda): guarda a diferença para a alça não pular.
    const r = stripRef.current!.getBoundingClientRect();
    const off = handle ? e.clientX - (r.left + ((handle === 'start' ? cut.start : cut.end) / duration) * r.width) : 0;
    drag.current = { kind: handle ?? 'seek', id: e.pointerId, off };
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* navegador sem captura: o arrasto vale dentro da faixa */ }
    e.preventDefault();
    send(drag.current.kind, at(e, off), false);
  };
  const onMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    e.preventDefault();
    send(d.kind, at(e, d.off), false);
  };
  const onUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    drag.current = null;
    send(d.kind, at(e, d.off), true);
  };

  return (
    <div
      data-testid="timeline"
      className="select-none px-4"
      style={{ touchAction: 'none', WebkitUserSelect: 'none', WebkitTouchCallout: 'none', opacity: disabled ? 0.5 : 1 }}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onUp}
      onContextMenu={(e) => e.preventDefault()}
    >
     <div className="relative pt-7">
      {duration > 0 && (
        <button
          type="button"
          data-cover
          disabled={disabled}
          onClick={onCoverTap}
          aria-label="Ir para a capa"
          className="absolute top-0 z-20 flex h-11 w-11 -translate-x-1/2 flex-col items-center"
          style={{ left: pct(cover) }}
        >
          <span className="rounded px-1 font-mono text-[9px] font-bold leading-4 text-black" style={{ background: YELLOW }}>CAPA</span>
          <span className="h-3 w-0.5" style={{ background: YELLOW }} />
        </button>
      )}
      <div ref={stripRef} data-testid="timeline-strip" className="relative h-14 cursor-pointer overflow-hidden rounded-lg border border-[#23262D] bg-[#15181D]">
        <div className="pointer-events-none absolute inset-0 flex">
          {thumbs.map((src, i) => (
            <div key={i} className="h-full flex-1 bg-cover bg-center" style={src ? { backgroundImage: `url("${src}")` } : undefined} />
          ))}
        </div>
        {duration > 0 && (
          <>
            <div className="pointer-events-none absolute inset-y-0 left-0 bg-black/70" style={{ width: pct(cut.start) }} />
            <div className="pointer-events-none absolute inset-y-0 right-0 bg-black/70" style={{ left: pct(cut.end) }} />
            <div className="pointer-events-none absolute inset-y-0 border-y-2" style={{ left: pct(cut.start), right: `calc(100% - ${pct(cut.end)})`, borderColor: YELLOW }} />
            <div className="pointer-events-none absolute inset-y-0 z-10 w-0.5 -translate-x-1/2 bg-white shadow-[0_0_4px_rgba(0,0,0,.9)]" style={{ left: pct(time) }} data-testid="playhead" />
          </>
        )}
      </div>
      {/* Alças fora do overflow da faixa: área de toque de 44 px mesmo nas pontas. */}
      {duration > 0 && (['start', 'end'] as const).map((h) => (
        <div
          key={h}
          data-handle={h}
          role="slider"
          aria-label={h === 'start' ? 'Início do corte' : 'Fim do corte'}
          aria-valuemin={0}
          aria-valuemax={Math.round(duration * 10) / 10}
          aria-valuenow={Math.round((h === 'start' ? cut.start : cut.end) * 10) / 10}
          className="absolute bottom-0 z-10 h-14 w-11 cursor-ew-resize"
          style={{ left: pct(h === 'start' ? cut.start : cut.end), transform: `translateX(${h === 'start' ? -30 : -14}px)` }}
        >
          <span className={`absolute inset-y-0 left-[14px] flex w-4 items-center justify-center ${h === 'start' ? 'rounded-l-md' : 'rounded-r-md'}`} style={{ background: YELLOW }}>
            <span className="h-5 w-0.5 rounded bg-black/70" />
          </span>
        </div>
      ))}
     </div>
    </div>
  );
}

export default VideoTimeline;
