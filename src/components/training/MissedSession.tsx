import React, { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from '@/components/ui/sheet';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';
import { localDateKey } from '@/lib/localTrackingWeek';
import { isSameWorkoutDay } from '@/lib/activeWorkoutSession';
import { MISSED_REASONS, missedReasonInfo, mondayOf, type MissedReason } from '@/lib/painAndMissed';

export interface MissedSessionRow { id: string; day_name: string; scheduled_date: string; reason: string; note: string | null }

/** Faltas registradas e treinos concluídos da semana atual (Seg–Dom) do aluno. */
export function useWeekMissedAndDone(studentId: string | undefined) {
  const monday = mondayOf();
  const from = localDateKey(monday);
  return useQuery({
    queryKey: ['week-missed-done', studentId, from],
    enabled: !!studentId,
    queryFn: async () => {
      const [missed, done] = await Promise.all([
        supabase.from('missed_sessions').select('id, day_name, scheduled_date, reason, note').eq('student_id', studentId!).gte('scheduled_date', from),
        supabase.from('workout_sessions').select('day_name, started_at, counts_as_workout, completion_source').eq('student_id', studentId!).eq('counts_as_workout', true).gte('started_at', monday.toISOString()),
      ]);
      return { missed: (missed.data ?? []) as MissedSessionRow[], doneDays: (done.data ?? []).map(d => d.day_name ?? '') };
    },
  });
}

export const wasDoneThisWeek = (dayName: string, doneDays: string[]) => doneDays.some(d => d && isSameWorkoutDay(dayName, d));

interface Props {
  studentId: string;
  planId: string | null;
  dayName: string;
  scheduledDate: string;
  missed?: MissedSessionRow;
}

/** Link "Não vou treinar" ou pill do motivo com desfazer. */
export const MissedSessionControl: React.FC<Props> = ({ studentId, planId, dayName, scheduledDate, missed }) => {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<MissedReason | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (open) { setReason(null); setNote(''); } }, [open]);
  const refresh = () => qc.invalidateQueries({ queryKey: ['week-missed-done', studentId] });

  const register = async () => {
    if (!reason) return;
    setBusy(true);
    const { error } = await supabase.from('missed_sessions').upsert(
      { student_id: studentId, plan_id: planId, day_name: dayName, scheduled_date: scheduledDate, reason, note: note.trim() || null },
      { onConflict: 'student_id,scheduled_date,day_name' },
    );
    setBusy(false);
    if (error) { toast.error('Não foi possível registrar. Tenta de novo.'); return; }
    toast.success('Registrado. O Fabiew vai ver.');
    setOpen(false);
    refresh();
  };

  const undo = async () => {
    if (!missed) return;
    const { error } = await supabase.from('missed_sessions').delete().eq('id', missed.id);
    if (error) { toast.error('Não foi possível desfazer.'); return; }
    refresh();
  };

  if (missed) {
    const info = missedReasonInfo(missed.reason);
    return (
      <div className="flex items-center justify-center gap-2" data-testid="missed-pill">
        <span className="rounded-full border border-primary/30 bg-primary/10 px-2.5 py-1 text-[11px] font-semibold text-primary">
          {info.emoji ? `${info.emoji} ` : ''}{info.label}
        </span>
        <button type="button" onClick={undo} className="text-[11px] text-muted-foreground underline underline-offset-2">Desfazer</button>
      </div>
    );
  }

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="block w-full text-center text-[11px] text-muted-foreground underline underline-offset-2 hover:text-foreground">
        Não vou treinar
      </button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="bottom" className="rounded-t-2xl border-t border-border bg-background/95 backdrop-blur-xl max-h-[85vh] overflow-y-auto">
          <SheetHeader className="text-left">
            <SheetTitle>Não vou treinar</SheetTitle>
            <SheetDescription>Conta o motivo pro Fabiew ajustar a tua semana.</SheetDescription>
          </SheetHeader>
          <div className="mt-4 space-y-4">
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Motivo">
              {MISSED_REASONS.map(r => (
                <button key={r.value} type="button" role="radio" aria-checked={reason === r.value} onClick={() => setReason(r.value)}
                  className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors ${reason === r.value ? 'bg-primary text-primary-foreground border-primary' : 'bg-secondary/60 border-border text-foreground'}`}>
                  {r.emoji ? `${r.emoji} ` : ''}{r.label}
                </button>
              ))}
            </div>
            <Textarea value={note} onChange={e => setNote(e.target.value)} placeholder="Nota (opcional)" maxLength={500} className="text-base" />
            <Button className="w-full" disabled={!reason || busy} onClick={register}>Registrar</Button>
            <div className="pb-[env(safe-area-inset-bottom)]" />
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
};
