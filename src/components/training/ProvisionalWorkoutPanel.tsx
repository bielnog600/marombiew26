import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import { ArrowDown, ArrowUp, CalendarClock, Check, Loader2, Plus, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';
import { getSafeWorkoutDays } from '@/lib/planMigrationUtils';
import type { ParsedTrainingDay } from '@/lib/trainingResultParser';
import {
  PROVISIONAL_TIPO, buildProvisionalItems, buildProvisionalPayload, dayTag,
  provisionalDayName, provisionalMarkdown, readActiveProvisional, shortDayName,
  type ActiveProvisional, type ProvisionalItem, type ProvisionalMode,
} from '@/lib/provisionalWorkout';

interface Props {
  studentId: string;
  plan: { id: string; conteudo?: string | null; conteudo_json?: unknown } | null;
}

const WEEKDAYS = ['domingo', 'segunda', 'terca', 'quarta', 'quinta', 'sexta', 'sabado'];
const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const dayIndexOf = (day: string) => WEEKDAYS.findIndex((w) => norm(day).includes(w));

/** Treino provisório: junta dias do plano num treino que aparece na home do aluno até a meia-noite. */
const ProvisionalWorkoutPanel: React.FC<Props> = ({ studentId, plan }) => {
  const [active, setActive] = useState<ActiveProvisional | null>(null);
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [mode, setMode] = useState<ProvisionalMode>('resumido');
  const [items, setItems] = useState<ProvisionalItem[]>([]);
  const [, setTick] = useState(0);

  const days: ParsedTrainingDay[] = useMemo(() => {
    if (!plan) return [];
    return getSafeWorkoutDays({ ...(plan as any), tipo: 'treino' }).days.filter((d) => (d.exercises?.length ?? 0) > 0);
  }, [plan]);

  const load = useCallback(async () => {
    try {
    const { data } = await supabase
      .from('ai_plans')
      .select('id, titulo, conteudo_json, created_at')
      .eq('student_id', studentId)
      .eq('tipo', PROVISIONAL_TIPO)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    setActive(readActiveProvisional(data as any, new Date(), 6));
    } catch {
      setActive(null);
    }
  }, [studentId]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    if (!active) return;
    const t = window.setInterval(() => {
      setTick((n) => n + 1);
      if (active.expiresAt.getTime() + 6 * 3600000 <= Date.now()) setActive(null);
    }, 60000);
    return () => window.clearInterval(t);
  }, [active]);

  // Padrão: ontem + hoje (os que existirem no plano).
  const openDialog = () => {
    const today = new Date().getDay();
    const wanted = [(today + 6) % 7, today];
    const pre = days.filter((d) => wanted.includes(dayIndexOf(d.day))).map((d) => d.day);
    setSelected(pre.length ? pre : days.slice(0, 2).map((d) => d.day));
    setMode('resumido');
    setOpen(true);
  };

  const chosenDays = useMemo(() => days.filter((d) => selected.includes(d.day)), [days, selected]);
  useEffect(() => {
    if (!open) return;
    setItems(buildProvisionalItems(chosenDays, mode));
  }, [open, chosenDays, mode]);

  const allItems = useMemo(() => buildProvisionalItems(chosenDays, 'completo'), [chosenDays]);
  const leftOut = useMemo(
    () => allItems.filter((a) => !items.some((i) => i.exercise === a.exercise)),
    [allItems, items],
  );

  const toggleDay = (day: string) =>
    setSelected((cur) => (cur.includes(day) ? cur.filter((d) => d !== day) : days.filter((d) => cur.includes(d.day) || d.day === day).map((d) => d.day)));
  const move = (i: number, dir: -1 | 1) => setItems((cur) => {
    const j = i + dir;
    if (j < 0 || j >= cur.length) return cur;
    const next = [...cur];
    [next[i], next[j]] = [next[j], next[i]];
    return next;
  });

  const activate = async () => {
    if (items.length === 0 || saving) return;
    setSaving(true);
    try {
      const sourceDays = chosenDays.map((d) => d.day);
      const payload = buildProvisionalPayload({ items, sourceDays, sourcePlanId: plan?.id ?? null, mode });
      // Um provisório por aluno: o novo substitui o anterior.
      await supabase.from('ai_plans').delete().eq('student_id', studentId).eq('tipo', PROVISIONAL_TIPO);
      const { error } = await supabase.from('ai_plans').insert({
        student_id: studentId,
        tipo: PROVISIONAL_TIPO,
        titulo: `Treino provisório — ${payload.day}`,
        conteudo: provisionalMarkdown(payload.day, payload.exercises),
        conteudo_json: payload as any,
        is_draft: false,
      } as any);
      if (error) throw error;
      toast.success('Treino provisório ativo na home do aluno até a meia-noite.');
      setOpen(false);
      await load();
    } catch (e: any) {
      toast.error('Não consegui ativar: ' + (e?.message || 'erro'));
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    setRemoving(true);
    const { error } = await supabase.from('ai_plans').delete().eq('student_id', studentId).eq('tipo', PROVISIONAL_TIPO);
    setRemoving(false);
    if (error) { toast.error('Não consegui remover.'); return; }
    setActive(null);
    toast.success('Treino provisório removido. O treino de hoje volta na home.');
  };

  if (!plan || days.length === 0) return null;

  return (
    <>
      {active ? (
        <Card className="glass-card-solid border-primary/50" data-testid="provisional-active">
          <CardContent className="p-3 flex items-center gap-3">
            <CalendarClock className="h-5 w-5 text-primary shrink-0" />
            <div className="flex-1 min-w-0">
              <p className="text-[10px] uppercase tracking-widest text-primary font-semibold">Treino provisório ativo</p>
              <p className="text-sm font-semibold truncate">{active.day} · {active.exercises.length} exercícios</p>
              <p className="text-xs text-muted-foreground">Expira à meia-noite no horário do aluno</p>
            </div>
            <Button variant="outline" size="sm" onClick={remove} disabled={removing} data-testid="provisional-remove">
              {removing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4 mr-1" />}
              Remover
            </Button>
          </CardContent>
        </Card>
      ) : (
        <Button variant="outline" className="w-full gap-2" onClick={openDialog} data-testid="provisional-open">
          <CalendarClock className="h-4 w-4" /> Treino provisório
        </Button>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Treino provisório</DialogTitle>
            <DialogDescription>
              Junta dias do plano num treino só. Aparece na home do aluno no lugar do treino de hoje e some à meia-noite no horário do aluno. O plano principal não muda e as cargas entram no histórico normal.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Quais treinos juntar</p>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {days.map((d) => {
                  const on = selected.includes(d.day);
                  return (
                    <button
                      key={d.day}
                      type="button"
                      onClick={() => toggleDay(d.day)}
                      className={`rounded-xl border p-2.5 text-left transition-colors ${on ? 'border-primary bg-primary/10' : 'border-border bg-card hover:bg-muted/40'}`}
                    >
                      <span className="flex items-center justify-between text-sm font-bold">
                        {shortDayName(d.day)} {on && <Check className="h-4 w-4 text-primary" />}
                      </span>
                      <span className="text-[11px] text-muted-foreground">{d.exercises.length} exercícios</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Como juntar</p>
              <div className="grid grid-cols-2 gap-2">
                {(['resumido', 'completo'] as ProvisionalMode[]).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setMode(m)}
                    className={`rounded-xl border p-2.5 text-left ${mode === m ? 'border-primary bg-primary/10' : 'border-border bg-card hover:bg-muted/40'}`}
                  >
                    <span className="text-sm font-bold">{m === 'resumido' ? 'Resumido' : 'Completo'}</span>
                    <span className="block text-[11px] text-muted-foreground">
                      {m === 'resumido' ? 'Compostos dos dias, até 8 exercícios' : `Todos os ${allItems.length} exercícios`}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                {provisionalDayName(chosenDays.map((d) => d.day)) || 'Treino'} · {items.length} exercícios
              </p>
              <div className="rounded-xl border border-border divide-y divide-border">
                {items.length === 0 && <p className="p-3 text-sm text-muted-foreground">Escolha pelo menos um dia.</p>}
                {items.map((it, i) => (
                  <div key={`${it.fromDay}-${it.exercise.exercise}-${i}`} className="flex items-center gap-2 px-2.5 py-2">
                    <span className="w-5 text-[11px] font-bold text-primary">{String(i + 1).padStart(2, '0')}</span>
                    <span className="flex-1 min-w-0 text-sm font-medium truncate">{it.exercise.exercise}</span>
                    <span className="text-[10px] font-bold rounded bg-muted px-1.5 py-0.5">{dayTag(it.fromDay)}</span>
                    <Button variant="ghost" size="icon" className="h-8 w-8" aria-label="Subir" onClick={() => move(i, -1)} disabled={i === 0}><ArrowUp className="h-4 w-4" /></Button>
                    <Button variant="ghost" size="icon" className="h-8 w-8" aria-label="Descer" onClick={() => move(i, 1)} disabled={i === items.length - 1}><ArrowDown className="h-4 w-4" /></Button>
                    <Button variant="ghost" size="icon" className="h-8 w-8" aria-label="Tirar" onClick={() => setItems((cur) => cur.filter((_, k) => k !== i))}><X className="h-4 w-4" /></Button>
                  </div>
                ))}
              </div>
              {leftOut.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {leftOut.map((it, i) => (
                    <button
                      key={`out-${it.fromDay}-${it.exercise.exercise}-${i}`}
                      type="button"
                      onClick={() => setItems((cur) => [...cur, it])}
                      className="flex items-center gap-1 rounded-full border border-dashed border-border px-2.5 py-1 text-[11px] text-muted-foreground hover:text-foreground"
                    >
                      <Plus className="h-3 w-3" /> {it.exercise.exercise} <span className="font-bold">{dayTag(it.fromDay)}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>Cancelar</Button>
            <Button onClick={activate} disabled={saving || items.length === 0} data-testid="provisional-activate">
              {saving && <Loader2 className="h-4 w-4 mr-1 animate-spin" />} Ativar na home do aluno
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
};

export default ProvisionalWorkoutPanel;
