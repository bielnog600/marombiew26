import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Card } from '@/components/ui/card';
import { Bike, Play } from 'lucide-react';
import { currentWeek, nextEvent, todaySession, PHASE_COLOR } from '@/lib/cycling/periodize';
import type { CyclingPlan } from '@/lib/cycling/types';

/** Card da home: treino de ciclismo de hoje (mesmo formato dos cards de cardio/TABATA). */
const CiclismoDoDiaCard: React.FC<{ plan: CyclingPlan }> = ({ plan }) => {
  const navigate = useNavigate();
  const week = currentWeek(plan);
  const s = todaySession(week);
  const race = nextEvent(plan);
  return (
    <Card className="glass-card-solid overflow-hidden cursor-pointer" onClick={() => navigate('/ciclismo')} data-testid="home-cycling-card">
      <div className="relative h-40 p-4 flex flex-col justify-between" style={{ background: `linear-gradient(135deg, ${week ? PHASE_COLOR[week.phase] : '#3b82f6'}33, transparent 70%)` }}>
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest text-primary"><Bike className="h-3.5 w-3.5" /> Ciclismo</span>
          {race && <span className="text-[11px] font-bold text-primary">{race.days === 0 ? 'Prova hoje' : `Prova em ${race.days} dias`}</span>}
        </div>
        <div className="flex items-end justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[10px] uppercase tracking-widest text-primary font-semibold">{week ? `${week.phaseLabel} · semana ${week.index}` : 'Plano encerrado'}</p>
            <h3 className="text-base font-bold uppercase truncate">{s ? s.title : 'Descanso do pedal'}</h3>
            {s && <p className="text-xs text-muted-foreground">{s.durationMin} min · TSS {s.tss}</p>}
          </div>
          <div className="h-12 w-12 rounded-full bg-primary flex items-center justify-center shadow-lg shrink-0">
            <Play className="h-5 w-5 text-primary-foreground ml-0.5" />
          </div>
        </div>
      </div>
    </Card>
  );
};

export default CiclismoDoDiaCard;
