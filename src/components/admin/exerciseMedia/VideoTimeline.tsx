import React, { useRef } from 'react';
import { ChevronsLeft, ChevronsRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { timeFromPointer, type Cut } from '@/lib/exerciseMedia/timeline';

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
  /** Vídeo inteiro selecionado: as alças estão nas pontas e ganham a dica de arrastar. */
  const whole = duration > 0 && cut.start <= 0.05 && cut.end >= duration - 0.05;
  const pct = (t: number) => `${duration > 0 ? Math.min(1, Math.max(0, t / duration)) * 100 : 0}%`;
  /** `off` = distância em px entre o dedo e a borda da alça que ele pegou. */
  const at = (e: React.PointerEvent, off = 0) => {
    const strip = stripRef.current;
    if (!strip) return 0;
    const r = strip.getBoundingClientRect();
    return timeFromPointer(e.clientX - off, r.left, r.width, duration);
  };
  const send = (kind: Drag, t: number, final: boolean) => (kind === 'seek' ? onScrub(t, final) : onCut(kind, t, final));

  const onDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (disabled || !(duration > 0) || drag.current) return;
    const target = e.target as HTMLElement;
    if (target.closest('[data-cover]')) return; // o marcador da capa é um botão: toque normal
    const handle = target.closest('[data-handle]')?.getAttribute('data-handle') as 'start' | 'end' | null;
    // Na alça, o dedo pega a aba (fora da borda): guarda a diferença para a alça não pular.
    const strip = stripRef.current;
    if (!strip) return;
    const r = strip.getBoundingClientRect();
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
        <Button
          variant="ghost"
          type="button"
          data-cover
          disabled={disabled}
          onClick={onCoverTap}
          aria-label="Ir para a capa"
          className="absolute top-0 z-20 flex h-11 w-11 -translate-x-1/2 flex-col items-center gap-0 p-0 hover:bg-transparent"
          style={{ left: pct(cover) }}
        >
          <span className="exercise-cut-cover rounded px-1 font-mono text-[9px] font-bold leading-4">CAPA</span>
          <span className="exercise-cut-cover h-3 w-0.5" />
        </Button>
      )}
      <div ref={stripRef} data-testid="timeline-strip" className="exercise-cut-strip relative h-[72px] cursor-pointer overflow-hidden rounded-lg border">
        <div className="pointer-events-none absolute inset-0 flex">
          {thumbs.map((src, i) => (
            <div key={i} className="h-full flex-1 bg-cover bg-center" style={src ? { backgroundImage: `url("${src}")` } : undefined} />
          ))}
        </div>
        {duration > 0 && (
          <>
            <div className="exercise-cut-shade pointer-events-none absolute inset-y-0 left-0" style={{ width: pct(cut.start) }} />
            <div className="exercise-cut-shade pointer-events-none absolute inset-y-0 right-0" style={{ left: pct(cut.end) }} />
            <div className="exercise-cut-selection pointer-events-none absolute inset-y-0 border-y-2" style={{ left: pct(cut.start), right: `calc(100% - ${pct(cut.end)})` }} />
            {whole && (
              <>
                <span data-testid="cut-hint" className="exercise-cut-cover pointer-events-none absolute bottom-1 left-1 z-10 flex items-center rounded px-1 text-[9px] font-bold uppercase leading-4">arraste para cortar<ChevronsRight className="h-3 w-3" /></span>
                <span className="exercise-cut-cover pointer-events-none absolute bottom-1 right-1 z-10 flex items-center rounded px-1 text-[9px] font-bold uppercase leading-4"><ChevronsLeft className="h-3 w-3" />arraste para cortar</span>
              </>
            )}
            <div className="exercise-cut-playhead pointer-events-none absolute inset-y-0 z-10 w-0.5 -translate-x-1/2" style={{ left: pct(time) }} data-testid="playhead" />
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
          className="absolute bottom-0 z-10 h-[72px] w-11 cursor-ew-resize"
          style={{ left: pct(h === 'start' ? cut.start : cut.end), transform: `translateX(${h === 'start' ? -34 : -14}px)` }}
        >
          <span className={`exercise-cut-handle absolute inset-y-0 left-[14px] flex w-5 items-center justify-center gap-1 ${h === 'start' ? 'rounded-l-md' : 'rounded-r-md'}`}>
            <span className="exercise-cut-grip h-6 w-0.5 rounded" />
            <span className="exercise-cut-grip h-6 w-0.5 rounded" />
          </span>
        </div>
      ))}
     </div>
    </div>
  );
}

export default VideoTimeline;
