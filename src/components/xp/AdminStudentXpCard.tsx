import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Card, CardContent } from '@/components/ui/card';
import { Switch } from '@/components/ui/switch';
import { Skeleton } from '@/components/ui/skeleton';
import { supabase } from '@/integrations/supabase/client';
import { useStudentMonthlyFee, useXpStatus, xpStatusKey } from '@/hooks/useXpStatus';
import { discountEuros, discountFor, formatEuros, levelInfo, monthLabel, nextLevel } from '@/lib/xpLevels';
import LevelBadge from './LevelBadge';
import XpStreakLines from './XpStreakLines';

export function DiscountLine({ benefitLevel, fee, platStreak = 0 }: { benefitLevel: string; fee: number | null | undefined; platStreak?: number }) {
  const l = levelInfo(benefitLevel);
  const d = discountFor(benefitLevel, platStreak);
  if (!d.pct) return <p className="text-xs text-muted-foreground">Sem desconto neste mês (mês passado: {l.label}).</p>;
  return (
    <p className="text-sm">
      Mês passado <b style={{ color: l.color }}>{l.label}</b>: {d.pct}% de desconto{d.boosted ? ' (bônus de constância)' : ''}
      {fee ? <> = <b className="text-primary">{formatEuros(discountEuros(l.key, fee, platStreak))}</b> sobre {formatEuros(fee)} (teto {d.cap} €)</> : ' (sem mensalidade cadastrada)'}
      <span className="block text-[11px] text-muted-foreground">Não é aplicado automaticamente na cobrança.</span>
    </p>
  );
}

export default function AdminStudentXpCard({ studentId, compact = false }: { studentId: string; compact?: boolean }) {
  const qc = useQueryClient();
  const { data, isLoading } = useXpStatus(studentId);
  const { data: fee } = useStudentMonthlyFee(studentId);
  if (isLoading) return <Skeleton className="h-32 w-full" />;
  if (!data) return null;
  const cur = levelInfo(data.level);
  const next = nextLevel(data.xp);

  const toggle = async (v: boolean) => {
    const { error } = await supabase.from('students_profile').update({ free_meal_blocked: v } as any).eq('user_id', studentId);
    if (error) { toast.error('Não foi possível salvar.'); return; }
    toast.success(v ? 'Refeição livre bloqueada' : 'Refeição livre liberada');
    qc.invalidateQueries({ queryKey: xpStatusKey(studentId) });
  };

  return (
    <Card className="glass-card">
      <CardContent className="space-y-3 p-4">
        <div className="flex items-center gap-3">
          <LevelBadge level={data.level} />
          <div className="flex-1">
            <p className="text-xs text-muted-foreground">Nível de {monthLabel(data.month)}</p>
            <p className="font-bold" style={{ color: cur.color }}>{cur.label} · <span className="text-foreground">{data.xp} XP</span></p>
            <p className="text-[11px] text-muted-foreground">{next ? `Faltam ${next.missing} XP para ${next.level.label}` : 'Nível máximo'}</p>
          </div>
        </div>
        <XpStreakLines platStreak={data.plat_streak} levelStreak={data.level_streak} levelStreakLevel={data.level_streak_level} benefitLevel={data.benefit_level} />
        <DiscountLine benefitLevel={data.benefit_level} fee={fee} platStreak={data.plat_streak} />
        {!compact && (
          <>
            <div className="flex items-center justify-between rounded-lg bg-secondary/50 p-2">
              <div>
                <p className="text-sm">Bloquear refeição livre</p>
                <p className="text-[11px] text-muted-foreground">{levelInfo(data.benefit_level).freeMeal ? 'O aluno tem o benefício neste mês.' : 'Sem benefício neste mês.'}</p>
              </div>
              <Switch checked={data.free_meal_blocked} onCheckedChange={toggle} aria-label="Bloquear refeição livre" />
            </div>
            {data.history?.length > 0 && (
              <div className="text-sm">
                <p className="mb-1 text-xs text-muted-foreground">Últimos meses</p>
                {data.history.map((h) => (
                  <div key={h.month} className="flex justify-between">
                    <span className="capitalize">{monthLabel(h.month)}</span>
                    <span style={{ color: levelInfo(h.level).color }}>{levelInfo(h.level).label} · {h.xp} XP</span>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
