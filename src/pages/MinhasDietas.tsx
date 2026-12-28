import FreeMealCard from '@/components/xp/FreeMealCard';
import { recipeLockedMealIndexes } from '@/lib/mealBank/recipeChoiceLock';
import { getWeekRange, summarizeDietWeek } from '@/lib/localTrackingWeek';
import { lazyWithRetry } from '@/lib/appUpdate/lazyWithRetry';
import { resolveStudentDayTarget } from '@/lib/studentDietDayTarget';
import { displayedDayMacros, displayedDayDifference, integerFoodGrams, recipeCurrentMacros, prepMatchesFoods } from '@/lib/studentMealDisplay';
import React, { useEffect, useState, useMemo, useCallback } from 'react';
import AppLayout from '@/components/AppLayout';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from '@/i18n';
import { getCachedPlanTranslation, translatePlanTexts } from '@/lib/planTranslation';
import { translateDisplayText, type PlanTextDictionary } from '@/lib/planTranslationDisplay';
import { UtensilsCrossed } from 'lucide-react';
import { parseSections, type ParsedSection } from '@/lib/dietResultParser';
import { parseTrainingSections } from '@/lib/trainingResultParser';
import StudentMealCard from '@/components/diet/StudentMealCard';
import DailyCaloriesCard from '@/components/diet/DailyCaloriesCard';
import HydrationCard from '@/components/diet/HydrationCard';
import {
  rebalanceFutureMeals,
  sumMealMacros,
  type Macros,
} from '@/lib/dailyDietRebalance';

import { Button } from '@/components/ui/button';
import { useDailyTracking } from '@/hooks/useDailyTracking';
import { fetchWithCache, setCache } from '@/lib/offlineCache';
import { CLEARED_BY_OPTION_SWITCH, latestWeighLogs, overlayDayWeighLogs, plannedFromMeal, weighLogKey, weighPlanMeals, type DayFoodWeigh, type WeighLogRecord } from '@/lib/mealWeigh';
import { dayRowRef, dayStateFromLog, removeDayRow, setDayRowChoice, type DayWeighState } from '@/lib/mealWeigh/dayEdit';
import { insertDayWeighLog } from '@/components/diet/mealWeigh/dayLogApi';
import { weighEntry } from '@/lib/mealWeigh/editItems';
import ReweighDialog from '@/components/diet/mealWeigh/ReweighDialog';
import ProtocolsDialog from '@/components/diet/ProtocolsDialog';
import { protocolsToKeys, type SavedProtocols, type ProtocolKey } from '@/lib/dietProtocols';
import { ListChecks, ScanBarcode } from 'lucide-react';
import { toast } from 'sonner';
import { MEAL_SAVE_ERROR_MESSAGE } from '@/lib/mealWeigh/saveError';
const FoodScanner = lazyWithRetry(() => import('@/components/diet/FoodScanner'));
const MealWeighScreen = lazyWithRetry(() => import('@/components/diet/mealWeigh/MealWeighScreen'));
const DayWeighFoodSheet = lazyWithRetry(() => import('@/components/diet/mealWeigh/DayWeighFoodSheet'));
import { usePremiumScale } from '@/hooks/usePremiumScale';
import { buildCarbCycleDays } from '@/lib/dietAiActions';
import { parseDietPlanLoose } from '@/lib/dietSchema';
import {
  applyStudentMealOptions,
  bankOptionToStudent,
  buildStructuredDisplayGroups,
  canonicalDayFor,
  isStructuredPublishedDiet,
  matchCanonicalMeals,
  savedThirdOption,
  studentMealOptionsForDay,
  type StudentMealChoice,
  type StudentMealOption,
  type StudentOptionItem,
  type StudentStructuredDay,
} from '@/lib/studentStructuredDiet';
import { mealSlotsFor, mealTargetMacros, type MealSlot } from '@/lib/mealBank';
import { autoBankOptionsForWeek, defaultRecipeFilters, mealArticle, studentRecipesFor, type StudentRecipe } from '@/lib/mealBank/studentRecipes';
import { useStudentRecipeData } from '@/hooks/useStudentRecipeData';
import MealRecipesSheet from '@/components/diet/MealRecipesSheet';
import { useStudentPlanRealtime } from '@/hooks/useStudentPlanRealtime';
import { adjustStudentPortions, type PortionAdjustResult } from '@/lib/studentPortionAdjust';
import {
  formatSignedKcalDiff,
  mealCompletionExcess,
  rebalanceSingleMeal,
  recomputeMealTotals,
  type CompletionExcess,
  type SingleMealRebalance,
} from '@/lib/studentMealGuard';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';

const WEEKDAY_LABELS = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];
const WEEKDAY_KEYS = ['seg', 'ter', 'qua', 'qui', 'sex', 'sab', 'dom'] as const;
const WEEKDAY_KEYS_EN = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'] as const;
const OPTION_TITLE_REGEX = /(op[cç][aã]o|card[aá]pio)/i;
/** Botão "Protocolos" escondido por enquanto (a lógica e o diálogo continuam). */
const SHOW_PROTOCOLS_BUTTON = false;

/**
 * Opção escolhida por refeição/dia ("grupo-refeição"); nome guardado para o treinador ler.
 * n = 1 → Opção 2; n = 2 → receita (itens ajustados guardados, vale só na `data`).
 * Escolhas antigas n = 2 sem itens = antiga Opção 3 salva pelo admin.
 */
interface OptionChoice {
  n: number;
  nome?: string;
  refeicao?: string;
  dia?: string;
  codigo?: string;
  data?: string;
  prep?: string | null;
  itens?: StudentOptionItem[];
}
type OptionChoices = Record<string, OptionChoice>;
const RECIPE_CHOICE = 2;
const parseOptionChoices = (raw: unknown): OptionChoices => {
  const out: OptionChoices = {};
  if (!raw || typeof raw !== 'object') return out;
  Object.entries(raw as Record<string, any>).forEach(([k, v]) => {
    const n = typeof v === 'number' ? v : Number(v?.n);
    if (Number.isInteger(n) && n > 0) out[k] = { ...(typeof v === 'object' ? v : {}), n };
  });
  return out;
};
// HOTFIX ALUNO — nova versão de schema invalida o cache antigo (sem conteudo_json).
const DIET_DISPLAY_SCHEMA_VERSION = 'structured-v1';

/**
 * Recover a previously-applied carb cycle saved in the diet markdown notes
 * (format: "🔄 Ciclo de Carboidratos" + "Low Carb: ..." / "High Carb: ...").
 */
const extractCarbCycleFromMarkdown = (
  markdown: string,
): { lowCarbDays: string[]; highCarbDays: string[] } | undefined => {
  if (!markdown) return undefined;
  if (!markdown.toLowerCase().includes('ciclo de carbo')) return undefined;
  const parseDays = (label: 'low carb' | 'high carb'): string[] => {
    const re = new RegExp(`${label}\\s*:\\s*([^\\n]+)`, 'i');
    const m = markdown.match(re);
    if (!m) return [];
    return m[1]
      .split(/[,;/]/)
      .map((s) => s.trim().toLowerCase().replace(/\(.*$/, '').trim())
      .filter(Boolean)
      .map((s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, ''));
  };
  const low = parseDays('low carb');
  const high = parseDays('high carb');
  if (low.length === 0 && high.length === 0) return undefined;
  return { lowCarbDays: low, highCarbDays: high };
};

const parseNum = (v?: string) => {
  if (!v) return 0;
  const n = Number(v.replace(/[^\d.,]/g, '').replace(',', '.'));
  return Number.isFinite(n) ? n : 0;
};

const formatValue = (value: number, suffix = '') => `${Math.round(value || 0)}${suffix}`;

const cleanMarkdownContent = (raw: string) =>
  raw
    .replace(/^#+\s*/gm, '')
    .replace(/\*\*/g, '')
    .replace(/\r/g, '')
    .trim();

const extractLooseMarkdownTable = (raw: string): { headers: string[]; rows: string[][] } | null => {
  const cleaned = cleanMarkdownContent(raw);
  const separatorMatch = cleaned.match(/\|(?:\s*:?-{3,}:?\s*\|){2,}/);

  if (!separatorMatch || separatorMatch.index === undefined) return null;

  const columnCount = (separatorMatch[0].match(/\|/g)?.length ?? 0) - 1;
  if (columnCount < 2) return null;

  const splitCells = (value: string) =>
    value
      .split('|')
      .map((cell) => cell.replace(/\n/g, ' ').replace(/\s+/g, ' ').trim())
      .filter(Boolean);

  const beforeSeparator = cleaned.slice(0, separatorMatch.index).trim();
  const afterSeparator = cleaned.slice(separatorMatch.index + separatorMatch[0].length).trim();
  const headers = splitCells(beforeSeparator).slice(-columnCount);
  const cells = splitCells(afterSeparator);
  const rows: string[][] = [];

  for (let index = 0; index < cells.length; index += columnCount) {
    const row = cells.slice(index, index + columnCount);
    if (row.length === columnCount) rows.push(row);
  }

  return headers.length === columnCount && rows.length > 0 ? { headers, rows } : null;
};

const MinhasDietas = () => {
  const { user } = useAuth();
  const { language } = useLanguage();
  const [sections, setSections] = useState<ParsedSection[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedGroupIndex, setSelectedGroupIndex] = useState(0);
  const [selectedWeekday, setSelectedWeekday] = useState(() => (new Date().getDay() + 6) % 7);
  // Índices dos dias (0=seg..6=dom) em que o aluno tem treino agendado.
  const [trainingDayIndices, setTrainingDayIndices] = useState<number[]>([]);
  const [substitutions, setSubstitutions] = useState<Record<string, any[]>>({});
  const [optionChoices, setOptionChoices] = useState<OptionChoices>({});
  /** Última refeição editada pelo aluno em cada dia (estado CURRENT). */
  const [editedMealByGroup, setEditedMealByGroup] = useState<Record<number, number>>({});

  const [planVersion, setPlanVersion] = useState<string | null>(null);
  const [dietMarkdown, setDietMarkdown] = useState<string>('');
  const [protocolKeys, setProtocolKeys] = useState<ProtocolKey[]>([]);
  const [weeklySchedule, setWeeklySchedule] = useState<any | null>(null);
  const [showProtocols, setShowProtocols] = useState(false);
  // HOTFIX ALUNO — dieta structured publicada (fonte de verdade do cardápio).
  const [structuredPlan, setStructuredPlan] = useState<any | null>(null);
  const [publishedTargets, setPublishedTargets] = useState<Partial<Macros> | null>(null);
  const [structuredProtocols, setStructuredProtocols] = useState<any | null>(null);
  // Alterações do aluno persistidas no banco (visíveis ao treinador).
  const [planId, setPlanId] = useState<string | null>(null);
  const remoteGroupsRef = React.useRef<Record<string, any>>({});
  const dirtyRef = React.useRef(false);
  const [overrideTick, setOverrideTick] = useState(0);
  const [overridesReadyKey, setOverridesReadyKey] = useState('');

  // Key local substitutions per plan version so admin edits invalidate stale subs
  const subsStorageKey = user && planVersion ? `diet-subs-${user.id}-${planVersion}` : '';

  // Load persisted substitutions
  useEffect(() => {
    if (!subsStorageKey) return;
    try {
      const raw = localStorage.getItem(subsStorageKey);
      setSubstitutions(raw ? JSON.parse(raw) : {});
      const rawMeta = localStorage.getItem(`${subsStorageKey}-meta`);
      setEditedMealByGroup(rawMeta ? JSON.parse(rawMeta) : {});
      const rawOpts = localStorage.getItem(`${subsStorageKey}-opts`);
      setOptionChoices(parseOptionChoices(rawOpts ? JSON.parse(rawOpts) : {}));

      // Cleanup old subs from previous plan versions for this user
      if (user) {
        const prefix = `diet-subs-${user.id}-`;
        for (let i = localStorage.length - 1; i >= 0; i--) {
          const k = localStorage.key(i);
          if (k && k.startsWith(prefix) && k !== subsStorageKey) {
            localStorage.removeItem(k);
          }
        }
        // Also remove legacy key without version
        localStorage.removeItem(`diet-subs-${user.id}`);
      }
    } catch { /* ignore */ }
  }, [subsStorageKey]);

  // Fonte de verdade: alterações salvas no banco (sobrepõem o cache local).
  useEffect(() => {
    if (!planId || !subsStorageKey) return;
    let cancelled = false;
    (async () => {
      try {
      const { data } = await supabase
        .from('student_diet_overrides')
        .select('substitutions, edited_meta, groups')
        .eq('plan_id', planId)
        .maybeSingle();
      if (cancelled) return;
      if (data) {
        const subs = (data.substitutions as any) ?? {};
        const { __action: _ignored, __options: rawOptions, ...meta } = ((data.edited_meta as any) ?? {}) as Record<string, any>;
        const opts = parseOptionChoices(rawOptions);
        remoteGroupsRef.current = (data.groups as any) ?? {};
        setSubstitutions(subs);
        setEditedMealByGroup(meta);
        setOptionChoices(opts);
        try {
          localStorage.setItem(subsStorageKey, JSON.stringify(subs));
          localStorage.setItem(`${subsStorageKey}-meta`, JSON.stringify(meta));
          localStorage.setItem(`${subsStorageKey}-opts`, JSON.stringify(opts));
        } catch { /* ignore */ }
      } else if (Object.keys(substitutions).length > 0) {
        // Alterações antigas só locais: envia ao banco na próxima sincronização.
        dirtyRef.current = true;
      }
      } catch (error) {
        console.error('[MinhasDietas] falha ao carregar alterações', error);
      } finally {
        if (!cancelled) setOverridesReadyKey(subsStorageKey);
      }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [planId, subsStorageKey, overrideTick]);

  useEffect(() => {
    if (!planId) return;
    const channel = supabase
      .channel(`diet-override-${planId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'student_diet_overrides', filter: `plan_id=eq.${planId}` },
        (payload: any) => {
          if (payload?.new?.updated_by_role === 'treinador') setOverrideTick((t) => t + 1);
        })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [planId]);

  // Detecta os dias da semana em que o aluno tem treino agendado
  useEffect(() => {
    if (!user) return;
    (async () => {
      const { data } = await fetchWithCache(`plan:treino:${user.id}`, async () => {
        const { data } = await supabase.from('ai_plans').select('conteudo').eq('student_id', user.id).eq('tipo', 'treino').order('created_at', { ascending: false }).limit(1).maybeSingle();
        return data;
      });
      if (!data) return;
      const days = parseTrainingSections(data.conteudo).flatMap(s => s.days ?? []);
      if (days.length === 0) return;
      // Mon=0 .. Sun=6 (alinhado com WEEKDAY_KEYS)
      const namesByIndex: string[][] = [
        ['segunda'],
        ['terca', 'terça'],
        ['quarta'],
        ['quinta'],
        ['sexta'],
        ['sabado', 'sábado'],
        ['domingo'],
      ];
      const indices: number[] = [];
      namesByIndex.forEach((names, idx) => {
        if (days.some(d => names.some(n => d.day.toLowerCase().includes(n)))) indices.push(idx);
      });
      setTrainingDayIndices(indices);
    })();
  }, [user]);

  useEffect(() => {
    if (user) {
      loadDiet();
    }
  }, [user]);

  // Realtime: o coach salvou a dieta → relê e avisa discretamente se mudou.
  const coachUpdateRef = React.useRef(false);
  const shownVersionRef = React.useRef<string | null>(null);
  useStudentPlanRealtime(user?.id, 'dieta', () => {
    coachUpdateRef.current = true;
    void loadDiet();
  });
  useEffect(() => {
    if (!planVersion) return;
    const before = shownVersionRef.current;
    shownVersionRef.current = planVersion;
    if (coachUpdateRef.current && before && before !== planVersion) {
      toast('Sua dieta foi atualizada pelo coach', { id: 'coach-diet-update', duration: 4000 });
    }
    coachUpdateRef.current = false;
  }, [planVersion]);

  // A dieta nunca espera a tradução: carrega e mostra o original, e a
  // tradução (só texto exibido) chega depois em segundo plano.
  const loadDiet = async () => {
    if (!user) return;
    try {
      // Chave de cache versionada: o cache antigo não continha conteudo_json.
      const { data: dieta } = await fetchWithCache(
        `plan:dieta:full:${DIET_DISPLAY_SCHEMA_VERSION}:${user.id}`,
        async () => {
          const { data } = await supabase
            .from('ai_plans')
            .select('id, titulo, conteudo, conteudo_json, protocols, version, content_revision, created_at, published_at, is_draft')
            .eq('student_id', user.id)
            .eq('tipo', 'dieta')
            .eq('is_draft', false)
            .order('published_at', { ascending: false, nullsFirst: false })
            .order('created_at', { ascending: false })
            .limit(1)
            .maybeSingle();
          return data;
        },
      );
      if (dieta) {
        // Lógica (refeições, macros, pesagem, rebalanceamento) usa SEMPRE o
        // original em português; a tradução fica só na camada de exibição.
        const conteudo = typeof dieta.conteudo === 'string' ? dieta.conteudo : '';
        setSections(parseSections(conteudo));
        setDietMarkdown(conteudo);
        const saved = (dieta as any).protocols as SavedProtocols | null | undefined;
        setProtocolKeys(protocolsToKeys(saved));
        setWeeklySchedule((saved as any)?.weekly_energy_schedule ?? null);
        // HOTFIX ALUNO — structured publicada: o cardápio vem de conteudo_json.
        const canonical = parseDietPlanLoose((dieta as any).conteudo_json);
        const rawTargets = (dieta as any).conteudo_json?.targets ?? (canonical as any)?.targets ?? null;
        setPublishedTargets(rawTargets && Number(rawTargets.kcal) > 0 ? rawTargets : null);
        const structured = isStructuredPublishedDiet(canonical, (dieta as any).is_draft);
        setStructuredPlan(structured ? canonical : null);
        setStructuredProtocols(structured ? saved ?? null : null);
        setPlanId(dieta.id);
        // Version key combines plan id + created_at so any admin edit (which
        // bumps created_at via re-insert OR keeps it via update) is detected.
        // We hash the content length as a tiebreaker for in-place updates.
        setPlanVersion(
          `${dieta.id}-${(dieta as any).content_revision ?? 0}-${conteudo.length}-${DIET_DISPLAY_SCHEMA_VERSION}`,
        );
      }
    } catch (error) {
      console.error('[MinhasDietas] falha ao carregar a dieta', error);
    } finally {
      setLoading(false);
    }
  };

  // Tradução em segundo plano (nunca bloqueia a tela). Só troca texto exibido.
  const [translation, setTranslation] = useState<{ key: string; dict: PlanTextDictionary | null } | null>(null);
  const translationKey = `${language}|${planId ?? ''}|${dietMarkdown}`;
  useEffect(() => {
    if (language === 'pt' || !planId || !dietMarkdown.trim()) return;
    let cancelled = false;
    const key = `${language}|${planId}|${dietMarkdown}`;
    translatePlanTexts(planId, dietMarkdown, language)
      .then((dict) => { if (!cancelled) setTranslation({ key, dict }); })
      .catch(() => { /* mantém o original */ });
    return () => { cancelled = true; };
  }, [planId, dietMarkdown, language]);
  const cachedTranslation = useMemo(
    () => (language === 'pt' ? null : getCachedPlanTranslation(planId, dietMarkdown, language)),
    [planId, dietMarkdown, language],
  );
  const displayDictionary = language === 'pt'
    ? null
    : (translation?.key === translationKey ? translation.dict : null) ?? cachedTranslation;
  const displayText = useCallback(
    (text: string) => translateDisplayText(displayDictionary, text),
    [displayDictionary],
  );

  const mealGroups = useMemo(() => {
    const mealSections = sections.filter(s => s.type === 'meal' && s.meals && s.meals.length > 0);
    return mealSections.map((s, i) => ({
      label: s.title?.trim() || '',
      meals: s.meals!,
    }));
  }, [sections]);

  // HOTFIX ALUNO — grupos vindos diretamente da dieta structured publicada.
  const structuredGroups = useMemo<StudentStructuredDay[]>(
    () => (structuredPlan ? buildStructuredDisplayGroups(structuredPlan, structuredProtocols) : []),
    [structuredPlan, structuredProtocols],
  );
  const isStructuredDiet = structuredGroups.length > 0;

  const usesMealOptions = useMemo(
    () =>
      !isStructuredDiet &&
      mealGroups.length > 1 &&
      mealGroups.some((group) => OPTION_TITLE_REGEX.test(group.label)),
    [mealGroups, isStructuredDiet],
  );

  // When day-based (not options), always show 7 weekday buttons with independent meal copies
  const displayGroups = useMemo(() => {
    // Structured publicada: um grupo por weekday, exatamente como publicado.
    if (structuredGroups.length > 0) {
      return structuredGroups.map((g) => ({
        label: g.tag ? `${g.label} (${g.tag})` : g.label,
        meals: g.meals,
      }));
    }
    let base: { label: string; meals: any[] }[];
    if (usesMealOptions || mealGroups.length === 0) {
      base = mealGroups;
    } else if (mealGroups.length === 1) {
      // Single meal block → expand to 7 weekdays. If a carb cycle is saved in
      // the markdown notes, re-apply it so each day shows its real carbs.
      const cc = extractCarbCycleFromMarkdown(dietMarkdown);
      const baseMeals = mealGroups[0].meals;
      if (cc) {
        const cycled = buildCarbCycleDays(baseMeals as any, cc);
        base = WEEKDAY_LABELS.map((label, i) => ({
          label: cycled[i]?.label?.includes('(') ? `${label} ${cycled[i].label.replace(/^[^(]+/, '').trim()}` : label,
          meals: (cycled[i]?.meals ?? baseMeals).map(m => ({
            ...m,
            foods: m.foods.map(f => ({ ...f })),
          })),
        }));
      } else {
        base = WEEKDAY_LABELS.map((label) => ({
          label,
          meals: baseMeals.map(m => ({
            ...m,
            foods: m.foods.map(f => ({ ...f })),
          })),
        }));
      }
    } else {
      // Multiple meal sections already (e.g. per-day from carb cycle save).
      base = WEEKDAY_LABELS.map((label, i) => {
        const src = mealGroups[i % mealGroups.length];
        const srcLabel = (src.label || '').trim();
        const tag = srcLabel.match(/\(([^)]+)\)/);
        return {
          label: tag ? `${label} (${tag[1]})` : label,
          meals: src.meals.map(m => ({
            ...m,
            foods: m.foods.map(f => ({ ...f })),
          })),
        };
      });
    }
    // NOTE: student edits are NOT applied here. This stays the PRESCRIBED
    // plan (fonte da meta diária imutável). Edits are overlaid later, after
    // the per-day scaling, so the professor's target never changes.
    return base;
  }, [mealGroups, usesMealOptions, dietMarkdown, structuredGroups]);

  const persistFoodsChange = useCallback((groupIdx: number, mealIdx: number, foods: any[]) => {
    foods = foods.map(integerFoodGrams);
    dirtyRef.current = true;
    setSubstitutions((prev) => {
      const next = { ...prev, [`${groupIdx}-${mealIdx}`]: foods };
      try { localStorage.setItem(subsStorageKey, JSON.stringify(next)); } catch { /* ignore */ }
      return next;
    });
    setEditedMealByGroup((prev) => {
      const next = { ...prev, [groupIdx]: mealIdx };
      try { localStorage.setItem(`${subsStorageKey}-meta`, JSON.stringify(next)); } catch { /* ignore */ }
      return next;
    });
  }, [subsStorageKey]);


  const defaultGroupIndex = useMemo(() => {
    if (displayGroups.length === 0) return 0;
    if (usesMealOptions) return 0;
    return (new Date().getDay() + 6) % 7; // Mon=0 .. Sun=6
  }, [displayGroups.length, usesMealOptions]);

  useEffect(() => {
    setSelectedGroupIndex(defaultGroupIndex);
  }, [defaultGroupIndex]);

  const allMeals = useMemo(() =>
    sections.filter(s => s.type === 'meal' && s.meals).flatMap(s => s.meals!),
    [sections]
  );

  // Extra sections to show to the student (suplementação, fitoterapia,
  // ajustes do protocolo, dicas, emagrecimento rápido, etc.).
  // We skip pure meal tables (already rendered), WhatsApp messages
  // (admin-only) and any theoretical/calculation content like TMB, GET,
  // Harris Benedict, distribuição de macros, fórmulas, justificativas etc.
  // The student should only see PRACTICAL items: nomes de suplementos,
  // fitoterápicos, e os ajustes ativados pelo admin (carb cycling,
  // refeed, diet break, sódio, água, mudança de refeições, platô...).


  const hasMultipleGroups = displayGroups.length > 1;
  const activeGroupIndex = usesMealOptions
    ? (displayGroups[selectedGroupIndex] ? selectedGroupIndex : defaultGroupIndex)
    : selectedWeekday;
  const baseMealsForDay = displayGroups.length > 0 ? (displayGroups[activeGroupIndex]?.meals ?? []) : allMeals;

  // A meta de água segue o dia selecionado: se o aluno tem treino nesse
  // dia, o alvo sobe (fórmula em useDailyTracking). Sem treino, usa a
  // meta base. Se ainda não temos treino carregado, cai no dia real.
  const isSelectedDayTraining = trainingDayIndices.includes(selectedWeekday);
  const [showScanner, setShowScanner] = useState(false);
  const premiumScale = usePremiumScale(user?.id);
  const [weighTarget, setWeighTarget] = useState<{ meal: number; food?: number; edit?: boolean; add?: boolean; review?: boolean; scanner?: boolean } | null>(null);
  /** Alimento de uma refeição registrada aberto no painel do card. */
  const [dayEdit, setDayEdit] = useState<{ meal: number; name: string; weigh: DayFoodWeigh } | null>(null);
  const [dayEditSaving, setDayEditSaving] = useState(false);
  const [confirmReweigh, setConfirmReweigh] = useState<{ meal: number } | null>(null);
  const weekRange = getWeekRange();
  const selectedDate = weekRange.dates[selectedWeekday];
  // Pesagens da semana ("Pesar refeição"): a mais recente de cada refeição/dia é o registro do dia.
  const [weighLogs, setWeighLogs] = useState<WeighLogRecord[]>([]);
  const [weighReadyKey, setWeighReadyKey] = useState('');
  const weighCacheKey = user ? `meal-weigh:${user.id}:${weekRange.start}` : '';
  useEffect(() => {
    if (!user || !weighCacheKey) return;
    let cancelled = false;
    const { start, end } = getWeekRange();
    (async () => {
      try {
        const { data } = await fetchWithCache(weighCacheKey, async () => {
          const { data, error } = await supabase
            .from('meal_weigh_logs')
            .select('id, log_date, meal_index, items, unweighed, planned, created_at')
            .eq('student_id', user.id)
            .gte('log_date', start)
            .lte('log_date', end);
          if (error) throw error;
          return data ?? [];
        });
        if (!cancelled) setWeighLogs(Array.isArray(data) ? (data as unknown as WeighLogRecord[]) : []);
      } catch (error) {
        console.error('[MinhasDietas] falha ao carregar pesagens', error);
      } finally {
        if (!cancelled) setWeighReadyKey(weighCacheKey);
      }
    })();
    return () => { cancelled = true; };
  }, [user, weighCacheKey]);
  const latestLogs = useMemo(() => latestWeighLogs(weighLogs), [weighLogs]);
  const { tracking, weeklyTracking, weekDates, today: trackingToday, loading: trackingLoading,
    ensureCanRegister, addWaterMl, removeWater, toggleMeal, waterCurrentMl, waterTargetMl } = useDailyTracking({
      isTrainingDay: isSelectedDayTraining, date: selectedDate,
    });
  const trackingDayIndex = usesMealOptions ? selectedWeekday : activeGroupIndex;
  useEffect(() => {
    setSelectedWeekday((new Date().getDay() + 6) % 7);
  }, [trackingToday]);

  // Per-day target / adjustment from protocols.weekly_energy_schedule.
  // When present, the student sees the actual daily meta (not the flat sum
  // of the base meal block).
  const daySchedule = useMemo(() => {
    // Structured publicada: a meta teórica vem de weekly_day_targets e NUNCA
    // é usada para escalar o cardápio.
    if (isStructuredDiet) {
      const g = structuredGroups[activeGroupIndex];
      return g?.target ? { target: Math.round(g.target.kcal), adjustment: 0, instructions: null } : null;
    }
    if (!weeklySchedule || usesMealOptions) return null;
    const key = WEEKDAY_KEYS[activeGroupIndex];
    const keyEn = WEEKDAY_KEYS_EN[activeGroupIndex];
    if (!key) return null;
    const d = weeklySchedule?.days?.[key] ?? weeklySchedule?.days?.[keyEn] ?? null;
    const base = Number(weeklySchedule?.base_daily_kcal) || 0;
    let target: number | null = null;
    if (d && typeof d.target_kcal === 'number' && d.target_kcal > 0) target = Math.round(d.target_kcal);
    else if (d && typeof d.fixed_kcal === 'number' && d.fixed_kcal > 0) target = Math.round(d.fixed_kcal);
    else if (base > 0) target = Math.round(base + (Number(d?.adjustment_kcal) || 0));
    const adjustment = Number(d?.adjustment_kcal) || 0;
    const generated = weeklySchedule?.generated_adjustments;
    let dayInstructions: any = null;
    if (Array.isArray(generated?.instructions)) {
      dayInstructions = generated.instructions.find(
        (it: any) => it?.day_key === key || it?.day === key || it?.day_key === keyEn || it?.day === keyEn,
      ) ?? null;
    } else if (generated && typeof generated === 'object') {
      dayInstructions = generated[key] ?? generated[keyEn] ?? null;
    }
    return { target, adjustment, instructions: dayInstructions };
  }, [weeklySchedule, activeGroupIndex, usesMealOptions, isStructuredDiet, structuredGroups]);

  // Porções exatamente como o treinador salvou: NUNCA escalar para bater meta
  // (a escala por weekly_energy_schedule usava GET × estratégia e inflava porções).
  // Opções da refeição: a escolhida (por dia) troca os alimentos padrão — não é edição.
  // Opção 2 sem `options` salvas e Receitas: calculadas no app a partir do banco (nada é salvo na dieta).
  const recipeData = useStudentRecipeData(user?.id, !!structuredPlan && !usesMealOptions);
  const autoWeek = useMemo(
    () => (structuredPlan && recipeData && planId
      ? autoBankOptionsForWeek({
          planId,
          weekDays: WEEKDAY_LABELS.map((_, wi) => canonicalDayFor(structuredPlan, wi)?.meals ?? null),
          bank: recipeData.bank, index: recipeData.index, ctx: recipeData.ctx,
        })
      : null),
    [structuredPlan, recipeData, planId],
  );
  /** Escolha salva de uma refeição: opção, receita do dia (só na data dela) ou antiga Opção 3. */
  const choiceResolver = useCallback(
    (groupIndex: number, date: string, meals: any[]) => {
      const matched = structuredPlan ? matchCanonicalMeals(structuredPlan, groupIndex, meals) : [];
      return (mi: number): StudentMealChoice => {
        const c = optionChoices[`${groupIndex}-${mi}`];
        if (!c) return 0;
        if (c.n !== RECIPE_CHOICE) return c.n;
        if (c.itens?.length) {
          if (c.data && c.data !== date) return 0;
          return bankOptionToStudent({ name: c.nome, bankCode: c.codigo, prep: c.prep ?? null, items: c.itens });
        }
        return (matched[mi] ? savedThirdOption(matched[mi]!.meal) : null) ?? 0;
      };
    },
    [structuredPlan, optionChoices],
  );
  const optionsByMeal = useMemo(
    () => (structuredPlan && !usesMealOptions
      ? studentMealOptionsForDay(structuredPlan, activeGroupIndex, baseMealsForDay as any, autoWeek?.[activeGroupIndex])
      : []),
    [structuredPlan, usesMealOptions, activeGroupIndex, baseMealsForDay, autoWeek],
  );
  const prescribedMeals = useMemo(
    () => applyStudentMealOptions(baseMealsForDay as any[], optionsByMeal, choiceResolver(activeGroupIndex, selectedDate, baseMealsForDay as any[])),
    [baseMealsForDay, optionsByMeal, choiceResolver, activeGroupIndex, selectedDate],
  );
  /** Receitas por refeição do dia: horário, meta (Opção 1), Opção 2 a não repetir e quantas batem. */
  const recipeInfo = useMemo((): Array<{ slots: MealSlot[]; target: { kcal: number; p: number; c: number; g: number }; excludeCodes: string[]; count: number } | null> => {
    if (!structuredPlan || usesMealOptions || !recipeData) return [];
    const matched = matchCanonicalMeals(structuredPlan, activeGroupIndex, baseMealsForDay as any[]);
    return matched.map((m, mi) => {
      if (!m || !optionsByMeal[mi]) return null;
      const slots: MealSlot[] = mealSlotsFor(m.meal?.name ?? '', m.meal?.time);
      const t = mealTargetMacros(m.meal);
      if (!slots.length || !(t.kcal > 0)) return null;
      const target = { kcal: t.kcal, p: t.p ?? 0, c: t.c ?? 0, g: t.g ?? 0 };
      const code = optionsByMeal[mi]?.[1]?.bankCode;
      const excludeCodes = code ? [code] : [];
      const count = studentRecipesFor({
        bank: recipeData.bank, index: recipeData.index, ctx: recipeData.ctx, slots, target,
        filters: defaultRecipeFilters(recipeData.country), excludeCodes,
      }).filter((r) => r.ok).length;
      return { slots, target, excludeCodes, count };
    });
  }, [structuredPlan, usesMealOptions, recipeData, activeGroupIndex, baseMealsForDay, optionsByMeal]);
  const [recipesMeal, setRecipesMeal] = useState<number | null>(null);
  /** "Ajustar" numa receita já trocada hoje: abre direto no detalhe dela. */
  const [recipesEdit, setRecipesEdit] = useState(false);

  // META PRESCRITA PELO PROFESSOR — imutável para o aluno.
  // Fonte: meta do dia publicada (structured) ou conteudo_json.targets.
  const dailyTarget = useMemo<Macros>(() => {
    const dayTarget = isStructuredDiet ? (structuredGroups[activeGroupIndex] as any)?.target ?? null : null;
    return resolveStudentDayTarget({
      dayTarget,
      publishedTargets: publishedTargets,
      // Meta pela Opção 1 (plano): trocar de opção nunca muda a meta do dia.
      mealsTotal: sumMealMacros(baseMealsForDay as any),
    });
  }, [baseMealsForDay, isStructuredDiet, structuredGroups, activeGroupIndex, publishedTargets]);

  // Refeições já concluídas (registro real de consumo do dia).
  const completedIndexes = useMemo(
    () =>
      prescribedMeals
        .map((_, i) => i)
        .filter((i) => tracking.meals_completed.includes(trackingDayIndex * 1000 + i)),
    [prescribedMeals, tracking.meals_completed, trackingDayIndex],
  );

  // Receita trocada nesta data: fica exatamente como confirmada (nunca reescalada).
  const recipeLocked = useMemo(
    () => recipeLockedMealIndexes(optionChoices as any, activeGroupIndex, selectedDate, prescribedMeals.length),
    [optionChoices, activeGroupIndex, selectedDate, prescribedMeals.length],
  );

  // Overlay das edições do aluno sobre o plano prescrito.
  const editedMeals = useMemo(
    () =>
      prescribedMeals.map((m, mi) => {
        const saved = substitutions[`${activeGroupIndex}-${mi}`];
        return saved ? { ...m, foods: saved } : m;
      }),
    [prescribedMeals, substitutions, activeGroupIndex],
  );

  const hasStudentEdits = useMemo(
    () => prescribedMeals.some((_, mi) => Boolean(substitutions[`${activeGroupIndex}-${mi}`])),
    [prescribedMeals, substitutions, activeGroupIndex],
  );

  // Previsto do dia (sem pesagens): é o que a tela de pesagem compara.
  const plannedDayMeals = useMemo(
    () =>
      weighPlanMeals(
        hasStudentEdits
          ? rebalanceFutureMeals({
              meals: editedMeals as any,
              completedIndexes: Array.from(new Set([...completedIndexes, ...recipeLocked])),
              currentIndex: editedMealByGroup[activeGroupIndex] ?? -1,
              dailyTarget,
            }).meals
          : prescribedMeals,
        prescribedMeals as any,
      ),
    [hasStudentEdits, editedMeals, completedIndexes, recipeLocked, editedMealByGroup, activeGroupIndex, dailyTarget, prescribedMeals],
  );

  // Registro do dia: refeições pesadas mostram o consumido (o plano publicado não muda).
  const weighOverlay = useMemo(
    () => overlayDayWeighLogs(editedMeals, selectedDate, latestLogs),
    [editedMeals, selectedDate, latestLogs],
  );
  const studentMeals = weighOverlay.meals;
  const weighedIndexes = weighOverlay.weighedIndexes;
  /** Concluídas + pesadas: nunca são reajustadas pelo rebalanceamento. */
  const lockedIndexes = useMemo(
    () => Array.from(new Set([...completedIndexes, ...weighedIndexes, ...recipeLocked])),
    [completedIndexes, weighedIndexes, recipeLocked],
  );

  // Rebalanceamento determinístico: apenas refeições FUTURAS absorvem a
  // diferença; concluídas, pesadas e a refeição editada permanecem congeladas.
  const rebalance = useMemo(
    () =>
      rebalanceFutureMeals({
        meals: studentMeals as any,
        completedIndexes: lockedIndexes,
        currentIndex: editedMealByGroup[activeGroupIndex] ?? -1,
        dailyTarget,
      }),
    [studentMeals, lockedIndexes, editedMealByGroup, activeGroupIndex, dailyTarget],
  );

  const currentMeals = hasStudentEdits || weighedIndexes.length > 0 ? rebalance.meals : prescribedMeals;

  const resetDayEdits = useCallback(() => {
    dirtyRef.current = true;
    setSubstitutions((prev) => {
      const next = { ...prev };
      prescribedMeals.forEach((_, mi) => { delete next[`${activeGroupIndex}-${mi}`]; });
      try { localStorage.setItem(subsStorageKey, JSON.stringify(next)); } catch { /* ignore */ }
      return next;
    });
    setEditedMealByGroup((prev) => {
      const next = { ...prev };
      delete next[activeGroupIndex];
      try { localStorage.setItem(`${subsStorageKey}-meta`, JSON.stringify(next)); } catch { /* ignore */ }
      return next;
    });
  }, [prescribedMeals, activeGroupIndex, subsStorageKey]);

  // Sincroniza com o banco (debounce) o estado do dia ativo para o treinador.
  useEffect(() => {
    if (!dirtyRef.current || !planId || !user) return;
    const handle = setTimeout(async () => {
      dirtyRef.current = false;
      const groups = { ...remoteGroupsRef.current };
      const key = String(activeGroupIndex);
      if (hasStudentEdits) {
        groups[key] = {
          label: displayGroups[activeGroupIndex]?.label ?? '',
          prescribed: prescribedMeals,
          // Totais por refeição sempre recalculados a partir dos alimentos.
          student: currentMeals.map((m: any) => recomputeMealTotals(m)),
        };
      } else {
        delete groups[key];
      }
      remoteGroupsRef.current = groups;
      const action = pendingActionRef.current;
      pendingActionRef.current = null;
      const meta: Record<string, any> = { ...editedMealByGroup };
      if (Object.keys(optionChoices).length > 0) meta.__options = optionChoices;
      if (action) meta.__action = action;
      await supabase.from('student_diet_overrides').upsert(
        {
          plan_id: planId,
          student_id: user.id,
          substitutions: substitutions as any,
          edited_meta: meta as any,
          groups: groups as any,
        },
        { onConflict: 'plan_id' },
      );
    }, 1200);
    return () => clearTimeout(handle);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [substitutions, editedMealByGroup, optionChoices]);

  // ── Ajustar Dieta: mantém os alimentos do aluno e só recalcula porções ──
  const pendingActionRef = React.useRef<string | null>(null);
  const [portionPreview, setPortionPreview] = useState<PortionAdjustResult | null>(null);
  const [undoSnapshot, setUndoSnapshot] = useState<{
    group: number;
    subs: Record<string, any[]>;
    meta: Record<number, number>;
  } | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  useEffect(() => { setUndoSnapshot(null); }, [activeGroupIndex]);

  const openPortionPreview = useCallback(() => {
    setPortionPreview(
      adjustStudentPortions({ meals: currentMeals as any, lockedMealIndexes: lockedIndexes, target: dailyTarget }),
    );
  }, [currentMeals, lockedIndexes, dailyTarget]);

  const writeSubs = useCallback((subs: Record<string, any[]>, meta: Record<number, number>) => {
    subs = Object.fromEntries(Object.entries(subs).map(([key, foods]) => [key,
      foods === substitutions[key] ? foods : foods.map(integerFoodGrams)]));
    dirtyRef.current = true;
    setSubstitutions(subs);
    setEditedMealByGroup(meta);
    try {
      localStorage.setItem(subsStorageKey, JSON.stringify(subs));
      localStorage.setItem(`${subsStorageKey}-meta`, JSON.stringify(meta));
    } catch { /* ignore */ }
  }, [subsStorageKey, substitutions]);

  const applyPortionAdjust = useCallback(() => {
    if (!portionPreview) return;
    setUndoSnapshot({ group: activeGroupIndex, subs: substitutions, meta: editedMealByGroup });
    const nextSubs = { ...substitutions };
    portionPreview.meals.forEach((m, mi) => {
      if (lockedIndexes.includes(mi)) return;
      nextSubs[`${activeGroupIndex}-${mi}`] = m.foods;
    });
    // Nenhuma refeição "congelada": o ajuste já fechou o dia.
    const nextMeta = { ...editedMealByGroup, [activeGroupIndex]: -1 };
    pendingActionRef.current = 'aluno_ajustou_porcoes';
    writeSubs(nextSubs, nextMeta);
    setPortionPreview(null);
  }, [portionPreview, activeGroupIndex, substitutions, editedMealByGroup, lockedIndexes, writeSubs]);

  const undoPortionAdjust = useCallback(() => {
    if (!undoSnapshot) return;
    pendingActionRef.current = 'aluno_desfez_ajuste';
    writeSubs(undoSnapshot.subs, undoSnapshot.meta);
    setUndoSnapshot(null);
  }, [undoSnapshot, writeSubs]);

  // The daily difference uses exactly the rounded totals shown on each current meal card.
  const dayDifference = displayedDayDifference(currentMeals as any, dailyTarget.kcal);

  // ── Guarda da meta: refeição editada sem futuras + aviso ao registrar ──
  const [mealRebalance, setMealRebalance] = useState<{
    mealIndex: number;
    result: SingleMealRebalance;
    dayBeforeKcal: number;
    registerAfter: boolean;
  } | null>(null);
  const [completionWarning, setCompletionWarning] = useState<(CompletionExcess & { mealIndex: number }) | null>(null);
  useEffect(() => {
    setMealRebalance(null);
    setCompletionWarning(null);
    setPortionPreview(null);
  }, [selectedDate]);

  const buildMealRebalance = useCallback(
    (mealIndex: number, foods: any[], meals: any[], countedIndexes: number[]) => {
      const others = meals.filter((_, i) => i !== mealIndex && countedIndexes.includes(i));
      const otherTotal = sumMealMacros(others as any);
      const result = rebalanceSingleMeal({
        foods,
        prescribedFoods: (prescribedMeals[mealIndex]?.foods ?? []) as any,
        otherTotal,
        dailyTarget,
      });
      const dayBeforeKcal = otherTotal.kcal + foods.reduce((s: number, f: any) => s + parseNum(f.kcal), 0);
      return { result, dayBeforeKcal };
    },
    [prescribedMeals, dailyTarget],
  );

  const handleFoodsChange = useCallback(
    (mealIndex: number, foods: any[]) => {
      persistFoodsChange(activeGroupIndex, mealIndex, foods);
      if (completedIndexes.includes(mealIndex) || dailyTarget.kcal <= 0) return;
      const hasFutureOpen = currentMeals.some((_, i) => i > mealIndex && !completedIndexes.includes(i));
      if (hasFutureOpen) return;
      // Sem refeição futura para absorver: a própria refeição fecha a meta do dia.
      const counted = currentMeals.map((_, i) => i);
      const { result, dayBeforeKcal } = buildMealRebalance(mealIndex, foods, currentMeals, counted);
      if (Math.abs(dayBeforeKcal - dailyTarget.kcal) <= 50) return;
      setMealRebalance({ mealIndex, result, dayBeforeKcal, registerAfter: false });
    },
    [persistFoodsChange, activeGroupIndex, completedIndexes, currentMeals, dailyTarget, buildMealRebalance],
  );

  const applyMealRebalance = useCallback(() => {
    if (!mealRebalance?.result.ok) return;
    const { mealIndex, result, registerAfter } = mealRebalance;
    pendingActionRef.current = 'aluno_ajustou_refeicao_meta';
    persistFoodsChange(activeGroupIndex, mealIndex, result.foods);
    if (registerAfter) toggleMeal(trackingDayIndex * 1000 + mealIndex);
    setMealRebalance(null);
  }, [mealRebalance, persistFoodsChange, activeGroupIndex, trackingDayIndex, toggleMeal]);

  const handleToggleMeal = useCallback(
    (mealIndex: number) => {
      if (!ensureCanRegister() || trackingLoading) return;
      const key = trackingDayIndex * 1000 + mealIndex;
      if (tracking.meals_completed.includes(key)) { toggleMeal(key); return; }
      const excess = mealCompletionExcess({ meals: currentMeals as any, completedIndexes, mealIndex, dailyTarget });
      if (!excess.exceeds) { toggleMeal(key); return; }
      setCompletionWarning({ ...excess, mealIndex });
    },
    [activeGroupIndex, trackingDayIndex, ensureCanRegister, trackingLoading, tracking.meals_completed, toggleMeal, currentMeals, completedIndexes, dailyTarget],
  );

  const registerAboveTarget = useCallback(() => {
    if (!completionWarning) return;
    toggleMeal(trackingDayIndex * 1000 + completionWarning.mealIndex);
    pendingActionRef.current = 'aluno_registrou_acima_meta';
    // Nova referência dispara a sincronização com o treinador.
    writeSubs({ ...substitutions }, { ...editedMealByGroup });
    setCompletionWarning(null);
  }, [completionWarning, toggleMeal, activeGroupIndex, trackingDayIndex, writeSubs, substitutions, editedMealByGroup]);

  const adjustAndRegister = useCallback(() => {
    if (!completionWarning) return;
    const mi = completionWarning.mealIndex;
    const { result, dayBeforeKcal } = buildMealRebalance(mi, (currentMeals[mi]?.foods ?? []) as any, currentMeals, completedIndexes);
    setCompletionWarning(null);
    setMealRebalance({ mealIndex: mi, result, dayBeforeKcal, registerAfter: true });
  }, [completionWarning, buildMealRebalance, currentMeals, completedIndexes]);

  // Consumo real do dia: soma apenas das refeições registradas pelo aluno.
  const consumed = useMemo(() => {
    return displayedDayMacros(currentMeals.filter((_, i) => tracking.meals_completed.includes(trackingDayIndex * 1000 + i)) as any);
  }, [currentMeals, tracking.meals_completed, trackingDayIndex]);

  const weekSummary = useMemo(() => summarizeDietWeek(weekDates.map((date, dayIndex) => {
    const groupIndex = usesMealOptions ? activeGroupIndex : dayIndex;
    const basePrescribed = displayGroups[groupIndex]?.meals ?? allMeals;
    const prescribed = structuredPlan && !usesMealOptions
      ? applyStudentMealOptions(basePrescribed as any[], studentMealOptionsForDay(structuredPlan, groupIndex, basePrescribed as any, autoWeek?.[groupIndex]),
        choiceResolver(groupIndex, date, basePrescribed as any[]))
      : basePrescribed;
    const row = weeklyTracking[date];
    const done = prescribed.map((_, i) => i).filter(i => row?.meals_completed.includes(dayIndex * 1000 + i));
    const target = resolveStudentDayTarget({
      dayTarget: isStructuredDiet ? structuredGroups[groupIndex]?.target : null,
      publishedTargets, mealsTotal: sumMealMacros(basePrescribed as any),
    });
    const edited = prescribed.map((meal, i) => {
      const foods = substitutions[`${groupIndex}-${i}`];
      return foods ? { ...meal, foods } : meal;
    });
    const day = overlayDayWeighLogs(edited, date, latestLogs);
    const hasEdits = day.weighedIndexes.length > 0 || prescribed.some((_, i) => Boolean(substitutions[`${groupIndex}-${i}`]));
    const meals = hasEdits ? rebalanceFutureMeals({ meals: day.meals as any,
      completedIndexes: Array.from(new Set([...done, ...day.weighedIndexes,
        ...recipeLockedMealIndexes(optionChoices as any, groupIndex, date, prescribed.length)])),
      currentIndex: editedMealByGroup[groupIndex] ?? -1, dailyTarget: target }).meals : prescribed;
    return { date, tracking: row, targetKcal: target.kcal,
      consumedKcal: displayedDayMacros(meals.filter((_, i) => done.includes(i)) as any).kcal };
  }), trackingToday), [weekDates.join(','), weeklyTracking, displayGroups, allMeals, usesMealOptions,
    activeGroupIndex, isStructuredDiet, structuredGroups, publishedTargets, substitutions, editedMealByGroup, trackingToday, latestLogs,
    structuredPlan, autoWeek, choiceResolver, optionChoices]);

  // Refeição sugerida pelo horário atual (última cujo horário já passou).
  const currentMealIndex = useMemo(() => {
    if (currentMeals.length === 0) return -1;
    const now = new Date();
    const nowMin = now.getHours() * 60 + now.getMinutes();
    let best = -1;
    currentMeals.forEach((m, i) => {
      const match = String(m.time ?? '').match(/(\d{1,2})[:h](\d{2})/);
      if (!match) return;
      const min = Number(match[1]) * 60 + Number(match[2]);
      if (min <= nowMin) best = i;
    });
    if (best === -1) {
      const firstFuture = currentMeals.findIndex((m) => /(\d{1,2})[:h](\d{2})/.test(String(m.time ?? '')));
      return firstFuture >= 0 ? firstFuture : 0;
    }
    return best;
  }, [currentMeals]);

  const [expandedMeal, setExpandedMeal] = useState<number | null>(null);
  const [expandedTouched, setExpandedTouched] = useState(false);

  // Ao carregar a tela / trocar de dia, a refeição do momento abre sozinha.
  useEffect(() => {
    setExpandedMeal(currentMealIndex >= 0 ? currentMealIndex : null);
    setExpandedTouched(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeGroupIndex]);

  useEffect(() => {
    if (expandedTouched) return;
    setExpandedMeal(currentMealIndex >= 0 ? currentMealIndex : null);
  }, [currentMealIndex, expandedTouched]);

  const handleMoveFood = useCallback(
    (sourceIndex: number, food: any, targetIndex: number) => {
      const sourceFoods = (currentMeals[sourceIndex]?.foods ?? []).filter((f: any) => f !== food);
      const targetFoods = [...(currentMeals[targetIndex]?.foods ?? []), food];
      persistFoodsChange(activeGroupIndex, sourceIndex, sourceFoods);
      persistFoodsChange(activeGroupIndex, targetIndex, targetFoods);
      setExpandedMeal(targetIndex);
      setExpandedTouched(true);
    },
    [currentMeals, persistFoodsChange, activeGroupIndex],
  );

  // Pesagem salva: entra no registro do dia e marca a refeição como feita.
  const handleWeighSaved = useCallback((log: WeighLogRecord) => {
    setWeighLogs((prev) => {
      const next = [...prev, log];
      if (weighCacheKey) void setCache(weighCacheKey, next);
      return next;
    });
    if (log.meal_index == null) return;
    const key = trackingDayIndex * 1000 + log.meal_index;
    if (!tracking.meals_completed.includes(key)) toggleMeal(key);
  }, [weighCacheKey, trackingDayIndex, tracking.meals_completed, toggleMeal]);

  /**
   * Refeição já pesada neste dia: pela refeição pergunta (Adicionar alimento / Refazer do zero);
   * pela balança num alimento, pesa só aquele item mesclando no registro do dia.
   */
  const openWeigh = useCallback((target: { meal: number; food?: number }) => {
    if (!ensureCanRegister()) return;
    const entry = weighEntry(weighedIndexes.includes(target.meal), target.food);
    if (entry.kind === 'ask') { setConfirmReweigh({ meal: target.meal }); return; }
    if (entry.kind === 'add_food') { setWeighTarget({ meal: target.meal, food: entry.food, add: true }); return; }
    setWeighTarget(target);
  }, [ensureCanRegister, weighedIndexes]);

  /** Refeição já registrada: "Adicionar" entra direto na pesagem incremental (soma ao registro, não refaz). */
  const openAddWeighed = useCallback((meal: number) => {
    if (!ensureCanRegister()) return;
    if (!latestLogs.get(weighLogKey(selectedDate, meal))) return;
    setWeighTarget({ meal, add: true });
  }, [ensureCanRegister, latestLogs, selectedDate]);

  /** "Editar pesagem": abre a pesagem salva do dia já no resumo editável (sem refazer as fotos). */
  const openEditWeigh = useCallback((meal: number) => {
    if (!ensureCanRegister()) return;
    if (!latestLogs.get(weighLogKey(selectedDate, meal))) return;
    setWeighTarget({ meal, edit: true });
  }, [ensureCanRegister, latestLogs, selectedDate]);

  /** Card da refeição registrada: tocar num alimento abre o painel de edição. */
  const openDayFoodEdit = useCallback((meal: number, food: { food?: string; weigh?: DayFoodWeigh }) => {
    if (!food?.weigh || !latestLogs.get(weighLogKey(selectedDate, meal))) return;
    if (!ensureCanRegister()) return;
    setDayEdit({ meal, name: String(food.food ?? ''), weigh: food.weigh });
  }, [latestLogs, selectedDate, ensureCanRegister]);

  const dayEditLog = dayEdit ? latestLogs.get(weighLogKey(selectedDate, dayEdit.meal)) ?? null : null;
  const dayEditState = useMemo<DayWeighState | null>(
    () => (dayEdit && dayEditLog ? dayStateFromLog(dayEditLog, plannedFromMeal(plannedDayMeals[dayEdit.meal] as any)) : null),
    [dayEdit, dayEditLog, plannedDayMeals],
  );

  /** Salvar no painel: novo registro do dia (o mais recente vale) e totais/rebalanceamento na hora. */
  const applyDayEdit = useCallback(async (next: DayWeighState, message: string): Promise<boolean> => {
    if (!dayEdit || !user) return false;
    const meal = plannedDayMeals[dayEdit.meal] ?? currentMeals[dayEdit.meal];
    setDayEditSaving(true);
    const { log, error } = await insertDayWeighLog({
      studentId: user.id, logDate: selectedDate, dietPlanId: planId, mealIndex: dayEdit.meal,
      mealName: String(meal?.name ?? ''), mealTime: (meal?.time as string | undefined) ?? null,
    }, next);
    setDayEditSaving(false);
    if (!log) { toast.error(error ?? MEAL_SAVE_ERROR_MESSAGE); return false; }
    handleWeighSaved(log);
    toast.success(message);
    setDayEdit(null);
    return true;
  }, [dayEdit, user, plannedDayMeals, currentMeals, selectedDate, planId, handleWeighSaved]);

  /**
   * Refeição pesada: remover um alimento registrado grava um novo registro do dia
   * (alimento do plano vira "Não comeu"; extra/fora do plano sai do registro).
   */
  const changeWeighedFood = useCallback(async (mealIdx: number, food: any, message: string | null): Promise<boolean> => {
    if (!user || !ensureCanRegister()) return false;
    const log = latestLogs.get(weighLogKey(selectedDate, mealIdx));
    const weigh = food?.weigh as DayFoodWeigh | undefined;
    if (!log || !weigh) return false;
    const state = dayStateFromLog(log, plannedFromMeal(plannedDayMeals[mealIdx] as any));
    const ref = dayRowRef(weigh);
    const next = ref.planIndex != null ? setDayRowChoice(state, ref, 'nao_comeu') : removeDayRow(state, ref);
    if (next === state) return false;
    const meal = plannedDayMeals[mealIdx] ?? currentMeals[mealIdx];
    const { log: saved, error } = await insertDayWeighLog({
      studentId: user.id, logDate: selectedDate, dietPlanId: planId, mealIndex: mealIdx,
      mealName: String(meal?.name ?? ''), mealTime: (meal?.time as string | undefined) ?? null,
    }, next);
    if (!saved) { console.error('[MinhasDietas] falha ao alterar alimento pesado', error); toast.error(error ?? MEAL_SAVE_ERROR_MESSAGE); return false; }
    handleWeighSaved(saved);
    if (message) toast.success(message);
    return true;
  }, [user, ensureCanRegister, latestLogs, selectedDate, plannedDayMeals, currentMeals, planId, handleWeighSaved]);

  /** Mover um alimento registrado: sai do registro desta refeição e entra na refeição de destino. */
  const moveWeighedFood = useCallback(async (mealIdx: number, food: any, targetIndex: number) => {
    const ok = await changeWeighedFood(mealIdx, food, null);
    if (!ok) return;
    const { weigh: _weigh, ...plain } = food ?? {};
    persistFoodsChange(activeGroupIndex, targetIndex, [...(currentMeals[targetIndex]?.foods ?? []), plain]);
    setExpandedMeal(targetIndex);
    setExpandedTouched(true);
    toast.success('Alimento movido');
  }, [changeWeighedFood, persistFoodsChange, activeGroupIndex, currentMeals]);

  /** Receita trocada nesta data (código + itens salvos), para reabrir no detalhe. */
  const todayRecipeChoice = useCallback((mi: number) => {
    const c = optionChoices[`${activeGroupIndex}-${mi}`];
    if (!c || c.n !== RECIPE_CHOICE || !c.itens?.length || c.data !== selectedDate || !c.codigo) return null;
    return { code: c.codigo, items: c.itens as any[] };
  }, [optionChoices, activeGroupIndex, selectedDate]);

  // ── Opções da refeição (Opção 1 = plano, 2/3 = banco) ──
  const [optionSwitch, setOptionSwitch] = useState<{ meal: number; option: number; recipe?: StudentMealOption; extra?: Partial<OptionChoice> } | null>(null);
  const [optionSwitchSaving, setOptionSwitchSaving] = useState(false);
  const optionEditedAt = useCallback(
    (mi: number) => Boolean(substitutions[`${activeGroupIndex}-${mi}`]) || weighedIndexes.includes(mi),
    [substitutions, activeGroupIndex, weighedIndexes],
  );
  const commitOptionChoice = useCallback((mi: number, n: number, extra?: Partial<OptionChoice>) => {
    const meal: any = prescribedMeals[mi];
    const key = `${activeGroupIndex}-${mi}`;
    dirtyRef.current = true;
    setOptionChoices((prev) => {
      const next = { ...prev };
      if (n <= 0) delete next[key];
      else {
        const opt = meal?.options?.[n];
        next[key] = {
          n,
          nome: opt?.name,
          ...(opt?.bankCode ? { codigo: opt.bankCode } : {}),
          refeicao: meal?.name,
          dia: WEEKDAY_LABELS[activeGroupIndex],
          ...(extra ?? {}),
        };
      }
      try { localStorage.setItem(`${subsStorageKey}-opts`, JSON.stringify(next)); } catch { /* ignore */ }
      return next;
    });
  }, [prescribedMeals, activeGroupIndex, subsStorageKey]);

  const requestOptionChange = useCallback((mi: number, n: number) => {
    const current = (prescribedMeals[mi] as any)?.selectedOption ?? 0;
    if (optionEditedAt(mi)) { setOptionSwitch({ meal: mi, option: n }); return; }
    if (n === current) return;
    pendingActionRef.current = 'aluno_trocou_opcao';
    commitOptionChoice(mi, n);
  }, [prescribedMeals, optionEditedAt, commitOptionChoice]);

  /** "Substituir o <refeição> de hoje": a receita vale só neste dia; refeição pesada/alterada pergunta antes. */
  const requestRecipeChange = useCallback((mi: number, rec: StudentRecipe) => {
    const option = rec.fit.option;
    const prev = optionChoices[`${activeGroupIndex}-${mi}`];
    const sameRecipe = !!prev && prev.n === RECIPE_CHOICE && prev.data === selectedDate && !!prev.itens?.length && prev.codigo === rec.meal.code;
    const extra: Partial<OptionChoice> = {
      nome: option.name, codigo: rec.meal.code, prep: option.prep ?? null, data: selectedDate,
      itens: option.items.map((it) => ({ foodId: it.foodId, name: it.name, qtyGrams: it.qtyGrams, macros: { ...it.macros } })),
    };
    setRecipesMeal(null);
    setRecipesEdit(false);
    if (!sameRecipe && optionEditedAt(mi)) {
      setOptionSwitch({ meal: mi, option: RECIPE_CHOICE, recipe: bankOptionToStudent({ ...option, items: extra.itens }), extra });
      return;
    }
    pendingActionRef.current = 'aluno_trocou_opcao';
    commitOptionChoice(mi, RECIPE_CHOICE, extra);
    toast.success(sameRecipe ? 'Receita atualizada' : 'Receita aplicada');
  }, [selectedDate, optionEditedAt, commitOptionChoice, optionChoices, activeGroupIndex]);

  /** Confirmar "Voltar à Opção N": apaga a pesagem (registro novo, histórico fica) e as edições desta refeição. */
  const confirmOptionSwitch = useCallback(async () => {
    if (!optionSwitch || !user) return;
    const { meal: mi, option: n, recipe, extra } = optionSwitch;
    const log = latestLogs.get(weighLogKey(selectedDate, mi));
    if (log) {
      setOptionSwitchSaving(true);
      const meal: any = prescribedMeals[mi];
      const { data, error } = await supabase.from('meal_weigh_logs').insert({
        student_id: user.id,
        log_date: selectedDate,
        diet_plan_id: planId,
        meal_index: mi,
        meal_name: String(meal?.name ?? ''),
        meal_time: meal?.time ?? null,
        items: [] as any,
        unweighed: [] as any,
        planned: { ...((log.planned as any) ?? {}), cleared: true, motivo: CLEARED_BY_OPTION_SWITCH, opcao: n + 1, ...(recipe ? { receita: extra?.codigo ?? null } : {}) } as any,
        total_kcal: 0, total_p: 0, total_c: 0, total_g: 0,
      }).select('id, log_date, meal_index, items, unweighed, planned, created_at').single();
      setOptionSwitchSaving(false);
      if (error || !data) {
        console.error('[MinhasDietas] falha ao apagar a pesagem na troca de opção', error);
        toast.error(MEAL_SAVE_ERROR_MESSAGE);
        return;
      }
      setWeighLogs((prev) => {
        const next = [...prev, data as unknown as WeighLogRecord];
        if (weighCacheKey) void setCache(weighCacheKey, next);
        return next;
      });
    }
    // Descarta as edições antigas desta refeição (banco + cache local) antes de gravar a escolha.
    const key = `${activeGroupIndex}-${mi}`;
    if (substitutions[key] || editedMealByGroup[activeGroupIndex] === mi) {
      const nextSubs = { ...substitutions };
      delete nextSubs[key];
      const nextMeta = { ...editedMealByGroup };
      if (nextMeta[activeGroupIndex] === mi) delete nextMeta[activeGroupIndex];
      writeSubs(nextSubs, nextMeta);
    }
    pendingActionRef.current = 'aluno_trocou_opcao';
    commitOptionChoice(mi, n, recipe ? extra : undefined);
    setOptionSwitch(null);
    toast.success(recipe ? 'Receita aplicada' : `Opção ${n + 1} aplicada`);
  }, [optionSwitch, user, latestLogs, selectedDate, prescribedMeals, planId, weighCacheKey, activeGroupIndex, substitutions, editedMealByGroup, writeSubs, commitOptionChoice]);

  /**
   * Scanner único (Premium): "Escanear" abre a tela na refeição do horário; numa
   * refeição já registrada entra como incremental (concluir pergunta Substituir/Adicionar/Revisar).
   * Sem Premium continua o scanner de produtos.
   */
  const openScanner = useCallback(() => {
    if (!premiumScale || plannedDayMeals.length === 0) { setShowScanner(true); return; }
    if (!ensureCanRegister()) return;
    const meal = currentMealIndex >= 0 && plannedDayMeals[currentMealIndex] ? currentMealIndex : 0;
    setWeighTarget({ meal, scanner: true, add: !!latestLogs.get(weighLogKey(selectedDate, meal)) });
  }, [premiumScale, plannedDayMeals, ensureCanRegister, currentMealIndex, latestLogs, selectedDate]);
  const scannerMealOptions = useMemo(
    () => plannedDayMeals.map((m: any, i: number) => ({ index: i, label: `${m?.time ? `${m.time} · ` : ''}${displayText(String(m?.name ?? `Refeição ${i + 1}`))}` })),
    [plannedDayMeals, displayText],
  );
  const changeScannerMeal = useCallback((meal: number) => {
    setWeighTarget((t) => (t ? { meal, scanner: t.scanner, add: !!latestLogs.get(weighLogKey(selectedDate, meal)) } : t));
  }, [latestLogs, selectedDate]);

  const waterMl = waterCurrentMl;
  const waterGoalMl = waterTargetMl;

  if (loading || trackingLoading || (planId && overridesReadyKey !== subsStorageKey) || (user && weighReadyKey !== weighCacheKey)) {
    return (
      <AppLayout title="Plano Alimentar">
        <div className="space-y-4">
          <Skeleton className="h-8 w-16 rounded-md" />
          <div className="rounded-xl border border-border/50 p-3 space-y-3">
            <Skeleton className="h-4 w-28" />
            <div className="grid grid-cols-4 gap-2">
              {[1, 2, 3, 4].map((i) => (
                <Skeleton key={i} className="h-14 rounded-lg" />
              ))}
            </div>
          </div>
          <Skeleton className="h-20 rounded-xl" />
          {[1, 2, 3].map((i) => (
            <Card key={i} className="glass-card-solid">
              <CardContent className="p-4 space-y-3">
                <div className="flex justify-between">
                  <Skeleton className="h-4 w-24" />
                  <Skeleton className="h-4 w-16" />
                </div>
                <Skeleton className="h-3 w-full" />
                <Skeleton className="h-3 w-3/4" />
                <Skeleton className="h-3 w-1/2" />
              </CardContent>
            </Card>
          ))}
        </div>
      </AppLayout>
    );
  }

  return (
    <AppLayout title="Plano Alimentar">
      <React.Suspense fallback={null}>
        <FoodScanner open={showScanner} onOpenChange={setShowScanner} dailyKcal={dailyTarget?.kcal || null}
          mealContext={plannedDayMeals.length > 0 ? {
            meals: plannedDayMeals,
            logDate: selectedDate,
            dietPlanId: planId,
            suggested: currentMealIndex,
            latestLog: (mi) => latestLogs.get(weighLogKey(selectedDate, mi)) ?? null,
            canRegister: ensureCanRegister,
            onSaved: handleWeighSaved,
            onReview: (mi) => setWeighTarget({ meal: mi, edit: true, review: true }),
          } : undefined} />
        {weighTarget && plannedDayMeals[weighTarget.meal] && user && (
          <MealWeighScreen
            key={`${weighTarget.meal}-${weighTarget.edit ? 'e' : weighTarget.add ? 'a' : 'n'}`}
            meal={plannedDayMeals[weighTarget.meal]}
            mealOptions={weighTarget.edit ? undefined : scannerMealOptions}
            onChangeMeal={weighTarget.edit ? undefined : changeScannerMeal}
            studentId={user.id}
            logDate={selectedDate}
            mealIndex={weighTarget.meal}
            dietPlanId={planId}
            initialMode={weighTarget.food != null ? 'plan' : undefined}
            startFoodIndex={weighTarget.food}
            editLog={weighTarget.edit ? latestLogs.get(weighLogKey(selectedDate, weighTarget.meal)) ?? null : null}
            startInReview={!!weighTarget.review}
            addToLog={weighTarget.add ? latestLogs.get(weighLogKey(selectedDate, weighTarget.meal)) ?? null : null}
            onClose={() => setWeighTarget(null)}
            onSaved={handleWeighSaved}
          />
        )}
        {dayEdit && dayEditState && (
          <DayWeighFoodSheet
            key={`${dayEdit.meal}-${dayEdit.name}-${dayEditLog?.id ?? ''}`}
            name={displayText(dayEdit.name)}
            weigh={dayEdit.weigh}
            state={dayEditState}
            saving={dayEditSaving}
            onApply={applyDayEdit}
            onClose={() => setDayEdit(null)}
          />
        )}
      </React.Suspense>
      <div className="space-y-4 animate-fade-in">
        {/* Protocolos (escondido por enquanto; Escanear fica no card de calorias) */}
        {SHOW_PROTOCOLS_BUTTON && protocolKeys.length > 0 && (
        <div className="flex items-center justify-end gap-2">
          {protocolKeys.length > 0 && (
            <Button
              variant="outline"
              size="sm"
              className="gap-1.5 border-primary/40 text-primary hover:bg-primary/10 hover:text-primary"
              onClick={() => setShowProtocols(true)}
            >
              <ListChecks className="h-4 w-4" />
              Protocolos
              <span className="ml-1 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1.5 text-[10px] font-bold text-primary-foreground">
                {protocolKeys.length}
              </span>
            </Button>
          )}
        </div>
        )}

        <div className="grid grid-cols-7 gap-1 rounded-2xl border border-border/60 bg-card/60 p-1" aria-label="Dias da semana">
          {WEEKDAY_LABELS.map((label, i) => {
            const status = weekSummary.statuses[i];
            const active = selectedWeekday === i;
            const isToday = weekDates[i] === trackingToday;
            const cycleTag = !usesMealOptions
              ? displayGroups[i]?.label.match(/\(([^)]+)\)$/)?.[1] ?? ''
              : '';
            const cycleLabel = /alto|high/i.test(cycleTag) ? 'Alto'
              : /m[eé]dio|medium|moderad/i.test(cycleTag) ? 'Médio'
              : /baixo|low/i.test(cycleTag) ? 'Baixo' : '';
            const dayNum = Number(String(weekDates[i] ?? '').slice(8, 10)) || '';
            const statusLabel = status === 'within' ? 'Dentro da meta' : status === 'above' ? 'Acima da meta' : status === 'below' ? 'Abaixo da meta' : 'Sem registro';
            return (
              <button key={label} type="button"
                aria-pressed={active} aria-label={`${label} ${weekDates[i]}`}
                onClick={() => setSelectedWeekday(i)}
                className={`relative flex h-16 min-w-0 flex-col items-center justify-center gap-0.5 rounded-xl transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                  active ? 'bg-primary text-primary-foreground shadow-sm' : isToday ? 'bg-muted/60 text-foreground' : 'text-muted-foreground hover:bg-muted/40'}`}>
                <span className={`text-[11px] font-semibold leading-none ${active ? '' : isToday ? 'text-primary' : ''}`}>{label}</span>
                <span className={`text-base font-bold leading-none tabular-nums ${active ? '' : 'text-foreground'}`}>{dayNum}</span>
                <span className={`h-3 text-[9px] font-semibold uppercase leading-3 tracking-wide ${active ? 'text-primary-foreground/80' : 'text-muted-foreground'}`}>
                  {cycleLabel}
                </span>
                <span className="absolute right-1.5 top-1.5 flex h-1.5 w-1.5" aria-label={statusLabel}>
                  {status ? <span className={`h-1.5 w-1.5 rounded-full ${status === 'within' ? (active ? 'bg-primary-foreground' : 'bg-score-good') : status === 'above' ? 'bg-destructive' : 'bg-score-poor'}`} /> : null}
                </span>
              </button>
            );
          })}
        </div>
        {selectedDate > trackingToday && <p role="status" className="text-xs text-muted-foreground">Esse dia ainda não chegou</p>}

        {/* Option selector (weekday selection stays independent). */}
        {hasMultipleGroups && usesMealOptions && (
          <div className="flex gap-1 overflow-x-auto pb-1 scrollbar-hide justify-center" style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}>
            {displayGroups.map((group, i) => {
              const rawLabel = usesMealOptions
                ? (group.label || `Opção ${i + 1}`)
                : group.label;
              const tagMatch = rawLabel.match(/\(([^)]+)\)$/);
              const dayName = tagMatch ? rawLabel.replace(/\s*\([^)]+\)$/, '') : rawLabel;
              const tag = tagMatch ? tagMatch[1] : '';
              const isActive = activeGroupIndex === i;
              return (
                <button
                  key={`${rawLabel}-${i}`}
                  type="button"
                  onClick={() => setSelectedGroupIndex(i)}
                  className={`flex-shrink-0 flex flex-col items-center justify-center px-3 py-1.5 rounded-full text-xs font-medium transition-colors ${
                    isActive
                      ? 'bg-primary text-primary-foreground'
                      : 'bg-secondary/50 text-muted-foreground hover:bg-secondary'
                  }`}
                >
                  <span>{dayName}</span>
                  {tag && (
                    <span className={`text-[10px] leading-none mt-0.5 ${isActive ? 'text-primary-foreground/80' : 'text-muted-foreground/80'}`}>
                      {tag}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}

        {/* Calorias do dia */}
        {/* Meta PRESCRITA (nunca a soma da versão editada pelo aluno). */}
        <DailyCaloriesCard
          label={selectedDate === trackingToday ? 'Calorias de hoje' : `Calorias de ${WEEKDAY_LABELS[selectedWeekday]}`}
          consumed={consumed.kcal}
          target={dailyTarget.kcal}
          protein={{ current: consumed.p, target: dailyTarget.p }}
          carbs={{ current: consumed.c, target: dailyTarget.c }}
          fats={{ current: consumed.g, target: dailyTarget.g }}
          action={(
            <Button variant="outline" size="sm" className="h-7 gap-1 px-2 text-[11px]" onClick={openScanner}>
              <ScanBarcode className="h-3.5 w-3.5" /> Escanear
            </Button>
          )}
        />

        {(hasStudentEdits || undoSnapshot) && (
          <div className="rounded-xl border border-primary/30 bg-primary/5 p-3 space-y-2">
            <p className="text-[11px] text-foreground">
              Meta prescrita do dia:{' '}
              <strong>{formatValue(dailyTarget.kcal, ' kcal')}</strong> · P {formatValue(dailyTarget.p, 'g')} · C{' '}
              {formatValue(dailyTarget.c, 'g')} · G {formatValue(dailyTarget.g, 'g')}
            </p>
            {dayDifference !== null && (
              <p className="text-[10px] text-muted-foreground">
                Diferença atual: {formatSignedKcalDiff(dayDifference)}.
              </p>
            )}
            {hasStudentEdits && (
              <Button variant="default" size="sm" onClick={openPortionPreview} className="w-full text-xs font-semibold">
                Ajustar Dieta
              </Button>
            )}
            {undoSnapshot && (
              <Button variant="outline" size="sm" onClick={undoPortionAdjust} className="w-full text-xs">
                Desfazer ajuste
              </Button>
            )}
            {hasStudentEdits && (
              <Button variant="ghost" size="sm" onClick={() => setConfirmReset(true)} className="w-full text-xs text-muted-foreground">
                Voltar à dieta original
              </Button>
            )}
          </div>
        )}

        {user && <FreeMealCard studentId={user.id} selectedDate={selectedDate} meals={plannedDayMeals as any} />}

        <Dialog open={!!portionPreview} onOpenChange={(o) => !o && setPortionPreview(null)}>
          <DialogContent className="max-h-[85vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>Ajustar porções</DialogTitle>
              <DialogDescription>
                Seus alimentos continuam os mesmos; só as quantidades das refeições ainda não feitas mudam.
              </DialogDescription>
            </DialogHeader>
            {portionPreview && (
              <div className="space-y-3 text-xs">
                {portionPreview.changes.length === 0 ? (
                  <p className="text-muted-foreground">Nenhuma porção precisou mudar.</p>
                ) : (
                  <ul className="space-y-1">
                    {portionPreview.changes.map((c, i) => (
                      <li key={i} className="flex justify-between gap-2 border-b border-border/40 pb-1">
                        <span className="min-w-0">
                          <span className="text-muted-foreground">{c.mealName} · </span>
                          {c.foodName}
                        </span>
                        <span className="whitespace-nowrap">
                          {c.before} → <strong className="text-primary">{c.after}</strong>
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
                <div className="rounded-lg border border-border/50 p-2 space-y-0.5">
                  {(['kcal', 'p', 'c', 'g'] as const).map((k) => (
                    <div key={k} className="flex justify-between">
                      <span className="text-muted-foreground">{k === 'kcal' ? 'Calorias' : k === 'p' ? 'Proteína' : k === 'c' ? 'Carboidrato' : 'Gordura'}</span>
                      <span>
                        {Math.round(portionPreview.before[k])} → <strong>{Math.round(portionPreview.after[k])}</strong>
                        <span className="text-muted-foreground"> / meta {Math.round(portionPreview.target[k])}{k === 'kcal' ? '' : ' g'}</span>
                      </span>
                    </div>
                  ))}
                </div>
                {!portionPreview.ok && (
                  <div className="rounded-lg border border-destructive/40 bg-destructive/10 p-2 space-y-1">
                    <p className="font-semibold text-destructive">Não deu para fechar a meta dentro dos limites de porção:</p>
                    {portionPreview.issues.map((s, i) => <p key={i}>• {s}</p>)}
                    {portionPreview.suggestions.map((s, i) => <p key={`s${i}`} className="text-foreground">💡 {s}</p>)}
                    <p className="text-muted-foreground">Use o botão de trocar alimento na refeição para escolher um substituto.</p>
                  </div>
                )}
              </div>
            )}
            <DialogFooter className="gap-2">
              <Button variant="outline" onClick={() => setPortionPreview(null)}>Cancelar</Button>
              <Button onClick={applyPortionAdjust} disabled={!portionPreview || portionPreview.changes.length === 0}>
                Confirmar
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <AlertDialog open={confirmReset} onOpenChange={setConfirmReset}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Voltar à dieta original?</AlertDialogTitle>
              <AlertDialogDescription>
                Todas as trocas e porções que você alterou neste dia serão descartadas.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancelar</AlertDialogCancel>
              <AlertDialogAction
                onClick={() => {
                  pendingActionRef.current = 'aluno_restaurou';
                  setUndoSnapshot(null);
                  resetDayEdits();
                }}
              >
                Voltar ao original
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        <Dialog open={!!mealRebalance} onOpenChange={(o) => !o && setMealRebalance(null)}>
          <DialogContent className="max-h-[85vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>Ajustar {mealRebalance ? currentMeals[mealRebalance.mealIndex]?.name?.toLowerCase() : ''}</DialogTitle>
              <DialogDescription>
                {mealRebalance?.result.ok
                  ? `Para bater a meta, seu ${currentMeals[mealRebalance.mealIndex]?.name?.toLowerCase() ?? 'refeição'} fica:`
                  : 'Não dá para fechar a meta só ajustando as porções desta refeição.'}
              </DialogDescription>
            </DialogHeader>
            {mealRebalance && (
              <div className="space-y-3 text-xs">
                {mealRebalance.result.ok && (
                  <ul className="space-y-1">
                    {mealRebalance.result.changes.map((c, i) => (
                      <li key={i} className="flex justify-between gap-2 border-b border-border/40 pb-1">
                        <span className="min-w-0">{c.foodName}</span>
                        <span className="whitespace-nowrap">
                          {c.before} → <strong className="text-primary">{c.after}</strong>
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
                <p className="text-muted-foreground">
                  Dia: {Math.round(mealRebalance.dayBeforeKcal)} → <strong className="text-foreground">{Math.round(mealRebalance.result.dayAfter.kcal)}</strong> / meta {Math.round(dailyTarget.kcal)} kcal
                </p>
                {!mealRebalance.result.ok && mealRebalance.result.suggestion && (
                  <p className="rounded-lg border border-destructive/40 bg-destructive/10 p-2 text-foreground">💡 {mealRebalance.result.suggestion}</p>
                )}
              </div>
            )}
            <DialogFooter className="gap-2">
              <Button variant="outline" onClick={() => setMealRebalance(null)}>Manter como está</Button>
              {mealRebalance?.result.ok && <Button onClick={applyMealRebalance}>Aplicar</Button>}
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <AlertDialog open={!!completionWarning} onOpenChange={(o) => !o && setCompletionWarning(null)}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Acima da meta do dia</AlertDialogTitle>
              <AlertDialogDescription>
                {completionWarning &&
                  `Com essa refeição seu dia fica +${Math.round(completionWarning.kcal)} kcal acima da meta${
                    completionWarning.g > 8 ? ` (G +${Math.round(completionWarning.g)} g)` : ''
                  }.`}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter className="gap-2">
              <Button variant="outline" onClick={registerAboveTarget}>Registrar mesmo assim</Button>
              <Button onClick={adjustAndRegister}>Ajustar porções desta refeição</Button>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        <AlertDialog open={!!optionSwitch} onOpenChange={(o) => { if (!o && !optionSwitchSaving) setOptionSwitch(null); }}>
          <AlertDialogContent className="max-h-[85vh] overflow-y-auto">
            {optionSwitch && (() => {
              const mi = optionSwitch.meal;
              const meal: any = prescribedMeals[mi];
              const recipe = optionSwitch.recipe ?? null;
              const opt = recipe ?? meal?.options?.[optionSwitch.option];
              const mealName = displayText(String(meal?.name ?? 'refeição')).toLowerCase();
              const weighedNow = weighedIndexes.includes(mi);
              const editedNow = Boolean(substitutions[`${activeGroupIndex}-${mi}`]);
              const nowKcal = (currentMeals[mi]?.foods ?? []).reduce((s: number, f: any) => s + parseNum(f.kcal), 0);
              const intro = recipe ? 'Os alimentos que você colocou nesta refeição saem e entram os da receita. O registro antigo fica no histórico.'
                : weighedNow
                ? `Você já pesou o ${mealName}${editedNow ? ' e alterou os alimentos' : ''}. Se continuar, a pesagem desta refeição é apagada`
                : `Você alterou os alimentos do ${mealName}. Se continuar, suas alterações desta refeição são descartadas`;
              return (<>
                <AlertDialogHeader>
                  <AlertDialogTitle>
                    {recipe ? `Trocar ${mealArticle(String(meal?.name ?? ''))} ${mealName} por esta receita?` : `Voltar para a Opção ${optionSwitch.option + 1}?`}
                  </AlertDialogTitle>
                  <AlertDialogDescription>
                    {recipe
                      ? <>{intro}</>
                      : <>{intro} e voltam os alimentos padrão da Opção {optionSwitch.option + 1} — {displayText(String(opt?.name ?? ''))}:</>}
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <ul className="space-y-1 text-xs" data-testid="option-switch-foods">
                  {(opt?.foods ?? []).map((f: any, fi: number) => (
                    <li key={fi} className="flex justify-between gap-2 border-b border-border/40 pb-1">
                      <span className="min-w-0">{displayText(String(f.food ?? ''))}</span>
                      <span className="whitespace-nowrap text-muted-foreground">{f.qty}</span>
                    </li>
                  ))}
                </ul>
                <p className="text-xs text-muted-foreground">
                  Registrado agora: <strong className="text-foreground">{Math.round(nowKcal)} kcal</strong> → {recipe ? 'passa para' : 'volta para'}{' '}
                  <strong className="text-primary">{Math.round(Number(opt?.kcal) || 0)} kcal</strong>
                </p>
                <AlertDialogFooter className="gap-2">
                  <AlertDialogCancel disabled={optionSwitchSaving}>Cancelar</AlertDialogCancel>
                  <Button onClick={() => { void confirmOptionSwitch(); }} disabled={optionSwitchSaving}>
                    {recipe ? 'Trocar pela receita' : `Voltar à Opção ${optionSwitch.option + 1}`}
                  </Button>
                </AlertDialogFooter>
              </>);
            })()}
          </AlertDialogContent>
        </AlertDialog>

        {recipeData && recipesMeal != null && recipeInfo[recipesMeal] && (
          <MealRecipesSheet
            open
            onOpenChange={(o) => { if (!o) { setRecipesMeal(null); setRecipesEdit(false); } }}
            mealName={String(prescribedMeals[recipesMeal]?.name ?? 'Refeição')}
            dayLabel={WEEKDAY_LABELS[selectedWeekday]}
            isToday={selectedDate === trackingToday}
            target={recipeInfo[recipesMeal]!.target}
            slots={recipeInfo[recipesMeal]!.slots}
            excludeCodes={recipeInfo[recipesMeal]!.excludeCodes}
            data={recipeData}
            currentCode={(prescribedMeals[recipesMeal] as any)?.recipe?.bankCode ?? null}
            displayText={displayDictionary ? displayText : undefined}
            onSubstitute={(rec) => requestRecipeChange(recipesMeal, rec)}
            currentMacros={currentMeals[recipesMeal] ? recipeCurrentMacros(currentMeals[recipesMeal] as any, recipeInfo[recipesMeal].target, optionEditedAt(recipesMeal)) : null}
            editRecipe={recipesEdit ? todayRecipeChoice(recipesMeal) : null}
          />
        )}

        <ReweighDialog
          open={!!confirmReweigh}
          onCancel={() => setConfirmReweigh(null)}
          onAdd={() => { if (confirmReweigh) setWeighTarget({ meal: confirmReweigh.meal, add: true }); setConfirmReweigh(null); }}
          onRestart={() => { if (confirmReweigh) setWeighTarget({ meal: confirmReweigh.meal }); setConfirmReweigh(null); }}
        />

        {/* Hidratação */}
        <HydrationCard
          currentMl={waterMl}
          targetMl={waterGoalMl}
          onAdd={addWaterMl}
          onRemove={removeWater}
        />

        {/* Refeições */}
        {currentMeals.length > 0 && (
          <div className="space-y-2.5">
            {currentMeals.map((meal, i) => {
              const mealKey = trackingDayIndex * 1000 + i;
              const done = tracking.meals_completed.includes(mealKey);
              return (
                <StudentMealCard
                  key={`day-${activeGroupIndex}-${meal.name}-${meal.time || 'sem-hora'}-${i}`}
                  meal={meal}
                  studentId={user?.id}
                  displayText={displayDictionary ? displayText : undefined}
                  expanded={expandedMeal === i}
                  isCurrent={selectedDate === trackingToday && currentMealIndex === i}
                  onToggleExpand={() => {
                    setExpandedTouched(true);
                    setExpandedMeal((prev) => (prev === i ? null : i));
                  }}
                  isCompleted={done}
                  onToggleComplete={() => handleToggleMeal(i)}
                  onFoodsChange={(foods) => handleFoodsChange(i, foods)}
                  weighed={weighedIndexes.includes(i)}
                  moveTargets={currentMeals
                    .map((m, mi) => ({ index: mi, name: m.time ? `${m.time} · ${displayText(m.name)}` : displayText(m.name) }))
                    .filter((t) => t.index !== i && !weighedIndexes.includes(t.index))}
                  onMoveFood={(food, targetIndex) => handleMoveFood(i, food, targetIndex)}
                  onWeigh={premiumScale ? () => openWeigh({ meal: i }) : undefined}
                  onWeighFood={premiumScale ? (food) => openWeigh({ meal: i, food }) : undefined}
                  onEditWeigh={premiumScale && weighedIndexes.includes(i) ? () => openEditWeigh(i) : undefined}
                  onAddWeighed={premiumScale && weighedIndexes.includes(i) ? () => openAddWeighed(i) : undefined}
                  onEditWeighedFood={weighedIndexes.includes(i) ? (food) => openDayFoodEdit(i, food as any) : undefined}
                  onRemoveWeighedFood={weighedIndexes.includes(i) ? (food) => { void changeWeighedFood(i, food, 'Alimento removido'); } : undefined}
                  onMoveWeighedFood={weighedIndexes.includes(i) ? (food, target) => { void moveWeighedFood(i, food, target); } : undefined}
                  options={(prescribedMeals[i] as any)?.options}
                  selectedOption={(prescribedMeals[i] as any)?.selectedOption ?? 0}
                  onSelectOption={(n) => requestOptionChange(i, n)}
                  optionEdited={optionEditedAt(i)}
                  prep={prepMatchesFoods((prescribedMeals[i] as any)?.foods, meal.foods) ? ((prescribedMeals[i] as any)?.prep ?? null) : null}
                  recipe={(prescribedMeals[i] as any)?.recipe ?? null}
                  recipeCount={recipeInfo[i]?.count ?? 0}
                  onOpenRecipes={recipeInfo[i] ? () => { setRecipesEdit(false); setRecipesMeal(i); } : undefined}
                  onAdjustRecipe={recipeInfo[i] && todayRecipeChoice(i) ? () => { setRecipesEdit(true); setRecipesMeal(i); } : undefined}
                />
              );
            })}
          </div>
        )}


        {currentMeals.length === 0 && (
          <Card className="glass-card-solid">
            <CardContent className="p-6 text-center">
              <UtensilsCrossed className="h-10 w-10 text-muted-foreground mx-auto mb-3" />
              <p className="text-sm text-muted-foreground">Nenhum plano alimentar disponível.</p>
            </CardContent>
          </Card>
        )}

      </div>

      <ProtocolsDialog
        open={showProtocols}
        onOpenChange={setShowProtocols}
        keys={protocolKeys}
        markdown={dietMarkdown}
      />
    </AppLayout>
  );
};

export default MinhasDietas;
