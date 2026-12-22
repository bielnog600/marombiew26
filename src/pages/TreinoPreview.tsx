import { formatExpiresIn } from '@/lib/provisionalWorkout';
import React from 'react';
import { useState } from 'react';
import AppLayout from '@/components/AppLayout';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft, Play, Target, Repeat, Timer, Activity, Dumbbell, BarChart3 } from 'lucide-react';
import type { ParsedExercise } from '@/lib/trainingResultParser';
import { buildSetPlan, buildPlanDisplaySummary, planHasTypedSets } from '@/lib/setPlanBuilder';
import { FitSummaryLine } from '@/components/training/FitSummaryLine';
import { hasTypedSets, SET_TYPE_BADGE_CLASS, SET_TYPE_LABEL } from '@/lib/setTypes';
import type { TrainingPhase } from '@/lib/trainingPhase';
import { ExerciseLoadHistorySheet } from '@/components/training/ExerciseLoadHistorySheet';
import { useAuth } from '@/contexts/AuthContext';

interface ExerciseMediaInfo {
  id?: string;
  imageUrl?: string;
  videoEmbed?: string;
  muscleGroup?: string;
  ajustes?: string[] | null;
}

interface LocationState {
  exercises: ParsedExercise[];
  dayName: string;
  exerciseMedia: Record<string, ExerciseMediaInfo>;
  phase: TrainingPhase;
  planId?: string | null;
  /** Treino provisório (o professor juntou dias): expiração e dia de origem de cada exercício. */
  provisional?: { expiresAt: string; origins: string[] } | null;
}

const TreinoPreview = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const state = location.state as LocationState | null;
  const { user } = useAuth();
  const [historyExercise, setHistoryExercise] = useState<string | null>(null);

  if (!state || !state.exercises) {
    return (
      <AppLayout title="Treino">
        <Card className="glass-card-solid">
          <CardContent className="p-6 text-center">
            <p className="text-sm text-muted-foreground">Treino não encontrado.</p>
            <Button className="mt-4" onClick={() => navigate('/meus-treinos')}>
              Voltar
            </Button>
          </CardContent>
        </Card>
      </AppLayout>
    );
  }

  const { exercises, dayName, exerciseMedia, phase } = state;
  const provisional = state.provisional ?? null;

  const totalSets = exercises.reduce((acc, ex) => {
    return acc + buildSetPlan(ex.series, ex.series2, ex.reps, ex.setScheme).length;
  }, 0);

  const muscleGroups = (() => {
    const groups: string[] = [];
    for (const ex of exercises) {
      const key = String(ex?.exercise || '').toUpperCase().trim();
      const muscle = exerciseMedia[key]?.muscleGroup;
      if (muscle && !groups.includes(muscle)) groups.push(muscle);
    }
    return groups;
  })();

  const handleStart = () => {
    navigate('/treino-execucao', {
      state: { exercises, dayName, exerciseMedia, phase, planId: state?.planId ?? null },
    });
  };

  return (
    <AppLayout title={dayName}>
      <div className="space-y-4 animate-fade-in pb-24">
        {/* Header / Resumo */}
        <Card className="glass-card-solid overflow-hidden">
          <CardContent className="p-4 space-y-3">
            <div className="flex items-center justify-between">
               <Button
                 variant="ghost"
                 size="sm"
                 className="-ml-2 gap-1 text-muted-foreground"
                 onClick={() => navigate(-1)}
               >
                 <ArrowLeft className="h-4 w-4" />
                 Voltar
               </Button>
            </div>
            <div>
              <div className="flex items-center justify-between gap-2">
                <p className="text-[10px] uppercase tracking-widest text-primary font-semibold">
                  {provisional ? `Treino provisório · ${dayName}` : dayName}
                </p>
                {provisional && (
                  <span className="text-[11px] font-bold text-primary" data-testid="preview-provisional-expiry">
                    Expira em {formatExpiresIn(new Date(provisional.expiresAt))}
                  </span>
                )}
              </div>
              {muscleGroups.length > 0 && (
                <p className="text-sm text-muted-foreground mt-1">
                  {muscleGroups.slice(0, 4).join(' • ')}
                </p>
              )}
            </div>
            <div className="grid grid-cols-2 gap-2 pt-1">
              <div className="rounded-lg bg-muted/30 p-3 flex items-center gap-2">
                <Dumbbell className="h-4 w-4 text-primary" />
                <div>
                  <p className="text-[10px] uppercase text-muted-foreground tracking-wider">Exercícios</p>
                  <p className="text-sm font-semibold">{exercises.length}</p>
                </div>
              </div>
              <div className="rounded-lg bg-muted/30 p-3 flex items-center gap-2">
                <Target className="h-4 w-4 text-primary" />
                <div>
                  <p className="text-[10px] uppercase text-muted-foreground tracking-wider">Séries totais</p>
                  <p className="text-sm font-semibold">{totalSets}</p>
                </div>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Lista de exercícios */}
        <div className="space-y-2">
          {exercises.map((ex, i) => {
            const key = String(ex?.exercise || '').toUpperCase().trim();
            const media = exerciseMedia[key];
            const plan = buildSetPlan(ex.series, ex.series2, ex.reps, ex.setScheme);
            const summary = buildPlanDisplaySummary(plan, ex.setScheme?.mode === 'per_set');
            const typed = hasTypedSets(plan.map((set) => ({ set_type: set.type })));

            return (
              <Card key={ex.exercise + i} className="glass-card-solid overflow-hidden">
                <CardContent className="p-3">
                  <div className="flex gap-3">
                    {/* Foto */}
                    <div className="shrink-0 w-16 h-16 rounded-lg overflow-hidden bg-muted/30 flex items-center justify-center">
                      {media?.imageUrl ? (
                        <img
                          src={media.imageUrl}
                          alt={ex.exercise}
                          className="w-full h-full object-cover"
                          loading="lazy"
                          decoding="async"
                          width={64}
                          height={64}
                        />
                      ) : (
                        <Dumbbell className="h-6 w-6 text-muted-foreground" />
                      )}
                    </div>

                    {/* Info */}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-start gap-2">
                        <span className="text-[10px] font-bold text-primary mt-0.5">
                          {String(i + 1).padStart(2, '0')}
                        </span>
                        <p className="text-sm font-semibold leading-tight flex-1">
                          {ex.exercise}
                        </p>
                        {provisional?.origins?.[i] && (
                          <span className="shrink-0 rounded bg-muted px-1.5 py-0.5 text-[9px] font-bold text-muted-foreground">
                            {provisional.origins[i]}
                          </span>
                        )}
                      </div>
                      {media?.muscleGroup && (
                        <p className="text-[11px] text-muted-foreground mt-0.5 ml-5">
                          {media.muscleGroup}
                        </p>
                      )}
                      <div className="flex flex-wrap gap-x-3 gap-y-1 mt-1.5 ml-5 text-[11px] text-muted-foreground">
                        {summary && planHasTypedSets(plan) ? (
                          <span className="flex basis-full min-w-0 items-center gap-1">
                            <Repeat className="h-3 w-3 shrink-0" />
                            <FitSummaryLine full={summary} compact={buildPlanDisplaySummary(plan, true, 'compact')} basePx={12} className="flex-1" />
                          </span>
                        ) : summary && (
                          <span className="flex items-center gap-1">
                            <Repeat className="h-3 w-3" />
                            {summary}
                          </span>
                        )}
                        {ex.rir && ex.rir !== '-' && (
                          <span className="flex items-center gap-1">
                            <Activity className="h-3 w-3" />
                            RIR {ex.rir}
                          </span>
                        )}
                        {ex.pause && ex.pause !== '-' && (
                          <span className="flex items-center gap-1">
                            <Timer className="h-3 w-3" />
                            {ex.pause}
                          </span>
                        )}
                      </div>
                      {typed && (
                        <div className="flex flex-wrap gap-1 mt-1.5 ml-5" data-testid="preview-set-types">
                          {plan.map((set, si) => (
                            <span key={si} className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${SET_TYPE_BADGE_CLASS[set.type]}`}>
                              {SET_TYPE_LABEL[set.type]}{set.reps ? ` · ${set.reps}` : ''}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Botão de histórico de cargas */}
                    <button
                      type="button"
                      onClick={() => setHistoryExercise(ex.exercise)}
                      className="shrink-0 self-start mt-1 p-1.5 rounded-md hover:bg-muted/50 transition-colors"
                      aria-label="Ver histórico de cargas"
                    >
                      <BarChart3 className="h-4 w-4 text-muted-foreground" />
                    </button>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      </div>

      {/* Botão fixo de iniciar */}
      <div
        className="fixed left-0 right-0 px-4 pt-4 pb-2 bg-gradient-to-t from-background via-background to-transparent z-40 md:bottom-0"
        style={{ bottom: 'calc(4rem + env(safe-area-inset-bottom, 0px))' }}
      >
        <div className="max-w-2xl mx-auto">
          <Button size="lg" className="w-full gap-2 h-12" onClick={handleStart}>
            <Play className="h-5 w-5" />
            Iniciar Treino
          </Button>
        </div>
      </div>

      {/* Sheet de histórico de cargas */}
      {user && (
        <ExerciseLoadHistorySheet
          open={!!historyExercise}
          onOpenChange={(v) => { if (!v) setHistoryExercise(null); }}
          studentId={user.id}
          exerciseName={historyExercise || ''}
        />
      )}
    </AppLayout>
  );
};

export default TreinoPreview;
