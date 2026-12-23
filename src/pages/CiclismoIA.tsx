import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import AppLayout from '@/components/AppLayout';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { supabase } from '@/integrations/supabase/client';
import { ArrowLeft, Bike, Loader2, Plus, Save, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { generateCyclingPlan, PHASE_COLOR, WEEKDAY_SHORT, parseKey } from '@/lib/cycling/periodize';
import { blockTargetText } from '@/lib/cycling/protocol';
import { blockMinutes } from '@/lib/cycling/bank';
import { ftpFrom20, ftpFromRamp, vo2FromRamp, wPerKg, zoneTable } from '@/lib/cycling/zones';
import { CYCLING_TIPO, cyclingPlanMarkdown } from '@/lib/cycling/storage';
import type {
  CyclingAthlete, CyclingEvent, CyclingLevel, CyclingMetric, CyclingModality, CyclingModel, CyclingPlan, EventPriority,
} from '@/lib/cycling/types';

const MODALITIES: [CyclingModality, string][] = [
  ['mtb_xco', 'MTB XCO'], ['estrada', 'Estrada'], ['gran_fondo', 'Gran fondo'], ['contra_relogio', 'Contra-relógio'], ['gravel', 'Gravel'], ['indoor', 'Bike de ginásio'],
];
const LEVELS: [CyclingLevel, string][] = [['iniciante', 'Iniciante'], ['amador', 'Amador competitivo'], ['elite', 'Elite']];
const METRICS: [CyclingMetric, string][] = [['potencia', 'Potenciômetro'], ['fc', 'Só FC'], ['rpe', 'Só esforço (RPE)']];
const MODELS: [CyclingModel, string][] = [['polarizado', 'Polarizado 80/20'], ['tradicional', 'Tradicional (Base → Build)'], ['blocos', 'Blocos']];

const num = (v: string) => { const n = Number(String(v).replace(',', '.')); return Number.isFinite(n) && n > 0 ? n : null; };
const todayKey = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const fmtDate = (k: string) => { const d = parseKey(k); return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`; };

type ChipVal = string | number;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function Chips({ options, value, onToggle, multi = false }: { options: [ChipVal, string][]; value: ChipVal | ChipVal[]; onToggle: (v: any) => void; multi?: boolean }) {
  const on = (v: ChipVal) => (multi ? (value as ChipVal[]).includes(v) : value === v);
  return (
    <div className="flex flex-wrap gap-1.5">
      {options.map(([v, l]) => (
        <button key={String(v)} type="button" onClick={() => onToggle(v)}
          className={cn('min-h-9 rounded-full border px-3 text-xs font-medium', on(v) ? 'border-primary bg-primary/10 text-primary' : 'border-border bg-card')}>
          {l}
        </button>
      ))}
    </div>
  );
}

const Field: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <div className="space-y-1"><Label className="text-xs text-muted-foreground">{label}</Label>{children}</div>
);

const CiclismoIA: React.FC = () => {
  const { studentId } = useParams();
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [modality, setModality] = useState<CyclingModality>('estrada');
  const [level, setLevel] = useState<CyclingLevel>('amador');
  const [metric, setMetric] = useState<CyclingMetric>('potencia');
  const [smart, setSmart] = useState(false);
  const [ftp, setFtp] = useState('');
  const [weight, setWeight] = useState('');
  const [hrMax, setHrMax] = useState('');
  const [lthr, setLthr] = useState('');
  const [hours, setHours] = useState('6');
  const [rideDays, setRideDays] = useState<number[]>([1, 3, 5, 6]);
  const [longDay, setLongDay] = useState(6);
  const [strength, setStrength] = useState<0 | 1 | 2>(2);
  const [model, setModel] = useState<CyclingModel>('polarizado');
  const [loadWeeks, setLoadWeeks] = useState<2 | 3>(3);
  const [taperDays, setTaperDays] = useState<7 | 10 | 14>(10);
  const [weeksNoRace, setWeeksNoRace] = useState('12');
  const [startDate, setStartDate] = useState(todayKey());
  const [events, setEvents] = useState<CyclingEvent[]>([]);
  const [test, setTest] = useState({ t20: '', map: '' });
  const [openWeek, setOpenWeek] = useState<number | null>(1);
  const [saving, setSaving] = useState(false);
  const [existingId, setExistingId] = useState<string | null>(null);

  useEffect(() => {
    if (!studentId) return;
    (async () => {
      const [{ data: prof }, { data: last }] = await Promise.all([
        supabase.from('profiles').select('nome').eq('user_id', studentId).maybeSingle(),
        supabase.from('ai_plans').select('id, conteudo_json').eq('student_id', studentId).eq('tipo', CYCLING_TIPO).order('created_at', { ascending: false }).limit(1).maybeSingle(),
      ]);
      setName((prof as any)?.nome ?? '');
      const p = (last as any)?.conteudo_json as CyclingPlan | undefined;
      if (p?.athlete) {
        // Reaproveita os dados do último plano para gerar o próximo.
        setExistingId((last as any).id);
        const a = p.athlete;
        setModality(a.modality); setLevel(a.level); setMetric(a.metric); setSmart(!!a.smartTrainer);
        setFtp(a.ftp ? String(a.ftp) : ''); setWeight(a.weightKg ? String(a.weightKg) : '');
        setHrMax(a.hrMax ? String(a.hrMax) : ''); setLthr(a.lthr ? String(a.lthr) : '');
        setHours(String(a.hoursPerWeek)); setRideDays(a.rideDays); setLongDay(a.longDay); setStrength(a.strengthPerWeek);
        setModel(p.model.type); setLoadWeeks(p.model.loadWeeks); setTaperDays(p.model.taperDays);
        setEvents(p.events.filter((e) => e.date >= todayKey()));
      }
    })();
  }, [studentId]);

  const athlete: CyclingAthlete = useMemo(() => ({
    modality, level, metric, smartTrainer: smart,
    ftp: num(ftp), weightKg: num(weight), hrMax: num(hrMax), lthr: num(lthr),
    hoursPerWeek: num(hours) ?? 5, rideDays, longDay, strengthPerWeek: strength,
  }), [modality, level, metric, smart, ftp, weight, hrMax, lthr, hours, rideDays, longDay, strength]);

  const plan = useMemo(() => generateCyclingPlan({
    athlete, events: events.filter((e) => e.name.trim() && e.date),
    model: { type: model, loadWeeks, taperDays }, startDate, defaultWeeks: Math.min(30, Math.max(4, Number(weeksNoRace) || 12)),
  }), [athlete, events, model, loadWeeks, taperDays, startDate, weeksNoRace]);

  const maxTss = Math.max(1, ...plan.weeks.map((w) => w.tss));
  const testFtp = num(test.t20) ? ftpFrom20(num(test.t20)!) : num(test.map) ? ftpFromRamp(num(test.map)!) : null;

  const save = async () => {
    if (!studentId) return;
    setSaving(true);
    try {
      const { error } = await supabase.from('ai_plans').insert({
        student_id: studentId,
        tipo: CYCLING_TIPO,
        titulo: `Periodização de ciclismo — ${plan.weeks.length} semanas`,
        conteudo: cyclingPlanMarkdown(plan),
        conteudo_json: plan as any,
        is_draft: false,
      } as any);
      if (error) throw error;
      toast.success('Periodização salva. Já aparece no app do aluno.');
      navigate(`/alunos/${studentId}`);
    } catch (e: any) {
      toast.error('Não consegui salvar: ' + (e?.message || 'erro'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <AppLayout title="Ciclismo">
      <div className="max-w-6xl mx-auto space-y-4 pb-24">
        <div className="flex items-center gap-2">
          <Button variant="ghost" size="sm" onClick={() => navigate(-1)}><ArrowLeft className="h-4 w-4 mr-1" /> Voltar</Button>
          <div>
            <h1 className="text-xl font-bold flex items-center gap-2"><Bike className="h-5 w-5 text-primary" /> Periodização de ciclismo</h1>
            {name && <p className="text-xs text-muted-foreground">{name}{existingId ? ' · dados do plano anterior carregados' : ''}</p>}
          </div>
        </div>

        <div className="grid gap-4 lg:grid-cols-[420px_minmax(0,1fr)]">
          <div className="space-y-3">
            <Card className="glass-card"><CardContent className="p-4 space-y-3">
              <h3 className="font-semibold">1. Atleta</h3>
              <Field label="Modalidade"><Chips options={MODALITIES} value={modality} onToggle={setModality} /></Field>
              <Field label="Nível"><Chips options={LEVELS} value={level} onToggle={setLevel} /></Field>
              <Field label="Mede o treino por"><Chips options={METRICS} value={metric} onToggle={setMetric} /></Field>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={smart} onChange={(e) => setSmart(e.target.checked)} /> Tem rolo / smart trainer</label>
              <div className="grid grid-cols-2 gap-2">
                <Field label="FTP (W)"><Input inputMode="numeric" value={ftp} onChange={(e) => setFtp(e.target.value)} placeholder="ex.: 205" /></Field>
                <Field label="Peso (kg)"><Input inputMode="decimal" value={weight} onChange={(e) => setWeight(e.target.value)} /></Field>
                <Field label="FC máx"><Input inputMode="numeric" value={hrMax} onChange={(e) => setHrMax(e.target.value)} /></Field>
                <Field label="FC limiar"><Input inputMode="numeric" value={lthr} onChange={(e) => setLthr(e.target.value)} /></Field>
              </div>
              <div className="rounded-lg bg-muted/40 p-3 space-y-2">
                <p className="text-xs font-semibold">Calculadora de teste</p>
                <div className="grid grid-cols-2 gap-2">
                  <Field label="Média 20 min (W)"><Input inputMode="numeric" value={test.t20} onChange={(e) => setTest({ ...test, t20: e.target.value })} /></Field>
                  <Field label="Rampa: último minuto (W)"><Input inputMode="numeric" value={test.map} onChange={(e) => setTest({ ...test, map: e.target.value })} /></Field>
                </div>
                {testFtp && (
                  <div className="flex items-center justify-between gap-2 text-sm">
                    <span>FTP <b>{testFtp} W</b>{num(weight) ? ` · ${String(wPerKg(testFtp, num(weight)!)).replace('.', ',')} W/kg` : ''}{num(test.map) && num(weight) ? ` · VO₂máx ≈ ${vo2FromRamp(num(test.map)!, num(weight)!)}` : ''}</span>
                    <Button size="sm" variant="outline" onClick={() => setFtp(String(testFtp))}>Usar</Button>
                  </div>
                )}
              </div>
            </CardContent></Card>

            <Card className="glass-card"><CardContent className="p-4 space-y-3">
              <h3 className="font-semibold">2. Provas</h3>
              {events.map((ev, i) => (
                <div key={i} className="grid grid-cols-[52px_minmax(0,1fr)_130px_36px] gap-1.5 items-center">
                  <select value={ev.priority} onChange={(e) => setEvents(events.map((x, k) => (k === i ? { ...x, priority: e.target.value as EventPriority } : x)))} className="h-10 rounded-md border border-input bg-background px-1 text-sm">
                    <option>A</option><option>B</option><option>C</option>
                  </select>
                  <Input value={ev.name} placeholder="Nome da prova" onChange={(e) => setEvents(events.map((x, k) => (k === i ? { ...x, name: e.target.value } : x)))} />
                  <Input type="date" value={ev.date} onChange={(e) => setEvents(events.map((x, k) => (k === i ? { ...x, date: e.target.value } : x)))} />
                  <Button size="icon" variant="ghost" aria-label="Remover prova" onClick={() => setEvents(events.filter((_, k) => k !== i))}><Trash2 className="h-4 w-4" /></Button>
                </div>
              ))}
              <Button size="sm" variant="outline" onClick={() => setEvents([...events, { name: '', date: '', priority: events.some((e) => e.priority === 'A') ? 'B' : 'A' }])}><Plus className="h-4 w-4 mr-1" /> Adicionar prova</Button>
              <p className="text-[11px] text-muted-foreground">A = pico de forma (o plano vai até ela) · B = prova com mini-polimento · C = treino.</p>
              {!events.some((e) => e.priority === 'A' && e.date) && (
                <Field label="Sem prova A: duração do plano (semanas)"><Input inputMode="numeric" value={weeksNoRace} onChange={(e) => setWeeksNoRace(e.target.value)} /></Field>
              )}
            </CardContent></Card>

            <Card className="glass-card"><CardContent className="p-4 space-y-3">
              <h3 className="font-semibold">3. Rotina</h3>
              <div className="grid grid-cols-2 gap-2">
                <Field label="Horas por semana"><Input inputMode="decimal" value={hours} onChange={(e) => setHours(e.target.value)} /></Field>
                <Field label="Início"><Input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} /></Field>
              </div>
              <Field label="Dias de pedal"><Chips multi options={WEEKDAY_SHORT.map((d, i) => [i, d] as [number, string])} value={rideDays} onToggle={(d) => setRideDays((cur) => (cur.includes(d) ? cur.filter((x) => x !== d) : [...cur, d].sort()))} /></Field>
              <Field label="Pedal longo"><Chips options={rideDays.map((d) => [d, WEEKDAY_SHORT[d]] as [number, string])} value={longDay} onToggle={setLongDay} /></Field>
              <Field label="Musculação junto (na Base)"><Chips options={[[2, '2×/semana'], [1, '1×'], [0, 'Não']] as [0 | 1 | 2, string][]} value={strength} onToggle={setStrength} /></Field>
            </CardContent></Card>

            <Card className="glass-card"><CardContent className="p-4 space-y-3">
              <h3 className="font-semibold">4. Modelo</h3>
              <Chips options={MODELS} value={model} onToggle={setModel} />
              <div className="grid grid-cols-2 gap-2">
                <Field label="Ciclo de carga"><Chips options={[[3, '3 + 1 descarga'], [2, '2 + 1']] as [2 | 3, string][]} value={loadWeeks} onToggle={setLoadWeeks} /></Field>
                <Field label="Polimento"><Chips options={[[7, '7 dias'], [10, '10 dias'], [14, '14 dias']] as [7 | 10 | 14, string][]} value={taperDays} onToggle={setTaperDays} /></Field>
              </div>
            </CardContent></Card>

            <Button className="w-full h-12 font-bold" onClick={save} disabled={saving || rideDays.length === 0} data-testid="cycling-save">
              {saving ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Save className="h-4 w-4 mr-2" />} Salvar e publicar para o aluno
            </Button>
          </div>

          <div className="space-y-3 min-w-0">
            <Card className="glass-card"><CardContent className="p-4 space-y-3">
              <div className="flex items-baseline justify-between gap-2">
                <h3 className="font-semibold">Prévia · {plan.weeks.length} semanas</h3>
                <span className="text-xs text-muted-foreground">barras = TSS semanal por fase</span>
              </div>
              <div className="flex items-end gap-1 h-32" aria-label="TSS semanal planejado">
                {plan.weeks.map((w) => (
                  <button key={w.index} type="button" onClick={() => setOpenWeek(w.index)} className="flex-1 flex flex-col items-center justify-end h-full gap-1" aria-label={`Semana ${w.index}`}>
                    <span className="w-full rounded-t" style={{ height: `${(w.tss / maxTss) * 100}%`, background: PHASE_COLOR[w.phase], opacity: openWeek === w.index ? 1 : 0.7 }} />
                    <span className="text-[10px] text-muted-foreground">{w.index}</span>
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap gap-3 text-[11px] text-muted-foreground">
                {(['base', 'construcao', 'especifico', 'polimento', 'descarga'] as const).map((p) => (
                  <span key={p} className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: PHASE_COLOR[p] }} />{{ base: 'Base', construcao: 'Construção', especifico: 'Específico', polimento: 'Polimento', descarga: 'Descarga' }[p]}</span>
                ))}
              </div>
            </CardContent></Card>

            <Card className="glass-card"><CardContent className="p-0 overflow-x-auto">
              <table className="w-full min-w-[600px] text-sm">
                <thead><tr className="text-left text-xs text-muted-foreground border-b border-border">
                  <th className="p-2">Sem.</th><th className="p-2">Início</th><th className="p-2">Fase</th><th className="p-2 text-right">Horas</th><th className="p-2 text-right">TSS</th><th className="p-2">Foco</th>
                </tr></thead>
                <tbody>
                  {plan.weeks.map((w) => (
                    <React.Fragment key={w.index}>
                      <tr className={cn('border-b border-border/50 cursor-pointer hover:bg-muted/30', openWeek === w.index && 'bg-muted/30')} onClick={() => setOpenWeek(openWeek === w.index ? null : w.index)}>
                        <td className="p-2 font-semibold">{w.index}</td>
                        <td className="p-2">{fmtDate(w.start)}</td>
                        <td className="p-2"><span className="rounded px-2 py-0.5 text-[11px] font-bold text-black" style={{ background: PHASE_COLOR[w.phase] }}>{w.phaseLabel}</span></td>
                        <td className="p-2 text-right">{String(w.hours).replace('.', ',')} h</td>
                        <td className="p-2 text-right">{w.tss}</td>
                        <td className="p-2 text-xs">{w.focus}{w.strength ? ` · musculação ${w.strength}×` : ''}</td>
                      </tr>
                      {openWeek === w.index && (
                        <tr><td colSpan={6} className="p-2 bg-muted/20">
                          <div className="grid gap-2 sm:grid-cols-2">
                            {w.sessions.map((s) => (
                              <div key={s.day} className="rounded-lg border border-border bg-card p-3 space-y-1">
                                <div className="flex justify-between gap-2"><b className="text-sm">{WEEKDAY_SHORT[s.day]} · {s.title}</b><span className="text-xs text-muted-foreground whitespace-nowrap">{s.durationMin} min · TSS {s.tss}</span></div>
                                {s.blocks.map((b, k) => (
                                  <div key={k} className="flex justify-between gap-2 text-xs">
                                    <span>{b.reps && b.reps > 1 ? `${b.reps} × ` : ''}{b.name} {b.reps && b.reps > 1 ? `${b.min < 1 ? `${Math.round(b.min * 60)}s` : `${b.min} min`}` : `${Math.round(blockMinutes(b))} min`}</span>
                                    <span className="text-muted-foreground whitespace-nowrap">{blockTargetText(b, athlete)}</span>
                                  </div>
                                ))}
                              </div>
                            ))}
                          </div>
                        </td></tr>
                      )}
                    </React.Fragment>
                  ))}
                </tbody>
              </table>
            </CardContent></Card>

            <Card className="glass-card"><CardContent className="p-4">
              <h3 className="font-semibold mb-2">Zonas {athlete.ftp ? `(FTP ${athlete.ftp} W)` : ''}{athlete.lthr ? ` · FC limiar ${athlete.lthr}` : ''}</h3>
              <table className="w-full text-sm">
                <tbody>
                  {zoneTable(athlete.ftp, athlete.lthr).map((r) => (
                    <tr key={r.zone.id} className="border-b border-border/40">
                      <td className="py-1"><span className="inline-block h-2.5 w-2.5 rounded-sm mr-2" style={{ background: r.zone.color }} />{r.zone.short} {r.zone.name}</td>
                      <td className="py-1 text-right">{r.watts ?? '—'}</td>
                      <td className="py-1 text-right text-muted-foreground">{r.hr ?? ''}</td>
                      <td className="py-1 text-right text-muted-foreground">RPE {r.rpe}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </CardContent></Card>
          </div>
        </div>
      </div>
    </AppLayout>
  );
};

export default CiclismoIA;
