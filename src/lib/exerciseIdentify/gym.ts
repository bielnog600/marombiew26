/**
 * Ginásio do exercício (em qual ginásio o vídeo foi gravado) — puro, sem tela.
 * Lista livre: os ginásios são os valores já usados; a comparação ignora maiúsculas, acento,
 * pontuação e espaços, para "MR BIG" e "Mr. Big" serem o mesmo ginásio.
 */

/** Valor do filtro da lista para exercícios sem ginásio. */
export const NO_GYM = '__sem__';
export const GYM_SUGGESTION_LIMIT = 8;
const LAST_GYM_PREFIX = 'exercise-last-gym:';

/** Chave de comparação: "Mr. Big" = "MR BIG" = " mr  big ". */
export function gymKey(value: unknown): string {
  return String(value ?? '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** Texto como o coach digitou, só sem espaços sobrando. */
export const cleanGym = (value: unknown): string => String(value ?? '').replace(/\s+/g, ' ').trim();

/** Ginásios já usados, um por chave (a grafia mais usada ganha), em ordem alfabética. */
export function distinctGyms(rows: ReadonlyArray<{ ginasio?: string | null }>): string[] {
  const byKey = new Map<string, Map<string, number>>();
  for (const row of rows) {
    const label = cleanGym(row.ginasio);
    const key = gymKey(label);
    if (!key) continue;
    const spellings = byKey.get(key) ?? new Map<string, number>();
    spellings.set(label, (spellings.get(label) ?? 0) + 1);
    byKey.set(key, spellings);
  }
  const out: string[] = [];
  for (const spellings of byKey.values()) {
    let best = '';
    let bestCount = 0;
    for (const [label, count] of spellings) {
      if (count > bestCount) { best = label; bestCount = count; }
    }
    out.push(best);
  }
  return out.sort((a, b) => a.localeCompare(b, 'pt-BR'));
}

/** Sugestões enquanto digita: começa com o texto primeiro, depois contém; vazio mostra todos. */
export function suggestGyms(typed: string, gyms: readonly string[], limit = GYM_SUGGESTION_LIMIT): string[] {
  const key = gymKey(typed);
  if (!key) return gyms.slice(0, limit);
  const compact = key.replace(/ /g, '');
  const starts: string[] = [];
  const contains: string[] = [];
  for (const gym of gyms) {
    const k = gymKey(gym);
    if (k === key) continue; // já é exatamente este: nada a sugerir
    const kc = k.replace(/ /g, '');
    if (k.startsWith(key) || kc.startsWith(compact)) starts.push(gym);
    else if (k.includes(key) || kc.includes(compact)) contains.push(gym);
  }
  return [...starts, ...contains].slice(0, limit);
}

/** Ao salvar: reaproveita a grafia existente quando só muda maiúscula/acento/espaço; vazio vira null. */
export function canonicalGym(typed: unknown, gyms: readonly string[]): string | null {
  const label = cleanGym(typed);
  const key = gymKey(label);
  if (!key) return null;
  return gyms.find((g) => gymKey(g) === key) ?? label;
}

/** Filtro da lista: '' = todos, NO_GYM = sem ginásio, senão o ginásio (pela chave). */
export function matchesGymFilter(ginasio: string | null | undefined, filter: string): boolean {
  if (!filter) return true;
  const key = gymKey(ginasio);
  if (filter === NO_GYM) return !key;
  return key === gymKey(filter);
}

/** Último ginásio salvo por este admin (para cadastrar vários vídeos seguidos sem redigitar). */
export function readLastGym(userId: string | null | undefined, storage?: Pick<Storage, 'getItem'>): string {
  try {
    const s = storage ?? window.localStorage;
    return cleanGym(s.getItem(LAST_GYM_PREFIX + (userId || 'anon')));
  } catch {
    return '';
  }
}

export function writeLastGym(userId: string | null | undefined, gym: string | null, storage?: Pick<Storage, 'setItem' | 'removeItem'>): void {
  try {
    const s = storage ?? window.localStorage;
    const key = LAST_GYM_PREFIX + (userId || 'anon');
    if (gym) s.setItem(key, gym);
    else s.removeItem(key);
  } catch {
    /* armazenamento bloqueado: só não lembra */
  }
}
