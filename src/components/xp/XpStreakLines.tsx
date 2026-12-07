import { discountFor, levelInfo } from '@/lib/xpLevels';

/** Month streak lines: Platina+ streak, constancy bonus and same-level recognition. */
export default function XpStreakLines({ platStreak, levelStreak, levelStreakLevel, benefitLevel, className = '' }: {
  platStreak?: number; levelStreak?: number; levelStreakLevel?: string | null; benefitLevel?: string | null; className?: string;
}) {
  const d = discountFor(benefitLevel, platStreak ?? 0);
  const same = levelStreakLevel && (levelStreak ?? 0) >= 2 && !['platina', 'diamante'].includes(levelStreakLevel);
  if (!platStreak && !same) return null;
  return (
    <div className={`space-y-0.5 text-xs ${className}`}>
      {!!platStreak && <p>🔥 {platStreak} {platStreak === 1 ? 'mês seguido' : 'meses seguidos'} em Platina+</p>}
      {d.boosted && <p className="font-semibold text-primary">Bônus de constância: desconto de {d.pct}%</p>}
      {same && <p className="text-muted-foreground">{levelStreak} meses seguidos {levelInfo(levelStreakLevel).label}</p>}
    </div>
  );
}
