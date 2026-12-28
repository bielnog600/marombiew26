import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import type { ParsedExercise } from '@/lib/trainingResultParser';
import { methodParameters, methodPatch, methodSummary, seriesMethod, type MethodParameters, type SeriesMethod } from '@/lib/workoutExecutionMethods';
import { pyramidPatch, pyramidType } from '@/lib/workoutPyramid';
import { isLadder, ladderParams, ladderPatch } from '@/lib/workoutLadder';

export function WorkoutMethodEditor({ exercise, onChange }: { exercise: ParsedExercise; onChange: (patch: Partial<ParsedExercise>) => void }) {
  const method = seriesMethod(exercise), params = methodParameters(exercise);
  const pyramid = pyramidType(exercise);
  const ladder = isLadder(exercise);
  const update = (key: keyof MethodParameters, value: number | string) => onChange(methodPatch(method, { ...params, [key]: value }));
  const number = (key: keyof MethodParameters, label: string, min: number, max: number) => (
    <label className="text-xs text-muted-foreground space-y-1" key={key}>{label}
      <Input aria-label={label} type="number" min={min} max={max} value={params[key]} onChange={e => update(key, Math.min(max, Math.max(min, Number(e.target.value))))} className="h-8" />
    </label>
  );
  return <div className="space-y-2">
    <Select value={ladder ? 'escada' : pyramid ? 'piramide' : method} onValueChange={v => onChange(v === 'piramide' ? pyramidPatch(exercise, 'crescente') : v === 'escada' ? ladderPatch(exercise) : { ...methodPatch(v as SeriesMethod), ...(ladder ? { setScheme: undefined, series: '3', series2: '', reps: '8-10' } : {}) })}>
      <SelectTrigger aria-label="Método" className="h-8 text-xs"><SelectValue /></SelectTrigger>
      <SelectContent>{[['nenhum', 'Sem método'], ['dropset', 'Drop set'], ['restpause', 'Rest-pause'], ['cluster', 'Cluster'], ['piramide', 'Pirâmide'], ['escada', 'Escada 3/7']].map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectContent>
    </Select>
    {ladder && <>
      <Select value={String(ladderParams(exercise).rodadas)} onValueChange={v => onChange(ladderPatch(exercise, Number(v)))}>
        <SelectTrigger aria-label="Rodadas da escada" className="h-8 text-xs"><SelectValue /></SelectTrigger>
        <SelectContent>{[1, 2, 3].map(n => <SelectItem key={n} value={String(n)}>{n === 1 ? '1 escada (3→7)' : `${n} escadas (3→7), 2 min 30s entre elas`}</SelectItem>)}</SelectContent>
      </Select>
      <p className="text-xs text-primary">{methodSummary(exercise)}</p>
    </>}
    {pyramid && <>
      <Select value={pyramid} onValueChange={v => onChange(pyramidPatch(exercise, v as 'crescente' | 'decrescente'))}>
        <SelectTrigger aria-label="Tipo de pirâmide" className="h-8 text-xs"><SelectValue /></SelectTrigger>
        <SelectContent><SelectItem value="crescente">Crescente</SelectItem><SelectItem value="decrescente">Decrescente</SelectItem></SelectContent>
      </Select>
      <p className="text-xs text-primary">{methodSummary(exercise)}</p>
    </>}
    {!pyramid && !ladder && method !== 'nenhum' && <>
      <Select value={params.aplicar} onValueChange={v => update('aplicar', v)}>
        <SelectTrigger aria-label="Aplicar em" className="h-8 text-xs"><SelectValue /></SelectTrigger>
        <SelectContent><SelectItem value="ultima">Última série</SelectItem><SelectItem value="todas">Todas as séries</SelectItem></SelectContent>
      </Select>
      <div className="grid grid-cols-2 gap-2">
        {method === 'dropset' && <>{number('drops', 'Número de drops', 1, 3)}{number('reducao_pct', 'Redução de carga (%)', 1, 90)}</>}
        {method === 'restpause' && <>{number('minis', 'Mini-séries', 1, 5)}{number('pausa_s', 'Pausa interna (s)', 10, 20)}</>}
        {method === 'cluster' && <>{number('blocos', 'Blocos por série', 2, 6)}{number('reps_bloco', 'Reps por bloco', 1, 20)}{number('pausa_s', 'Pausa interna (s)', 15, 30)}</>}
      </div>
      <p className="text-xs text-primary">{methodSummary(exercise)}</p>
    </>}
  </div>;
}