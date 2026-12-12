import React from 'react';
import { X } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { gymKey, suggestGyms } from '@/lib/exerciseIdentify/gym';
import { nameChip } from './ExerciseNameNotice';

export interface GymFieldProps {
  value: string;
  onChange: (value: string) => void;
  /** Ginásios já usados nos exercícios. */
  gyms: readonly string[];
}

/** Campo "Ginásio" (opcional): texto livre com sugestões dos ginásios já usados em chips de 44 px. */
export function GymField({ value, onChange, gyms }: GymFieldProps) {
  const selected = React.useMemo(() => gyms.find((g) => gymKey(g) === gymKey(value)) ?? null, [value, gyms]);
  // Ginásio já escolhido: mostra todos como botões (o escolhido marcado) para trocar com um toque.
  const suggestions = React.useMemo(() => (selected ? gyms.slice(0, 8) : suggestGyms(value, gyms)), [selected, value, gyms]);
  return (
    <div className="space-y-1.5">
      <Label htmlFor="ginasio">Ginásio <span className="font-normal text-muted-foreground">(opcional)</span></Label>
      <div className="relative">
        <Input
          id="ginasio"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="Ex: Mr. Big, Lemonfit"
          autoComplete="off"
          className="h-11 pr-12"
        />
        {value && (
          <button
            type="button"
            onClick={() => onChange('')}
            aria-label="Limpar ginásio"
            className="absolute right-0 top-0 flex h-11 w-11 items-center justify-center text-muted-foreground hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>
      {suggestions.length > 0 && (
        <div className="flex flex-wrap gap-2" data-testid="gym-suggestions">
          {suggestions.map((g) => (
            <button
              key={g}
              type="button"
              aria-pressed={g === selected}
              className={g === selected ? `${nameChip} bg-primary text-primary-foreground hover:bg-primary` : nameChip}
              onClick={() => onChange(g)}
            >
              {g}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export default GymField;
