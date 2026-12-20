import React, { useState } from 'react';
import { ChevronDown, ClipboardPaste } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';

interface Props {
  kind: 'treino' | 'dieta';
  /** Devolve uma mensagem de erro, ou null quando o texto virou o plano na tela. */
  onApply: (text: string) => string | null | Promise<string | null>;
}

/**
 * Colar um treino/dieta pronto (escrito à mão ou gerado fora do app): entra direto no editor,
 * sem chamar a IA do app — nenhum crédito de IA gasto. Depois revisa e salva como sempre.
 */
const PasteReadyPlanCard: React.FC<Props> = ({ kind, onApply }) => {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const label = kind === 'treino' ? 'treino' : 'dieta';
  const [busy, setBusy] = useState(false);
  const apply = async () => {
    setBusy(true);
    try {
      const err = await onApply(text.trim());
      setError(err);
      if (!err) { setText(''); setOpen(false); }
    } catch (e) {
      setError((e as Error)?.message || 'Não deu para usar esse texto.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card className="glass-card" data-testid={`paste-ready-${kind}`}>
      <CardContent className="p-4 space-y-3">
        <button type="button" onClick={() => setOpen((v) => !v)} className="flex w-full items-center justify-between gap-2 text-left" aria-expanded={open}>
          <span className="flex items-center gap-2">
            <ClipboardPaste className="h-4 w-4 text-primary" />
            <span>
              <span className="block text-sm font-semibold">Colar {label} pronto</span>
              <span className="block text-xs text-muted-foreground">Sem usar a IA do app: não gasta crédito de IA.</span>
            </span>
          </span>
          <ChevronDown className={`h-4 w-4 transition-transform ${open ? 'rotate-180' : ''}`} />
        </button>
        {open && (
          <>
            <Textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              rows={10}
              placeholder={kind === 'treino'
                ? 'Cole o treino no formato do app (dias com tabela de exercícios) ou o JSON do plano.'
                : 'Cole a dieta no formato do app (refeições com tabela de alimentos e gramas).'}
              className="font-mono text-xs"
              aria-label={`Texto do ${label}`}
            />
            {error && <p className="text-xs text-destructive" role="alert">{error}</p>}
            <Button onClick={apply} disabled={!text.trim() || busy} className="w-full gap-2">
              <ClipboardPaste className="h-4 w-4" /> Usar {kind === 'treino' ? 'este treino' : 'esta dieta'}
            </Button>
          </>
        )}
      </CardContent>
    </Card>
  );
};

export default PasteReadyPlanCard;
