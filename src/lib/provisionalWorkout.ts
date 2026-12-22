import type { ParsedExercise, ParsedTrainingDay } from '@/lib/trainingResultParser';

/** Tipo em `ai_plans` do treino provisório (não mexe no plano principal, tipo 'treino'). */
export const PROVISIONAL_TIPO = 'treino_provisorio';
/** Máximo de exercícios no modo resumido (regra do Fabiew: até 8 por treino). */
export const PROVISIONAL_MAX_EXERCISES = 8;

export type ProvisionalMode = 'resumido' | 'completo';

export interface ProvisionalItem {
  exercise: ParsedExercise;
  /** Dia do plano de onde veio (ex.: "SEGUNDA-FEIRA"). */
  fromDay: string;
}

export interface ProvisionalPayload {
  provisional: {
    /** Dia (AAAA-MM-DD) em que vale: expira à meia-noite NO HORÁRIO DO ALUNO. */
    valid_date?: string;
    /** Meia-noite no horário de quem criou (fallback de linhas antigas). */
    expires_at: string;
    source_plan_id: string | null;
    source_days: string[];
    origins: string[];
    mode: ProvisionalMode;
  };
  day: string;
  exercises: ParsedExercise[];
}

export interface ProvisionalPlanRow {
  id: string;
  titulo?: string | null;
  conteudo_json?: unknown;
  created_at?: string | null;
}

const MOBILITY_RE = /MOBILIDADE|ALONGAMENTO|AQUECIMENTO|LIBERA[CÇ][AÃ]O|ATIVA[CÇ][AÃ]O/i;

export const isMobility = (ex: ParsedExercise) => MOBILITY_RE.test(String(ex?.exercise || ''));

/** Composto = tem séries de tipos diferentes (aquecimento/preparatória) ou reps por série. */
export const isCompound = (ex: ParsedExercise) => {
  if (isMobility(ex)) return false;
  const types = ex.setScheme?.sets?.map((s) => s.set_type) ?? [];
  if (types.some((t) => t !== 'work')) return true;
  if (ex.setScheme?.mode === 'per_set' && (ex.setScheme.sets?.length ?? 0) > 1) return true;
  return String(ex.reps || '').includes('/');
};

/** "SEGUNDA-FEIRA" → "SEGUNDA"; "TERÇA-FEIRA" → "TERÇA". */
export const shortDayName = (day: string) =>
  String(day || '').replace(/[-\s]*FEIRA/i, '').trim().toUpperCase();

/** Etiqueta curta de origem: "SEG", "TER", "QUA"… */
export const dayTag = (day: string) => {
  const s = shortDayName(day).normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  return s.slice(0, 3);
};

export const provisionalDayName = (days: string[]) => days.map(shortDayName).join(' + ');

const pad2 = (n: number) => String(n).padStart(2, '0');
/** Data local AAAA-MM-DD. */
export const localDateKey = (d: Date = new Date()) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
/** Meia-noite (23:59:59.999) da data AAAA-MM-DD no fuso de quem está lendo. */
export const endOfDateKey = (key: string) => {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 23, 59, 59, 999);
};

/** Fim do dia local (23:59:59.999) de `now`. */
export const endOfLocalDay = (now: Date = new Date()) => {
  const d = new Date(now);
  d.setHours(23, 59, 59, 999);
  return d;
};

type Unit = { items: ProvisionalItem[]; compound: boolean; mobility: boolean };

/** Agrupa bi-set/superset do mesmo dia numa unidade só (os dois andam juntos). */
const unitsOf = (day: ParsedTrainingDay): Unit[] => {
  const units: Unit[] = [];
  const byGroup = new Map<string, Unit>();
  for (const ex of day.exercises || []) {
    if (!ex || !String(ex.exercise || '').trim()) continue;
    const item = { exercise: ex, fromDay: day.day };
    const gid = ex.grupo_id;
    if (gid && byGroup.has(gid)) {
      const u = byGroup.get(gid)!;
      u.items.push(item);
      u.compound = u.compound || isCompound(ex);
      continue;
    }
    const u: Unit = { items: [item], compound: isCompound(ex), mobility: isMobility(ex) };
    if (gid) byGroup.set(gid, u);
    units.push(u);
  }
  return units;
};

const interleave = (lists: Unit[][]): Unit[] => {
  const out: Unit[] = [];
  const max = Math.max(0, ...lists.map((l) => l.length));
  for (let i = 0; i < max; i++) for (const l of lists) if (l[i]) out.push(l[i]);
  return out;
};

/**
 * Junta os dias escolhidos num treino só.
 * - completo: todos os exercícios, dia a dia, na ordem do plano.
 * - resumido: sem mobilidade; primeiro os compostos (intercalando os dias),
 *   depois os isoladores, até `max` exercícios. Bi-set/superset entra inteiro.
 */
export function buildProvisionalItems(
  days: ParsedTrainingDay[],
  mode: ProvisionalMode,
  max = PROVISIONAL_MAX_EXERCISES,
): ProvisionalItem[] {
  const perDay = days.map(unitsOf);
  if (mode === 'completo') return perDay.flat().flatMap((u) => u.items);
  const compounds = interleave(perDay.map((us) => us.filter((u) => !u.mobility && u.compound)));
  const isolators = interleave(perDay.map((us) => us.filter((u) => !u.mobility && !u.compound)));
  const out: ProvisionalItem[] = [];
  for (const u of [...compounds, ...isolators]) {
    if (out.length + u.items.length > max) continue;
    out.push(...u.items);
    if (out.length >= max) break;
  }
  return out;
}

/** Tira o agrupamento de quem ficou sem par (o outro foi removido). */
export function sanitizeGroups(items: ProvisionalItem[]): ProvisionalItem[] {
  const count = new Map<string, number>();
  for (const it of items) if (it.exercise.grupo_id) count.set(it.exercise.grupo_id, (count.get(it.exercise.grupo_id) ?? 0) + 1);
  return items.map((it) => {
    const gid = it.exercise.grupo_id;
    if (!gid || (count.get(gid) ?? 0) >= 2) return it;
    const { grupo_id: _g, tipo_grupo: _t, ordem_grupo: _o, pausa_grupo_s: _p, ...rest } = it.exercise;
    return { ...it, exercise: rest as ParsedExercise };
  });
}

const cell = (v: unknown) => String(v ?? '').replace(/\|/g, '/').replace(/\n+/g, ' ').trim() || '-';

/** Markdown no mesmo formato da tabela do plano (para leitura e fallback). */
export function provisionalMarkdown(day: string, exercises: ParsedExercise[]): string {
  const head = '| TREINO DO DIA | EXERCÍCIO | SÉRIE | SÉRIE 2 | REPETIÇÕES | RIR | PAUSA | DESCRIÇÃO | VARIAÇÃO |\n|---|---|---|---|---|---|---|---|---|';
  const rows = exercises.map((e) =>
    `| ${cell(day)} | ${cell(e.exercise)} | ${cell(e.series)} | ${cell(e.series2)} | ${cell(e.reps)} | ${cell(e.rir)} | ${cell(e.pause)} | ${cell(e.description)} | ${cell(e.variation)} |`,
  );
  return `**Treino provisório**\n\n${head}\n${rows.join('\n')}`;
}

export function buildProvisionalPayload(params: {
  items: ProvisionalItem[];
  sourceDays: string[];
  sourcePlanId: string | null;
  mode: ProvisionalMode;
  now?: Date;
}): ProvisionalPayload {
  const items = sanitizeGroups(params.items);
  return {
    provisional: {
      valid_date: localDateKey(params.now ?? new Date()),
      expires_at: endOfLocalDay(params.now).toISOString(),
      source_plan_id: params.sourcePlanId,
      source_days: params.sourceDays,
      origins: items.map((i) => dayTag(i.fromDay)),
      mode: params.mode,
    },
    day: provisionalDayName(params.sourceDays),
    exercises: items.map((i) => i.exercise),
  };
}

/**
 * Lê o treino provisório de uma linha; null se inválido ou expirado.
 * Expira à meia-noite do dia `valid_date` no fuso de quem lê (aluno no Brasil = meia-noite do Brasil).
 * `graceHours` deixa o professor ver/remover enquanto ainda vale em fusos atrasados.
 */
export function readActiveProvisional(row: ProvisionalPlanRow | null | undefined, now: Date = new Date(), graceHours = 0) {
  const json = row?.conteudo_json as Partial<ProvisionalPayload> | null | undefined;
  const validDate = json?.provisional?.valid_date;
  const exp = json?.provisional?.expires_at;
  if (!row || !json || (!validDate && !exp) || !Array.isArray(json.exercises) || json.exercises.length === 0) return null;
  const expiresAt = validDate && /^\d{4}-\d{2}-\d{2}$/.test(validDate) ? endOfDateKey(validDate) : new Date(exp!);
  if (!(expiresAt.getTime() + graceHours * 3600000 > now.getTime())) return null;
  return {
    id: row.id,
    day: String(json.day || 'Treino provisório'),
    exercises: json.exercises as ParsedExercise[],
    origins: Array.isArray(json.provisional?.origins) ? json.provisional!.origins : [],
    expiresAt,
  };
}

export type ActiveProvisional = NonNullable<ReturnType<typeof readActiveProvisional>>;

/** "3h25" / "42 min" até expirar. */
export function formatExpiresIn(expiresAt: Date, now: Date = new Date()) {
  const min = Math.max(0, Math.ceil((expiresAt.getTime() - now.getTime()) / 60000));
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h}h${String(m).padStart(2, '0')}` : `${h}h`;
}
