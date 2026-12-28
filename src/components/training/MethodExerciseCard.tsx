import { finalWorkingSetIndex } from '@/lib/finalWorkingSetRir';
import { buildSetPlan } from '@/lib/setPlanBuilder';
import { restAfterSet } from '@/lib/setTypeRest';
import { normalizePlanSetType } from '@/lib/setTypes';
import { setTypeContexts, studentWeightPlaceholder, workSetRecommendedLoad } from '@/lib/studentExerciseLoadPresentation';
import { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import type { ParsedExercise } from '@/lib/trainingResultParser';
import type { MethodSetEntry } from '@/lib/workoutExecutionMethods';
import { methodSummary } from '@/lib/workoutExecutionMethods';
import { useWorkoutGroupFlow, type GroupPause } from '@/hooks/useWorkoutGroupFlow';
import { WorkoutGroupTabs } from './WorkoutGroupTabs';
import { GroupFinishedOverlay, GroupTransitionOverlay } from './GroupTransitionOverlay';
import { MethodSetRows } from './MethodSetRows';
import { getRecommendationFor, targetLoadForSet, type ProgressionSnapshot } from '@/lib/sessionProgression';
import { findBestExerciseMatch } from '@/lib/exerciseMatcher';
import { ProgressionHintCard } from './ProgressionHintCard';
import { ExerciseLoadHistorySheet } from './ExerciseLoadHistorySheet';
import { parsePauseSeconds } from './TrainerLogSheetUtils';
import { useInlineWorkoutRest } from '@/hooks/useInlineWorkoutRest';
import { RestOffscreenIndicator } from './WorkoutSetCard';
import { splitRecognitionReps } from '@/lib/exerciseVideoSrc';
import { ExerciseMediaFrame } from './ExerciseMediaFrame';
import { SessionVariationButton } from './SessionVariationButton';

export function MethodExerciseCard({ exercises, indices, sets, onChange, onComplete, media, snapshot, studentId, savedPause, onPauseChange, inlineRest: sharedRest, embedded, headerActions, editPanel, onToggleVariation }: {
  exercises: ParsedExercise[]; indices: number[]; sets: Record<number, MethodSetEntry[]>;
  onChange: (exIndex: number, setIndex: number, entry: MethodSetEntry) => void;
  onComplete: (exIndex: number, setIndex: number, entry: MethodSetEntry) => void;
  media: Array<{ nome: string; imagem_url?: string | null; imagem_loop_url?: string | null; video_embed?: string | null }>;
  snapshot?: ProgressionSnapshot | null; studentId: string;
  savedPause?: GroupPause | null; onPauseChange?: (pause: GroupPause | null) => void;
  inlineRest?: ReturnType<typeof useInlineWorkoutRest>;
  /** Dentro do ExerciseLogCard: omite cabeçalho, vídeo e dica (já exibidos pelo card). */
  embedded?: boolean;
  /** Só no Modo Treino admin: ações extras no cabeçalho (ex.: "Editar grupo"). */
  headerActions?: React.ReactNode;
  /** Só no Modo Treino admin: painel de edição do grupo, abaixo do cabeçalho. */
  editPanel?: React.ReactNode;
  /** Só no Modo Treino admin: troca o exercício atual do grupo pela variação do plano (só na sessão). */
  onToggleVariation?: (exIndex: number) => void;
}) {
  const [current, setCurrent] = useState(() => {
    const pending = indices.flatMap(idx => (sets[idx] ?? []).flatMap((row, i) => !row.completed ? [i] : [])).sort((a, b) => a - b)[0];
    return indices.find(idx => !sets[idx]?.[pending ?? 0]?.completed) ?? indices[0];
  });
  const select = useCallback((index: number) => setCurrent(index), []);
  const flow = useWorkoutGroupFlow(exercises, current, select, savedPause, onPauseChange);
  const localRest = useInlineWorkoutRest();
  const inlineRest = sharedRest ?? localRest;
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(timer);
  }, []);
  // "Superset concluído ✓" por 2s no Modo Treino (admin permanece no card).
  useEffect(() => {
    if (!flow.finished) return;
    const t = window.setTimeout(() => flow.dismissFinished(), 2000);
    return () => window.clearTimeout(t);
  }, [flow.finished]);
  const [historyOpen, setHistoryOpen] = useState(false);
  useEffect(() => { if (!indices.includes(current)) setCurrent(indices[0]); }, [indices.join(',')]);
  const ex = exercises[current];
  if (!ex) return null;
  const rows = sets[current] ?? [];
  const matched = findBestExerciseMatch(ex.exercise, media.map((item, i) => ({ ...item, id: String(i) })));
  const recommendation = getRecommendationFor(snapshot ?? null, ex.exercise);
  const complete = (index: number, entry: MethodSetEntry) => {
    onComplete(current, index, entry);
    const nextRows = [...rows]; nextRows[index] = entry;
    const b = exercises[indices[1] ?? current];
    const rest = parsePauseSeconds(b?.pause);
    if (!flow.complete(index, { ...sets, [current]: nextRows }, rest)) {
      // Fora de grupo (método numa série só): descanso pelo tipo da série confirmada.
      const typed = indices.length === 2 ? { seconds: rest, label: null } : restAfterSet({ setTypes: buildSetPlan(ex.series, ex.series2, ex.reps, ex.setScheme).map((p) => p.type), setIndex: index, planPauseSeconds: rest, method: ex.method });
      inlineRest.start(typed.seconds, current, index, typed.label);
    }
  };
  const displayedPause = indices.length === 2 ? flow.pause ?? savedPause : null;
  return <div className={embedded ? "space-y-3" : "rounded-lg border border-primary/40 bg-card p-3 space-y-3"}>
    <WorkoutGroupTabs exercises={exercises} indices={indices} currentIndex={current} sets={sets} onSelect={select} />
    {!embedded && <>
    <div className="flex items-start gap-3">
      {matched?.imagem_url && <img src={matched.imagem_url} alt={ex.exercise} className="h-16 w-16 rounded-md object-cover shrink-0" />}
      <div className="min-w-0 flex-1"><p className="font-semibold text-sm">{ex.exercise}</p><p className="text-xs text-muted-foreground">{rows.length} séries × {ex.reps}{ex.rir ? ` · RIR ${ex.rir}` : ''}</p><p className="text-xs text-primary">{methodSummary(ex)}</p></div>
      <Button size="sm" variant="outline" onClick={() => setHistoryOpen(true)}>Cargas</Button>
      {headerActions}
    </div>
    {onToggleVariation && <SessionVariationButton ex={ex} onToggle={() => onToggleVariation(current)} />}
    {editPanel}
    <ExerciseMediaFrame embed={matched?.video_embed} imageUrl={matched?.imagem_url} loopUrl={matched?.imagem_loop_url} alt={ex.exercise} />
    {(recommendation || ex.targetLoadKg || ex.targetLoadPerSet) && <ProgressionHintCard recommendation={recommendation} targetLoad={{ kg: ex.targetLoadKg, perSet: ex.targetLoadPerSet, note: ex.targetLoadNote }} setTypes={buildSetPlan(ex.series, ex.series2, ex.reps, ex.setScheme).map((p) => p.type)} exerciseName={ex.exercise} variant="compact" />}
    </>}
    {displayedPause && indices.length === 2 && (() => {
      const pause: GroupPause = {
        kind: 'rest', setIndex: 0,
        total: Math.max(1, Math.ceil((displayedPause.until - now) / 1000)),
        ...displayedPause,
      };
      const target = exercises[pause.nextIndex];
      const isBiset = exercises[indices[0]]?.tipo_grupo === 'biset';
      const isSwap = pause.kind === 'swap';
      const matchedTarget = target ? findBestExerciseMatch(target.exercise, media.map((item, i) => ({ ...item, id: String(i) }))) : null;
      return <GroupTransitionOverlay
        groupLabel={isBiset ? 'BI-SET' : 'SUPERSET'}
        pause={pause}
        remaining={Math.max(0, Math.ceil((pause.until - now) / 1000))}
        title={isSwap ? `Agora: ${target?.ordem_grupo ?? 'B'} — ${target?.exercise ?? ''}` : `Descanso do ${isBiset ? 'bi-set' : 'superset'}`}
        subtitle={isSwap
          ? `Série ${pause.setIndex + 1} · alvo ${target?.reps ?? ''} reps`
          : `Próximo: ${target?.ordem_grupo ?? 'A'} — ${target?.exercise ?? ''} · Série ${pause.setIndex + 1}`}
        thumbnail={matchedTarget?.imagem_url ?? null}
        onSkip={flow.skip}
        onAdd={flow.adjust}
      />;
    })()}
    {flow.finished && <GroupFinishedOverlay label={flow.finished} />}
    {rows.map((row, index) => {
      const plannedTypes = buildSetPlan(ex.series, ex.series2, ex.reps, ex.setScheme).map((p) => p.type);
      const setType = normalizePlanSetType(plannedTypes[index]);
      const isRecognition = ex.setScheme?.sets[index]?.set_type === 'recognition' || (Number(ex.series2) > 0 && index < Number(ex.series));
      // Trabalho mantém a sugestão atual; aquecimento/preparatória/reconhecimento recebem a % da carga de trabalho.
      // Mesma carga em todas as séries de trabalho (pirâmide: a da própria série), nunca por posição da sessão anterior.
      const workPlaceholder = String(targetLoadForSet(ex.targetLoadPerSet, index + 1) ?? ex.targetLoadKg ?? workSetRecommendedLoad(recommendation ?? null, setTypeContexts(plannedTypes, ex.exercise)[index]?.workOrdinal, index + 1) ?? recommendation?.recommendedLoadKg ?? 'kg');
      const weightPlaceholder = setType === 'work' && !isRecognition
        ? workPlaceholder
        : studentWeightPlaceholder(index + 1, [], { kg: ex.targetLoadKg, perSet: ex.targetLoadPerSet }, recommendation ?? null, setTypeContexts(plannedTypes, ex.exercise)[index] ?? { type: 'recognition', exerciseName: ex.exercise });
      const split = splitRecognitionReps(ex.reps);
      const schemeReps = ex.setScheme?.sets[index]?.target_reps;
      const targetReps = schemeReps && !schemeReps.includes('+') ? schemeReps : (isRecognition ? split.recognition : split.work);
      return <MethodSetRows key={index} exercise={ex} set={row} index={index} count={rows.length} finalWork={index === finalWorkingSetIndex(rows.map((_, i) => buildSetPlan(ex.series, ex.series2, ex.reps, ex.setScheme)[i]?.type ?? 'work'))} restPresentation={indices.length === 2 ? undefined : { exIdx: current, rest: inlineRest.rest, completion: inlineRest.completion, next: !inlineRest.rest && index === rows.findIndex(r => !r.completed), onAdd: inlineRest.adjust, onSkip: () => inlineRest.skip() }} disabled={!!displayedPause || (indices.length === 2 && !row.completed && indices.some(idx => sets[idx]?.slice(0, index).some(prior => !prior.completed)))} targetReps={targetReps} recognition={isRecognition} setType={isRecognition ? 'recognition' : setType} weightPlaceholder={weightPlaceholder} onChange={entry => onChange(current, index, entry)} onComplete={entry => complete(index, entry)} />;
    })}
    {!sharedRest && <RestOffscreenIndicator rest={inlineRest.rest} />}
    <ExerciseLoadHistorySheet open={historyOpen} onOpenChange={setHistoryOpen} studentId={studentId} exerciseName={ex.exercise} />
  </div>;
}