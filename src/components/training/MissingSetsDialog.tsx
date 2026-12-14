import React from 'react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { SKIP_REASONS, type MissingExercise, type SkipReason } from '@/lib/pendingSetNudge';

interface Props {
  open: boolean;
  items: MissingExercise[];
  reasons: Record<number, SkipReason>;
  onReason: (exIdx: number, reason: SkipReason) => void;
  onFill: (exIdx: number) => void;
  onBack: () => void;
  onFinish: () => void;
  busy?: boolean;
}

/** Ao finalizar: lista exercícios com séries sem registro; o aluno preenche ou diz por que não fez. */
export const MissingSetsDialog: React.FC<Props> = ({ open, items, reasons, onReason, onFill, onBack, onFinish, busy }) => {
  const pending = items.filter((it) => !reasons[it.exIdx]).length;
  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onBack(); }}>
      <DialogContent className="max-h-[85dvh] overflow-y-auto" data-testid="missing-sets-dialog">
        <DialogHeader>
          <DialogTitle>Faltou registrar séries</DialogTitle>
          <DialogDescription>Preenche agora ou marca por que não conseguiu fazer. O motivo é opcional: dá pra finalizar assim mesmo.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          {items.map((it) => (
            <div key={it.exIdx} className="rounded-lg border border-border/60 p-3 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-sm font-bold leading-tight">{it.name}</p>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    {it.missing === it.total ? `Nenhuma série registrada (${it.total})` : `Faltam ${it.missing} de ${it.total} séries`}
                  </p>
                </div>
                <Button size="sm" variant="outline" className="shrink-0 h-8" onClick={() => onFill(it.exIdx)}>Preencher</Button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {SKIP_REASONS.map((r) => {
                  const on = reasons[it.exIdx] === r.value;
                  return (
                    <button
                      key={r.value}
                      type="button"
                      aria-pressed={on}
                      onClick={() => onReason(it.exIdx, r.value)}
                      className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors ${on ? 'bg-primary text-primary-foreground border-primary' : 'border-border/60 text-muted-foreground hover:text-foreground'}`}
                    >
                      {r.label}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
        <div className="flex gap-2 pt-1">
          <Button variant="outline" className="flex-1" onClick={onBack} disabled={busy}>Voltar ao treino</Button>
          {/* Nunca trava: sem motivo, o treino fecha com o que foi registrado (motivo fica em branco). */}
          <Button className="flex-1" onClick={onFinish} disabled={busy}>
            {pending > 0 ? 'Finalizar assim mesmo' : 'Finalizar treino'}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
};
