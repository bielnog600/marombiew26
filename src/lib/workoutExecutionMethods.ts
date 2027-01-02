import type { ParsedExercise } from './trainingResultParser';
import { buildSetPlan } from './setPlanBuilder';
import { pyramidSummary, pyramidType } from './workoutPyramid';
import { isLadder, ladderExplanation, ladderRungReps, ladderSummary } from './workoutLadder';

export type SeriesMethod = 'nenhum' | 'dropset' | 'restpause' | 'cluster';
export interface MethodParameters {
  aplicar: 'ultima' | 'todas';
  drops: number;
  reducao_pct: number;
  pausa_s: number;
  minis: number;
  blocos: number;
  reps_bloco: number;
}
export interface ExecutionMethodFields {
  grupo_id?: string;
  tipo_grupo?: 'superset' | 'biset';
  ordem_grupo?: 'A' | 'B';
  pausa_grupo_s?: number;
  metodo?: SeriesMethod;
  metodo_params?: MethodParameters;
}
export interface SubRecord {
  label: string;
  weight: string;
  reps: string;
  completed: boolean;
}
export interface MethodSetEntry {
  weight: string;
  reps: string;
  completed?: boolean;
  rir?: string;
  subRecords?: SubRecord[];
  pauseUntil?: number;
  /** Carga que o app pré-preencheu (setLoadPrefill); não é registro. */
  weightAuto?: string;
}
const slugs: Record<string, SeriesMethod> = { drop_set: 'dropset', rest_pause: 'restpause', cluster_set: 'cluster' };
export const methodSlug = (method: SeriesMethod): string | undefined =>
  ({ dropset: 'drop_set', restpause: 'rest_pause', cluster: 'cluster_set', nenhum: undefined })[method];
export const seriesMethod = (ex: Pick<ParsedExercise, 'metodo' | 'method'>): SeriesMethod =>
  ex.metodo ?? slugs[ex.method?.slug ?? ''] ?? 'nenhum';
export const methodDefaults = (method: SeriesMethod): MethodParameters => ({
  aplicar: 'ultima', drops: 2, reducao_pct: 25, pausa_s: method === 'cluster' ? 20 : 15,
  minis: 2, blocos: 3, reps_bloco: 3,
});
const bounded = (value: unknown, fallback: number, min: number, max: number) => {
  const n = Number(value);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : fallback;
};
export const methodParameters = (ex: ParsedExercise): MethodParameters => {
  const method = seriesMethod(ex);
  const p: Record<string, unknown> = { ...ex.method?.params, ...ex.metodo_params };
  const d = methodDefaults(method);
  return {
    aplicar: p.aplicar === 'todas' ? 'todas' : 'ultima',
    drops: bounded(p.drops, d.drops, 1, 3), reducao_pct: bounded(p.reducao_pct, d.reducao_pct, 1, 90),
    pausa_s: bounded(p.pausa_s ?? p.intra_s, d.pausa_s, method === 'cluster' ? 15 : 10, method === 'cluster' ? 30 : 20),
    minis: bounded(p.minis, d.minis, 1, 5), blocos: bounded(p.blocos, d.blocos, 2, 6),
    reps_bloco: bounded(p.reps_bloco, d.reps_bloco, 1, 20),
  };
};
/** Chaves de parâmetro que cada método usa — as demais são descartadas ao salvar/trocar. */
const PARAM_KEYS_BY_METHOD: Record<Exclude<SeriesMethod, 'nenhum'>, (keyof MethodParameters)[]> = {
  dropset: ['aplicar', 'drops', 'reducao_pct'],
  restpause: ['aplicar', 'minis', 'pausa_s'],
  cluster: ['aplicar', 'blocos', 'reps_bloco', 'pausa_s'],
};
export const cleanMethodParams = (method: SeriesMethod, params: MethodParameters): MethodParameters => {
  if (method === 'nenhum') return params;
  const keys = PARAM_KEYS_BY_METHOD[method];
  const d = methodDefaults(method);
  // Só as chaves do método entram; o resto é descartado (evita misturar params).
  return Object.fromEntries(keys.map(k => [k, params[k] ?? d[k]])) as unknown as MethodParameters;
};
export const methodPatch = (method: SeriesMethod, params = methodDefaults(method)): Partial<ParsedExercise> => {
  const clean = cleanMethodParams(method, params);
  return {
    metodo: method, metodo_params: method === 'nenhum' ? undefined : clean,
    method: method === 'nenhum' ? undefined : { slug: methodSlug(method) ?? '', params: { ...clean } },
  };
};
export const methodOnSet = (ex: ParsedExercise, index: number, count: number, recognition = false): boolean =>
  !recognition && seriesMethod(ex) !== 'nenhum' && (methodParameters(ex).aplicar === 'todas' || index === count - 1);
export const methodSummary = (ex: ParsedExercise): string => {
  if (isLadder(ex)) return ladderSummary(ex);
  if (pyramidType(ex)) return pyramidSummary(ex);
  const m = seriesMethod(ex);
  if (m === 'nenhum') return '';
  const p = methodParameters(ex);
  const application = p.aplicar === 'todas' ? 'todas as séries' : 'última série';
  if (m === 'dropset') return `Drop set (${application}) · ${p.drops} drops · −${p.reducao_pct}%`;
  if (m === 'restpause') return `Rest-pause (${application}) · ${p.minis} mini-séries · ${p.pausa_s}s`;
  return `Cluster (${application}) · ${p.blocos} × ${p.reps_bloco} reps · ${p.pausa_s}s`;
};
export const groupSummary = (ex: ParsedExercise): string => ex.grupo_id && ex.tipo_grupo
  ? `${ex.ordem_grupo === 'B' ? 'A2' : 'A1'} — ${ex.tipo_grupo === 'superset' ? 'Superset' : 'Bi-set'}` : '';
/** Explicação em linguagem simples do método/grupo, para o bottom sheet "Descrição" do aluno. */
export const methodExplanation = (ex: ParsedExercise): string[] => {
  const lines: string[] = [];
  if (ex.grupo_id && ex.tipo_grupo) {
    lines.push(ex.tipo_grupo === 'superset'
      ? 'Superset: faça uma série deste exercício e, sem descansar (ou com poucos segundos), faça uma série do exercício par. Descanse só depois dos dois.'
      : 'Bi-set: faça uma série deste exercício e em seguida uma série do exercício par, com a pausa curta indicada. Descanse só depois dos dois.');
  }
  const m = seriesMethod(ex);
  if (isLadder(ex)) { lines.push(ladderExplanation(ex)); return lines; }
  if (pyramidType(ex)) {
    lines.push(pyramidType(ex) === 'crescente'
      ? 'Pirâmide crescente: siga as repetições de cada série, diminuindo as reps e aumentando a carga entre séries.'
      : 'Pirâmide decrescente: siga as repetições de cada série, aumentando as reps e diminuindo a carga entre séries.');
    return lines;
  }
  if (m === 'nenhum') return lines;
  const p = methodParameters(ex);
  const onde = p.aplicar === 'todas' ? 'em todas as séries' : 'na última série';
  if (m === 'dropset') lines.push(`Drop set ${onde}: chegue perto da falha, reduza cerca de ${p.reducao_pct}% da carga e continue até a falha de novo, ${p.drops} ${p.drops === 1 ? 'vez' : 'vezes'}.`);
  if (m === 'restpause') lines.push(`Rest-pause ${onde}: chegue perto da falha, descanse ${p.pausa_s} segundos e faça mais repetições. Repita ${p.minis} ${p.minis === 1 ? 'vez' : 'vezes'}.`);
  if (m === 'cluster') lines.push(`Cluster ${onde}: divida a série em ${p.blocos} blocos de ${p.reps_bloco} repetições, descansando ${p.pausa_s} segundos entre os blocos.`);
  return lines;
};
export const executionSummary = (ex: ParsedExercise): string => [groupSummary(ex), methodSummary(ex)].filter(Boolean).join(' · ');
export const exerciseSetCount = (ex: ParsedExercise): number => buildSetPlan(ex.series, ex.series2, ex.reps, ex.setScheme).length;
export interface ExerciseBlock { id: string; indices: number[] }
export const exerciseBlocks = (exercises: ParsedExercise[]): ExerciseBlock[] => {
  const used = new Set<number>();
  return exercises.flatMap((ex, i) => {
    if (!ex || typeof ex.exercise !== 'string' || !ex.exercise.trim() || used.has(i)) return [];
    // Ignore absent slots without renumbering session/log indices.
    const indices = ex.grupo_id ? exercises.flatMap((peer, j) => peer && typeof peer.exercise === 'string' && peer.exercise.trim() && peer.grupo_id === ex.grupo_id ? [j] : []) : [i];
    const first = exercises[indices[0]], second = exercises[indices[1]];
    const valid = indices.length === 2 && !!first && !!second
      && !!ex.tipo_grupo && first.tipo_grupo === ex.tipo_grupo && second.tipo_grupo === ex.tipo_grupo
      && ((first.ordem_grupo === 'A' && second.ordem_grupo === 'B') || (first.ordem_grupo === 'B' && second.ordem_grupo === 'A'))
      && exerciseSetCount(first) === exerciseSetCount(second);
    const members = valid ? indices.sort((a, b) => exercises[a]?.ordem_grupo === 'A' ? -1 : exercises[b]?.ordem_grupo === 'A' ? 1 : a - b) : [i];
    members.forEach(j => used.add(j));
    return [{ id: valid ? ex.grupo_id ?? String(i) : ex.id ?? `legacy-${i}`, indices: members }];
  });
};
export const validateGroups = (exercises: ParsedExercise[]): string | null => {
  for (const id of new Set(exercises.map(ex => ex.grupo_id).filter(Boolean))) {
    const members = exercises.filter(ex => ex.grupo_id === id);
    if (members.length !== 2) return 'Cada grupo precisa de exatamente 2 exercícios.';
    if (exerciseSetCount(members[0]) !== exerciseSetCount(members[1])) return 'Os dois exercícios do grupo precisam ter o mesmo número de séries.';
    if (new Set(members.map(ex => ex.ordem_grupo)).size !== 2 || !members.some(ex => ex.ordem_grupo === 'A') || !members.some(ex => ex.ordem_grupo === 'B')) return 'O grupo precisa de um exercício A e um B.';
    if (!members[0].tipo_grupo || members[0].tipo_grupo !== members[1].tipo_grupo) return 'O tipo dos dois exercícios do grupo deve ser igual.';
    if (members.some(ex => (ex.pausa_grupo_s ?? 0) < 0 || (ex.pausa_grupo_s ?? 0) > 10)) return 'A pausa entre A e B deve ficar entre 0 e 10 segundos.';
  }
  return null;
};
export const groupExercises = (exercises: ParsedExercise[], ids: string[], type: 'superset' | 'biset', groupId: string): ParsedExercise[] => {
  const chosen = exercises.filter(ex => ids.includes(ex.id ?? ''));
  if (chosen.length !== 2 || chosen.some(ex => ex.grupo_id)) throw new Error('Selecione 2 exercícios sem grupo.');
  if (exerciseSetCount(chosen[0]) !== exerciseSetCount(chosen[1])) throw new Error('Os dois exercícios precisam ter o mesmo número de séries.');
  const first = exercises.indexOf(chosen[0]);
  const others = exercises.filter(ex => !ids.includes(ex.id ?? ''));
  others.splice(first, 0, ...chosen.map((ex, i) => ({ ...ex, grupo_id: groupId, tipo_grupo: type, ordem_grupo: i === 0 ? 'A' as const : 'B' as const, pausa_grupo_s: 0 })));
  return others;
};
export const ungroupExercises = (exercises: ParsedExercise[], groupId: string): ParsedExercise[] => exercises.map(ex => ex.grupo_id === groupId
  ? { ...ex, grupo_id: undefined, tipo_grupo: undefined, ordem_grupo: undefined, pausa_grupo_s: undefined } : ex);
/**
 * Agrupa por ÍNDICE (Modo Treino admin, onde exercícios podem não ter id):
 * o par fica seguido na posição do A (A = primeiro clique, B = segundo).
 * Retorna também o orderMap (novo índice → índice antigo) para o chamador
 * remapear estado/séries sem perder registros. Null quando inválido.
 */
export const groupExercisesByIndex = (
  exercises: ParsedExercise[], aIdx: number, bIdx: number,
  type: 'superset' | 'biset', groupId: string,
): { exercises: ParsedExercise[]; orderMap: number[] } | null => {
  const a = exercises[aIdx], b = exercises[bIdx];
  if (!a || !b || aIdx === bIdx || a.grupo_id || b.grupo_id) return null;
  const rest = exercises.flatMap((_, i) => (i === aIdx || i === bIdx) ? [] : [i]);
  const aPos = rest.filter(i => i < aIdx).length;
  const orderMap = [...rest.slice(0, aPos), aIdx, bIdx, ...rest.slice(aPos)];
  return {
    orderMap,
    exercises: orderMap.map(i => i === aIdx
      ? { ...a, grupo_id: groupId, tipo_grupo: type, ordem_grupo: 'A' as const, pausa_grupo_s: a.pausa_grupo_s ?? 0 }
      : i === bIdx
        ? { ...b, grupo_id: groupId, tipo_grupo: type, ordem_grupo: 'B' as const, pausa_grupo_s: 0 }
        : exercises[i]),
  };
};
/** Patch para o exercício passar a ter `count` séries (usado ao agrupar com contagens diferentes). */
export const matchSetCount = (ex: ParsedExercise, count: number): Partial<ParsedExercise> => {
  const target = Math.max(1, Math.round(count));
  if (ex.setScheme?.mode === 'per_set' && ex.setScheme.sets.length > 0) {
    const sets = ex.setScheme.sets.slice(0, target).map((s, i) => ({ ...s, set_number: i + 1 }));
    const last = sets[sets.length - 1];
    while (sets.length < target) sets.push({ set_number: sets.length + 1, set_type: 'work', target_reps: last?.target_reps || ex.reps || '' });
    return { setScheme: { mode: 'per_set', sets }, series: String(target), series2: '' };
  }
  const recon = (parseInt(String(ex.series ?? ''), 10) || 0) > 0 && (parseInt(String(ex.series2 ?? ''), 10) || 0) > 0;
  if (recon) return { series2: String(Math.max(1, target - (parseInt(String(ex.series), 10) || 1))) };
  return { series: String(target), series2: '' };
};
export const moveExerciseBlock = (exercises: ParsedExercise[], active: string, over: string): ParsedExercise[] => {
  const blocks = exerciseBlocks(exercises);
  const from = blocks.findIndex(b => b.id === active), to = blocks.findIndex(b => b.id === over);
  if (from < 0 || to < 0) return exercises;
  const [block] = blocks.splice(from, 1); blocks.splice(to, 0, block);
  return blocks.flatMap(b => b.indices.map(i => exercises[i]));
};
/** Reps alvo de cada bloco do Cluster (na Escada 3/7: 3, 4, 5, 6, 7). */
export const clusterBlockReps = (ex: ParsedExercise, i: number): number => isLadder(ex) ? ladderRungReps(i) : methodParameters(ex).reps_bloco;
export const makeSubRecords = (ex: ParsedExercise, set: MethodSetEntry): SubRecord[] => {
  const m = seriesMethod(ex), p = methodParameters(ex);
  const count = m === 'dropset' ? p.drops + 1 : m === 'restpause' ? p.minis + 1 : m === 'cluster' ? p.blocos : 1;
  const weight = Number(set.weight.replace(',', '.'));
  // Drops arredondados em 0,5 kg (halteres/anilhas).
  const dropWeight = (i: number) => String(Math.round(weight * (1 - p.reducao_pct / 100) ** i * 2) / 2).replace('.', ',');
  return Array.from({ length: count }, (_, i) => ({
    label: m === 'cluster' ? (isLadder(ex) ? `${ladderRungReps(i)} reps` : `Bloco ${i + 1}`) : i === 0 ? 'Principal' : m === 'dropset' ? `Drop ${i}` : `Mini-série ${i}`,
    weight: i === 0 ? set.weight : m === 'dropset' && weight > 0 ? dropWeight(i) : '',
    reps: i === 0 ? set.reps : '', completed: false,
  }));
};
export const methodLogFields = (ex: ParsedExercise, set: MethodSetEntry) => set.subRecords?.length ? {
  sub_records: set.subRecords.map(part => ({ ...part })), exercise_slot_id: ex.id ?? null, training_method: seriesMethod(ex),
} : {};
export const subRecordVolume = (set: MethodSetEntry): number => (set.subRecords?.length ? set.subRecords : [set])
  .filter(s => s.completed !== false).reduce((sum, s) => sum + (Number(s.weight.replace(',', '.')) || 0) * (Number(s.reps) || 0), 0);
/**
 * "Fazer separado" (só na sessão do aluno): tira o vínculo de bi-set/superset dos grupos
 * escolhidos. O A, que no grupo tinha pausa curta (troca para o B), passa a descansar
 * como o B — descanso normal entre as séries.
 */
export const splitGroupsOf = (exercises: ParsedExercise[], groupIds: readonly string[]): ParsedExercise[] => {
  if (!groupIds.length) return exercises;
  return exercises.map((ex) => {
    if (!ex?.grupo_id || !groupIds.includes(ex.grupo_id)) return ex;
    const peer = exercises.find((p) => p !== ex && p?.grupo_id === ex.grupo_id);
    const secs = (raw?: string | null) => Number(String(raw ?? '').match(/(\d+)/)?.[1] ?? NaN);
    const shortPause = !(secs(ex.pause) >= 30);
    const { grupo_id: _g, tipo_grupo: _t, ordem_grupo: _o, pausa_grupo_s: _p, ...rest } = ex as ParsedExercise & Record<string, unknown>;
    return {
      ...rest,
      ...(shortPause ? { pause: secs(peer?.pause) >= 30 ? peer!.pause : '60s' } : {}),
    } as ParsedExercise;
  });
};
