import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Camera, Check, ChevronLeft, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import { useCardioChoice } from '@/hooks/useCardioChoice';
import { CardioScreen } from '@/components/cardio/choice/CardioChoiceParts';
import { loadStudentWeightKg, saveCardioFinish } from '@/lib/cardioSessionApi';
import { shortCardioTitle } from '@/lib/cardioChooser';
import {
  EFFORT_RPE, EXTERNAL_KINDS, externalKcal, externalKindLabel, kindFromPrint, paceText, parseKm, parseMinutes,
  type CardioPrintRead, type ExternalEffort, type ExternalKind, type ExternalSource,
} from '@/lib/cardioExternal';

const pad = (n: number) => String(n).padStart(2, '0');
const localInputValue = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
const fmtNum = (n: number) => String(Math.round(n * 100) / 100).replace('.', ',');

const fileToDataUrl = (file: File) => new Promise<string>((resolve, reject) => {
  const img = new Image();
  const url = URL.createObjectURL(file);
  img.onload = () => {
    const s = Math.min(1, 1600 / Math.max(img.width, img.height));
    const c = document.createElement('canvas');
    c.width = img.width * s; c.height = img.height * s;
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
    URL.revokeObjectURL(url);
    resolve(c.toDataURL('image/jpeg', 0.85));
  };
  img.onerror = reject;
  img.src = url;
});

const Chip: React.FC<{ on: boolean; onClick: () => void; children: React.ReactNode; className?: string }> = ({ on, onClick, children, className }) => (
  <button type="button" onClick={onClick} aria-pressed={on}
    className={cn('min-h-11 rounded-xl border px-2 text-xs font-bold transition-colors', on ? 'border-tabata-brand bg-tabata-brand text-tabata-bg' : 'border-tabata-border bg-tabata-panel text-tabata-soft', className)}>
    {children}
  </button>
);

const Field: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <label className="flex flex-col gap-0.5 rounded-xl border border-tabata-border bg-tabata-panel px-3 py-2">
    <span className="text-[11px] text-tabata-soft">{label}</span>
    {children}
  </label>
);
const inputCls = 'w-full bg-transparent text-lg font-bold outline-none placeholder:text-tabata-soft/50';

/** Registrar um cardio feito fora do app: pelo print do resumo ou digitando. */
const CardioRegistrar: React.FC = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const choice = useCardioChoice(user?.id);
  const [tab, setTab] = useState<'print' | 'manual'>('print');
  const [source, setSource] = useState<ExternalSource>('manual');
  const [kind, setKind] = useState<ExternalKind>('corrida');
  const [minutes, setMinutes] = useState('');
  const [km, setKm] = useState('');
  const [when, setWhen] = useState(localInputValue(new Date()));
  const [effort, setEffort] = useState<ExternalEffort>('moderado');
  const [elevation, setElevation] = useState<number | null>(null);
  const [hr, setHr] = useState<number | null>(null);
  const [printKcal, setPrintKcal] = useState<number | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [reading, setReading] = useState(false);
  const [readOk, setReadOk] = useState(false);
  const [weightKg, setWeightKg] = useState<number | null>(null);
  const [planIdx, setPlanIdx] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => { if (user?.id) void loadStudentWeightKg(user.id).then(setWeightKg); }, [user?.id]);

  const mins = parseMinutes(minutes);
  const dist = parseKm(km);
  const kcal = mins ? (printKcal ?? externalKcal({ kind, minutes: mins, distanceKm: dist, effort, weightKg })) : 0;
  const pace = mins ? paceText(kind, mins, dist) : '';
  const kindInfo = EXTERNAL_KINDS.find((k) => k.id === kind)!;

  // Sessões do plano da mesma modalidade, para "contar como".
  const planOptions = useMemo(() => choice.options
    .map((p, i) => ({ i, p }))
    .filter(({ p }) => !kindInfo.modality || p.modality === kindInfo.modality || (kindInfo.modality === 'corrida_ar_livre' && p.modality === 'passadeira')),
  [choice.options, kindInfo.modality]);

  const readPrint = async (file: File | undefined) => {
    if (!file) return;
    setReading(true); setReadOk(false);
    try {
      const image = await fileToDataUrl(file);
      setPreview(image);
      const { data, error } = await supabase.functions.invoke('food-scanner', { body: { action: 'cardio_print', image } });
      if (error || (data as any)?.error) throw new Error((data as any)?.error || 'Não consegui ler o print.');
      const r = (data as any).result as CardioPrintRead;
      const k = kindFromPrint(r.modalidade);
      if (k) setKind(k);
      if (r.duracao_min) setMinutes(fmtNum(Math.round(r.duracao_min * 100) / 100));
      if (r.distancia_km) setKm(fmtNum(r.distancia_km));
      setElevation(r.elevacao_m ?? null);
      setHr(r.fc_media ?? null);
      setPrintKcal(r.kcal ? Math.round(r.kcal) : null);
      if (r.data_hora) setWhen(r.data_hora.slice(0, 16));
      setSource('print'); setReadOk(true);
    } catch (e: any) {
      toast.error(e?.message || 'Não consegui ler o print. Digita os dados.');
    } finally {
      setReading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const save = async () => {
    if (!mins) { toast.error('Coloca quantos minutos durou.'); return; }
    const started = new Date(when);
    if (Number.isNaN(started.getTime()) || started.getTime() > Date.now() + 5 * 60000) { toast.error('Data inválida.'); return; }
    setSaving(true);
    try {
      const plan = planIdx != null ? choice.options[planIdx] : null;
      const title = `${externalKindLabel(kind)} · ${Math.round(mins)} min${dist ? ` · ${fmtNum(dist)} km` : ''}`;
      await saveCardioFinish({
        planId: plan ? choice.planId : null,
        name: plan ? `${shortCardioTitle(plan)} (${externalKindLabel(kind).toLowerCase()})` : title,
        startedAt: started,
        durationSeconds: Math.round(mins * 60),
        pauseMs: 0, completedBlocks: 0, totalBlocks: 0,
        modality: kindInfo.modality,
        kcal,
        rpe: EFFORT_RPE[effort],
        distanceKm: dist,
        avgHeartRate: hr,
        protocolIndex: plan ? planIdx : null,
        notes: kindInfo.modality ? null : externalKindLabel(kind),
        external: { kind, source, elevationM: elevation, effort },
      });
      toast.success(`Cardio registrado: ${title}`);
      navigate('/cardio', { replace: true });
    } catch (e: any) {
      toast.error(e?.message || 'Não foi possível salvar o cardio.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <CardioScreen
      testId="cardio-register"
      header={
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="icon" aria-label="Voltar" onClick={() => navigate(-1)} className="h-10 w-10 rounded-full hover:bg-tabata-panel shrink-0">
            <ChevronLeft className="h-6 w-6" />
          </Button>
          <h1 className="text-lg font-black">Registrar cardio</h1>
        </div>
      }
      footer={
        <Button onClick={save} disabled={saving || !mins} data-testid="cardio-register-save"
          className="w-full h-14 rounded-2xl text-base font-black uppercase tracking-wide bg-tabata-brand text-tabata-bg hover:bg-tabata-brand/90">
          {saving ? <Loader2 className="h-5 w-5 animate-spin" /> : 'Salvar cardio'}
        </Button>
      }
    >
      <div className="space-y-4 pb-4">
        <div className="grid grid-cols-2 gap-1 rounded-xl border border-tabata-border bg-tabata-panel p-1" role="tablist">
          {(['print', 'manual'] as const).map((t) => (
            <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => setTab(t)}
              className={cn('h-10 rounded-lg text-sm font-bold', tab === t ? 'bg-tabata-brand text-tabata-bg' : 'text-tabata-soft')}>
              {t === 'print' ? 'Enviar print' : 'Digitar'}
            </button>
          ))}
        </div>

        {tab === 'print' && (
          <div className="flex gap-3 items-stretch">
            <button type="button" onClick={() => fileRef.current?.click()} disabled={reading}
              className="w-28 h-36 shrink-0 rounded-xl border border-dashed border-tabata-border bg-tabata-panel overflow-hidden flex items-center justify-center text-tabata-soft"
              aria-label="Escolher o print do treino" data-testid="cardio-print-pick">
              {preview ? <img src={preview} alt="Print do treino" className="h-full w-full object-cover" /> : <Camera className="h-7 w-7" />}
            </button>
            <div className="flex-1 flex flex-col justify-center gap-1.5 text-sm">
              {reading ? <span className="flex items-center gap-2 font-semibold"><Loader2 className="h-4 w-4 animate-spin" /> A ler o print…</span>
                : readOk ? <span className="flex items-center gap-1.5 font-bold text-tabata-rest"><Check className="h-4 w-4" /> Li o print</span>
                  : <span className="font-semibold">Manda o print da tela final do treino</span>}
              <span className="text-tabata-soft text-xs">Fitness, Strava, Garmin, relógio… Confere os números abaixo antes de salvar.</span>
              <button type="button" onClick={() => fileRef.current?.click()} className="self-start text-xs font-bold text-tabata-brand">{preview ? 'Trocar foto' : 'Escolher foto'}</button>
            </div>
            <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => void readPrint(e.target.files?.[0])} />
          </div>
        )}

        <section className="space-y-1.5">
          <p className="text-[11px] font-bold uppercase tracking-widest text-tabata-soft">O que fez</p>
          <div className="grid grid-cols-4 gap-1.5">
            {EXTERNAL_KINDS.map((k) => <Chip key={k.id} on={kind === k.id} onClick={() => { setKind(k.id); setPlanIdx(null); }}>{k.label}</Chip>)}
          </div>
        </section>

        <div className="grid grid-cols-2 gap-2">
          <Field label="Minutos">
            <input className={inputCls} inputMode="decimal" placeholder="ex.: 27" value={minutes} onChange={(e) => { setMinutes(e.target.value); setPrintKcal(null); }} data-testid="cardio-register-minutes" />
          </Field>
          <Field label="Distância (km, opcional)">
            <input className={inputCls} inputMode="decimal" placeholder="ex.: 4,4" value={km} onChange={(e) => { setKm(e.target.value); setPrintKcal(null); }} data-testid="cardio-register-km" />
          </Field>
        </div>
        <Field label="Quando">
          <input type="datetime-local" className="w-full bg-transparent text-base font-bold outline-none" value={when} max={localInputValue(new Date())} onChange={(e) => setWhen(e.target.value)} />
        </Field>

        <section className="space-y-1.5">
          <p className="text-[11px] font-bold uppercase tracking-widest text-tabata-soft">Esforço</p>
          <div className="grid grid-cols-3 gap-1.5">
            {(['leve', 'moderado', 'forte'] as const).map((e) => <Chip key={e} on={effort === e} onClick={() => { setEffort(e); setPrintKcal(null); }}>{e[0].toUpperCase() + e.slice(1)}</Chip>)}
          </div>
        </section>

        {planOptions.length > 0 && (
          <section className="space-y-1.5">
            <p className="text-[11px] font-bold uppercase tracking-widest text-tabata-soft">Contar como sessão do plano</p>
            <div className="flex flex-wrap gap-1.5">
              <Chip on={planIdx == null} onClick={() => setPlanIdx(null)} className="px-3">Não</Chip>
              {planOptions.map(({ i, p }) => <Chip key={i} on={planIdx === i} onClick={() => setPlanIdx(i)} className="px-3">{shortCardioTitle(p)}</Chip>)}
            </div>
          </section>
        )}

        <div className="rounded-xl border border-tabata-border bg-tabata-panel p-3 flex items-center justify-between gap-2" data-testid="cardio-register-summary">
          <span className="text-sm text-tabata-soft">
            {externalKindLabel(kind)}{mins ? ` · ${Math.round(mins)} min` : ''}{pace ? ` · ${pace}` : ''}{elevation ? ` · ${elevation} m` : ''}
          </span>
          <span className="text-sm font-black text-tabata-rest whitespace-nowrap">{mins ? `≈ ${kcal} kcal` : '—'}</span>
        </div>
      </div>
    </CardioScreen>
  );
};

export default CardioRegistrar;
