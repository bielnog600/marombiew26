// Pure rules for the monthly XP levels. The XP itself is computed in the
// database (compute_student_month_xp); this file only maps XP to levels/benefits.
export type XpLevelKey = 'bronze' | 'prata' | 'ouro' | 'platina' | 'diamante';

export interface XpLevel {
  key: XpLevelKey;
  label: string;
  minXp: number;
  emoji: string;
  color: string;
  freeMeal: boolean;
  discountPct: number;
  discountCap: number;
  perks: string[];
}

export const XP_LEVELS: XpLevel[] = [
  { key: 'bronze', label: 'Bronze', minXp: 0, emoji: '🥉', color: '#CD7F32', freeMeal: false, discountPct: 0, discountCap: 0, perks: ['Nível inicial do mês'] },
  { key: 'prata', label: 'Prata', minXp: 200, emoji: '🥈', color: '#C0C7D1', freeMeal: false, discountPct: 0, discountCap: 0, perks: ['Selo Prata'] },
  { key: 'ouro', label: 'Ouro', minXp: 350, emoji: '🥇', color: '#FFC400', freeMeal: true, discountPct: 0, discountCap: 0, perks: ['1 refeição livre por semana (sábado ou domingo)'] },
  { key: 'platina', label: 'Platina', minXp: 450, emoji: '💠', color: '#9FE3E0', freeMeal: true, discountPct: 3, discountCap: 20, perks: ['Refeição livre', '3% de desconto na mensalidade'] },
  { key: 'diamante', label: 'Diamante', minXp: 520, emoji: '💎', color: '#7DD3FC', freeMeal: true, discountPct: 5, discountCap: 25, perks: ['Refeição livre', '5% de desconto na mensalidade'] },
];

export const XP_RULES = [
  { key: 'treinos', label: 'Treinos válidos', rule: '+10 por treino (1 por dia)' },
  { key: 'cargas', label: 'Treinos com cargas completas', rule: '+5 quando todas as séries com carga têm carga e repetições' },
  { key: 'semanas', label: 'Semanas com a frequência do plano', rule: '+30 por semana batida' },
  { key: 'dieta', label: 'Dias com a dieta completa', rule: '+10 por dia com todas as refeições registradas (refeição livre e "não comi" contam)' },
  { key: 'dieta_parcial', label: 'Dias com a dieta parcial', rule: '+3 por dia com só parte das refeições' },
  { key: 'cardio', label: 'Cardio concluído', rule: '+5 por dia' },
  { key: 'pesagens', label: 'Semanas com pesagem', rule: '+5 por semana' },
  { key: 'sequencias', label: 'Sequências de 7 dias ativos', rule: '+20 a cada 7 dias seguidos' },
] as const;

export function levelInfo(key: string | null | undefined): XpLevel {
  return XP_LEVELS.find((l) => l.key === key) ?? XP_LEVELS[0];
}

export function levelForXp(xp: number): XpLevel {
  let cur = XP_LEVELS[0];
  for (const l of XP_LEVELS) if (xp >= l.minXp) cur = l;
  return cur;
}

export function nextLevel(xp: number): { level: XpLevel; missing: number; progress: number } | null {
  const cur = levelForXp(xp);
  const idx = XP_LEVELS.indexOf(cur);
  const next = XP_LEVELS[idx + 1];
  if (!next) return null;
  const span = next.minXp - cur.minXp;
  return { level: next, missing: next.minXp - xp, progress: Math.max(0, Math.min(1, (xp - cur.minXp) / span)) };
}

/** Months in a row at Platina+ needed for the constancy bonus. */
export const CONSTANCY_MONTHS = 3;
export const MAX_DISCOUNT_PCT = 5;
const CONSTANCY_DISCOUNT: Partial<Record<XpLevelKey, { pct: number; cap: number }>> = {
  platina: { pct: 4, cap: 25 },
  diamante: { pct: 5, cap: 30 },
};

/** Discount % and cap for the benefit level; boosted after 3+ consecutive Platina/Diamante months. */
export function discountFor(levelKey: string | null | undefined, platStreak = 0): { pct: number; cap: number; boosted: boolean } {
  const l = levelInfo(levelKey);
  const boost = platStreak >= CONSTANCY_MONTHS ? CONSTANCY_DISCOUNT[l.key] : undefined;
  if (boost) return { ...boost, pct: Math.min(boost.pct, MAX_DISCOUNT_PCT), boosted: true };
  return { pct: Math.min(l.discountPct, MAX_DISCOUNT_PCT), cap: l.discountCap, boosted: false };
}

/** Discount in euros (2 decimals) for a monthly fee, respecting the cap. */
export function discountEuros(levelKey: string | null | undefined, fee: number | null | undefined, platStreak = 0): number {
  const { pct, cap } = discountFor(levelKey, platStreak);
  if (!pct || !fee || fee <= 0) return 0;
  return Math.round(Math.min((fee * pct) / 100, cap) * 100) / 100;
}

/** Free meal shows only on Saturday/Sunday when the benefit is active and not blocked. */
export function canShowFreeMeal(opts: { benefitLevel?: string | null; blocked?: boolean; usedThisWeek?: boolean; date: Date }): boolean {
  const dow = opts.date.getDay();
  if (dow !== 0 && dow !== 6) return false;
  if (opts.blocked || opts.usedThisWeek) return false;
  return levelInfo(opts.benefitLevel).freeMeal;
}

export function formatEuros(v: number): string {
  return v.toLocaleString('pt-PT', { style: 'currency', currency: 'EUR' });
}

export function monthLabel(iso: string): string {
  const [y, m] = iso.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
}
