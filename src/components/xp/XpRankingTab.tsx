import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { supabase } from '@/integrations/supabase/client';
import { discountEuros, discountFor, formatEuros, levelInfo } from '@/lib/xpLevels';
import LevelBadge from './LevelBadge';

interface Row { student_id: string; nome: string; xp: number; level: string; benefit_level: string; plat_streak: number; level_streak: number; level_streak_level: string | null }

export default function XpRankingTab() {
  const { data, isLoading, isError } = useQuery({
    queryKey: ['admin-xp-ranking'],
    queryFn: async () => {
      const { data, error } = await (supabase.rpc as any)('admin_xp_ranking', {});
      if (error) throw error;
      const rows = ((data ?? []) as Row[]).sort((a, b) => b.xp - a.xp);
      const ids = rows.map((r) => r.student_id);
      const [{ data: plans }, { data: pkgs }] = await Promise.all([
        supabase.from('student_billing_plans').select('student_id, amount').in('student_id', ids).eq('status', 'active'),
        supabase.from('class_packages').select('student_id, total_amount, start_date').in('student_id', ids).eq('status', 'ativo').order('start_date', { ascending: false }),
      ]);
      const fee = new Map<string, number>();
      (pkgs ?? []).forEach((p: any) => { if (!fee.has(p.student_id) && p.total_amount) fee.set(p.student_id, Number(p.total_amount)); });
      (plans ?? []).forEach((p: any) => { if (p.amount) fee.set(p.student_id, Number(p.amount)); });
      return rows.map((r) => ({ ...r, fee: fee.get(r.student_id) ?? null }));
    },
  });

  if (isLoading) return <Skeleton className="h-64 w-full" />;
  if (isError) return <p className="text-sm text-destructive">Não foi possível carregar o ranking.</p>;
  return (
    <Card className="glass-card">
      <CardContent className="divide-y divide-border p-2">
        {(data ?? []).map((r, i) => {
          const b = levelInfo(r.benefit_level);
          const disc = discountFor(b.key, r.plat_streak);
          const d = discountEuros(b.key, r.fee, r.plat_streak);
          return (
            <Link key={r.student_id} to={`/alunos/${r.student_id}`} className="flex items-center gap-3 p-2 hover:bg-secondary/40">
              <span className="w-6 text-right text-xs text-muted-foreground">{i + 1}º</span>
              <LevelBadge level={r.level} size="sm" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{r.nome || 'Aluno'}</p>
                <p className="text-[11px] text-muted-foreground">
                  Mês passado: {b.label}{disc.pct ? ` · ${disc.pct}%${d ? ` = ${formatEuros(d)}` : ''}` : ''}{r.plat_streak ? ` · 🔥 ${r.plat_streak} ${r.plat_streak === 1 ? 'mês' : 'meses'} Platina+` : r.level_streak >= 2 && r.level_streak_level ? ` · ${r.level_streak} meses seguidos ${levelInfo(r.level_streak_level).label}` : ''}
                </p>
              </div>
              <span className="text-sm font-semibold" style={{ color: levelInfo(r.level).color }}>{r.xp} XP</span>
            </Link>
          );
        })}
      </CardContent>
    </Card>
  );
}
