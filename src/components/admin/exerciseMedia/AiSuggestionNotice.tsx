import React, { useState } from 'react';
import { Sparkles, X } from 'lucide-react';
import { CONFIDENCE_LABEL, type AiHint } from '@/lib/exerciseIdentify/suggestion';

export interface AiSuggestionNoticeProps {
  hint: AiHint;
  onUseName: (nome: string) => void;
  onUseGroups: (grupos: string[]) => void;
  onOpenExisting: (id: string) => void;
  /** Próximo nome livre da família do "Já existe" (ex.: "PUXADA ALTA ART. 3"). */
  nextName?: string | null;
  onDismiss: () => void;
}

const link = 'text-xs font-semibold text-primary underline-offset-2 hover:underline';
const pill = 'min-h-9 rounded-lg border border-primary/60 px-3 py-1.5 text-xs font-semibold text-primary hover:bg-primary/10';

/** Aviso no formulário do exercício com o que a IA sugeriu no "FINALIZAR". Nada aqui salva sozinho. */
export function AiSuggestionNotice({ hint, onUseName, onUseGroups, onOpenExisting, nextName, onDismiss }: AiSuggestionNoticeProps) {
  const [details, setDetails] = useState(false);
  const r = hint.result;

  if (hint.uncertain) {
    return (
      <div className="space-y-2 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3" data-testid="ai-notice">
        <div className="flex items-start justify-between gap-2">
          <p className="text-sm font-semibold text-amber-500">IA não teve certeza</p>
          <button type="button" onClick={onDismiss} aria-label="Fechar aviso da IA" className="text-muted-foreground hover:text-foreground"><X className="h-4 w-4" /></button>
        </div>
        {r?.observacao && <p className="text-xs text-muted-foreground">{r.observacao}</p>}
        {hint.options.length > 0 ? (
          <div className="flex flex-wrap gap-2">
            {hint.options.map((o) => <button key={o} type="button" className={pill} onClick={() => onUseName(o)}>{o}</button>)}
          </div>
        ) : (
          <p className="text-xs text-muted-foreground">Preencha o nome e o grupo, ou use "Identificar com IA" com uma foto da máquina.</p>
        )}
      </div>
    );
  }
  if (!r) return null;

  return (
    <div className="space-y-2 rounded-xl border border-primary/40 bg-primary/5 p-3" data-testid="ai-notice">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="flex items-center gap-1 text-xs font-semibold text-primary">
          <Sparkles className="h-3.5 w-3.5" /> Sugerido pela IA · confiança {CONFIDENCE_LABEL[r.confianca]}
        </span>
        <button type="button" className={link} onClick={() => setDetails((v) => !v)} aria-expanded={details}>{details ? 'ocultar detalhes' : 'ver detalhes'}</button>
        <button type="button" onClick={onDismiss} aria-label="Fechar aviso da IA" className="ml-auto text-muted-foreground hover:text-foreground"><X className="h-4 w-4" /></button>
      </div>
      {hint.nomeOffer && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-muted-foreground">Nome sugerido:</span> <strong>{hint.nome}</strong>
          <button type="button" className={pill} onClick={() => onUseName(hint.nome)}>Usar sugestão</button>
        </div>
      )}
      {hint.gruposOffer && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-muted-foreground">Grupo principal sugerido:</span> <strong>{hint.grupos.join(', ')}</strong>
          <button type="button" className={pill} onClick={() => onUseGroups(hint.grupos)}>Usar sugestão</button>
        </div>
      )}
      {hint.exact && (
        <div className="flex flex-wrap items-center gap-2 text-sm text-amber-500">
          <span>Já existe: <strong>{hint.exact.nome}</strong></span>
          <button type="button" className={pill} onClick={() => onOpenExisting(hint.exact!.id)}>Abrir</button>
          {nextName && <button type="button" className={`${pill} min-h-11`} onClick={() => onUseName(nextName)}>Usar {nextName}</button>}
        </div>
      )}
      {hint.similar.map((s) => (
        <div key={s.id} className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <span>Parecido: {s.nome}</span>
          <button type="button" className={link} onClick={() => onOpenExisting(s.id)}>Abrir</button>
        </div>
      ))}
      {details && (
        <dl className="space-y-1 border-t border-border pt-2 text-xs text-muted-foreground">
          {r.nome_maquina && <div><dt className="inline font-semibold text-foreground">Máquina: </dt><dd className="inline">{r.nome_maquina}{r.marca ? ` (${r.marca})` : ''}</dd></div>}
          {r.grupos_secundarios.length > 0 && <div><dt className="inline font-semibold text-foreground">Também trabalha: </dt><dd className="inline">{r.grupos_secundarios.join(', ')}</dd></div>}
          {r.musculos && <div><dt className="inline font-semibold text-foreground">Músculos ativados: </dt><dd className="inline">{r.musculos}</dd></div>}
          {r.variacoes.length > 0 && <div><dt className="inline font-semibold text-foreground">Variações: </dt><dd className="inline">{r.variacoes.join(', ')}</dd></div>}
          {r.observacao && <div><dt className="inline font-semibold text-foreground">Observação: </dt><dd className="inline">{r.observacao}</dd></div>}
        </dl>
      )}
    </div>
  );
}

export default AiSuggestionNotice;
