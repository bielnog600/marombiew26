import React from 'react';
import { AlertTriangle } from 'lucide-react';
import type { NameCheck } from '@/lib/exerciseIdentify/nameFamily';

export interface ExerciseNameNoticeProps {
  check: NameCheck;
  onUseName: (nome: string) => void;
  onOpenExisting: (id: string) => void;
}

/** Toque confortável no iPhone: 44 px de altura. */
export const nameChip = 'min-h-11 rounded-lg border border-primary/60 px-3 py-2 text-sm font-semibold text-primary hover:bg-primary/10';
const openBtn = 'min-h-11 shrink-0 rounded-lg border border-border px-3 py-2 text-xs font-semibold text-foreground hover:bg-muted';

/** Aviso abaixo do campo Nome: nome já cadastrado, família do mesmo nome e próximo número. Só avisa, nunca bloqueia. */
export function ExerciseNameNotice({ check, onUseName, onOpenExisting }: ExerciseNameNoticeProps) {
  const { exact, family, familyTotal, similar, next } = check;
  if (!exact && family.length === 0 && similar.length === 0) return null;

  if (family.length === 0) {
    return (
      <div className="space-y-1 rounded-xl border border-border p-3" data-testid="name-notice" role="status">
        <p className="text-xs font-semibold text-muted-foreground">Nomes parecidos</p>
        <ul className="space-y-1">
          {similar.map((s) => (
            <li key={s.id} className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
              <span className="min-w-0 break-words">{s.nome}</span>
              <button type="button" className={openBtn} onClick={() => onOpenExisting(s.id)} aria-label={`Abrir ${s.nome}`}>Abrir</button>
            </li>
          ))}
        </ul>
      </div>
    );
  }

  return (
    <div
      className={`space-y-2 rounded-xl border p-3 ${exact ? 'border-destructive/60 bg-destructive/10' : 'border-primary/40 bg-primary/5'}`}
      data-testid="name-notice"
      role="status"
    >
      {exact ? (
        <p className="flex items-center gap-1.5 text-sm font-semibold text-destructive">
          <AlertTriangle className="h-4 w-4 shrink-0" /> Esse nome já está cadastrado
        </p>
      ) : (
        <p className="text-sm font-semibold text-primary">Já existe:</p>
      )}
      <ul className="space-y-1">
        {family.map((f) => (
          <li key={f.id} className="flex items-center justify-between gap-2 text-sm">
            <span className={`min-w-0 break-words ${exact?.id === f.id ? 'font-semibold text-foreground' : 'text-foreground/80'}`}>{f.nome}</span>
            <button type="button" className={openBtn} onClick={() => onOpenExisting(f.id)} aria-label={`Abrir ${f.nome}`}>Abrir</button>
          </li>
        ))}
      </ul>
      {familyTotal > family.length && <p className="text-xs text-muted-foreground">e mais {familyTotal - family.length}</p>}
      {next && <button type="button" className={nameChip} onClick={() => onUseName(next)}>Usar {next}</button>}
    </div>
  );
}

export default ExerciseNameNotice;
