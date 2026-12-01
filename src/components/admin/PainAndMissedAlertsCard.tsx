import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { localDateKey } from '@/lib/localTrackingWeek';
import { healthMissesThisWeek, missedReasonInfo, mondayOf, painAlerts } from '@/lib/painAndMissed';

/** Avisos do dashboard: faltas por doença/dor da semana e dores fortes ou repetidas (14 dias). */
const PainAndMissedAlertsCard = () => {
  const { data, isLoading } = useQuery({
    queryKey: ['dashboard-pain-missed'],
    staleTime: 60_000,
    queryFn: async () => {
      const since = new Date(Date.now() - 14 * 86400000).toISOString();
      const [pain, missed] = await Promise.all([
        supabase.from('exercise_pain_reports').select('student_id, exercise_name, region, intensity, created_at').gte('created_at', since).limit(1000),
        supabase.from('missed_sessions').select('student_id, reason, scheduled_date, day_name').gte('scheduled_date', localDateKey(mondayOf())).limit(500),
      ]);
      const alerts = painAlerts(pain.data ?? []);
      const misses = healthMissesThisWeek(missed.data ?? []) as { student_id: string; reason: string; scheduled_date: string; day_name: string }[];
      const ids = [...new Set([...alerts.map(a => a.studentId), ...misses.map(m => m.student_id)])];
      const names: Record<string, string> = {};
      if (ids.length) {
        const { data: profs } = await supabase.from('profiles').select('user_id, nome').in('user_id', ids);
        for (const p of profs ?? []) names[p.user_id] = p.nome;
      }
      return { alerts, misses, names };
    },
  });

  if (isLoading) return <Skeleton className="h-28 w-full rounded-xl" />;
  if (!data || (!data.alerts.length && !data.misses.length)) return null;
  const name = (id: string) => data.names[id] ?? 'Aluno';

  return (
    <Card className="glass-card border-[#ff4d4d]/40">
      <CardHeader className="pb-2">
        <CardTitle className="text-base flex items-center gap-2"><span className="text-[#ff4d4d]">⚠</span> Dor e faltas</CardTitle>
      </CardHeader>
      <CardContent className="space-y-1.5 text-sm">
        {data.alerts.map((a, i) => (
          <Link key={`a${i}`} to={`/alunos/${a.studentId}?tab=dor`} className="block rounded-lg px-2 py-1.5 hover:bg-secondary/50">
            <span className="font-medium">{name(a.studentId)}</span>
            <span className="text-muted-foreground"> · {a.exerciseName} · {a.region} · </span>
            <span className="text-[#ff4d4d] font-semibold">{a.kind === 'repetida' ? `${a.count}× em 14 dias` : 'Forte'}</span>
          </Link>
        ))}
        {data.misses.map((m, i) => {
          const r = missedReasonInfo(m.reason);
          return (
            <Link key={`m${i}`} to={`/alunos/${m.student_id}?tab=dor`} className="block rounded-lg px-2 py-1.5 hover:bg-secondary/50">
              <span className="font-medium">{name(m.student_id)}</span>
              <span className="text-muted-foreground"> · faltou {m.day_name} · </span>
              <span className="text-primary">{r.emoji} {r.label}</span>
            </Link>
          );
        })}
      </CardContent>
    </Card>
  );
};

export default PainAndMissedAlertsCard;
