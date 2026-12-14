/**
 * Retomada do treino: junta o rascunho do aparelho com o que está no servidor sem perder nada.
 * Para cada série fica a versão "mais feita" (confirmada > com reps/carga > vazia); empate = aparelho.
 * Evita sumir carga/reps quando o app fecha no meio e uma das cópias ficou para trás.
 */
type Row = { reps?: unknown; weight?: unknown; completed?: unknown; [k: string]: unknown };
type SetsMap = Record<string, Row[] | unknown>;

const filled = (v: unknown) => String(v ?? '').trim() !== '';
export function rowProgress(r: Row | null | undefined): number {
  if (!r || typeof r !== 'object') return -1;
  return (r.completed ? 4 : 0) + (filled(r.reps) ? 2 : 0) + (filled(r.weight) ? 1 : 0);
}

export function mergeResumedSets(local: SetsMap | null | undefined, server: SetsMap | null | undefined): SetsMap | null {
  if (!local) return server ?? null;
  if (!server) return local;
  const out: SetsMap = {};
  const keys = new Set([...Object.keys(server), ...Object.keys(local)]);
  for (const k of keys) {
    const a = local[k];
    const b = server[k];
    if (!Array.isArray(a)) { out[k] = b; continue; }
    if (!Array.isArray(b)) { out[k] = a; continue; }
    const n = Math.max(a.length, b.length);
    const rows: Row[] = [];
    for (let i = 0; i < n; i++) {
      const la = a[i] as Row | undefined;
      const sb = b[i] as Row | undefined;
      rows.push((rowProgress(sb) > rowProgress(la) ? sb : la ?? sb) as Row);
    }
    out[k] = rows;
  }
  return out;
}

/** Estado completo da sessão: séries juntadas; o resto (índice, descanso…) vem do aparelho. */
export function mergeResumedState(local: any, server: any): any {
  if (!local) return server ?? null;
  if (!server) return local;
  const sets = mergeResumedSets(local.sets, server.sets);
  return { ...server, ...local, ...(sets ? { sets } : {}) };
}
