// Year recap ("Retrospectiva") – visibility window and slide selection.
// Data comes from the database function student_year_recap (Europe/Lisbon).
export const RECAP_YEAR = 2026;
/** Window (inclusive, local dates) in which the student sees the recap card. */
export const RECAP_WINDOW = { start: '2026-12-07', end: '2027-01-15' };

export interface YearRecap {
  ano: number; nome: string;
  treinos: { total: number; por_mes: number[]; toneladas: number; favorito: string | null };
  forca: { nome: string; de: number; ate: number; pct: number }[];
  estilo: { grupos: { nome: string; pct: number }[]; periodo: string | null; dia: string | null; horas: number };
  cardio: { sessoes: number; horas: number | null; modalidade: string | null };
  dieta: { dias: number; refeicoes: number; sequencia: number };
  corpo: null | { fonte: 'avaliacao' | 'pesagem'; peso_de: number; peso_ate: number; gord_de?: number | null; gord_ate?: number | null; mm_de?: number | null; mm_ate?: number | null };
  constancia: { dias_ativos: number; datas: string[]; sequencia: number; pesagens: number; fotos: number };
  niveis: { melhor: string | null; meses: Record<string, number>; sequencia: number; xp_ano: number; ranking: number | null; total_alunos: number | null; top_pct: number | null };
}

export type SlideKey = 'abertura' | 'treinos' | 'forca' | 'estilo' | 'cardio' | 'dieta' | 'corpo' | 'constancia' | 'niveis' | 'final';

function ymd(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function isRecapWindow(now: Date, win = RECAP_WINDOW): boolean {
  const t = ymd(now);
  return t >= win.start && t <= win.end;
}

/** Admin home previews use the same recap without changing the student window. */
export function canPreviewRecap(now: Date, isAdmin = false): boolean {
  return isAdmin || isRecapWindow(now);
}

/** Students with no valid workout this year never see the card; admin preview stays available. */
export function recapCardVisible(r: YearRecap | null | undefined, isAdmin = false): boolean {
  return isAdmin || (r?.treinos?.total ?? 0) > 0;
}

/** Only slides with real data, so the student never sees a screen of zeros. */
export function recapSlides(r: YearRecap): SlideKey[] {
  const s: SlideKey[] = ['abertura'];
  if (r.treinos?.total > 0) s.push('treinos');
  if (r.forca?.length > 0) s.push('forca');
  if (r.estilo?.grupos?.length > 0 || (r.treinos?.total ?? 0) > 0) s.push('estilo');
  if (r.cardio?.sessoes > 0) s.push('cardio');
  if (r.dieta?.dias > 0) s.push('dieta');
  if (r.corpo) s.push('corpo');
  if (r.constancia?.dias_ativos > 0) s.push('constancia');
  if (Object.entries(r.niveis?.meses ?? {}).some(([level, count]) => level !== 'bronze' && count > 0)) s.push('niveis');
  s.push('final');
  return s;
}

export const MONTH_LETTERS = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'];
export const MONTH_NAMES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

export function strongestMonth(porMes: number[]): number {
  let best = 0;
  porMes.forEach((v, i) => { if (v > porMes[best]) best = i; });
  return best;
}

export function fmtNum(v: number | null | undefined, digits = 0): string {
  if (v == null || Number.isNaN(v)) return '–';
  return Number(v).toLocaleString('pt-BR', { minimumFractionDigits: digits, maximumFractionDigits: digits });
}
