import React, { useCallback, useEffect, useState } from 'react';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from '@/components/ui/sheet';
import { Button } from '@/components/ui/button';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';
import { useT } from '@/i18n';
import { PAIN_INTENSITIES, PAIN_INTENSITY_LABEL, painRegionsFor, type PainIntensity } from '@/lib/painAndMissed';

export interface PainEntry { id: string; region: string; intensity: PainIntensity }

const keyOf = (name: string) => name.trim().toUpperCase();

/** Dores registradas na sessão atual, por exercício (um registro por exercício por sessão). */
export function useExercisePain(studentId: string | undefined, sessionId: string | null, planId: string | null) {
  const [byExercise, setByExercise] = useState<Record<string, PainEntry>>({});
  useEffect(() => {
    setByExercise({});
    if (!studentId || !sessionId) return;
    let cancelled = false;
    supabase.from('exercise_pain_reports').select('id, exercise_name, region, intensity')
      .eq('student_id', studentId).eq('workout_session_id', sessionId)
      .then(({ data }) => {
        if (cancelled || !data) return;
        const next: Record<string, PainEntry> = {};
        for (const r of data) next[keyOf(r.exercise_name)] = { id: r.id, region: r.region, intensity: r.intensity as PainIntensity };
        setByExercise(next);
      });
    return () => { cancelled = true; };
  }, [studentId, sessionId]);

  const save = useCallback(async (exerciseName: string, region: string, intensity: PainIntensity) => {
    if (!studentId) return false;
    const existing = byExercise[keyOf(exerciseName)];
    const res = existing
      ? await supabase.from('exercise_pain_reports').update({ region, intensity }).eq('id', existing.id).select('id').single()
      : await supabase.from('exercise_pain_reports').insert({ student_id: studentId, workout_session_id: sessionId, plan_id: planId, exercise_name: exerciseName, region, intensity }).select('id').single();
    if (res.error || !res.data) { toast.error('Não foi possível salvar a dor. Tenta de novo.'); return false; }
    setByExercise(prev => ({ ...prev, [keyOf(exerciseName)]: { id: res.data.id, region, intensity } }));
    toast.success('Dor registrada');
    return true;
  }, [studentId, sessionId, planId, byExercise]);

  const get = useCallback((name: string) => byExercise[keyOf(name)], [byExercise]);
  return { get, save };
}

export const PainChip: React.FC<{ active: boolean; onClick: () => void }> = ({ active, onClick }) => (
  <button
    type="button"
    onClick={onClick}
    data-testid="pain-chip"
    aria-pressed={active}
    className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-wider transition-colors whitespace-nowrap ${active ? 'bg-[#ff4d4d] border-[#ff4d4d] text-white' : 'bg-[#ff4d4d]/15 border-[#ff4d4d]/60 text-[#ff4d4d] hover:bg-[#ff4d4d]/25'}`}
  >
    <span aria-hidden>⚠</span>
    Dor
  </button>
);

export const PainStrip: React.FC<{ entry: PainEntry; onEdit: () => void }> = ({ entry, onEdit }) => {
  const t = useT();
  return (
    <p className="shrink-0 px-4 pb-1 text-center text-[11px] text-[#ff4d4d]" data-testid="pain-strip">
      ⚠ {t('Dor no')} {t(entry.region)} · {t(PAIN_INTENSITY_LABEL[entry.intensity])}{' '}
      <button type="button" onClick={onEdit} className="underline underline-offset-2 font-semibold">{t('editar')}</button>
    </p>
  );
};

interface SheetProps {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  exerciseName: string;
  muscleGroup?: string | null;
  initial?: PainEntry;
  onSave: (region: string, intensity: PainIntensity) => Promise<boolean>;
}

const chipCls = (on: boolean) => `rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors ${on ? 'bg-primary text-primary-foreground border-primary' : 'bg-secondary/60 border-border text-foreground'}`;

export const PainReportSheet: React.FC<SheetProps> = ({ open, onOpenChange, exerciseName, muscleGroup, initial, onSave }) => {
  const t = useT();
  const [region, setRegion] = useState<string | null>(null);
  const [intensity, setIntensity] = useState<PainIntensity | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (open) { setRegion(initial?.region ?? null); setIntensity(initial?.intensity ?? null); } }, [open, initial]);
  const regions = painRegionsFor(muscleGroup);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" className="rounded-t-2xl border-t border-border bg-background/95 backdrop-blur-xl max-h-[85vh] overflow-y-auto">
        <SheetHeader className="text-left">
          <SheetTitle>{t('Sentiu dor no')} {exerciseName}?</SheetTitle>
          <SheetDescription>O Fabiew recebe e ajusta o exercício pra ti.</SheetDescription>
        </SheetHeader>
        <div className="mt-4 space-y-4">
          <div>
            <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Onde?</p>
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Onde?">
              {regions.map(r => (
                <button key={r} type="button" role="radio" aria-checked={region === r} onClick={() => setRegion(r)} className={chipCls(region === r)}>{r}</button>
              ))}
            </div>
          </div>
          <div>
            <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Intensidade</p>
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Intensidade">
              {PAIN_INTENSITIES.map(i => (
                <button key={i.value} type="button" role="radio" aria-checked={intensity === i.value} onClick={() => setIntensity(i.value)} className={chipCls(intensity === i.value)}>{i.label}</button>
              ))}
            </div>
          </div>
          <div className="flex gap-2 pt-1 pb-[env(safe-area-inset-bottom)]">
            <Button variant="outline" className="flex-1" onClick={() => onOpenChange(false)}>Cancelar</Button>
            <Button
              className="flex-1"
              disabled={!region || !intensity || busy}
              onClick={async () => {
                if (!region || !intensity) return;
                setBusy(true);
                const ok = await onSave(region, intensity);
                setBusy(false);
                if (ok) onOpenChange(false);
              }}
            >Salvar</Button>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
};
