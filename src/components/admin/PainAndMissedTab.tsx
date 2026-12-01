import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { PAIN_INTENSITY_LABEL, missedReasonInfo, type PainIntensity } from '@/lib/painAndMissed';

type Item =
  | { kind: 'dor'; at: string; exercise: string; region: string; intensity: PainIntensity }
  | { kind: 'falta'; at: string; day: string; reason: string; note: string | null };

const fmtDate = (iso: string) => new Date(iso.length === 10 ? `${iso}T12:00:00` : iso).toLocaleDateString('pt-BR', { timeZone: 'Europe/Lisbon', day: '2-digit', month: '2-digit', year: '2-digit' });

/** Linha do tempo de dores por exercício e faltas justificadas do aluno (somente leitura). */
const PainAndMissedTab = ({ studentId }: { studentId: string }) => {
  const { data, isLoading, error } = useQuery({
    queryKey: ['pain-missed', studentId],
    queryFn: async () => {
      const [pain, missed] = await Promise.all([
        supabase.from('exercise_pain_reports').select('created_at, exercise_name, region, intensity').eq('student_id', studentId).order('created_at', { ascending: false }).limit(100),
        supabase.from('missed_sessions').select('scheduled_date, day_name, reason, note').eq('student_id', studentId).order('scheduled_date', { ascending: false }).limit(100),
      ]);
      if (pain.error) throw pain.error;
      if (missed.error) throw missed.error;
      const items: Item[] = [
        ...(pain.data ?? []).map(p => ({ kind: 'dor' as const, at: p.created_at, exercise: p.exercise_name, region: p.region, intensity: p.intensity as PainIntensity })),
        ...(missed.data ?? []).map(m => ({ kind: 'falta' as const, at: m.scheduled_date, day: m.day_name, reason: m.reason, note: m.note })),
      ];
      return items.sort((a, b) => b.at.localeCompare(a.at));
    },
  });

  if (isLoading) return <div className="space-y-2">{[0, 1, 2].map(i => <Skeleton key={i} className="h-14 w-full rounded-xl" />)}</div>;
  if (error) return <p className="text-sm text-destructive">Não foi possível carregar dores e faltas.</p>;
  if (!data?.length) return <Card className="glass-card"><CardContent className="p-6 text-sm text-muted-foreground">Nenhuma dor ou falta registrada por este aluno.</CardContent></Card>;

  return (
    <div className="space-y-2">
      {data.map((it, i) => (
        <Card key={i} className="glass-card">
          <CardContent className="flex items-start gap-3 p-3">
            <span className="text-xs text-muted-foreground w-16 shrink-0 pt-0.5">{fmtDate(it.at)}</span>
            {it.kind === 'dor' ? (
              <div className="min-w-0">
                <p className="text-sm font-medium"><span className="text-[#ff4d4d]">⚠ Dor</span> · {it.exercise}</p>
                <p className="text-xs text-muted-foreground">{it.region} · <span className={it.intensity === 'forte' ? 'text-[#ff4d4d] font-semibold' : ''}>{PAIN_INTENSITY_LABEL[it.intensity]}</span></p>
              </div>
            ) : (
              <div className="min-w-0">
                <p className="text-sm font-medium"><span className="text-primary">Falta justificada</span> · {it.day}</p>
                <p className="text-xs text-muted-foreground">{(() => { const r = missedReasonInfo(it.reason); return `${r.emoji ? r.emoji + ' ' : ''}${r.label}`; })()}{it.note ? ` — ${it.note}` : ''}</p>
              </div>
            )}
          </CardContent>
        </Card>
      ))}
    </div>
  );
};

export default PainAndMissedTab;
