import { tabataChoiceOptions, type TabataChoice } from '@/lib/tabataRules';
import React, { useEffect, useState, useMemo } from 'react';
import AppLayout from '@/components/AppLayout';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { buildSetPlan, buildPlanSummary } from '@/lib/setPlanBuilder';
import { Repeat, Timer, Activity, BarChart3, ArrowLeft } from 'lucide-react';
import { ExerciseLoadHistorySheet } from '@/components/training/ExerciseLoadHistorySheet';
import { Skeleton } from '@/components/ui/skeleton';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { Dumbbell, ClipboardList, ChevronRight, Play, X, List, Target } from 'lucide-react';
import { toast } from 'sonner';
import WeeklyRoutineCard from '@/components/home/WeeklyRoutineCard';
import WaterIntakeCard from '@/components/home/WaterIntakeCard';
import MealsCompletedCard from '@/components/home/MealsCompletedCard';
import { useDailyTracking } from '@/hooks/useDailyTracking';
import { useNavigate } from 'react-router-dom';
import workoutHero from '@/assets/workout-hero.jpg';
import { type ParsedTrainingDay } from '@/lib/trainingResultParser';
import { getSafeWorkoutDays } from '@/lib/planMigrationUtils';
import { parseSections, type ParsedMeal, type ParsedSection } from '@/lib/dietResultParser';
import DietPlanCard from '@/components/DietPlanCard';
import { parseDietPlanLoose } from '@/lib/dietSchema';
import {
  getStructuredDayDisplay,
  isStructuredPublishedDiet,
  STUDENT_WEEKDAY_KEYS,
  todayWeekdayIndex,
} from '@/lib/studentStructuredDiet';
import TabataDoDiaCard from '@/components/home/TabataDoDiaCard';
import CiclismoDoDiaCard from '@/components/home/CiclismoDoDiaCard';
import { CYCLING_TIPO, isCyclingPlan } from '@/lib/cycling/storage';
import type { CyclingPlan } from '@/lib/cycling/types';
import TabataEmAndamentoCard from '@/components/home/TabataEmAndamentoCard';
import { useActiveTabataSession } from '@/hooks/useActiveTabataSession';
import CardioDoDiaCard from '@/components/home/CardioDoDiaCard';
import CardioEmAndamentoCard from '@/components/home/CardioEmAndamentoCard';
import { useActiveCardioSession } from '@/hooks/useActiveCardioSession';
import HomeCardsCarousel from '@/components/home/HomeCardsCarousel';
import StudentWeightCard from '@/components/home/StudentWeightCard';
import XpLevelCard from '@/components/xp/XpLevelCard';
import YearRecapCard from '@/components/recap/YearRecapCard';
import { useEventTracking } from '@/hooks/useEventTracking';
import { useActiveWorkoutSession } from '@/hooks/useActiveWorkoutSession';
import { resolveHomeTrainingCard } from '@/lib/activeWorkoutSession';
import { cancelWorkoutSession } from '@/lib/workoutSessionResolution';
import CancelWorkoutDialog from '@/components/training/CancelWorkoutDialog';
import { findBestExerciseMatch } from '@/lib/exerciseMatcher';
import { fetchWithCache } from '@/lib/offlineCache';
import { PROVISIONAL_TIPO, readActiveProvisional, formatExpiresIn, type ActiveProvisional } from '@/lib/provisionalWorkout';
import { Bell, Phone, Sparkles, Zap, Clock } from 'lucide-react';


const MinhaArea = () => {
  const { user, isAdmin } = useAuth();
  const navigate = useNavigate();
  const { snapshot: activeTabata, discard: discardActiveTabata } = useActiveTabataSession(user?.id);
  const { snapshot: activeCardio, discard: discardActiveCardio } = useActiveCardioSession(user?.id);
  const [profile, setProfile] = useState<any>(null);
  const [loadingData, setLoadingData] = useState(true);

  const [minLoadingDone, setMinLoadingDone] = useState(false);
  const [assessmentCount, setAssessmentCount] = useState(0);
  const [trainingDays, setTrainingDays] = useState<ParsedTrainingDay[]>([]);
  const [meals, setMeals] = useState<ParsedMeal[]>([]);
  const [tabataConteudo, setTabataConteudo] = useState<string | null>(null);
  const [tabataPlanId, setTabataPlanId] = useState<string | null>(null);
  const [tabataOptions, setTabataOptions] = useState<TabataChoice<{ id: string; titulo: string | null; created_at: string; conteudo: string | null }>[]>([]);
  const [cardioConteudo, setCardioConteudo] = useState<string | null>(null);
  const [cardioPlanId, setCardioPlanId] = useState<string | null>(null);
  const [dietSections, setDietSections] = useState<ParsedSection[]>([]);
  /** Refeições publicadas do dia de hoje (dieta structured). */
  const [structuredTodayMeals, setStructuredTodayMeals] = useState<ParsedMeal[] | null>(null);
  const [todayCarbLabel, setTodayCarbLabel] = useState<string | null>(null);
  const [_trainingTitle, setTrainingTitle] = useState('');
  const [_dietTitle, setDietTitle] = useState('');
  const [isTrainingDay, setIsTrainingDay] = useState(false);
  const { 
    tracking, 
    addWater, 
    removeWater, 
    weeklyWorkouts, 
    waterCurrentMl, 
    waterTargetMl, 
    waterGoalGlasses,
    loading: loadingTracking
  } = useDailyTracking({ isTrainingDay });
  // Treino provisório (o professor junta dias): toma o lugar do treino de hoje até a meia-noite.
  const [provisional, setProvisional] = useState<ActiveProvisional | null>(null);
  const [cyclingPlan, setCyclingPlan] = useState<CyclingPlan | null>(null);
  useEffect(() => {
    if (!user) return;
    let alive = true;
    void fetchWithCache(`plan:ciclismo:${user.id}`, async () => {
      const { data } = await supabase.from('ai_plans').select('id, conteudo_json').eq('student_id', user.id).eq('tipo', CYCLING_TIPO).order('created_at', { ascending: false }).limit(1).maybeSingle();
      return data ?? { id: '', conteudo_json: null };
    }).then((res: any) => {
      const p = res?.data?.conteudo_json;
      if (alive) setCyclingPlan(isCyclingPlan(p) ? p : null);
    }).catch(() => {});
    return () => { alive = false; };
  }, [user]);
  const [, setProvisionalTick] = useState(0);
  const [exerciseImages, setExerciseImages] = useState<Record<string, string>>({});
  const [exerciseMuscles, setExerciseMuscles] = useState<Record<string, string>>({});
  const [exerciseMedia, setExerciseMedia] = useState<Record<string, { id?: string; imageUrl?: string; videoEmbed?: string; muscleGroup?: string; ajustes?: string[] | null }>>({});
  const { trackEvent } = useEventTracking();
  const { session: activeSession, clear: clearActiveSession } = useActiveWorkoutSession();
  const [historyExercise, setHistoryExercise] = useState<string | null>(null);

  const [confirmCancelOpen, setConfirmCancelOpen] = useState(false);
  const handleCancelActiveSession = async () => {
    if (!activeSession) return;
    const ok = await cancelWorkoutSession(activeSession.id);
    setConfirmCancelOpen(false);
    if (!ok) {
      toast.error('Não foi possível cancelar o treino agora.');
      return;
    }
    clearActiveSession();
    toast.success('Treino cancelado. As séries registradas ficaram no histórico.');
  };
  const [activeElapsed, setActiveElapsed] = useState(0);

  // Tick para o cronômetro do card "em andamento"
  useEffect(() => {
    if (!activeSession) return;
    const update = () => {
      const ms = Date.now() - new Date(activeSession.started_at).getTime();
      setActiveElapsed(Math.max(0, Math.floor(ms / 1000)));
    };
    update();
    const id = setInterval(update, 1000);
    return () => clearInterval(id);
  }, [activeSession]);

  const formatActiveElapsed = (totalSec: number) => {
    const h = Math.floor(totalSec / 3600);
    const m = Math.floor((totalSec % 3600) / 60);
    const s = totalSec % 60;
    const pad = (n: number) => n.toString().padStart(2, '0');
    return h > 0 ? `${pad(h)}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
  };

  const loadDataRef = React.useRef(false);

  const loadData = React.useCallback(async () => {
    try {
      const [
        profRes,
        avalsRes,
        treinoRes,
        dietaRes,
        tabataRes,
        cardioRes,
        provisionalRes
      ] = await Promise.all([
        fetchWithCache(`profile:${user!.id}`, async () => {
          return (await supabase.from('profiles').select('nome').eq('user_id', user!.id).maybeSingle()).data;
        }),
        fetchWithCache(`assessments:${user!.id}`, async () => {
          return (await supabase.from('assessments').select('id, created_at').eq('student_id', user!.id).order('created_at', { ascending: false })).data;
        }),
        // Chave nova: o cache antigo não tinha conteudo_json (grupo/método se perdem no markdown).
        fetchWithCache(`plan:treino:structured-v1:${user!.id}`, async () => {
          return (await supabase.from('ai_plans').select('conteudo, titulo, conteudo_json, migration_status, fase, fase_inicio_data').eq('student_id', user!.id).eq('tipo', 'treino').order('created_at', { ascending: false }).limit(1).maybeSingle()).data;
        }),
        // HOTFIX ALUNO — chave nova (o cache antigo não tinha conteudo_json).
        fetchWithCache(`plan:dieta:structured-v1:${user!.id}`, async () => {
          return (await supabase.from('ai_plans').select('conteudo, titulo, conteudo_json, protocols, version, content_revision, published_at, is_draft').eq('student_id', user!.id).eq('tipo', 'dieta').eq('is_draft', false).order('published_at', { ascending: false, nullsFirst: false }).order('created_at', { ascending: false }).limit(1).maybeSingle()).data;
        }),
        // TABATA por dia da semana (título "Segunda — …"): pega o de hoje; planos sem dia continuam valendo.
        // Todos os TABATAs do aluno (o card deixa escolher, igual ao cardio); o de hoje vem primeiro.
        fetchWithCache(`plan:tabata:list-v1:${user!.id}`, async () => {
          const { data } = await supabase.from('ai_plans').select('id, conteudo, titulo, created_at').eq('student_id', user!.id).eq('tipo', 'tabata').eq('is_draft', false).order('created_at', { ascending: false }).limit(30);
          return data ?? [];
        }),
        fetchWithCache(`plan:cardio:${user!.id}`, async () => {
          return (await supabase.from('ai_plans').select('id, conteudo').eq('student_id', user!.id).eq('tipo', 'cardio').order('created_at', { ascending: false }).limit(1).maybeSingle()).data;
        }),
        // Sem linha = sem provisório (o cache não guarda null, então removido some na hora).
        fetchWithCache(`plan:treino-provisorio:${user!.id}`, async () => {
          const { data } = await supabase.from('ai_plans').select('id, titulo, conteudo_json, created_at').eq('student_id', user!.id).eq('tipo', PROVISIONAL_TIPO).order('created_at', { ascending: false }).limit(1).maybeSingle();
          return data ?? { id: '', conteudo_json: null };
        })
      ]);

      const prof = profRes.data;
      const avals = avalsRes.data;
      const treino = treinoRes.data;
      const dieta = dietaRes.data;
      const tabata = tabataRes.data;
      const cardio = cardioRes.data;
      const activeProvisional = readActiveProvisional(provisionalRes.data as any);
      setProvisional(activeProvisional);

      setProfile(prof);
      setAssessmentCount(avals?.length ?? 0);

      if (treino) {
        setTrainingTitle(treino.titulo);
        // JSON-first: preserva grupo_id/método (o markdown não carrega esses campos).
        const { days: allDays } = getSafeWorkoutDays({ ...(treino as any), tipo: 'treino' });
        setTrainingDays(allDays);


        const exerciseNames = [...allDays.flatMap(d => d.exercises || []), ...(activeProvisional?.exercises ?? [])].map(e => String(e?.exercise || '').toUpperCase().trim()).filter(Boolean);
        const uniqueNames = [...new Set(exerciseNames)];
        if (uniqueNames.length > 0) {
          const { data: dbExercises } = await fetchWithCache('exercises:all', async () => {
            return (await supabase.from('exercises').select('id, nome, imagem_url, imagem_loop_url, grupo_muscular, video_embed, ajustes')).data;
          });
          if (dbExercises) {
            const imgMap: Record<string, string> = {};
            const muscleMap: Record<string, string> = {};
            const mediaMap: Record<string, { id?: string; imageUrl?: string; videoEmbed?: string; muscleGroup?: string; ajustes?: string[] | null }> = {};
            for (const name of uniqueNames) {
              const match = findBestExerciseMatch(name, dbExercises);
              if (match?.imagem_url) imgMap[name] = match.imagem_url;
              if (match?.grupo_muscular) muscleMap[name] = match.grupo_muscular;
              if (match) {
                mediaMap[name] = {
                  id: match.id,
                  imageUrl: match.imagem_url || undefined,
                  videoEmbed: match.video_embed || undefined,
                  muscleGroup: match.grupo_muscular || undefined,
                  ajustes: match.ajustes ?? null,
                };
              }
            }
            setExerciseImages(imgMap);
            setExerciseMuscles(muscleMap);
            setExerciseMedia(mediaMap);
          }
        }
      }

      if (dieta) {
        setDietTitle(dieta.titulo);
        const sections = parseSections(dieta.conteudo);

        setDietSections(sections);
        const allMeals = sections.flatMap(s => s.meals ?? []);
        setMeals(allMeals);

        // Structured publicada: o cardápio de HOJE vem de conteudo_json.days.
        const canonical = parseDietPlanLoose((dieta as any).conteudo_json);
        if (isStructuredPublishedDiet(canonical, (dieta as any).is_draft)) {
          const today = getStructuredDayDisplay(
            canonical,
            (dieta as any).protocols,
            STUDENT_WEEKDAY_KEYS[todayWeekdayIndex()],
          );
          setStructuredTodayMeals(today?.meals ?? null);
          setTodayCarbLabel(today?.carbLabel ?? null);
        } else {
          setStructuredTodayMeals(null);
          setTodayCarbLabel(null);
        }
      }

      const tabataOpts = tabataChoiceOptions(((tabata as any[]) ?? []) as { id: string; titulo: string | null; created_at: string; conteudo: string | null }[]);
      setTabataOptions(tabataOpts);
      setTabataConteudo(tabataOpts[0]?.plan.conteudo || null);
      setTabataPlanId(tabataOpts[0]?.plan.id ?? null);
      setCardioConteudo(cardio?.conteudo || null);
      setCardioPlanId((cardio as any)?.id ?? null);
    } catch (error) {
      console.error("Erro ao carregar dados:", error);
    } finally {
      setLoadingData(false);
    }
  }, [user, trackEvent]);

  // Efeito para o tempo mínimo do skeleton (Garante que apareça por pelo menos 1.2s para evitar "piscar")
  useEffect(() => {
    const timer = setTimeout(() => setMinLoadingDone(true), 1200);
    
    // Segurança: se em 6 segundos ainda estiver no skeleton, força a saída
    const safetyTimer = setTimeout(() => {
      setLoadingData(false);
      setMinLoadingDone(true);
    }, 6000);

    return () => {
      clearTimeout(timer);
      clearTimeout(safetyTimer);
    };
  }, []);

  useEffect(() => {
    if (user && !loadDataRef.current) {
      loadDataRef.current = true;
      loadData();
      trackEvent('app_opened');
    }
  }, [user, trackEvent, loadData]);

  const firstName = profile?.nome?.split(' ')[0] || '';
  const greeting = (() => {
    const h = new Date().getHours();
    if (h < 12) return 'Bom dia';
    if (h < 18) return 'Boa tarde';
    return 'Boa noite';
  })();

  // Compute today's meal count + day index (same logic as MinhasDietas)
  const { todayMealCount, todayDayIndex } = useMemo(() => {
    const mealSections = dietSections.filter(s => s.type === 'meal' && s.meals && s.meals.length > 0);
    if (mealSections.length <= 1) {
      const count = dietSections.filter(s => s.type === 'meal' && s.meals).flatMap(s => s.meals!).length;
      return { todayMealCount: count, todayDayIndex: 0 };
    }
    const dayIndex = (new Date().getDay() + 6) % 7 % mealSections.length;
    return { todayMealCount: mealSections[dayIndex]?.meals?.length ?? 0, todayDayIndex: dayIndex };
  }, [dietSections]);

  const completedTodayMealsCount = useMemo(() => {
    if (todayMealCount <= 0) return 0;
    return [...new Set(tracking.meals_completed)]
      .map((k) => Number(k))
      .filter((k) => {
        if (!Number.isInteger(k) || k < 0) return false;
        // Back-compat: legacy plain indices (< 1000 and no day encoding) count as today.
        if (k < 1000) return k < todayMealCount;
        return Math.floor(k / 1000) === todayDayIndex && (k % 1000) < todayMealCount;
      }).length;
  }, [tracking.meals_completed, todayMealCount, todayDayIndex]);

  // Today's training - ONLY match by weekday name. If today isn't a training day, return undefined (rest day).
  const todayTraining = useMemo(() => {
    if (trainingDays.length === 0) return undefined;
    const jsDay = new Date().getDay(); // 0=Sun
    const todayNames = jsDay === 0 ? ['domingo'] : jsDay === 1 ? ['segunda'] : jsDay === 2 ? ['terca', 'terça'] : jsDay === 3 ? ['quarta'] : jsDay === 4 ? ['quinta'] : jsDay === 5 ? ['sexta'] : ['sabado', 'sábado'];
    // Dia sem exercícios = descanso.
    return trainingDays.find(d => (d?.exercises?.length ?? 0) > 0 && todayNames.some(n => String(d?.day || '').toLowerCase().includes(n)));
  }, [trainingDays]);

  // Card "Hoje": sessão em andamento (de qualquer dia) tem prioridade.
  const homeTrainingCard = resolveHomeTrainingCard({
    activeSession,
    todayTraining,
    trainingDays,
  });

  // Detecta se hoje é dia de treino agendado (match real pelo nome do dia)
  useEffect(() => {
    if (trainingDays.length === 0) {
      setIsTrainingDay(false);
      return;
    }
    const jsDay = new Date().getDay();
    const todayNames = jsDay === 0 ? ['domingo'] : jsDay === 1 ? ['segunda'] : jsDay === 2 ? ['terca', 'terça'] : jsDay === 3 ? ['quarta'] : jsDay === 4 ? ['quinta'] : jsDay === 5 ? ['sexta'] : ['sabado', 'sábado'];
    setIsTrainingDay(trainingDays.some(d => todayNames.some(n => d.day.toLowerCase().includes(n))));
  }, [trainingDays]);


  // Pick an exercise image from today's training
  const todayHeroImage = useMemo(() => {
    const list = (todayTraining?.exercises || []).filter((e) => typeof e?.exercise === 'string' && e.exercise.trim());
    if (list.length === 0) return workoutHero;
    // Skip first 2 exercises (usually mobility), start from 3rd
    const startIndex = Math.max(0, Math.min(2, list.length - 1));
    for (let i = startIndex; i < list.length; i++) {
      const key = list[i].exercise.toUpperCase().trim();
      if (exerciseImages[key]) return exerciseImages[key];
    }
    // Fallback: try any exercise
    for (const ex of list) {
      const key = ex.exercise.toUpperCase().trim();
      if (exerciseImages[key]) return exerciseImages[key];
    }
    return workoutHero;
  }, [todayTraining, exerciseImages]);

  // Main muscle groups for today's training
  const todayMuscleGroups = useMemo(() => {
    const list = (todayTraining?.exercises || []).filter((e) => typeof e?.exercise === 'string' && e.exercise.trim());
    if (list.length === 0) return '';
    const groups: string[] = [];
    const startIndex = Math.max(0, Math.min(2, list.length - 1));
    for (let i = startIndex; i < list.length; i++) {
      const key = list[i].exercise.toUpperCase().trim();
      const muscle = exerciseMuscles[key];
      if (muscle && !groups.includes(muscle)) groups.push(muscle);
    }
    return groups.slice(0, 3).join(' • ');
  }, [todayTraining, exerciseMuscles]);
  // Treino provisório: foto e grupos musculares iguais ao card do treino de hoje.
  const provisionalHeroImage = useMemo(() => {
    for (const ex of provisional?.exercises ?? []) {
      const img = exerciseImages[String(ex?.exercise || '').toUpperCase().trim()];
      if (img) return img;
    }
    return workoutHero;
  }, [provisional, exerciseImages]);
  const provisionalMuscleGroups = useMemo(() => {
    const groups: string[] = [];
    for (const ex of provisional?.exercises ?? []) {
      const m = exerciseMuscles[String(ex?.exercise || '').toUpperCase().trim()];
      if (m && !groups.includes(m)) groups.push(m);
    }
    return groups.slice(0, 4).join(' • ');
  }, [provisional, exerciseMuscles]);
  // Contagem regressiva e expiração à meia-noite.
  useEffect(() => {
    if (!provisional) return;
    const t = window.setInterval(() => {
      if (provisional.expiresAt.getTime() <= Date.now()) setProvisional(null);
      else setProvisionalTick((n) => n + 1);
    }, 30000);
    return () => window.clearInterval(t);
  }, [provisional]);

  // O skeleton agora aparece se os dados ainda estiverem carregando OU se o tempo mínimo não passou
  // E removemos o sessionStorage para que apareça sempre que voltar à home
  const showSkeleton = loadingData || loadingTracking || !minLoadingDone;

  if (showSkeleton) {
    return (
      <AppLayout>
        <div className="space-y-5">
          <div className="flex items-center gap-3">
            <Skeleton className="h-12 w-12 rounded-full" />
            <div className="space-y-1.5">
              <Skeleton className="h-3 w-16" />
              <Skeleton className="h-5 w-32" />
            </div>
          </div>
          <Card className="glass-card-solid overflow-hidden">
            <Skeleton className="h-40 w-full rounded-none" />
          </Card>
          <Skeleton className="h-24 rounded-xl" />
          <div className="grid grid-cols-3 gap-3">
            <Skeleton className="h-24 rounded-xl" />
            <Skeleton className="h-24 rounded-xl" />
            <Skeleton className="h-24 rounded-xl" />
          </div>
          <Skeleton className="h-16 rounded-xl" />
        </div>
      </AppLayout>
    );
  }

  return (
    <AppLayout>
      <div className="space-y-5 animate-fade-in">
        {/* Welcome Header */}

        <div className="flex items-center gap-3">
          <div className="h-12 w-12 rounded-full bg-primary/20 flex items-center justify-center">
            <span className="text-primary font-bold text-lg">{firstName?.[0]?.toUpperCase() || '?'}</span>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">{greeting},</p>
            <h1 className="text-lg font-bold text-foreground">{profile?.nome || 'Aluno'}</h1>
          </div>
        </div>


        {/* Today's Training + Cardio + TABATA (carrossel horizontal) */}
        <HomeCardsCarousel>
          {activeTabata && homeTrainingCard.mode !== 'active' ? (
            <TabataEmAndamentoCard key="tabata-ativo" snapshot={activeTabata} onDiscard={discardActiveTabata} />
          ) : null}
          {homeTrainingCard.mode === 'active' ? (
            <Card
              key="treino"
              className="glass-card-solid overflow-hidden ring-2 ring-primary/60 shadow-lg shadow-primary/10"
            >
              <div className="hero-card-media h-40">
                <img src={todayHeroImage} alt="Treino em andamento" className="hero-card-img" />
                <div className="hero-card-gradient absolute inset-0 bg-gradient-to-t from-card via-card/60 to-transparent" />
                <div className="absolute top-3 left-3 flex items-center gap-1.5 bg-primary/90 backdrop-blur rounded-full px-2.5 py-1">
                  <span className="h-1.5 w-1.5 rounded-full bg-primary-foreground animate-pulse" />
                  <span className="text-[10px] font-bold uppercase tracking-wider text-primary-foreground">Em andamento</span>
                </div>
                <div className="absolute bottom-0 left-0 right-0 p-4">
                  <p className="text-[10px] uppercase tracking-widest text-primary font-semibold" data-testid="home-active-workout-title">
                    {homeTrainingCard.title}
                  </p>
                  <h3 className="text-base font-bold text-foreground mt-0.5 uppercase">Treino de {homeTrainingCard.dayLabel}</h3>
                  <p className="text-xs text-primary font-mono font-bold mt-0.5 tabular-nums">⏱ {formatActiveElapsed(activeElapsed)}</p>
                </div>
              </div>
              <CardContent className="p-3 flex gap-2">
                <Button className="flex-1" onClick={() => navigate('/treino-execucao')}>
                  <Play className="h-4 w-4 mr-1" /> Continuar
                </Button>
                <Button variant="outline" className="flex-1" onClick={() => setConfirmCancelOpen(true)}>
                  <X className="h-4 w-4 mr-1" /> Cancelar treino
                </Button>
              </CardContent>
            </Card>
          ) : provisional ? (
            <Card
              key="treino"
              data-testid="home-provisional-card"
              className="glass-card-solid overflow-hidden cursor-pointer group"
              onClick={() => {
                navigate('/treino-preview', {
                  state: {
                    exercises: provisional.exercises,
                    dayName: provisional.day,
                    exerciseMedia,
                    planId: provisional.id,
                    provisional: { expiresAt: provisional.expiresAt.toISOString(), origins: provisional.origins },
                  },
                });
              }}
            >
                <div className="hero-card-media h-40">
                  <img src={provisionalHeroImage} alt="Treino provisório" className="hero-card-img" />
                  <div className="hero-card-gradient absolute inset-0 bg-gradient-to-t from-card via-card/60 to-transparent" />
                  <div className="absolute top-3 left-3 flex items-center gap-1.5 bg-primary/90 backdrop-blur rounded-full px-2.5 py-1">
                    <span className="h-1.5 w-1.5 rounded-full bg-primary-foreground" />
                    <span className="text-[10px] font-bold uppercase tracking-wider text-primary-foreground">Treino provisório</span>
                  </div>
                  <div className="absolute top-3 right-3 flex items-center gap-1 bg-background/80 backdrop-blur border border-primary/40 rounded-full px-2.5 py-1">
                    <Clock className="h-3 w-3 text-primary" />
                    <span className="text-[11px] font-bold text-primary tabular-nums">Expira em {formatExpiresIn(provisional.expiresAt)}</span>
                  </div>
                  <div className="absolute bottom-0 left-0 right-0 p-4">
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-[10px] uppercase tracking-widest text-primary font-semibold">{provisional.day}</p>
                        <h3 className="text-base font-bold text-foreground mt-0.5 uppercase">Treino provisório</h3>
                        {provisionalMuscleGroups && (
                          <p className="text-[10px] text-primary/80 font-medium mt-0.5">{provisionalMuscleGroups}</p>
                        )}
                        <p className="text-xs text-muted-foreground mt-0.5">{provisional.exercises.length} exercícios</p>
                      </div>
                      <div className="h-12 w-12 rounded-full bg-primary flex items-center justify-center shadow-lg">
                        <Play className="h-5 w-5 text-primary-foreground ml-0.5" />
                      </div>
                    </div>
                  </div>
               </div>
             </Card>
          ) : todayTraining ? (
            <Card
              key="treino"
              className="glass-card-solid overflow-hidden cursor-pointer group"
              onClick={() => {
                navigate('/treino-preview', {
                  state: {
                    exercises: todayTraining.exercises,
                    dayName: todayTraining.day,
                    exerciseMedia,
                  },
                });
              }}
            >
                <div className="hero-card-media h-40">
                  <img
                    src={todayHeroImage}
                    alt="Treino do dia"
                    className="hero-card-img"
                  />
                  <div className="hero-card-gradient absolute inset-0 bg-gradient-to-t from-card via-card/60 to-transparent" />
                  <div className="absolute bottom-0 left-0 right-0 p-4">
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-[10px] uppercase tracking-widest text-primary font-semibold">{todayTraining.day}</p>
                        <h3 className="text-base font-bold text-foreground mt-0.5 uppercase">Treino de Hoje</h3>
                        {todayMuscleGroups && (
                          <p className="text-[10px] text-primary/80 font-medium mt-0.5">{todayMuscleGroups}</p>
                        )}
                        <p className="text-xs text-muted-foreground mt-0.5">{todayTraining.exercises.length} exercícios</p>
                      </div>
                      <div className="h-12 w-12 rounded-full bg-primary flex items-center justify-center shadow-lg">
                        <Play className="h-5 w-5 text-primary-foreground ml-0.5" />
                      </div>
                    </div>
                  </div>
               </div>
             </Card>
          ) : null}

          {activeCardio ? (
            <CardioEmAndamentoCard key="cardio-ativo" snapshot={activeCardio} onDiscard={discardActiveCardio} />
          ) : cardioConteudo ? <CardioDoDiaCard key="cardio" conteudo={cardioConteudo} planId={cardioPlanId} /> : null}

          {activeTabata && homeTrainingCard.mode === 'active' ? (
            <TabataEmAndamentoCard key="tabata-ativo" snapshot={activeTabata} onDiscard={discardActiveTabata} />
          ) : null}
          {cyclingPlan ? <CiclismoDoDiaCard key="ciclismo" plan={cyclingPlan} /> : null}
          {tabataConteudo && !activeTabata ? <TabataDoDiaCard key="tabata" conteudo={tabataConteudo} planId={tabataPlanId} options={tabataOptions} /> : null}
        </HomeCardsCarousel>

        {/* Rest day card - when student has a training plan but today is not a scheduled training day */}
        {!todayTraining && !provisional && !activeSession && trainingDays.length > 0 && (
          <Card className="glass-card-solid overflow-hidden">
            <CardContent className="p-5 flex items-center gap-4">
              <div className="h-14 w-14 rounded-full bg-primary/15 flex items-center justify-center shrink-0">
                <span className="text-2xl">🛌</span>
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-[10px] uppercase tracking-widest text-primary font-semibold">Hoje</p>
                <h3 className="text-base font-bold text-foreground mt-0.5 uppercase">Dia de Descanso</h3>
                <p className="text-xs text-muted-foreground mt-1">Sem treino programado para hoje. Aproveite para recuperar! 💪</p>
              </div>
            </CardContent>
          </Card>
        )}



        {/* Diet Summary */}
        {(meals.length > 0 || (structuredTodayMeals?.length ?? 0) > 0) && (
          <DietPlanCard sections={dietSections} structuredTodayMeals={structuredTodayMeals ?? undefined} carbLabel={todayCarbLabel} />
        )}

        {/* Dashboard Cards */}
        <div className="grid grid-cols-3 gap-3">
          <WeeklyRoutineCard
            completedThisWeek={weeklyWorkouts}
            totalDays={trainingDays.length}
            completedToday={tracking.workout_completed}
          />
          <WaterIntakeCard
            currentMl={waterCurrentMl}
            targetMl={waterTargetMl}
            glasses={tracking.water_glasses}
            goal={waterGoalGlasses}
            isTrainingDay={isTrainingDay}
            onAdd={addWater}
            onRemove={removeWater}
          />
          <MealsCompletedCard
            completed={completedTodayMealsCount}
            total={todayMealCount}
          />
        </div>

        {user && <YearRecapCard studentId={user.id} isAdmin={isAdmin} />}
        {user && <XpLevelCard studentId={user.id} />}

        {/* Evolução de peso + check-in de 15 dias */}
        {user && <StudentWeightCard studentId={user.id} />}

        {/* No plans message */}
        {trainingDays.length === 0 && meals.length === 0 && (
          <Card className="glass-card-solid">
            <CardContent className="p-6 text-center">
              <Dumbbell className="h-10 w-10 text-muted-foreground mx-auto mb-3" />
              <p className="text-sm text-muted-foreground">
                Nenhum treino ou dieta disponível ainda.
              </p>
              <p className="text-xs text-muted-foreground mt-1">
                Seu consultor preparará seu plano em breve!
              </p>
            </CardContent>
          </Card>
        )}

        {/* Quick access to assessments */}
        <Card
          className="glass-card-solid cursor-pointer hover:bg-secondary/50 transition-colors"
          onClick={() => navigate('/minhas-avaliacoes')}
        >
          <CardContent className="p-4 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <ClipboardList className="h-5 w-5 text-primary" />
              <div>
                <p className="text-sm font-medium">Minhas Avaliações</p>
                <p className="text-xs text-muted-foreground">{assessmentCount} avaliação(ões) realizada(s)</p>
              </div>
            </div>
            <ChevronRight className="h-4 w-4 text-muted-foreground" />
          </CardContent>
        </Card>
        {/* Sheet de histórico de cargas */}
        {user && (
          <ExerciseLoadHistorySheet
            open={!!historyExercise}
            onOpenChange={(v) => { if (!v) setHistoryExercise(null); }}
            studentId={user.id}
            exerciseName={historyExercise || ''}
          />
        )}
      </div>
      <CancelWorkoutDialog
        open={confirmCancelOpen}
        dayName={activeSession?.day_name ?? null}
        onOpenChange={setConfirmCancelOpen}
        onConfirm={handleCancelActiveSession}
      />
    </AppLayout>
  );
};

export default MinhaArea;
