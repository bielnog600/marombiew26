import type { CyclingBlock } from './types';

/** Intensidade média de um bloco (fração do FTP). */
export const blockIF = (b: { lo: number; hi: number }) => (b.lo + b.hi) / 2;

/** TSS de uma lista de blocos: Σ horas × IF² × 100 (repetições e recuperações incluídas). */
export function tssOf(blocks: CyclingBlock[]): number {
  let tss = 0;
  for (const b of blocks) {
    const reps = b.reps ?? 1;
    const f = blockIF(b);
    tss += ((reps * b.min) / 60) * f * f * 100;
    if (reps > 1 && b.restMin) {
      const r = b.restPct ?? 0.5;
      tss += (((reps - 1) * b.restMin) / 60) * r * r * 100;
    }
  }
  return Math.round(tss);
}

/** TSS de um pedal registrado: duração (s), potência normalizada (ou média) e FTP. */
export function tssFromRide(seconds: number, np: number, ftp: number): number | null {
  if (!(seconds > 0) || !(np > 0) || !(ftp > 0)) return null;
  const IF = np / ftp;
  return Math.round(((seconds * np * IF) / (ftp * 3600)) * 100);
}

export interface LoadPoint { ctl: number; atl: number; tsb: number }

/** Forma (CTL, 42 dias), fadiga (ATL, 7 dias) e frescor (TSB = CTL − ATL de ontem) dia a dia. */
export function loadSeries(dailyTss: number[], ctl0 = 0, atl0 = 0): LoadPoint[] {
  const out: LoadPoint[] = [];
  let ctl = ctl0, atl = atl0;
  for (const t of dailyTss) {
    const tsb = ctl - atl;
    ctl += (t - ctl) / 42;
    atl += (t - atl) / 7;
    out.push({ ctl: Math.round(ctl * 10) / 10, atl: Math.round(atl * 10) / 10, tsb: Math.round(tsb * 10) / 10 });
  }
  return out;
}
