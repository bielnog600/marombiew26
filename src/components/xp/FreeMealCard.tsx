import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { supabase } from '@/integrations/supabase/client';
import { useXpStatus, xpStatusKey } from '@/hooks/useXpStatus';
import { canShowFreeMeal } from '@/lib/xpLevels';
import { localDateKey } from '@/lib/localTrackingWeek';

/** "Usar refeição livre" on Saturday/Sunday (today only) for students with the benefit. */
export default function FreeMealCard({ studentId, selectedDate, meals }: { studentId: string; selectedDate: string; meals: { name?: string }[] }) {
  const qc = useQueryClient();
  const { data } = useXpStatus();
  const [picking, setPicking] = useState(false);
  const [saving, setSaving] = useState(false);
  const today = localDateKey();
  if (!data || selectedDate !== today) return null;

  const used = data.free_meal_this_week;
  if (used && used.used_on === today) {
    return (
      <div className="glass-card rounded-2xl border border-primary/40 p-3 text-sm">
        🍔 Refeição livre usada hoje{used.meal_name ? ` em ${used.meal_name}` : ''}. Aproveite!
      </div>
    );
  }
  if (!canShowFreeMeal({ benefitLevel: data.benefit_level, blocked: data.free_meal_blocked, usedThisWeek: !!used, date: new Date() })) return null;

  const use = async (idx: number) => {
    setSaving(true);
    const { error } = await supabase.from('student_free_meal_uses' as any).insert({
      student_id: studentId, used_on: today, week_start: today, meal_index: idx, meal_name: String(meals[idx]?.name ?? ''),
    } as any);
    setSaving(false);
    if (error) { toast.error('Não foi possível usar a refeição livre agora.'); return; }
    toast.success('Refeição livre registrada!');
    setPicking(false);
    qc.invalidateQueries({ queryKey: xpStatusKey() });
  };

  return (
    <div className="glass-card space-y-2 rounded-2xl border border-primary/40 p-3">
      <p className="text-sm font-semibold">🍔 Você tem 1 refeição livre nesta semana</p>
      <p className="text-xs text-muted-foreground">Vale para uma refeição de sábado ou domingo. Registrar as outras refeições continua dando XP.</p>
      {!picking ? (
        <Button size="sm" className="w-full" onClick={() => setPicking(true)}>Usar refeição livre</Button>
      ) : (
        <div className="grid gap-2">
          {meals.map((m, i) => (
            <Button key={i} size="sm" variant="outline" disabled={saving} onClick={() => use(i)}>{m.name || `Refeição ${i + 1}`}</Button>
          ))}
          <Button size="sm" variant="ghost" onClick={() => setPicking(false)}>Cancelar</Button>
        </div>
      )}
    </div>
  );
}
