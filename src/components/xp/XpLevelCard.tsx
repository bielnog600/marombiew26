import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';
import { useXpStatus } from '@/hooks/useXpStatus';
import { discountFor, levelInfo, nextLevel } from '@/lib/xpLevels';
import LevelBadge from './LevelBadge';
import LevelUpOverlay from './LevelUpOverlay';
import XpStreakLines from './XpStreakLines';

const LEVEL_ORDER = ['bronze', 'prata', 'ouro', 'platina', 'diamante'];

export default function XpLevelCard({ studentId }: { studentId: string }) {
  const navigate = useNavigate();
  const { data, isLoading, isError } = useXpStatus();
  const [levelUp, setLevelUp] = useState<string | null>(null);

  useEffect(() => {
    if (!data) return;
    const key = `xp-level-seen:${studentId}:${data.month}`;
    const seen = localStorage.getItem(key);
    if (seen && LEVEL_ORDER.indexOf(data.level) > LEVEL_ORDER.indexOf(seen)) setLevelUp(data.level);
    localStorage.setItem(key, data.level);
  }, [data, studentId]);

  if (isLoading) return <Skeleton className="h-28 w-full rounded-2xl" />;
  if (isError || !data) return null;

  const cur = levelInfo(data.level);
  const next = nextLevel(data.xp);
  const benefit = levelInfo(data.benefit_level);

  return (
    <>
      <button
        type="button"
        onClick={() => navigate('/meu-nivel')}
        className="glass-card w-full rounded-2xl p-4 text-left transition active:scale-[0.99]"
      >
        <div className="flex items-center gap-3">
          <LevelBadge level={data.level} />
          <div className="min-w-0 flex-1">
            <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Seu nível do mês</p>
            <p className="text-lg font-bold" style={{ color: cur.color }}>{cur.label} · <span className="text-foreground">{data.xp} XP</span></p>
          </div>
          <ChevronRight className="h-5 w-5 text-muted-foreground" />
        </div>
        <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-secondary">
          <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${next ? next.progress * 100 : 100}%` }} />
        </div>
        <p className="mt-1.5 text-xs text-muted-foreground">
          {next ? `Faltam ${next.missing} XP para ${next.level.label}` : 'Nível máximo do mês!'}
        </p>
        <XpStreakLines className="mt-2" platStreak={data.plat_streak} levelStreak={data.level_streak} levelStreakLevel={data.level_streak_level} benefitLevel={data.benefit_level} />
        {(benefit.freeMeal || benefit.discountPct > 0) && (
          <p className="mt-2 text-xs text-primary">
            Benefícios ativos neste mês ({benefit.label}): {benefit.freeMeal ? 'Refeição livre' : ''}{discountFor(data.benefit_level, data.plat_streak).pct ? ` · ${discountFor(data.benefit_level, data.plat_streak).pct}% de desconto na mensalidade` : ''}
          </p>
        )}
      </button>
      {levelUp && <LevelUpOverlay level={levelUp} onClose={() => setLevelUp(null)} />}
    </>
  );
}
