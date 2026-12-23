import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Delete } from 'lucide-react';
import { applyKeypadKey, type KeypadKey } from '@/lib/assessmentKeypad';

/**
 * Teclado numérico próprio da avaliação (iPad/tablet): o iPad não tem teclado
 * só de números nos sites, então os campos numéricos usam inputMode="none" e
 * este teclado fixo embaixo, com "Próximo" pulando para a próxima medida.
 * No celular nada muda (teclado decimal do sistema).
 */

type Field = { value: string; set: (v: string) => void };

interface Ctx {
  enabled: boolean;
  open: boolean;
  register: (id: string, field: Field) => void;
  focus: (id: string) => void;
  blur: (id: string) => void;
}

const KeypadContext = createContext<Ctx | null>(null);
export const useAssessmentKeypad = () => useContext(KeypadContext);

export const KEYPAD_ATTR = 'data-mw-keypad';

const isTablet = () => {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const iPad = /iPad/.test(ua) || (/Macintosh/.test(ua) && (navigator.maxTouchPoints ?? 0) > 1);
  if (iPad) return true;
  const coarse = typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
  const shortSide = Math.min(window.screen?.width ?? 0, window.screen?.height ?? 0);
  return coarse && shortSide >= 600;
};

export const AssessmentKeypadProvider: React.FC<{ children: React.ReactNode; forceEnabled?: boolean }> = ({ children, forceEnabled }) => {
  const enabled = useMemo(() => forceEnabled ?? isTablet(), [forceEnabled]);
  const fields = useRef(new Map<string, Field>());
  const [activeId, setActiveId] = useState<string | null>(null);
  const blurTimer = useRef<number | null>(null);

  const register = useCallback((id: string, field: Field) => { fields.current.set(id, field); }, []);
  const focus = useCallback((id: string) => {
    if (blurTimer.current) window.clearTimeout(blurTimer.current);
    setActiveId(id);
    const el = document.getElementById(id);
    // Deixa a medida visível acima do teclado.
    window.setTimeout(() => el?.scrollIntoView({ block: 'center', behavior: 'smooth' }), 30);
  }, []);
  const blur = useCallback((id: string) => {
    if (blurTimer.current) window.clearTimeout(blurTimer.current);
    blurTimer.current = window.setTimeout(() => setActiveId((cur) => (cur === id ? null : cur)), 120);
  }, []);

  const press = (key: KeypadKey) => {
    if (!activeId) return;
    if (blurTimer.current) window.clearTimeout(blurTimer.current);
    const cur = document.getElementById(activeId) as HTMLInputElement | null;
    if (cur && document.activeElement !== cur && key !== 'done') cur.focus({ preventScroll: true });
    if (key === 'next') {
      const all = Array.from(document.querySelectorAll<HTMLInputElement>(`input[${KEYPAD_ATTR}]`));
      const idx = all.findIndex((el) => el.id === activeId);
      const next = all[idx + 1];
      if (next) next.focus();
      else { (document.getElementById(activeId) as HTMLInputElement | null)?.blur(); setActiveId(null); }
      return;
    }
    if (key === 'done') {
      (document.getElementById(activeId) as HTMLInputElement | null)?.blur();
      setActiveId(null);
      return;
    }
    const field = fields.current.get(activeId);
    if (!field) return;
    field.set(applyKeypadKey(field.value, key));
  };

  useEffect(() => () => { if (blurTimer.current) window.clearTimeout(blurTimer.current); }, []);

  const open = enabled && activeId != null;
  const value = useMemo(() => ({ enabled, open, register, focus, blur }), [enabled, open, register, focus, blur]);

  // Toque no teclado não pode tirar o foco do campo.
  const keep = (e: React.PointerEvent | React.MouseEvent) => e.preventDefault();
  const Key = ({ k, children, className = '' }: { k: KeypadKey; children: React.ReactNode; className?: string }) => (
    <button
      type="button"
      onPointerDown={(e) => { keep(e); press(k); }}
      onMouseDown={keep}
      onClick={(e) => e.preventDefault()}
      className={`h-14 rounded-xl text-2xl font-semibold select-none touch-manipulation active:scale-95 transition-transform ${className}`}
      aria-label={typeof children === 'string' ? children : String(k)}
    >
      {children}
    </button>
  );

  return (
    <KeypadContext.Provider value={value}>
      {children}
      {open && (
        <div
          className="fixed inset-x-0 bottom-0 z-50 border-t border-border bg-card/95 backdrop-blur px-3 pt-3 pb-[calc(env(safe-area-inset-bottom)+12px)]"
          data-testid="assessment-keypad"
          onPointerDown={keep}
          onMouseDown={keep}
        >
          <div className="mx-auto max-w-md grid grid-cols-4 gap-2">
            <Key k="1" className="bg-muted">1</Key>
            <Key k="2" className="bg-muted">2</Key>
            <Key k="3" className="bg-muted">3</Key>
            <Key k="back" className="bg-muted/60 flex items-center justify-center"><Delete className="h-6 w-6" /></Key>
            <Key k="4" className="bg-muted">4</Key>
            <Key k="5" className="bg-muted">5</Key>
            <Key k="6" className="bg-muted">6</Key>
            <Key k="," className="bg-muted/60">,</Key>
            <Key k="7" className="bg-muted">7</Key>
            <Key k="8" className="bg-muted">8</Key>
            <Key k="9" className="bg-muted">9</Key>
            <Key k="done" className="bg-muted/60 text-base">OK</Key>
            <Key k="clear" className="bg-muted/60 text-base">Limpar</Key>
            <Key k="0" className="bg-muted">0</Key>
            <Key k="next" className="col-span-2 bg-primary text-primary-foreground text-base font-bold">Próximo</Key>
          </div>
        </div>
      )}
    </KeypadContext.Provider>
  );
};

/** Espaço no fim da página para o último campo não ficar escondido atrás do teclado. */
export const AssessmentKeypadSpacer: React.FC = () => {
  const ctx = useAssessmentKeypad();
  return ctx?.open ? <div aria-hidden className="h-80" /> : null;
};
