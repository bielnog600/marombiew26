import { Checkbox } from '@/components/ui/checkbox';
import { VideoRequestButton } from '@/components/setVideo/admin/VideoRequestControl';
import { Input } from '@/components/ui/input';
import { WorkoutMethodEditor } from './WorkoutMethodEditor';
import { exerciseBlocks, groupExercises, ungroupExercises, moveExerciseBlock, validateGroups, executionSummary } from '@/lib/workoutExecutionMethods';
import React, { useEffect, useState } from 'react';
import { Dumbbell, Pencil, Check, ChevronsUpDown, Plus, Trash2, GripVertical, CalendarDays, Sparkles, Copy, FileDown } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import type { ParsedTrainingDay, ParsedExercise } from '@/lib/trainingResultParser';
import { newId } from '@/lib/workoutSchema';
import { supabase } from '@/integrations/supabase/client';
import { DndContext, closestCenter, KeyboardSensor, PointerSensor, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core';
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { findBestExerciseMatch, type MatchableExercise } from '@/lib/exerciseMatcher';
import { tokenMatches } from '@/lib/fuzzyMatch';
import AiEditExerciseDialog, { type AiEditAction } from '@/components/training/AiEditExerciseDialog';
import { useParams } from 'react-router-dom';

// ===== Quick-pick options for structured editing (compartilhadas com o escritório) =====
import { REC_SERIES_OPTS, REC_REPS_OPTS, WORK_SERIES_OPTS, WORK_REPS_OPTS, RIR_OPTS, PAUSE_OPTS } from '@/lib/workoutEditorOptions';

import { FitSummaryLine } from '@/components/training/FitSummaryLine';
import {
  buildWarmupPrepWorkSets, hasTypedSets, normalizePlanSetType, PLAN_SET_TYPES, SET_TYPE_LABEL, SET_TYPE_TEXT_CLASS,
  typedSetsSummary, type PlanSetType,
} from '@/lib/setTypes';
import { seriesDeTrabalho } from '@/lib/officeWizard/treinoAnalysis';

/** `warmup_prep_work` é um atalho: cria as linhas por série (aquecimento + preparatória + trabalho). */
type StructureMode = 'standard' | 'recognition' | 'per_set' | 'warmup_prep_work';

/** Séries de trabalho atuais do exercício (para montar o atalho). */
const currentWorkSetCount = (ex: ParsedExercise): number => {
  if (ex.setScheme?.mode === 'per_set' && ex.setScheme.sets.length) {
    return ex.setScheme.sets.filter((s) => normalizePlanSetType(s.set_type) === 'work').length || 1;
  }
  const s1 = parseInt(ex.series || '0', 10) || 0;
  const s2 = parseInt(ex.series2 || '0', 10) || 0;
  return (s1 > 0 && s2 > 0 ? s2 : s1 || s2) || 2;
};

const isCompositeReps = (reps: string) => reps.includes('+');

const detectMode = (ex: ParsedExercise): StructureMode => {
  if (ex.setScheme?.mode === 'per_set') return 'per_set';
  const s1 = parseInt(ex.series || '0', 10) || 0;
  const s2 = parseInt(ex.series2 || '0', 10) || 0;
  if (s1 > 0 && s2 > 0) return 'recognition';
  if (isCompositeReps(ex.reps || '')) return 'recognition';
  return 'standard';
};

const splitComposed = (reps: string): [string, string] => {
  const parts = (reps || '').split('+').map((p) => p.trim());
  return [parts[0] || '', parts[1] || parts[0] || ''];
};

interface QuickSelectProps {
  value: string;
  options: string[];
  placeholder?: string;
  onChange: (val: string) => void;
  width?: string;
}

const QuickSelect: React.FC<QuickSelectProps> = ({ value, options, placeholder, onChange, width = 'w-[88px]' }) => (
  <Select value={value || '__empty__'} onValueChange={(v) => onChange(v === '__empty__' ? '' : v)}>
    <SelectTrigger className={`h-7 text-xs ${width} px-2`}>
      <SelectValue placeholder={placeholder || '—'} />
    </SelectTrigger>
    <SelectContent>
      {options.map((opt) => (
        <SelectItem key={opt || '__empty__'} value={opt || '__empty__'} className="text-xs">
          {opt || '— vazio —'}
        </SelectItem>
      ))}
    </SelectContent>
  </Select>
);

const DAY_SURFACES = [
  'bg-gradient-to-br from-primary/12 to-accent/8 border-primary/25',
  'bg-gradient-to-br from-secondary to-accent/10 border-border',
  'bg-gradient-to-br from-accent/12 to-primary/8 border-accent/25',
];

const sanitizeForTsv = (value: string) => value.replace(/"/g, 'seg');

const buildDayCopyText = (day: ParsedTrainingDay) => {
  const rows = day.exercises.map(
    (ex) =>
      [day.day, ex.exercise, ex.series || '—', ex.series2 || '—', ex.reps || '—', ex.rir || '—', sanitizeForTsv(ex.pause || '—'), [executionSummary(ex), ex.description].filter(Boolean).join(' · ') || '—', ex.variation || '—'].join('\t'),
  );
  return rows.join('\n');
};

const buildDayFullCopyText = (day: ParsedTrainingDay, exercises: ParsedExercise[]): string => {
  const lines: string[] = [];
  lines.push(`TREINO — ${day.day}`);
  lines.push(`Total de exercícios: ${exercises.length}`);
  lines.push('');
  lines.push('Colunas: # | Exercício | Séries | Séries² | Reps | RIR | Pausa | Descrição | Variação');
  lines.push('');
  exercises.forEach((ex, i) => {
    const perSet =
      ex.setScheme?.mode === 'per_set'
        ? ` [por série: ${ex.setScheme.sets.map((s) => `${s.set_number}=${s.target_reps}`).join(', ')}]`
        : '';
    lines.push(
      [
        `${i + 1}.`,
        ex.exercise || '—',
        ex.series || '—',
        ex.series2 || '—',
        (ex.reps || '—') + perSet,
        ex.rir || '—',
        ex.pause || '—',
        [executionSummary(ex), ex.description].filter(Boolean).join(' · ') || '—',
        ex.variation || '—',
      ].join(' | '),
    );
  });
  return lines.join('\n');
};

interface TrainingDayCardProps {
  day: ParsedTrainingDay;
  index: number;
  onCopy: (text: string, label?: string) => React.ReactNode;
  editable?: boolean;
  onDayChange?: (updatedDay: ParsedTrainingDay) => void;
  /** Sinaliza que a edição partiu do assistente de IA (classificação manual vs ai_assisted). */
  onAiAssistedEdit?: () => void;
}


interface ExerciseOption {
  id?: string;
  nome: string;
  grupo_muscular: string;
  imagem_url?: string | null;
}

interface ExerciseCatalogItem extends MatchableExercise {
  nome: string;
  grupo_muscular: string;
  imagem_url: string | null;
}

const ExerciseThumb: React.FC<{ name: string; catalog: ExerciseCatalogItem[]; size?: 'sm' | 'md' }> = ({ name, catalog, size = 'sm' }) => {
  const match = name ? findBestExerciseMatch(name, catalog as any) : undefined;
  const url = (match as any)?.imagem_url as string | null | undefined;
  const dim = size === 'md' ? 'h-10 w-10' : 'h-8 w-8';
  if (!url) {
    return (
      <div className={`${dim} shrink-0 rounded-md bg-muted/40 flex items-center justify-center border border-border/40`}>
        <Dumbbell className="h-3.5 w-3.5 text-muted-foreground" />
      </div>
    );
  }
  return (
    <img
      src={url}
      alt={name}
      loading="lazy"
      className={`${dim} shrink-0 rounded-md object-cover border border-border/40 bg-muted/40`}
    />
  );
};

const ExerciseCombobox: React.FC<{
  value: string;
  options: ExerciseOption[];
  onChange: (val: string, option?: ExerciseOption) => void;
}> = ({ value, options, onChange }) => {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");

  const filteredOptions = React.useMemo(() => {
    // Dedupe by normalized name to evitar duplicatas do banco
    const seen = new Set<string>();
    const unique = options.filter(opt => {
      const key = (opt.nome || '').trim().toLowerCase();
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    });

    const sortAlpha = (list: ExerciseOption[]) =>
      [...list].sort((a, b) =>
        a.nome.localeCompare(b.nome, 'pt-BR', { sensitivity: 'base' })
      );

    const q = search.trim();
    if (!q) return sortAlpha(unique);

    // Busca tolerante por tokens: "afundo dois steps" casa com
    // "Afundo com dois steps". Também busca pelo grupo muscular.
    return sortAlpha(
      unique.filter(opt =>
        tokenMatches(`${opt.nome} ${opt.grupo_muscular || ''}`, q),
      ),
    );
  }, [options, search]);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          role="combobox"
          aria-expanded={open}
          className="h-7 w-full min-w-[140px] justify-between text-xs font-normal px-2"
        >
          <span className="truncate">{value || 'Selecionar...'}</span>
          <ChevronsUpDown className="ml-1 h-3 w-3 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[260px] p-0" align="start">
        <Command shouldFilter={false}>
          <CommandInput 
            placeholder="Buscar exercício ou grupo muscular..." 
            className="h-8 text-xs" 
            value={search}
            onValueChange={setSearch}
          />
          <CommandList className="max-h-[260px] overflow-y-auto overscroll-contain">
            <CommandEmpty className="py-2 text-center text-xs">Nenhum encontrado</CommandEmpty>
            <CommandGroup>
              {filteredOptions.map((opt) => (
                <CommandItem
                  key={`${opt.grupo_muscular}__${opt.nome}`}
                  value={opt.nome}
                  onSelect={() => {
                    onChange(opt.nome, opt);
                    setOpen(false);
                    setSearch("");
                  }}
                  className="text-xs gap-2"
                >
                  {opt.imagem_url ? (
                    <img
                      src={opt.imagem_url}
                      alt={opt.nome}
                      loading="lazy"
                      className="h-7 w-7 shrink-0 rounded object-cover border border-border/40 bg-muted/40"
                    />
                  ) : (
                    <div className="h-7 w-7 shrink-0 rounded bg-muted/40 flex items-center justify-center border border-border/40">
                      <Dumbbell className="h-3 w-3 text-muted-foreground" />
                    </div>
                  )}
                  <span className="flex-1 truncate">{opt.nome}</span>
                  <span className="text-[10px] text-muted-foreground ml-1 shrink-0">{opt.grupo_muscular}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
};

const emptyExercise = (): ParsedExercise => ({
  // Identidade estável já no momento da criação (novo slot de prescrição).
  id: newId('ex'),
  exercise: '',
  series: '3',
  series2: '',
  reps: '8-12',
  rir: '',
  pause: '60s',
  description: '',
  variation: '',
});

const SortableExerciseItem: React.FC<{ id: string; position: number; onRemove: () => void; children: React.ReactNode }> = ({ id, position, onRemove, children }) => {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id });
  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.6 : 1,
  };
  return (
    <div ref={setNodeRef} style={style} className="rounded-lg border border-border/60 bg-background/60 p-3 space-y-2">
      <div className="flex items-center justify-between gap-2 -mt-1 -mx-1">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            className="cursor-grab active:cursor-grabbing touch-none p-1 text-muted-foreground hover:text-foreground"
            {...attributes}
            {...listeners}
            aria-label="Arrastar para reordenar"
          >
            <GripVertical className="h-4 w-4" />
          </button>
          <span className="text-[10px] font-bold text-muted-foreground uppercase">#{position}</span>
        </div>
        <Button variant="ghost" size="sm" className="h-7 px-2 text-xs text-destructive hover:text-destructive" onClick={onRemove}>
          <Trash2 className="h-3 w-3" />
        </Button>
      </div>
      {children}
    </div>
  );
};

const TrainingDayCard: React.FC<TrainingDayCardProps> = ({ day, index, onCopy, editable, onDayChange, onAiAssistedEdit }) => {
  const surface = DAY_SURFACES[index % DAY_SURFACES.length];
  const [editing, setEditing] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [localExercises, setLocalExercises] = useState<ParsedExercise[]>(day.exercises);
  const [exerciseOptions, setExerciseOptions] = useState<ExerciseOption[]>([]);
  const [exerciseCatalog, setExerciseCatalog] = useState<ExerciseCatalogItem[]>([]);
  const [aiOpen, setAiOpen] = useState(false);
  const params = useParams();
  const studentIdFromRoute = (params as any)?.id as string | undefined;

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  useEffect(() => {
    if (exerciseCatalog.length > 0) return;
    supabase
      .from('exercises')
      .select('id, nome, grupo_muscular, imagem_url')
      .order('nome')
      .then(({ data }) => {
        if (data) {
          setExerciseCatalog(data as any);
          setExerciseOptions(data.map((d: any) => ({ id: d.id, nome: d.nome, grupo_muscular: d.grupo_muscular, imagem_url: d.imagem_url })));
        }
      });
  }, [exerciseCatalog.length]);

  const handleFieldChange = (exIndex: number, field: keyof ParsedExercise, value: string) => {
    setLocalExercises(prev => {
      const copy = [...prev];
      copy[exIndex] = { ...copy[exIndex], [field]: value };
      return copy;
    });
  };

  /**
   * Substituição manual do exercício NO MESMO SLOT: preserva `id`, atualiza
   * `exercise` e `exerciseId` (catálogo). Nunca herda o exerciseId anterior.
   */
  const handleExerciseChange = (exIndex: number, name: string, catalogId?: string) => {
    setLocalExercises(prev => {
      const copy = [...prev];
      copy[exIndex] = { ...copy[exIndex], exercise: name, exerciseId: catalogId };
      return copy;
    });
  };

  const addExercise = () => {
    setLocalExercises(prev => [...prev, emptyExercise()]);
  };

  const removeExercise = (exIndex: number) => {
    setLocalExercises(prev => { const groupId = prev[exIndex]?.grupo_id; return (groupId ? ungroupExercises(prev, groupId) : prev).filter((_, i) => i !== exIndex); });
  };

  /**
   * Identidade estável do slot: `exercise.id` quando o plano é v2. Para planos
   * legacy (markdown) atribuímos um id local no início da edição, para que
   * reorder/keys nunca dependam de índice.
   */
  const exerciseKey = (ex: ParsedExercise, exIndex: number) => ex.id || `legacy-${exIndex}`;

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    setLocalExercises(prev => {
      return moveExerciseBlock(prev, String(active.id), String(over.id));
    });
  };

  const commitEdits = () => {
    const groupError = validateGroups(localExercises);
    if (groupError) { toast.error(groupError); return; }
    // Validate per-set entries before committing
    for (const ex of localExercises) {
      if (ex.setScheme?.mode === 'per_set') {
        const invalid = ex.setScheme.sets.some((s) => !s.target_reps || s.target_reps.trim() === '');
        if (invalid) {
          // eslint-disable-next-line no-alert
          alert(`Defina as repetições das ${ex.setScheme.sets.length} séries de "${ex.exercise || 'exercício sem nome'}".`);
          return;
        }
      }
    }
    // Séries = todas as linhas por série (qualquer tipo). Divergência é corrigida
    // automaticamente e apenas avisada — nunca bloqueia o salvamento.
    const mismatched = localExercises.filter((ex) => ex.setScheme?.mode === 'per_set'
      && (parseInt(ex.series || '0', 10) || ex.setScheme.sets.length) !== ex.setScheme.sets.length);
    if (mismatched.length) {
      toast.warning(`Número de séries ajustado ao número de metas em ${mismatched.map((ex) => `"${ex.exercise || 'exercício'}"`).join(', ')}.`);
    }
    const committed = localExercises.map((ex) => ex.setScheme?.mode === 'per_set' && ex.setScheme.sets.length
      ? { ...ex, series: String(ex.setScheme.sets.length) }
      : ex);
    setEditing(false);
    if (onDayChange) {
      onDayChange({ ...day, exercises: committed });
    }
  };

  const startEditing = () => {
    // Garante identidade estável mesmo para planos legacy sem `id`.
    setLocalExercises(day.exercises.map((ex) => (ex.id ? ex : { ...ex, id: newId('ex') })));
    setSelectedIds([]);
    setEditing(true);
  };

  const displayExercises = editing ? localExercises : day.exercises;

  const applyAiActions = (actions: AiEditAction[]) => {
    onAiAssistedEdit?.();
    setLocalExercises((prev) => {
      let list = [...prev];
      const norm = (s: string) =>
        (s || '')
          .toUpperCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .replace(/[^A-Z0-9 ]/g, ' ')
          .replace(/\s+/g, ' ')
          .trim();
      const findIdx = (action: AiEditAction): number => {
        if (typeof action.index === 'number' && action.index >= 0 && action.index < list.length) return action.index;
        if (action.match) {
          const target = norm(action.match);
          // exact
          let idx = list.findIndex((e) => norm(e.exercise) === target);
          if (idx >= 0) return idx;
          // partial
          idx = list.findIndex((e) => norm(e.exercise).includes(target) || target.includes(norm(e.exercise)));
          return idx;
        }
        return -1;
      };
      const fillDefaults = (ex: Partial<ParsedExercise>): ParsedExercise => ({
        exercise: ex.exercise || '',
        series: ex.series || '3',
        series2: ex.series2 || '',
        reps: ex.reps || '8-12',
        rir: ex.rir || '',
        pause: ex.pause || '60s',
        description: ex.description || '',
        variation: ex.variation || '',
      });

      for (const action of actions) {
        const op = action.op;
        if (op === 'add') {
          const newEx = fillDefaults(action.exercise || {});
          if (!newEx.exercise) continue;
          if (typeof action.index === 'number' && action.index >= 0 && action.index <= list.length) {
            list.splice(action.index, 0, newEx);
          } else {
            list.push(newEx);
          }
        } else if (op === 'remove') {
          const idx = findIdx(action);
          if (idx >= 0) list.splice(idx, 1);
        } else if (op === 'replace') {
          const idx = findIdx(action);
          const newEx = fillDefaults(action.exercise || {});
          if (idx >= 0 && newEx.exercise) list[idx] = newEx;
          else if (newEx.exercise) list.push(newEx);
        } else if (op === 'modify') {
          const idx = findIdx(action);
          if (idx >= 0 && action.exercise) {
            list[idx] = { ...list[idx], ...action.exercise } as ParsedExercise;
          }
        }
      }
      return list;
    });
  };

  // Handlers for structured fields
  const setMode = (exIndex: number, mode: StructureMode) => {
    setLocalExercises((prev) => {
      const copy = [...prev];
      const ex = { ...copy[exIndex] };
      if (mode === 'warmup_prep_work') {
        const sets = buildWarmupPrepWorkSets({ warmup: true, workSets: currentWorkSetCount(ex) });
        ex.setScheme = { mode: 'per_set', sets };
        ex.series = String(sets.length);
        ex.series2 = '';
        ex.reps = sets.map((x) => x.target_reps).join(' / ');
      } else if (mode === 'per_set') {
        // Initialize per-set from current series count / reps if not already set
        const currentPerSet = ex.setScheme?.mode === 'per_set' ? ex.setScheme.sets : null;
        if (!currentPerSet) {
          const s = Math.max(parseInt(ex.series || '3', 10) || 3, 1);
          const baseReps = (ex.reps || '10').split('+')[0]?.trim() || '10';
          const sets = Array.from({ length: s }, (_, i) => ({
            set_number: i + 1,
            set_type: 'work' as const,
            target_reps: baseReps,
          }));
          ex.setScheme = { mode: 'per_set', sets };
          ex.series = String(s);
          ex.series2 = '';
          ex.reps = sets.map((x) => x.target_reps).join(' / ');
        }
      } else if (mode === 'standard') {
        // Collapse per_set/recognition down to standard uniform
        if (ex.setScheme?.mode === 'per_set') {
          const first = ex.setScheme.sets[0]?.target_reps || ex.reps || '8-10';
          ex.series = String(ex.setScheme.sets.length);
          ex.reps = first;
          ex.series2 = '';
          ex.setScheme = undefined;
          copy[exIndex] = ex;
          return copy;
        }
        // Collapse: keep work portion only
        const [, workReps] = splitComposed(ex.reps || '');
        const s2 = parseInt(ex.series2 || '0', 10) || 0;
        if (s2 > 0) ex.series = String(s2);
        ex.series2 = '';
        ex.reps = workReps || ex.reps || '';
      } else {
        // recognition
        if (ex.setScheme?.mode === 'per_set') {
          ex.setScheme = undefined;
          ex.series = String(ex.setScheme ? 3 : parseInt(ex.series || '3', 10) || 3);
        }
        // Expand to recognition + work
        if (!ex.series2 || parseInt(ex.series2, 10) <= 0) {
          ex.series2 = ex.series && parseInt(ex.series, 10) > 0 ? ex.series : '3';
          ex.series = '1';
        }
        if (!isCompositeReps(ex.reps || '')) {
          const r = ex.reps || '8-10';
          ex.reps = `12 + ${r}`;
        }
      }
      copy[exIndex] = ex;
      return copy;
    });
  };

  const updatePerSetReps = (exIndex: number, setIdx: number, val: string) => {
    setLocalExercises((prev) => {
      const copy = [...prev];
      const ex = { ...copy[exIndex] };
      if (ex.setScheme?.mode !== 'per_set') return copy;
      const sets = ex.setScheme.sets.map((s, i) => (i === setIdx ? { ...s, target_reps: val } : s));
      ex.setScheme = { mode: 'per_set', sets };
      ex.series = String(sets.length);
      ex.reps = sets.map((s) => s.target_reps).join(' / ');
      copy[exIndex] = ex;
      return copy;
    });
  };

  const updatePerSetType = (exIndex: number, setIdx: number, type: PlanSetType) => {
    setLocalExercises((prev) => {
      const copy = [...prev];
      const ex = { ...copy[exIndex] };
      if (ex.setScheme?.mode !== 'per_set') return copy;
      const sets = ex.setScheme.sets.map((s, i) => (i === setIdx ? { ...s, set_type: type } : s));
      ex.setScheme = { mode: 'per_set', sets };
      copy[exIndex] = ex;
      return copy;
    });
  };

  /** Atalho dentro do modo por série: com ou sem a linha de aquecimento. */
  const applyWarmupTemplate = (exIndex: number, warmup: boolean) => {
    setLocalExercises((prev) => {
      const copy = [...prev];
      const ex = { ...copy[exIndex] };
      const sets = buildWarmupPrepWorkSets({ warmup, workSets: currentWorkSetCount(ex) });
      ex.setScheme = { mode: 'per_set', sets };
      ex.series = String(sets.length);
      ex.series2 = '';
      ex.reps = sets.map((x) => x.target_reps).join(' / ');
      copy[exIndex] = ex;
      return copy;
    });
  };

  const addPerSetSlot = (exIndex: number) => {
    setLocalExercises((prev) => {
      const copy = [...prev];
      const ex = { ...copy[exIndex] };
      if (ex.setScheme?.mode !== 'per_set') return copy;
      const last = ex.setScheme.sets[ex.setScheme.sets.length - 1];
      const sets = [
        ...ex.setScheme.sets,
        { set_number: ex.setScheme.sets.length + 1, set_type: 'work' as const, target_reps: last?.target_reps || '10' },
      ];
      ex.setScheme = { mode: 'per_set', sets };
      ex.series = String(sets.length);
      ex.reps = sets.map((s) => s.target_reps).join(' / ');
      copy[exIndex] = ex;
      return copy;
    });
  };

  const removePerSetSlot = (exIndex: number, setIdx: number) => {
    setLocalExercises((prev) => {
      const copy = [...prev];
      const ex = { ...copy[exIndex] };
      if (ex.setScheme?.mode !== 'per_set') return copy;
      if (ex.setScheme.sets.length <= 1) return copy;
      const sets = ex.setScheme.sets.filter((_, i) => i !== setIdx).map((s, i) => ({ ...s, set_number: i + 1 }));
      ex.setScheme = { mode: 'per_set', sets };
      ex.series = String(sets.length);
      ex.reps = sets.map((s) => s.target_reps).join(' / ');
      copy[exIndex] = ex;
      return copy;
    });
  };

  const setRecSeries = (exIndex: number, val: string) => {
    setLocalExercises((prev) => {
      const copy = [...prev];
      copy[exIndex] = { ...copy[exIndex], series: val };
      return copy;
    });
  };
  const setWorkSeries = (exIndex: number, val: string) => {
    setLocalExercises((prev) => {
      const copy = [...prev];
      copy[exIndex] = { ...copy[exIndex], series2: val };
      return copy;
    });
  };
  const setStandardSeries = (exIndex: number, val: string) => {
    setLocalExercises((prev) => {
      const copy = [...prev];
      copy[exIndex] = { ...copy[exIndex], series: val, series2: '' };
      return copy;
    });
  };
  const setRecReps = (exIndex: number, val: string) => {
    setLocalExercises((prev) => {
      const copy = [...prev];
      const [, w] = splitComposed(copy[exIndex].reps || '');
      copy[exIndex] = { ...copy[exIndex], reps: `${val} + ${w || '8-10'}` };
      return copy;
    });
  };
  const setWorkReps = (exIndex: number, val: string) => {
    setLocalExercises((prev) => {
      const copy = [...prev];
      const [r] = splitComposed(copy[exIndex].reps || '');
      copy[exIndex] = { ...copy[exIndex], reps: `${r || '12'} + ${val}` };
      return copy;
    });
  };
  const setStandardReps = (exIndex: number, val: string) => {
    setLocalExercises((prev) => {
      const copy = [...prev];
      copy[exIndex] = { ...copy[exIndex], reps: val };
      return copy;
    });
  };

  return (
    <Card className={`overflow-hidden border ${surface}`}>
      <CardContent className="p-0">
        <div className="flex items-center justify-between gap-3 border-b border-border/60 px-4 py-3">
          <div className="flex items-center gap-2 flex-1 min-w-0">
            <Dumbbell className="h-4 w-4 text-primary shrink-0" />
            {editing ? (
              <Select
                value={day.day}
                onValueChange={(val) => onDayChange?.({ ...day, exercises: localExercises, day: val })}
              >
                <SelectTrigger className="h-7 text-xs w-[160px] px-2">
                  <CalendarDays className="h-3 w-3 mr-1 opacity-60" />
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {['SEGUNDA-FEIRA','TERÇA-FEIRA','QUARTA-FEIRA','QUINTA-FEIRA','SEXTA-FEIRA','SÁBADO','DOMINGO','TREINO A','TREINO B','TREINO C','TREINO D','TREINO E'].map(d => (
                    <SelectItem key={d} value={d} className="text-xs">{d}</SelectItem>
                  ))}
                  {!['SEGUNDA-FEIRA','TERÇA-FEIRA','QUARTA-FEIRA','QUINTA-FEIRA','SEXTA-FEIRA','SÁBADO','DOMINGO','TREINO A','TREINO B','TREINO C','TREINO D','TREINO E'].includes(day.day) && (
                    <SelectItem value={day.day} className="text-xs">{day.day} (atual)</SelectItem>
                  )}
                </SelectContent>
              </Select>
            ) : (
              <h4 className="font-semibold text-sm truncate">{day.day}</h4>
            )}
            <span className="text-xs text-muted-foreground shrink-0">({day.exercises.length} ex.)</span>
          </div>
          <div className="flex items-center gap-1">
            {!editing && <Button variant="ghost" size="icon" className="h-7 w-7" aria-label="Baixar PDF do treino" title="Baixar PDF do treino" onClick={() => { void import('@/lib/generateWorkoutDayPDF').then(({ generateWorkoutDayPDF }) => generateWorkoutDayPDF({ ...day, exercises: displayExercises })); }}><FileDown className="h-3.5 w-3.5" /></Button>}
            {editable && !editing && (
              <Button variant="ghost" size="sm" className="h-7 gap-1 px-2 text-xs" onClick={startEditing}>
                <Pencil className="h-3 w-3" /> Editar
              </Button>
            )}
            {editing && (
              <>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-7 gap-1 px-2 text-xs"
                  title="Copiar treino deste dia"
                  onClick={async () => {
                    const text = buildDayFullCopyText({ ...day, exercises: localExercises }, localExercises);
                    try {
                      await navigator.clipboard.writeText(text);
                      toast.success(`Treino de ${day.day} copiado.`);
                    } catch {
                      toast.error('Não foi possível copiar.');
                    }
                  }}
                >
                  <Copy className="h-3 w-3" /> Copiar
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-7 gap-1 px-2 text-xs border-primary/40 text-primary hover:text-primary hover:bg-primary/10"
                  onClick={() => setAiOpen(true)}
                >
                  <Sparkles className="h-3 w-3" /> IA
                </Button>
                <Button variant="default" size="sm" className="h-7 gap-1 px-2 text-xs" onClick={commitEdits}>
                  <Check className="h-3 w-3" /> Confirmar
                </Button>
              </>
            )}
          </div>
        </div>

        {editing ? (
          // ===== EDIT MODE: structured cards per exercise =====
          <div className="space-y-3 p-3">
            {selectedIds.length > 0 && <div className="flex flex-wrap gap-2">
              {(['superset', 'biset'] as const).map(type => <Button key={type} size="sm" variant="outline" disabled={selectedIds.length !== 2} onClick={() => {
                try { setLocalExercises(groupExercises(localExercises, selectedIds, type, newId('group'))); setSelectedIds([]); } catch (error) { toast.error(error instanceof Error ? error.message : 'Não foi possível agrupar.'); }
              }}>Agrupar como {type === 'superset' ? 'Superset' : 'Bi-set'}</Button>)}
            </div>}
            <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
              <SortableContext items={exerciseBlocks(displayExercises).map(block => block.id)} strategy={verticalListSortingStrategy}>
                {exerciseBlocks(displayExercises).map(block => (
                  <SortableExerciseItem key={block.id} id={block.id} position={block.indices[0] + 1} onRemove={() => {
                    const ids = new Set(block.indices.map(i => displayExercises[i].id));
                    setLocalExercises(prev => prev.filter(ex => !ids.has(ex.id)));
                  }}>
                    {block.indices.length === 2 && <div className="flex flex-wrap items-center gap-2 border-b border-primary/30 pb-2">
                      <span className="text-xs font-semibold text-primary">{displayExercises[block.indices[0]].tipo_grupo === 'superset' ? 'Superset' : 'Bi-set'} · A1 / A2</span>
                      <label className="flex items-center gap-2 text-xs">Pausa A → B
                        <Input aria-label="Pausa A para B" type="number" min={0} max={10} className="h-7 w-16" value={displayExercises[block.indices[0]].pausa_grupo_s ?? 0} onChange={e => {
                          const pause = Math.min(10, Math.max(0, Number(e.target.value)));
                          setLocalExercises(prev => prev.map(ex => ex.grupo_id === block.id ? { ...ex, pausa_grupo_s: pause } : ex));
                        }} />s
                      </label>
                      <Button variant="ghost" size="sm" onClick={() => setLocalExercises(prev => ungroupExercises(prev, block.id))}>Desagrupar</Button>
                    </div>}
                    {block.indices.map(exIndex => {
                  const ex = displayExercises[exIndex];
                  const mode = detectMode(ex);
                  const [recReps, workReps] = splitComposed(ex.reps || '');
                  return (
                    <div key={exerciseKey(ex, exIndex)} className={ex.grupo_id ? 'space-y-2 border-l-2 border-primary/40 pl-3 py-2' : 'space-y-2'}>
                      {!ex.grupo_id && <label className="flex items-center gap-2 text-xs text-muted-foreground"><Checkbox aria-label={`Selecionar ${ex.exercise}`} checked={selectedIds.includes(ex.id ?? '')} onCheckedChange={checked => setSelectedIds(prev => checked ? [...prev, ex.id ?? ''] : prev.filter(id => id !== ex.id))} />Selecionar para grupo</label>}
                      {ex.grupo_id && <p className="text-xs text-primary font-semibold">{ex.ordem_grupo === 'A' ? 'A1' : 'A2'}</p>}
                      <div className="flex flex-wrap items-center gap-2">
                        <ExerciseThumb name={ex.exercise} catalog={exerciseCatalog} />
                        <div className="flex-1 min-w-[180px]">
                          <ExerciseCombobox
                            value={ex.exercise}
                            options={exerciseOptions}
                            onChange={(val, opt) => handleExerciseChange(exIndex, val, opt?.id)}
                          />
                        </div>
                        <Select value={mode} onValueChange={(v) => setMode(exIndex, v as StructureMode)}>
                          <SelectTrigger className="h-7 text-xs w-[210px] px-2">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="standard" className="text-xs">Padrão</SelectItem>
                            <SelectItem value="recognition" className="text-xs">Reconhecimento + trabalho</SelectItem>
                            <SelectItem value="per_set" className="text-xs">Repetições por série</SelectItem>
                            <SelectItem value="warmup_prep_work" className="text-xs">Aquecimento + preparatória + trabalho</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                      <WorkoutMethodEditor exercise={ex} onChange={patch => setLocalExercises(prev => prev.map((item, i) => i === exIndex ? { ...item, ...patch } : item))} />

                      {mode === 'per_set' ? (
                        <div className="space-y-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-[10px] text-muted-foreground uppercase tracking-wide">Atalho:</span>
                            <Button type="button" variant="outline" size="sm" className="h-6 px-2 text-[11px]" onClick={() => applyWarmupTemplate(exIndex, true)}>Aquec. + prep. + trabalho</Button>
                            <Button type="button" variant="outline" size="sm" className="h-6 px-2 text-[11px]" onClick={() => applyWarmupTemplate(exIndex, false)}>Prep. + trabalho</Button>
                          </div>
                          <div className="space-y-1.5">
                            {(ex.setScheme?.sets ?? []).map((s, sIdx) => (
                              <div key={sIdx} className="flex items-center gap-2">
                                <span className="text-[10px] font-bold uppercase text-muted-foreground w-12 shrink-0">Série {sIdx + 1}</span>
                                <Select value={normalizePlanSetType(s.set_type)} onValueChange={(v) => updatePerSetType(exIndex, sIdx, v as PlanSetType)}>
                                  <SelectTrigger aria-label={`Tipo da série ${sIdx + 1}`} className={`h-7 text-xs w-[124px] px-2 shrink-0 font-semibold ${SET_TYPE_TEXT_CLASS[normalizePlanSetType(s.set_type)]}`}>
                                    <SelectValue />
                                  </SelectTrigger>
                                  <SelectContent>
                                    {PLAN_SET_TYPES.map((t) => (
                                      <SelectItem key={t} value={t} className={`text-xs ${SET_TYPE_TEXT_CLASS[t]}`}>{SET_TYPE_LABEL[t]}</SelectItem>
                                    ))}
                                  </SelectContent>
                                </Select>
                                <Textarea
                                  value={s.target_reps}
                                  onChange={(e) => updatePerSetReps(exIndex, sIdx, e.target.value)}
                                  placeholder="Reps (ex: 12, 8-10, AMRAP)"
                                  className="text-xs h-7 min-h-[28px] flex-1 resize-none px-2 py-1"
                                  rows={1}
                                />
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  className="h-7 w-7 p-0 text-destructive"
                                  onClick={() => removePerSetSlot(exIndex, sIdx)}
                                  disabled={(ex.setScheme?.sets.length ?? 0) <= 1}
                                  title="Remover série"
                                >
                                  <Trash2 className="h-3 w-3" />
                                </Button>
                              </div>
                            ))}
                            <Button variant="outline" size="sm" className="h-7 gap-1 text-xs" onClick={() => addPerSetSlot(exIndex)}>
                              <Plus className="h-3 w-3" /> Adicionar série
                            </Button>
                          </div>
                          <div className="grid grid-cols-2 gap-2">
                            <div className="space-y-0.5">
                              <label className="text-[10px] text-muted-foreground uppercase tracking-wide">RIR</label>
                              <QuickSelect value={ex.rir} options={RIR_OPTS} onChange={(v) => handleFieldChange(exIndex, 'rir', v)} width="w-full" />
                            </div>
                            <div className="space-y-0.5">
                              <label className="text-[10px] text-muted-foreground uppercase tracking-wide">Pausa</label>
                              <QuickSelect value={ex.pause} options={PAUSE_OPTS} onChange={(v) => handleFieldChange(exIndex, 'pause', v)} width="w-full" />
                            </div>
                          </div>
                          {hasTypedSets(ex.setScheme?.sets) ? (
                            <div className="flex min-w-0 items-center gap-1 text-muted-foreground">
                              <span className="shrink-0 text-[10px]">Resumo:</span>
                              <FitSummaryLine
                                full={typedSetsSummary(ex.setScheme?.sets)}
                                compact={typedSetsSummary(ex.setScheme?.sets, 'compact')}
                                basePx={12}
                                className="flex-1 font-mono text-foreground"
                              />
                            </div>
                          ) : (
                          <p className="text-[10px] text-muted-foreground">
                            <>Markdown: <span className="font-mono text-foreground">{(ex.setScheme?.sets.length ?? 0)} × ({(ex.setScheme?.sets ?? []).map((s) => s.target_reps || '?').join(' / ')})</span></>
                          </p>
                          )}
                        </div>
                      ) : mode === 'standard' ? (
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                          <div className="space-y-0.5">
                            <label className="text-[10px] text-muted-foreground uppercase tracking-wide">Séries</label>
                            <QuickSelect value={ex.series} options={WORK_SERIES_OPTS} onChange={(v) => setStandardSeries(exIndex, v)} />
                          </div>
                          <div className="space-y-0.5">
                            <label className="text-[10px] text-muted-foreground uppercase tracking-wide">Reps</label>
                            <QuickSelect value={ex.reps} options={WORK_REPS_OPTS} onChange={(v) => setStandardReps(exIndex, v)} />
                          </div>
                          <div className="space-y-0.5">
                            <label className="text-[10px] text-muted-foreground uppercase tracking-wide">RIR</label>
                            <QuickSelect value={ex.rir} options={RIR_OPTS} onChange={(v) => handleFieldChange(exIndex, 'rir', v)} />
                          </div>
                          <div className="space-y-0.5">
                            <label className="text-[10px] text-muted-foreground uppercase tracking-wide">Pausa</label>
                            <QuickSelect value={ex.pause} options={PAUSE_OPTS} onChange={(v) => handleFieldChange(exIndex, 'pause', v)} />
                          </div>
                        </div>
                      ) : (
                        <div className="space-y-2">
                          <div className="grid grid-cols-2 gap-2">
                            <div className="rounded-md border border-dashed border-primary/30 p-2 space-y-1">
                              <p className="text-[10px] font-bold text-primary uppercase tracking-wider">Reconhecimento</p>
                              <div className="grid grid-cols-2 gap-1.5">
                                <div className="space-y-0.5">
                                  <label className="text-[9px] text-muted-foreground uppercase">Séries</label>
                                  <QuickSelect value={ex.series} options={REC_SERIES_OPTS} onChange={(v) => setRecSeries(exIndex, v)} width="w-full" />
                                </div>
                                <div className="space-y-0.5">
                                  <label className="text-[9px] text-muted-foreground uppercase">Reps</label>
                                  <QuickSelect value={recReps} options={REC_REPS_OPTS} onChange={(v) => setRecReps(exIndex, v)} width="w-full" />
                                </div>
                              </div>
                            </div>
                            <div className="rounded-md border border-dashed border-accent/40 p-2 space-y-1">
                              <p className="text-[10px] font-bold text-accent-foreground uppercase tracking-wider">Trabalho</p>
                              <div className="grid grid-cols-2 gap-1.5">
                                <div className="space-y-0.5">
                                  <label className="text-[9px] text-muted-foreground uppercase">Séries</label>
                                  <QuickSelect value={ex.series2} options={WORK_SERIES_OPTS} onChange={(v) => setWorkSeries(exIndex, v)} width="w-full" />
                                </div>
                                <div className="space-y-0.5">
                                  <label className="text-[9px] text-muted-foreground uppercase">Reps</label>
                                  <QuickSelect value={workReps} options={WORK_REPS_OPTS} onChange={(v) => setWorkReps(exIndex, v)} width="w-full" />
                                </div>
                              </div>
                            </div>
                          </div>
                          <div className="grid grid-cols-2 gap-2">
                            <div className="space-y-0.5">
                              <label className="text-[10px] text-muted-foreground uppercase tracking-wide">RIR (trabalho)</label>
                              <QuickSelect value={ex.rir} options={RIR_OPTS} onChange={(v) => handleFieldChange(exIndex, 'rir', v)} width="w-full" />
                            </div>
                            <div className="space-y-0.5">
                              <label className="text-[10px] text-muted-foreground uppercase tracking-wide">Pausa</label>
                              <QuickSelect value={ex.pause} options={PAUSE_OPTS} onChange={(v) => handleFieldChange(exIndex, 'pause', v)} width="w-full" />
                            </div>
                          </div>
                          <p className="text-[10px] text-muted-foreground">
                            Resumo: <span className="font-mono text-foreground">{ex.series || '?'}x{recReps || '?'} + {ex.series2 || '?'}x{workReps || '?'}</span>
                          </p>
                        </div>
                      )}

                      <VideoRequestButton exerciseName={ex.exercise} />
                      <div className="flex items-center gap-2">
                        <label className="text-[10px] text-muted-foreground uppercase tracking-wide shrink-0">Variação</label>
                        <div className="flex-1">
                          <ExerciseCombobox
                            value={ex.variation}
                            options={exerciseOptions}
                            onChange={(val) => handleFieldChange(exIndex, 'variation', val)}
                          />
                        </div>
                      </div>

                      <div className="space-y-1">
                        <label className="text-[10px] text-muted-foreground uppercase tracking-wide">Descrição / Instruções</label>
                        <Textarea
                          value={ex.description || ''}
                          onChange={(e) => handleFieldChange(exIndex, 'description', e.target.value)}
                          placeholder="Instruções específicas para o aluno..."
                          className="text-xs min-h-[60px] resize-none"
                        />
                      </div>
                    </div>
                  );
                })}
                  </SortableExerciseItem>
                ))}
              </SortableContext>
            </DndContext>
            <Button variant="outline" size="sm" className="w-full gap-2 text-xs" onClick={addExercise}>
              <Plus className="h-3 w-3" /> Adicionar exercício
            </Button>
          </div>
        ) : (
          // ===== READ MODE: original table =====
          <div className="px-2 py-2 overflow-x-auto">
            <Table className="text-xs">
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead className="h-9 px-3">Treino do Dia</TableHead>
                  <TableHead className="h-9 px-2 w-[50px]"></TableHead>
                  <TableHead className="h-9 px-3">Exercício</TableHead>
                  <TableHead className="h-9 px-3 text-center">Séries</TableHead>
                  <TableHead className="h-9 px-3 text-center">Séries 2</TableHead>
                  <TableHead className="h-9 px-3 text-center">Reps</TableHead>
                  <TableHead className="h-9 px-3 text-center">RIR</TableHead>
                  <TableHead className="h-9 px-3 text-center">Pausa</TableHead>
                  <TableHead className="h-9 px-3 hidden sm:table-cell">Descrição</TableHead>
                  <TableHead className="h-9 px-3">Variação</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {displayExercises.map((ex, exIndex) => (
                  <TableRow key={`${day.day}-${ex.exercise}-${exIndex}`}>
                    <TableCell className="px-3 py-2 font-semibold text-primary align-top whitespace-nowrap">{day.day}</TableCell>
                    <TableCell className="px-2 py-2 align-middle">
                      <ExerciseThumb name={ex.exercise} catalog={exerciseCatalog} />
                    </TableCell>
                    <TableCell className="px-3 py-2 font-medium align-top">{ex.exercise}{executionSummary(ex) && <p className="mt-1 text-[10px] text-primary">{executionSummary(ex)}</p>}{ex.setScheme?.mode === 'per_set' && hasTypedSets(ex.setScheme.sets) && <FitSummaryLine full={typedSetsSummary(ex.setScheme.sets)} compact={typedSetsSummary(ex.setScheme.sets, 'compact')} basePx={11} className="mt-1 text-muted-foreground" testId="typed-sets-summary" />}</TableCell>
                    <TableCell className="px-3 py-2 text-center align-top">{ex.series || '—'}</TableCell>
                    <TableCell className="px-3 py-2 text-center align-top">{ex.series2 || '—'}</TableCell>
                    <TableCell className="px-3 py-2 text-center align-top">{ex.reps || '—'}</TableCell>
                    <TableCell className="px-3 py-2 text-center align-top">{ex.rir || '—'}</TableCell>
                    <TableCell className="px-3 py-2 text-center align-top">{ex.pause || '—'}</TableCell>
                    <TableCell className="px-3 py-2 align-top text-muted-foreground hidden sm:table-cell max-w-[200px]">
                      {[executionSummary(ex), ex.description].filter(Boolean).join(' · ') || '—'}
                    </TableCell>
                    <TableCell className="px-3 py-2 align-top text-muted-foreground">{ex.variation || '—'}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}

        <div className="flex items-center justify-between border-t border-border/60 bg-background/60 px-4 py-3">
          <span className="text-xs font-semibold tracking-wide text-foreground">
            Total: {day.exercises.length} exercícios · {day.exercises.reduce((n, ex) => n + seriesDeTrabalho(ex as never), 0)} séries de trabalho
          </span>
        </div>
      </CardContent>
      <AiEditExerciseDialog
        open={aiOpen}
        onOpenChange={setAiOpen}
        dayName={day.day}
        currentExercises={localExercises}
        exerciseCatalog={exerciseCatalog.map((c) => ({ nome: c.nome, grupo_muscular: c.grupo_muscular, imagem_url: c.imagem_url }))}
        studentId={studentIdFromRoute}
        onApply={applyAiActions}
      />
    </Card>
  );
};

export default TrainingDayCard;
