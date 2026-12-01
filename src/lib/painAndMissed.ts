/**
 * Regras puras do registro de dor por exercício e do treino não realizado.
 * Sem acesso ao banco: as telas buscam os dados e usam estes helpers.
 */
import { localDateKey } from '@/lib/localTrackingWeek';

export type PainIntensity = 'leve' | 'moderada' | 'forte';
export const PAIN_INTENSITIES: { value: PainIntensity; label: string }[] = [
  { value: 'leve', label: 'Leve' },
  { value: 'moderada', label: 'Moderada' },
  { value: 'forte', label: 'Forte' },
];
export const PAIN_INTENSITY_LABEL: Record<PainIntensity, string> = { leve: 'Leve', moderada: 'Moderada', forte: 'Forte' };

const UPPER = ['Ombro', 'Cotovelo', 'Punho', 'Peito', 'Pescoço', 'Lombar', 'Outro'];
const LOWER = ['Joelho', 'Quadril', 'Lombar', 'Tornozelo', 'Virilha', 'Outro'];
const CORE = ['Lombar', 'Pescoço', 'Quadril', 'Outro'];
const GENERAL = ['Ombro', 'Joelho', 'Lombar', 'Quadril', 'Cotovelo', 'Tornozelo', 'Pescoço', 'Outro'];

const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();

/** Regiões de dor (máx. 8) conforme o grupo muscular do exercício. */
export function painRegionsFor(muscleGroup: string | null | undefined): string[] {
  const g = norm(muscleGroup ?? '');
  if (!g) return GENERAL;
  if (/ABDOM|CORE|LOMBAR|OBLIQ/.test(g)) return CORE;
  if (/QUADRI|POSTERIOR|ISQUIO|GLUT|PANTURR|GASTROC|SOLEO|ADUTOR|ABDUTOR|PERNA/.test(g)) return LOWER;
  if (/PEIT|DORSAL|COSTAS|DELT|OMBRO|BICEP|TRICEP|BRACO|ANTEBRA|TRAPEZ/.test(g)) return UPPER;
  return GENERAL;
}

export type MissedReason = 'doente' | 'dor_lesao' | 'sem_tempo' | 'viagem' | 'outro';
export const MISSED_REASONS: { value: MissedReason; emoji: string; label: string }[] = [
  { value: 'doente', emoji: '🤒', label: 'Doente' },
  { value: 'dor_lesao', emoji: '⚠', label: 'Dor/lesão' },
  { value: 'sem_tempo', emoji: '⏱', label: 'Sem tempo' },
  { value: 'viagem', emoji: '✈', label: 'Viagem' },
  { value: 'outro', emoji: '', label: 'Outro' },
];
export const missedReasonInfo = (r: string) => MISSED_REASONS.find(m => m.value === r) ?? MISSED_REASONS[4];

/** Dia da semana (0=domingo) a partir do nome do dia do plano, ou null. */
export function weekdayFromDayName(dayName: string): number | null {
  const n = norm(dayName);
  const map: [RegExp, number][] = [[/DOMINGO/, 0], [/SEGUNDA/, 1], [/TERCA/, 2], [/QUARTA/, 3], [/QUINTA/, 4], [/SEXTA/, 5], [/SABADO/, 6]];
  for (const [re, d] of map) if (re.test(n)) return d;
  return null;
}

/** Segunda-feira (data local) da semana de `today`. */
export function mondayOf(today = new Date()): Date {
  const d = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const diff = (d.getDay() + 6) % 7;
  d.setDate(d.getDate() - diff);
  return d;
}

/**
 * Data programada (YYYY-MM-DD) do dia nesta semana, só quando é hoje ou já passou
 * (semana Seg–Dom). Dias futuros ou sem dia da semana devolvem null.
 */
export function scheduledDateThisWeek(dayName: string, today = new Date()): string | null {
  const wd = weekdayFromDayName(dayName);
  if (wd === null) return null;
  const monday = mondayOf(today);
  const offset = (wd + 6) % 7;
  const date = new Date(monday);
  date.setDate(monday.getDate() + offset);
  const key = localDateKey(date);
  return key <= localDateKey(today) ? key : null;
}

export interface PainRow { student_id: string; exercise_name: string; region: string; intensity: string; created_at: string }
export interface MissedRow { student_id: string; reason: string; scheduled_date: string }

export interface PainAlert { studentId: string; exerciseName: string; region: string; kind: 'forte' | 'repetida'; count: number; lastAt: string }

/** Dores "Forte" ou mesma região no mesmo exercício 2+ vezes nos últimos 14 dias. */
export function painAlerts(rows: PainRow[], now = new Date()): PainAlert[] {
  const since = now.getTime() - 14 * 86400000;
  const groups = new Map<string, PainRow[]>();
  for (const r of rows) {
    if (new Date(r.created_at).getTime() < since) continue;
    const key = `${r.student_id}|${r.exercise_name.trim().toUpperCase()}|${r.region}`;
    groups.set(key, [...(groups.get(key) ?? []), r]);
  }
  const out: PainAlert[] = [];
  for (const list of groups.values()) {
    const sorted = [...list].sort((a, b) => b.created_at.localeCompare(a.created_at));
    const hasStrong = sorted.some(r => r.intensity === 'forte');
    if (sorted.length >= 2 || hasStrong) {
      out.push({ studentId: sorted[0].student_id, exerciseName: sorted[0].exercise_name, region: sorted[0].region, kind: sorted.length >= 2 ? 'repetida' : 'forte', count: sorted.length, lastAt: sorted[0].created_at });
    }
  }
  return out.sort((a, b) => b.lastAt.localeCompare(a.lastAt));
}

/** Faltas por doença ou dor/lesão nesta semana (Seg–Dom). */
export function healthMissesThisWeek(rows: MissedRow[], today = new Date()): MissedRow[] {
  const from = localDateKey(mondayOf(today));
  return rows.filter(r => (r.reason === 'doente' || r.reason === 'dor_lesao') && r.scheduled_date >= from);
}

/** Separa faltas justificadas de treinos não feitos na semana. */
export function splitWeeklyMisses(planned: number, executed: number, justified: number) {
  const j = Math.max(0, Math.min(justified, Math.max(0, planned - executed)));
  return { justified: j, notDone: Math.max(0, planned - executed - j) };
}
