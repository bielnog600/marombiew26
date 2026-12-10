import React, { useEffect, useRef, useState, useMemo } from 'react';
import { ExerciseLoopMedia } from '@/components/training/ExerciseLoopMedia';
import AppLayout from '@/components/AppLayout';
import CycleSummaryAccordion from '@/components/training/CycleSummaryAccordion';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useNavigate } from 'react-router-dom';
import { Dumbbell, Play, Target } from 'lucide-react';
import { X, Clock } from 'lucide-react';
import { toast } from 'sonner';
import { useActiveWorkoutSession } from '@/hooks/useActiveWorkoutSession';
import { isSameWorkoutDay } from '@/lib/activeWorkoutSession';
import { cancelWorkoutSession } from '@/lib/workoutSessionResolution';
import { parseTrainingSections, type ParsedTrainingDay } from '@/lib/trainingResultParser';
import { useLanguage } from '@/i18n';
import { getCachedPlanTranslation, translatePlanTexts } from '@/lib/planTranslation';
import { translateDisplayText, type PlanTextDictionary } from '@/lib/planTranslationDisplay';
import { getSafeWorkoutDays, trackPlanAccess } from '@/lib/planMigrationUtils';
import { findBestExerciseMatch } from '@/lib/exerciseMatcher';
import { fetchWithCache } from '@/lib/offlineCache';
import { useWeeklyTraining } from '@/hooks/useWeeklyTraining';
import { MissedSessionControl, useWeekMissedAndDone, wasDoneThisWeek } from '@/components/training/MissedSession';
import { scheduledDateThisWeek } from '@/lib/painAndMissed';
import {
  TRAINING_PHASES,
  PHASE_LABELS,
  PHASE_SHORT_LABELS,
  PHASE_BADGE_CLASS,
  PHASE_DESCRIPTIONS,
  type TrainingPhase,
} from '@/lib/trainingPhase';
import { resolveCurrentTrainingPhaseFromPlans, resolveCurrentTrainingPhase } from '@/lib/currentPhase';
import { currentCyclePlans, planForPhase } from '@/lib/currentCyclePlans';


interface PlanRow {
  id: string;
  conteudo: string;
  conteudo_json: any;
  migration_status: any;
  fase: TrainingPhase;
  fase_inicio_data: string | null;
}

const MeusTreinos = () => {
  const { user } = useAuth();
  const { language } = useLanguage();
  const navigate = useNavigate();
  const { session: activeSession, clear: clearActiveSession } = useActiveWorkoutSession();
  const [activeElapsed, setActiveElapsed] = useState(0);

  useEffect(() => {
    if (!activeSession) return;
    
    const sync = () => {
      const ms = Date.now() - new Date(activeSession.started_at).getTime();
      setActiveElapsed(Math.max(0, Math.floor(ms / 1000)));
    };

    sync();
    const id = setInterval(sync, 1000);

    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        sync();
      }
    };

    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);

    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
    };
  }, [activeSession]);

  const formatElapsed = (totalSec: number) => {
    const h = Math.floor(totalSec / 3600);
    const m = Math.floor((totalSec % 3600) / 60);
    const s = totalSec % 60;
    const pad = (n: number) => n.toString().padStart(2, '0');
    return h > 0 ? `${pad(h)}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
  };

  const handleCancelActive = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!activeSession) return;
    if (!window.confirm('Cancelar o treino em andamento? Ele não vai contar como feito, mas as séries registradas ficam no histórico.')) return;
    await cancelWorkoutSession(activeSession.id);
    clearActiveSession();
    toast.success('Treino cancelado.');
  };

  const handleResumeActive = () => {
    navigate('/treino-execucao');
  };
  const [plans, setPlans] = useState<PlanRow[]>([]);
  const [exerciseMedia, setExerciseMedia] = useState<Record<string, { id?: string; imageUrl?: string; loopUrl?: string; videoEmbed?: string; muscleGroup?: string; ajustes?: string[] | null }>>({});
  const [loading, setLoading] = useState(true);
  const [activePhase, setActivePhase] = useState<TrainingPhase>('semana_1');
  const [autoPhaseSet, setAutoPhaseSet] = useState(false);
  const [plannedPhase, setPlannedPhase] = useState<TrainingPhase>('semana_1');
  const [userOverridePhase, setUserOverridePhase] = useState(false);
  // Garante no máximo UM auto-ajuste de fase por carregamento (sem oscilação).
  const autoResolvedRef = useRef(false);

  useEffect(() => {
    if (user) loadTraining();
  }, [user]);

  useEffect(() => {
    if (!user) return;
    const channel = supabase
      .channel(`meus-treinos-realtime-${Math.random().toString(36).slice(2)}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'ai_plans', filter: `student_id=eq.${user.id}` }, () => {
        loadTraining();
      })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [user]);

  // O carregamento nunca espera a tradução (ela vem depois, em segundo plano).
  const loadTraining = async () => {
    try {
      const { data } = await fetchWithCache(`plans:treino:all:${user!.id}`, async () => {
        const { data } = await supabase.from('ai_plans').select('id, conteudo, conteudo_json, migration_status, fase, fase_inicio_data, block_start_date, is_draft, periodization_model, periodization_reason, block_type, block_number, block_total, next_block_type, periodization_snapshot').eq('student_id', user!.id).eq('tipo', 'treino').order('created_at', { ascending: false });
        return data;
      });

      // Sempre o original em português: fase, mídia, aderência e o player
      // (que grava o histórico) dependem dos nomes reais. Tradução é só exibição.
      // Só o ciclo atual: planos de ciclos antigos nunca viram o treino atual.
      const allPlans = currentCyclePlans((data ?? []) as PlanRow[]);
      setPlans(allPlans);

      // Fase atual: fonte ÚNICA (timeline de fase_inicio_data; fallback plan.fase).
      if (!autoPhaseSet && allPlans.length > 0) {
        const planned = resolveCurrentTrainingPhaseFromPlans(allPlans).phase;
        // A avaliação semanal usa SEMPRE a fase resolvida (identidade com admin).
        setPlannedPhase(planned);
        // Regra de exibição: quando o plano MAIS RECENTE está numa fase diferente
        // da fase calculada pelo calendário, mostra o plano mais recente (é o que
        // o personal acabou de gerar). As abas de fase continuam disponíveis.
        const newestFase = allPlans[0]?.fase;
        const newestPhase = (TRAINING_PHASES as string[]).includes(newestFase)
          ? (newestFase as TrainingPhase)
          : null;
        const available = allPlans.some(p => p.fase === planned);
        const initial =
          newestPhase && newestPhase !== planned
            ? newestPhase
            : available
              ? planned
              : (newestPhase ?? planned);
        setActivePhase(initial);
        setAutoPhaseSet(true);
      }


      // Carrega media de TODOS os planos (para todas as fases)
      const allMd = allPlans.map(p => p.conteudo).join('\n');
      const sections = parseTrainingSections(allMd);
      const allDays = sections.flatMap(s => s.days ?? []);
      const exerciseNames = allDays.flatMap(d => d.exercises.map(e => e.exercise.toUpperCase().trim()));
      const uniqueNames = [...new Set(exerciseNames)];

      if (uniqueNames.length > 0) {
        const { data: dbExercises } = await fetchWithCache('exercises:all', async () => {
          const { data } = await supabase.from('exercises').select('id, nome, imagem_url, imagem_loop_url, video_embed, grupo_muscular, ajustes');
          return data;
        });

        if (dbExercises) {
          const mediaMap: Record<string, { id?: string; imageUrl?: string; loopUrl?: string; videoEmbed?: string; muscleGroup?: string; ajustes?: string[] | null }> = {};
          for (const name of uniqueNames) {
            const match = findBestExerciseMatch(name, dbExercises);
            if (match) {
              mediaMap[name] = {
                id: match.id,
                imageUrl: match.imagem_url || undefined,
                loopUrl: (match as { imagem_loop_url?: string | null }).imagem_loop_url || undefined,
                videoEmbed: match.video_embed || undefined,
                muscleGroup: match.grupo_muscular || undefined,
                ajustes: match.ajustes ?? null,
              };
            }
          }
          setExerciseMedia(mediaMap);
        }
      }
    } catch (error) {
      console.error('[MeusTreinos] falha ao carregar os treinos', error);
    } finally {
      setLoading(false);
    }
  };

  // Fases que possuem ao menos um plano
  const availablePhases = useMemo(
    () => TRAINING_PHASES.filter(p => plans.some(pl => pl.fase === p)),
    [plans],
  );

  // Dias da fase ativa - Pega apenas o plano mais recente para esta fase
  const trainingDays = useMemo(() => {
    const mostRecentPlan = planForPhase(plans, activePhase);
    if (!mostRecentPlan) return [];
    
    const { days, isFromJSON } = getSafeWorkoutDays({ ...mostRecentPlan, tipo: 'treino' });
    trackPlanAccess({ ...mostRecentPlan, tipo: 'treino' }, isFromJSON);
    
    // Dedup dias por nome (caso o markdown tenha tabelas duplicadas)
    const merged: ParsedTrainingDay[] = [];
    const seen = new Set<string>();
    for (const d of days) {
      const key = d.day.toUpperCase().trim();
      if (!seen.has(key)) {
        seen.add(key);
        merged.push(d);
      }
    }
    return merged;
  }, [plans, activePhase]);

  // Tradução em segundo plano do plano exibido; só troca texto mostrado.
  const displayedPlan = planForPhase(plans, activePhase);
  const displayedPlanId = displayedPlan?.id ?? null;
  const displayedContent = displayedPlan?.conteudo ?? '';
  const [translation, setTranslation] = useState<{ key: string; dict: PlanTextDictionary | null } | null>(null);
  const translationKey = `${language}|${displayedPlanId ?? ''}|${displayedContent}`;
  useEffect(() => {
    if (language === 'pt' || !displayedPlanId || !displayedContent.trim()) return;
    let cancelled = false;
    const key = `${language}|${displayedPlanId}|${displayedContent}`;
    translatePlanTexts(displayedPlanId, displayedContent, language)
      .then((dict) => { if (!cancelled) setTranslation({ key, dict }); })
      .catch(() => { /* mantém o original */ });
    return () => { cancelled = true; };
  }, [displayedPlanId, displayedContent, language]);
  const cachedTranslation = useMemo(
    () => (language === 'pt' ? null : getCachedPlanTranslation(displayedPlanId, displayedContent, language)),
    [displayedPlanId, displayedContent, language],
  );
  const displayDictionary = language === 'pt'
    ? null
    : (translation?.key === translationKey ? translation.dict : null) ?? cachedTranslation;
  const showText = (text: string) => translateDisplayText(displayDictionary, text);

  const activePlanForAdherence = useMemo(() => {
    // Aderência é sempre avaliada sobre a *semana planejada* pelo calendário,
    // não sobre a semana atualmente exibida (que pode já ser uma resolução).
    const p = plans.find(pl => pl.fase === plannedPhase) || planForPhase(plans, activePhase);
    if (!p || !user) return null;
    return { id: p.id, student_id: user.id, conteudo: p.conteudo, fase_inicio_data: (p as any).fase_inicio_data ?? null };
  }, [plans, activePhase, plannedPhase, user]);

  // Fonte única: aderência + performance + decisão, mesma janela e mesma
  // lógica consumida pelo admin (StudentTrainingTab).
  const {
    report: adherenceReport,
    resolution,
    loading: weeklyLoading,
  } = useWeeklyTraining(activePlanForAdherence, plannedPhase);

  // Sem recalcular nada localmente: a decisão vem pronta do hook central.
  const adherenceLoading = weeklyLoading;
  const progression = resolution;


  // Aplica a semana ativa resolvida (somente se o usuário não trocou manualmente
  // e se houver um plano para essa semana resolvida).
  // Enquanto aderência OU performance estiverem carregando, nada muda: a
  // decisão automática só roda com o relatório combinado pronto.
  useEffect(() => {
    if (!autoPhaseSet || userOverridePhase) return;
    if (weeklyLoading || !resolution) return;
    // No máximo um auto-ajuste por carregamento: nunca oscila.
    if (autoResolvedRef.current) return;
    const target = resolution.activePhase;
    // Só auto-troca quando a execução aponta uma semana DIFERENTE da planejada
    // (repetir/avançar). Nunca derruba o padrão "plano mais recente".
    if (target === plannedPhase) return;
    const hasPlanForTarget = plans.some(p => p.fase === target);
    if (hasPlanForTarget && target !== activePhase) {
      autoResolvedRef.current = true;
      setActivePhase(target);
    }
  }, [resolution, plans, weeklyLoading, autoPhaseSet, userOverridePhase, activePhase, plannedPhase]);


  const { data: weekStatus } = useWeekMissedAndDone(user?.id);

  const todayIndex = useMemo(() => {
    if (trainingDays.length === 0) return -1;
    const jsDay = new Date().getDay();
    const todayNames = jsDay === 0 ? ['domingo'] : jsDay === 1 ? ['segunda'] : jsDay === 2 ? ['terca', 'terça'] : jsDay === 3 ? ['quarta'] : jsDay === 4 ? ['quinta'] : jsDay === 5 ? ['sexta'] : ['sabado', 'sábado'];
    return trainingDays.findIndex(d => todayNames.some(n => d.day.toLowerCase().includes(n)));
  }, [trainingDays]);

  const getMuscleGroups = (day: ParsedTrainingDay) => {
    const groups: string[] = [];
    const candidates = day.exercises.filter(ex => ex && typeof ex.exercise === 'string');
    for (const ex of candidates.slice(Math.max(0, Math.min(2, candidates.length - 1)))) {
      const key = ex.exercise.toUpperCase().trim();
      const muscle = exerciseMedia[key]?.muscleGroup;
      if (muscle && !groups.includes(muscle)) groups.push(muscle);
    }
    return groups.slice(0, 3).join(' • ');
  };

  const handleStart = (day: ParsedTrainingDay) => {
    navigate('/treino-preview', {
      state: {
        exercises: day.exercises,
        dayName: day.day,
        exerciseMedia,
        // Fase da sessão = timeline do plano exibido (não muda durante o treino).
        phase: displayedPlan ? resolveCurrentTrainingPhase(displayedPlan as any).phase : activePhase,
        planId: displayedPlan?.id ?? null,
      },
    });
  };

  if (loading) {
    return (
      <AppLayout title="Treinos">
        <div className="space-y-4">
          {[1, 2, 3].map((i) => (
            <Card key={i} className="glass-card-solid overflow-hidden">
              <Skeleton className="h-32 w-full rounded-none" />
              <CardContent className="p-4 space-y-3">
                <Skeleton className="h-3 w-20" />
                <Skeleton className="h-4 w-32" />
                <Skeleton className="h-3 w-24" />
                <Skeleton className="h-10 w-full rounded-md" />
              </CardContent>
            </Card>
          ))}
        </div>
      </AppLayout>
    );
  }

  return (
    <AppLayout title="Treinos">
      <div className="space-y-4 animate-fade-in">
        {/* Seletor de fase semanal (híbrido: auto + manual) */}
        {availablePhases.length > 1 && (
          <div className="space-y-2">
            <Tabs value={activePhase} onValueChange={(v) => { setActivePhase(v as TrainingPhase); setUserOverridePhase(true); }}>
              <TabsList className="grid w-full" style={{ gridTemplateColumns: `repeat(${availablePhases.length}, 1fr)` }}>
                {availablePhases.map(p => (
                  <TabsTrigger key={p} value={p} className="text-xs">
                    {PHASE_SHORT_LABELS[p]}
                  </TabsTrigger>
                ))}
              </TabsList>
            </Tabs>
            <p className="text-[11px] text-muted-foreground text-center px-2 leading-relaxed">
              <span className="font-semibold text-foreground">{PHASE_LABELS[activePhase]}</span>
              <br />
              {PHASE_DESCRIPTIONS[activePhase]}
            </p>
          </div>
        )}

        <CycleSummaryAccordion
          plan={displayedPlan}
          report={adherenceReport}
          loading={adherenceLoading}
          progression={progression}
          storageKey={`meusTreinos:cycleOpen:${user?.id ?? 'anon'}`}
        />

        {trainingDays.length === 0 ? (
          <Card className="glass-card-solid">
            <CardContent className="p-6 text-center">
              <Dumbbell className="h-10 w-10 text-muted-foreground mx-auto mb-3" />
              <p className="text-sm text-muted-foreground">
                {plans.length === 0
                  ? 'Nenhum treino disponível ainda.'
                  : `Nenhum treino na fase ${PHASE_LABELS[activePhase]}.`}
              </p>
              <p className="text-xs text-muted-foreground mt-1">
                {plans.length === 0
                  ? 'Seu consultor preparará seu plano em breve!'
                  : 'Selecione outra fase no topo.'}
              </p>
            </CardContent>
          </Card>
        ) : (
          <>
            {
          trainingDays.map((day, i) => {
            const isToday = i === todayIndex;
            const isActiveDay = !!activeSession && isSameWorkoutDay(day.day, activeSession.day_name);
            const muscles = getMuscleGroups(day);
            const heroImage = (() => {
              const candidates = day.exercises.filter(ex => ex && typeof ex.exercise === 'string');
              for (const ex of candidates.slice(Math.max(0, Math.min(2, candidates.length - 1)))) {
                const key = ex.exercise.toUpperCase().trim();
                if (exerciseMedia[key]?.imageUrl) return exerciseMedia[key];
              }
              return null;
            })();

            return (
              <Card
                key={day.day + i}
                className={`glass-card-solid overflow-hidden ${isActiveDay ? 'ring-2 ring-primary/60 shadow-lg shadow-primary/10' : isToday ? 'ring-2 ring-primary/50' : ''}`}
              >
                {heroImage && (
                  <div className="relative h-32 overflow-hidden">
                    <ExerciseLoopMedia
                      loopUrl={heroImage.loopUrl}
                      imageUrl={heroImage.imageUrl}
                      alt={showText(day.day)}
                      className="w-full h-full object-cover"
                      imgProps={{ width: 800, height: 256 }}
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-card via-card/60 to-transparent" />
                    <div className="absolute top-2 left-2 flex gap-1.5">
                      <span className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full border ${PHASE_BADGE_CLASS[activePhase]}`}>
                        {PHASE_SHORT_LABELS[activePhase]}
                      </span>
                      {isActiveDay && (
                        <span className="flex items-center gap-1 bg-primary/90 backdrop-blur rounded-full px-2 py-0.5">
                          <span className="h-1.5 w-1.5 rounded-full bg-primary-foreground animate-pulse" />
                          <span className="text-[10px] font-bold uppercase tracking-wider text-primary-foreground">Em andamento</span>
                        </span>
                      )}
                    </div>
                    {isActiveDay ? (
                      <button
                        type="button"
                        onClick={handleCancelActive}
                        aria-label="Cancelar treino em andamento"
                        className="absolute top-2 right-2 z-10 h-7 w-7 rounded-full bg-background/80 backdrop-blur flex items-center justify-center hover:bg-destructive hover:text-destructive-foreground transition-colors"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    ) : isToday && (
                      <div className="absolute top-2 right-2 bg-primary text-primary-foreground text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full">
                        Hoje
                      </div>
                    )}
                  </div>
                )}

                <CardContent className={`${heroImage ? 'pt-0 -mt-8 relative z-10' : 'pt-4'} p-4 space-y-3`}>
                  {!heroImage && (
                    <div className="flex items-center gap-1.5 mb-1">
                      <span className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full border ${PHASE_BADGE_CLASS[activePhase]}`}>
                        {PHASE_SHORT_LABELS[activePhase]}
                      </span>
                      {isToday && (
                        <span className="bg-primary text-primary-foreground text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full">
                          Hoje
                        </span>
                      )}
                    </div>
                  )}

                  <div>
                    <p className="text-[10px] uppercase tracking-widest text-primary font-semibold">{showText(day.day)}</p>
                    {muscles && <p className="text-xs text-muted-foreground mt-0.5">{muscles}</p>}
                  </div>

                  <div className="flex items-center gap-4 text-xs text-muted-foreground">
                    <span className="flex items-center gap-1">
                      <Target className="h-3.5 w-3.5" />
                      {day.exercises.length} exercícios
                    </span>
                    {isActiveDay && (
                      <span className="flex items-center gap-1 text-primary font-mono font-bold tabular-nums">
                        <Clock className="h-3.5 w-3.5" />
                        {formatElapsed(activeElapsed)}
                      </span>
                    )}
                  </div>

                  <Button
                    className="w-full gap-2"
                    disabled={!isActiveDay && day.exercises.length === 0}
                    onClick={() => (isActiveDay ? handleResumeActive() : handleStart(day))}
                  >
                    <Play className="h-4 w-4" />
                    {isActiveDay ? 'Continuar Treino' : 'Iniciar Treino'}
                  </Button>
                  {(() => {
                    if (!user || isActiveDay || !weekStatus) return null;
                    const scheduled = scheduledDateThisWeek(day.day);
                    if (!scheduled || wasDoneThisWeek(day.day, weekStatus.doneDays)) return null;
                    const missed = weekStatus.missed.find(m => m.scheduled_date === scheduled && isSameWorkoutDay(m.day_name, day.day));
                    return <MissedSessionControl studentId={user.id} planId={displayedPlan?.id ?? null} dayName={day.day} scheduledDate={scheduled} missed={missed} />;
                  })()}
                </CardContent>
              </Card>
            );
          })
            }
          </>
        )}
      </div>
    </AppLayout>
  );
};

export default MeusTreinos;
