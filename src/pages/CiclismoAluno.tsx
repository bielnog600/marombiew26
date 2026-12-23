import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import AppLayout from '@/components/AppLayout';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { Bike, Loader2, Play, Trophy } from 'lucide-react';
import { cn } from '@/lib/utils';
import { CYCLING_TIPO, isCyclingPlan } from '@/lib/cycling/storage';
import { PHASE_COLOR, WEEKDAY_SHORT, currentWeek, nextEvent, dateKey, mondayOf } from '@/lib/cycling/periodize';
import { blockTargetText, cyclingSessionToProtocol } from '@/lib/cycling/protocol';
import { blockMinutes } from '@/lib/cycling/bank';
import { blockIF } from '@/lib/cycling/load';
import { wPerKg, zoneOf, zoneTable } from '@/lib/cycling/zones';
import type { CyclingPlan, CyclingSession } from '@/lib/cycling/types';

const weekdayIdx = (d: Date) => (d.getDay() + 6) % 7;

/** Perfil do treino: uma barra por bloco/repetição, altura = intensidade, cor = zona. */
const SessionProfile: React.FC<{ session: CyclingSession }> = ({ session }) => {
  const segs: { min: number; f: number }[] = [];
  for (const b of session.blocks) {
    const reps = b.reps ?? 1;
    for (let r = 0; r < reps; r++) {
      segs.push({ min: b.min, f: blockIF(b) });
      if (r < reps - 1 && b.restMin) segs.push({ min: b.restMin, f: b.restPct ?? 0.5 });
    }
  }
  const total = segs.reduce((s, x) => s + x.min, 0) || 1;
  const top = 1.4;
  return (
    <div className="relative h-24 flex items-end gap-px" role="img" aria-label="Perfil de intensidade do treino">
      {segs.map((s, i) => (
        <span key={i} className="rounded-t-sm" style={{ flex: `${s.min / total} 0 0`, height: `${Math.min(100, (s.f / top) * 100)}%`, background: zoneOf(s.f).color }} />
      ))}
      <span className="absolute left-0 right-0 border-t border-dashed border-white/40" style={{ bottom: `${(1 / top) * 100}%` }} />
      <span className="absolute right-0 text-[10px] text-muted-foreground" style={{ bottom: `calc(${(1 / top) * 100}% + 2px)` }}>FTP</span>
    </div>
  );
};

const CiclismoAluno: React.FC = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [planId, setPlanId] = useState<string | null>(null);
  const [plan, setPlan] = useState<CyclingPlan | null>(null);
  const [day, setDay] = useState(weekdayIdx(new Date()));

  useEffect(() => {
    if (!user) return;
    (async () => {
      const { data } = await supabase.from('ai_plans').select('id, conteudo_json').eq('student_id', user.id).eq('tipo', CYCLING_TIPO).order('created_at', { ascending: false }).limit(1).maybeSingle();
      const p = (data as any)?.conteudo_json;
      if (isCyclingPlan(p)) { setPlan(p); setPlanId((data as any).id); }
      setLoading(false);
    })();
  }, [user]);

  const now = new Date();
  const week = useMemo(() => (plan ? currentWeek(plan, now) : null), [plan]); // eslint-disable-line react-hooks/exhaustive-deps
  const race = plan ? nextEvent(plan, now) : null;
  const session = week?.sessions.find((s) => s.day === day) ?? null;
  const thisMonday = dateKey(mondayOf(now));

  if (loading) return <AppLayout title="Ciclismo"><div className="flex justify-center py-20"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div></AppLayout>;
  if (!plan) {
    return (
      <AppLayout title="Ciclismo">
        <Card className="glass-card"><CardContent className="p-6 text-center space-y-2">
          <Bike className="h-10 w-10 mx-auto text-primary" />
          <p className="font-semibold">Sem periodização de ciclismo ainda</p>
          <p className="text-sm text-muted-foreground">Quando o Fabiew montar o teu plano, ele aparece aqui.</p>
        </CardContent></Card>
      </AppLayout>
    );
  }
  const a = plan.athlete;

  return (
    <AppLayout title="Ciclismo">
      <div className="max-w-lg mx-auto space-y-4 pb-8">
        <div className="flex items-center justify-between">
          <h1 className="text-lg font-bold flex items-center gap-2"><Bike className="h-5 w-5 text-primary" /> Ciclismo</h1>
          {a.ftp && <span className="text-xs text-muted-foreground">FTP {a.ftp} W{a.weightKg ? ` · ${String(wPerKg(a.ftp, a.weightKg)).replace('.', ',')} W/kg` : ''}</span>}
        </div>

        {race && (
          <div className="rounded-2xl bg-primary text-primary-foreground p-4 flex items-center justify-between gap-3" data-testid="cycling-race">
            <div className="min-w-0">
              <p className="text-xs font-semibold opacity-75 flex items-center gap-1"><Trophy className="h-3.5 w-3.5" /> Prova {race.event.priority} · {race.event.name}</p>
              <p className="text-sm font-semibold">{race.event.date.split('-').reverse().join('/')}</p>
            </div>
            <p className="text-3xl font-black whitespace-nowrap">{race.days === 0 ? 'HOJE' : `${race.days} dias`}</p>
          </div>
        )}

        <div className="space-y-1">
          <div className="flex gap-0.5">
            {plan.weeks.map((w) => (
              <span key={w.index} className={cn('h-2 flex-1 rounded-sm', w.start === thisMonday && 'ring-2 ring-foreground')} style={{ background: PHASE_COLOR[w.phase], opacity: w.start < thisMonday ? 0.45 : 1 }} />
            ))}
          </div>
          <p className="text-xs text-muted-foreground">
            {week ? `Semana ${week.index} de ${plan.weeks.length} · ${week.phaseLabel}` : 'Plano encerrado'}
            {week?.strength ? ` · musculação ${week.strength}×` : ''}
          </p>
        </div>

        {week && (
          <div className="grid grid-cols-7 gap-1">
            {WEEKDAY_SHORT.map((d, i) => {
              const s = week.sessions.find((x) => x.day === i);
              const peak = s ? Math.max(...s.blocks.map(blockIF)) : 0;
              return (
                <button key={d} type="button" onClick={() => setDay(i)}
                  className={cn('rounded-xl border bg-card py-1.5 text-center text-[11px] text-muted-foreground', day === i ? 'border-primary' : 'border-transparent', i === weekdayIdx(now) && 'font-bold')}>
                  {d}
                  <b className="block text-sm text-foreground">{s ? s.tss : '—'}</b>
                  <span className="block mx-1.5 mt-1 h-1 rounded" style={{ background: s ? zoneOf(peak).color : 'transparent' }} />
                </button>
              );
            })}
          </div>
        )}

        {week && (session ? (
          <Card className="glass-card"><CardContent className="p-4 space-y-3">
            <div>
              <p className="text-xs text-muted-foreground">{day === weekdayIdx(now) ? 'Treino de hoje' : `Treino de ${WEEKDAY_SHORT[day].toLowerCase()}`} · {week.phaseLabel} · semana {week.index}</p>
              <h2 className="text-lg font-bold">{session.title}</h2>
              <div className="flex flex-wrap gap-1.5 mt-1">
                <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-semibold">{session.durationMin >= 60 ? `${Math.floor(session.durationMin / 60)}h${String(session.durationMin % 60).padStart(2, '0')}` : `${session.durationMin} min`}</span>
                <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs">TSS <b>{session.tss}</b></span>
              </div>
              {session.description && <p className="text-sm text-muted-foreground mt-2">{session.description}</p>}
            </div>
            {session.kind !== 'prova' && <SessionProfile session={session} />}
            <div className="space-y-1.5">
              {session.blocks.map((b, i) => (
                <div key={i} className="grid grid-cols-[6px_minmax(0,1fr)_auto] gap-2.5 items-center rounded-xl bg-muted/40 p-2.5">
                  <span className="self-stretch rounded" style={{ background: zoneOf(blockIF(b)).color }} />
                  <div className="min-w-0">
                    <p className="text-sm font-medium">{b.reps && b.reps > 1 ? `${b.reps} × ${b.min < 1 ? `${Math.round(b.min * 60)} s` : `${b.min} min`} · ` : ''}{b.name}</p>
                    <p className="text-xs text-muted-foreground">{blockTargetText(b, a)}{b.cadence ? ` · ${b.cadence} rpm` : ''}{b.reps && b.reps > 1 && b.restMin ? ` · rec. ${b.restMin} min leve` : ''}</p>
                    {b.notes && <p className="text-[11px] text-muted-foreground">{b.notes}</p>}
                  </div>
                  <span className="text-xs font-bold whitespace-nowrap">{Math.round(blockMinutes(b))} min</span>
                </div>
              ))}
            </div>
            {session.kind !== 'prova' && (
              <Button className="w-full h-12 font-bold" data-testid="cycling-start"
                onClick={() => navigate('/cardio-execucao', { state: { protocol: cyclingSessionToProtocol(session, a, week.sessions.length), planId, protocolIndex: session.day, autoStart: true } })}>
                <Play className="h-4 w-4 mr-2" /> Iniciar treino
              </Button>
            )}
          </CardContent></Card>
        ) : (
          <Card className="glass-card"><CardContent className="p-4 text-center text-sm text-muted-foreground">Dia de descanso do pedal.</CardContent></Card>
        ))}

        <Card className="glass-card"><CardContent className="p-4">
          <h3 className="font-semibold mb-2 text-sm">Tuas zonas{a.ftp ? ` (FTP ${a.ftp} W)` : ''}{a.lthr ? ` · FC limiar ${a.lthr}` : ''}</h3>
          <table className="w-full text-xs">
            <tbody>
              {zoneTable(a.metric === 'potencia' ? a.ftp : null, a.metric !== 'rpe' ? a.lthr : null).map((r) => (
                <tr key={r.zone.id} className="border-b border-border/40">
                  <td className="py-1.5"><span className="inline-block h-2.5 w-2.5 rounded-sm mr-2" style={{ background: r.zone.color }} />{r.zone.short} {r.zone.name}</td>
                  <td className="py-1.5 text-right">{r.watts ?? r.hr ?? `RPE ${r.rpe}`}</td>
                  {r.watts && r.hr && <td className="py-1.5 text-right text-muted-foreground">{r.hr}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent></Card>
      </div>
    </AppLayout>
  );
};

export default CiclismoAluno;
