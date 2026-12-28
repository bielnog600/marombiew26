/**
 * Cardio feito fora do app (corrida/bike na rua, outro app, relógio): regras puras.
 * Vira uma linha concluída em cardio_sessions (mesma tabela do player), então conta na
 * semana de cardio, no "Feito terça" da sessão do plano e nas calorias.
 */
import type { CardioFinishModality } from './cardioPlayerView';
import { speedMet, DEFAULT_WEIGHT_KG } from './cardioPlayerView';

export type ExternalKind =
  | 'corrida' | 'caminhada' | 'bike_rua' | 'bike_ginasio' | 'passadeira' | 'eliptica' | 'natacao' | 'outro';
export type ExternalEffort = 'leve' | 'moderado' | 'forte';
export type ExternalSource = 'manual' | 'print';

export const EXTERNAL_KINDS: ReadonlyArray<{ id: ExternalKind; label: string; modality: CardioFinishModality | null }> = [
  { id: 'corrida', label: 'Corrida', modality: 'corrida_ar_livre' },
  { id: 'caminhada', label: 'Caminhada', modality: 'caminhada_ar_livre' },
  { id: 'bike_rua', label: 'Bike na rua', modality: 'bike' },
  { id: 'bike_ginasio', label: 'Bike ginásio', modality: 'bike' },
  { id: 'passadeira', label: 'Passadeira', modality: 'passadeira' },
  { id: 'eliptica', label: 'Elíptica', modality: 'eliptica' },
  { id: 'natacao', label: 'Natação', modality: null },
  { id: 'outro', label: 'Outro', modality: null },
];
export const externalKindLabel = (k: ExternalKind) => EXTERNAL_KINDS.find((x) => x.id === k)?.label ?? 'Cardio';

/** MET por esforço quando não há distância (Compendium of Physical Activities). */
const MET_EFFORT: Record<ExternalKind, Record<ExternalEffort, number>> = {
  corrida: { leve: 7.0, moderado: 8.3, forte: 10.0 },
  caminhada: { leve: 3.0, moderado: 3.8, forte: 4.8 },
  bike_rua: { leve: 4.0, moderado: 6.8, forte: 10.0 },
  bike_ginasio: { leve: 3.5, moderado: 6.8, forte: 8.8 },
  passadeira: { leve: 3.5, moderado: 5.0, forte: 8.0 },
  eliptica: { leve: 4.5, moderado: 5.5, forte: 7.0 },
  natacao: { leve: 5.8, moderado: 8.3, forte: 10.0 },
  outro: { leve: 3.5, moderado: 5.0, forte: 7.0 },
};

/** Bike na rua pela velocidade média (km/h). */
export function bikeMet(kmh: number): number {
  if (kmh < 16) return 4.0;
  if (kmh < 19) return 6.8;
  if (kmh < 22) return 8.0;
  if (kmh < 25) return 10.0;
  if (kmh < 30) return 12.0;
  return 15.8;
}

/** MET do treino: pela velocidade quando tem distância (corrida, caminhada, bike), senão pelo esforço. */
export function externalMet(kind: ExternalKind, minutes: number, distanceKm: number | null, effort: ExternalEffort): number {
  const kmh = distanceKm && distanceKm > 0 && minutes > 0 ? distanceKm / (minutes / 60) : null;
  if (kmh && kmh > 0.5 && kmh < 80) {
    if (kind === 'corrida' || kind === 'caminhada') return speedMet(kmh, 0);
    if (kind === 'bike_rua') return bikeMet(kmh);
  }
  return MET_EFFORT[kind][effort];
}

/** kcal ≈ MET × peso × horas. */
export function externalKcal(input: { kind: ExternalKind; minutes: number; distanceKm: number | null; effort: ExternalEffort; weightKg: number | null }): number {
  const w = input.weightKg && input.weightKg > 20 && input.weightKg < 400 ? input.weightKg : DEFAULT_WEIGHT_KG;
  if (!(input.minutes > 0)) return 0;
  return Math.round(externalMet(input.kind, input.minutes, input.distanceKm, input.effort) * w * (input.minutes / 60));
}

/** "27", "27:30", "1:05:20", "1h05" → minutos (decimais). */
export function parseMinutes(v: string): number | null {
  const s = String(v ?? '').trim().toLowerCase().replace(',', '.');
  if (!s) return null;
  const h = s.match(/^(\d+)\s*h\s*(\d{1,2})?\s*(?:min)?$/);
  if (h) return Number(h[1]) * 60 + Number(h[2] ?? 0);
  if (s.includes(':')) {
    const p = s.split(':').map(Number);
    if (p.some((n) => !Number.isFinite(n))) return null;
    const m = p.length === 3 ? p[0] * 60 + p[1] + p[2] / 60 : p[0] + p[1] / 60;
    return m > 0 && m <= 24 * 60 ? Math.round(m * 100) / 100 : null;
  }
  const n = Number(s.replace(/min.*$/, ''));
  return Number.isFinite(n) && n > 0 && n <= 24 * 60 ? n : null;
}

/** "4,42" / "4.42 km" → km. */
export function parseKm(v: string): number | null {
  const n = Number(String(v ?? '').trim().toLowerCase().replace('km', '').replace(',', '.'));
  return Number.isFinite(n) && n > 0 && n <= 500 ? Math.round(n * 100) / 100 : null;
}

/** Ritmo/velocidade para mostrar: corrida/caminhada em min/km, resto em km/h. */
export function paceText(kind: ExternalKind, minutes: number, distanceKm: number | null): string {
  if (!distanceKm || !(minutes > 0)) return '';
  if (kind === 'corrida' || kind === 'caminhada') {
    const p = minutes / distanceKm;
    const mm = Math.floor(p), ss = Math.round((p - mm) * 60);
    return `${mm}:${String(ss === 60 ? 0 : ss).padStart(2, '0')}/km`;
  }
  return `${(distanceKm / (minutes / 60)).toFixed(1).replace('.', ',')} km/h`;
}

export const EFFORT_RPE: Record<ExternalEffort, number> = { leve: 2, moderado: 3, forte: 4 };

/** Resposta da leitura do print (food-scanner action cardio_print) → campos do formulário. */
export interface CardioPrintRead {
  modalidade?: string | null; duracao_min?: number | null; distancia_km?: number | null;
  elevacao_m?: number | null; fc_media?: number | null; kcal?: number | null; data_hora?: string | null;
}

export function kindFromPrint(m: string | null | undefined): ExternalKind | null {
  const s = String(m ?? '').toLowerCase();
  if (!s) return null;
  if (/bici|bike|cicl|pedal/.test(s)) return /indoor|ginas|est[aá]tica|spinning|interior/.test(s) ? 'bike_ginasio' : 'bike_rua';
  if (/corr|run/.test(s)) return /esteira|passadeira|treadmill|interior|indoor/.test(s) ? 'passadeira' : 'corrida';
  if (/caminh|walk|marcha/.test(s)) return 'caminhada';
  if (/el[ií]pt/.test(s)) return 'eliptica';
  if (/nata|swim|piscina/.test(s)) return 'natacao';
  if (/esteira|passadeira|treadmill/.test(s)) return 'passadeira';
  return 'outro';
}
