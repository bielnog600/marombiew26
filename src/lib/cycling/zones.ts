/**
 * Zonas e testes de ciclismo (lógica pura).
 * Potência: zonas de Coggan em % do FTP. FC: zonas pela FC de limiar (LTHR).
 */

export interface PowerZone {
  id: number; // 1..7
  name: string;
  short: string; // "Z2"
  lo: number; // fração do FTP
  hi: number | null; // null = sem teto
  hrLo: number | null; // fração da LTHR
  hrHi: number | null;
  color: string;
}

export const POWER_ZONES: PowerZone[] = [
  { id: 1, name: 'Recuperação', short: 'Z1', lo: 0, hi: 0.55, hrLo: null, hrHi: 0.81, color: '#6b7280' },
  { id: 2, name: 'Endurance', short: 'Z2', lo: 0.56, hi: 0.75, hrLo: 0.81, hrHi: 0.89, color: '#3b82f6' },
  { id: 3, name: 'Tempo', short: 'Z3', lo: 0.76, hi: 0.9, hrLo: 0.9, hrHi: 0.93, color: '#22c55e' },
  { id: 4, name: 'Limiar', short: 'Z4', lo: 0.91, hi: 1.05, hrLo: 0.94, hrHi: 0.99, color: '#facc15' },
  { id: 5, name: 'VO₂máx', short: 'Z5', lo: 1.06, hi: 1.2, hrLo: 1.0, hrHi: 1.02, color: '#f97316' },
  { id: 6, name: 'Anaeróbio', short: 'Z6', lo: 1.21, hi: 1.5, hrLo: 1.03, hrHi: 1.06, color: '#ef4444' },
  { id: 7, name: 'Neuromuscular', short: 'Z7', lo: 1.51, hi: null, hrLo: null, hrHi: null, color: '#a855f7' },
];

/** Zona de uma intensidade (fração do FTP). */
export function zoneOf(pct: number): PowerZone {
  for (const z of POWER_ZONES) if (z.hi == null || pct <= z.hi) return z;
  return POWER_ZONES[POWER_ZONES.length - 1];
}

export const watts = (ftp: number, pct: number) => Math.round(ftp * pct);

/** "190–215 W" para uma faixa de % do FTP. */
export function wattsRange(ftp: number | null | undefined, lo: number, hi: number): string | null {
  if (!ftp || ftp <= 0) return null;
  const a = watts(ftp, lo), b = watts(ftp, hi);
  return a === b ? `${a} W` : `${a}–${b} W`;
}

/** Faixa de FC (bpm) equivalente à faixa de potência, pela LTHR. */
export function hrRange(lthr: number | null | undefined, lo: number, hi: number): string | null {
  if (!lthr || lthr <= 0) return null;
  const zl = zoneOf(lo), zh = zoneOf(hi);
  const a = zl.hrLo != null ? Math.round(lthr * zl.hrLo) : null;
  const b = zh.hrHi != null ? Math.round(lthr * zh.hrHi) : null;
  if (a == null && b == null) return null;
  if (a == null) return `< ${b} bpm`;
  if (b == null) return `> ${a} bpm`;
  return `${a}–${b} bpm`;
}

/** Faixa de RPE (1–10) por zona, para quem não tem potenciômetro nem cinta. */
export const RPE_BY_ZONE: Record<number, string> = { 1: '1–2', 2: '3–4', 3: '5–6', 4: '7', 5: '8–9', 6: '9', 7: '10' };

export interface ZoneRow { zone: PowerZone; watts: string | null; hr: string | null; rpe: string }

export function zoneTable(ftp?: number | null, lthr?: number | null): ZoneRow[] {
  return POWER_ZONES.map((z) => ({
    zone: z,
    watts: ftp ? (z.hi == null ? `> ${watts(ftp, z.lo)} W` : `${watts(ftp, z.lo)}–${watts(ftp, z.hi)} W`) : null,
    hr: lthr
      ? z.hrLo == null && z.hrHi == null ? null
        : z.hrLo == null ? `< ${Math.round(lthr * z.hrHi!)} bpm`
          : z.hrHi == null ? `> ${Math.round(lthr * z.hrLo)} bpm`
            : `${Math.round(lthr * z.hrLo)}–${Math.round(lthr * z.hrHi)} bpm`
      : null,
    rpe: RPE_BY_ZONE[z.id],
  }));
}

/* ---------- Testes ---------- */

/** FTP pelo teste de 20 min: 95% da média. */
export const ftpFrom20 = (avg20: number) => Math.round(avg20 * 0.95);
/** FTP pelo teste de rampa: 75% do MAP (último minuto completo). */
export const ftpFromRamp = (map: number) => Math.round(map * 0.75);
/** VO₂máx estimado pela rampa (ml/kg/min). */
export const vo2FromRamp = (map: number, kg: number) => (kg > 0 ? Math.round((10.8 * map) / kg + 7) : null);
/** W/kg com 2 casas. */
export const wPerKg = (ftp: number, kg: number) => (kg > 0 ? Math.round((ftp / kg) * 100) / 100 : null);
