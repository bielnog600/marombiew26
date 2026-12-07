import { useNavigate } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import AppLayout from '@/components/AppLayout';
import { Skeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';
import { useXpStatus } from '@/hooks/useXpStatus';
import { XP_LEVELS, XP_RULES, discountFor, levelInfo, monthLabel, nextLevel } from '@/lib/xpLevels';
import LevelBadge from '@/components/xp/LevelBadge';
import XpStreakLines from '@/components/xp/XpStreakLines';
import logo from '@/assets/logo_marombiew.png';

const MeuNivel = () => {
  const navigate = useNavigate();
  const { data, isLoading, isError, refetch } = useXpStatus();

  return (
    <AppLayout title="Meu nível">
      <div className="mx-auto max-w-lg space-y-4 pb-8">
        <Button variant="ghost" size="sm" onClick={() => navigate('/minha-area')}><ArrowLeft className="mr-1 h-4 w-4" /> Voltar</Button>
        {isLoading && <Skeleton className="h-64 w-full rounded-2xl" />}
        {isError && (
          <div className="glass-card rounded-2xl p-4 text-sm">Não foi possível carregar seu nível. <Button size="sm" variant="link" onClick={() => refetch()}>Tentar de novo</Button></div>
        )}
        {data && (() => {
          const cur = levelInfo(data.level);
          const next = nextLevel(data.xp);
          const benefit = levelInfo(data.benefit_level);
          const disc = discountFor(data.benefit_level, data.plat_streak);
          return (
            <>
              <div className="glass-card flex flex-col items-center gap-2 rounded-2xl p-6 text-center">
                <img src={logo} alt="Marombiew" className="h-8 object-contain opacity-90" />
                <LevelBadge level={data.level} size="lg" />
                <p className="text-2xl font-extrabold" style={{ color: cur.color }}>{cur.label}</p>
                <p className="text-sm text-muted-foreground">{data.xp} XP em {monthLabel(data.month)}</p>
                <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-secondary">
                  <div className="h-full rounded-full bg-primary" style={{ width: `${next ? next.progress * 100 : 100}%` }} />
                </div>
                <p className="text-xs text-muted-foreground">{next ? `Faltam ${next.missing} XP para ${next.level.label}` : 'Você chegou ao nível máximo!'}</p>
                <p className="text-[11px] text-muted-foreground">Fechando 3 meses seguidos em Platina ou Diamante, o desconto sobe: Platina 8% (até 25 €) e Diamante 12% (até 30 €).</p>
                <p className="text-[11px] text-muted-foreground">O XP zera todo dia 1. O nível com que você fecha o mês libera os benefícios do mês seguinte.</p>
              </div>

              <div className="glass-card rounded-2xl p-4">
                <p className="mb-2 text-sm font-semibold">Benefícios ativos neste mês</p>
                <XpStreakLines className="mb-2" platStreak={data.plat_streak} levelStreak={data.level_streak} levelStreakLevel={data.level_streak_level} benefitLevel={data.benefit_level} />
                {benefit.freeMeal || disc.pct > 0 ? (
                  <ul className="space-y-1 text-sm">
                    {benefit.freeMeal && <li>🍔 1 refeição livre por semana (sábado ou domingo){data.free_meal_blocked ? ' — bloqueada pelo personal' : ''}</li>}
                    {disc.pct > 0 && <li className="text-primary">Você ganhou {disc.pct}% de desconto na mensalidade deste mês{disc.boosted ? ' (bônus de constância)' : ''}</li>}
                  </ul>
                ) : (
                  <p className="text-sm text-muted-foreground">Feche este mês em Ouro ou mais para liberar benefícios no próximo.</p>
                )}
                <p className="mt-2 text-[11px] text-muted-foreground">Nível do mês passado: {benefit.label}</p>
              </div>

              <div className="glass-card rounded-2xl p-4">
                <p className="mb-2 text-sm font-semibold">De onde veio seu XP</p>
                <div className="divide-y divide-border text-sm">
                  {XP_RULES.map((r) => {
                    const b = data.breakdown?.[r.key] ?? { count: 0, xp: 0 };
                    return (
                      <div key={r.key} className="flex items-center justify-between py-2">
                        <div>
                          <p>{r.label} <span className="text-muted-foreground">× {b.count}</span></p>
                          <p className="text-[11px] text-muted-foreground">{r.rule}</p>
                        </div>
                        <span className="font-semibold text-primary">+{b.xp}</span>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="glass-card rounded-2xl p-4">
                <p className="mb-2 text-sm font-semibold">Níveis</p>
                <div className="space-y-2">
                  {XP_LEVELS.map((l) => (
                    <div key={l.key} className={`flex items-start gap-3 rounded-xl p-2 ${l.key === cur.key ? 'bg-secondary' : ''}`}>
                      <LevelBadge level={l.key} size="sm" />
                      <div className="flex-1 text-sm">
                        <p className="font-semibold" style={{ color: l.color }}>{l.label} <span className="text-xs text-muted-foreground">· {l.minXp} XP</span></p>
                        <p className="text-xs text-muted-foreground">{l.perks.join(' · ')}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {data.history?.length > 0 && (
                <div className="glass-card rounded-2xl p-4">
                  <p className="mb-2 text-sm font-semibold">Meses anteriores</p>
                  {data.history.map((h) => (
                    <div key={h.month} className="flex justify-between py-1 text-sm">
                      <span className="capitalize">{monthLabel(h.month)}</span>
                      <span style={{ color: levelInfo(h.level).color }}>{levelInfo(h.level).label} · {h.xp} XP</span>
                    </div>
                  ))}
                </div>
              )}
            </>
          );
        })()}
      </div>
    </AppLayout>
  );
};

export default MeuNivel;
