import { useState } from 'react';
import { ChevronRight, X } from 'lucide-react';
import { useYearRecap } from '@/hooks/useYearRecap';
import { RECAP_YEAR, canPreviewRecap, recapCardVisible } from '@/lib/yearRecap';
import YearRecapStories from './YearRecapStories';

/** Minha Área card: student window or admin preview, until dismissed. */
export default function YearRecapCard({ studentId, isAdmin = false }: { studentId: string; isAdmin?: boolean }) {
  const key = `recap-dismissed:${studentId}:${RECAP_YEAR}`;
  const [dismissed, setDismissed] = useState(() => localStorage.getItem(key) === '1');
  const visible = canPreviewRecap(new Date(), isAdmin) && !dismissed;
  const { data } = useYearRecap(null, visible);
  const [open, setOpen] = useState(false);
  if (!visible || !data || !recapCardVisible(data, isAdmin)) return null;
  return (
    <>
      <div className="relative overflow-hidden rounded-2xl border border-primary/40 bg-card p-4">
        <div className="pointer-events-none absolute -right-10 -top-10 h-32 w-32 rounded-full bg-primary/30 blur-3xl" />
        <button type="button" aria-label="Dispensar retrospectiva" onClick={() => { localStorage.setItem(key, '1'); setDismissed(true); }}
          className="absolute right-1 top-1 flex h-9 w-9 items-center justify-center text-muted-foreground"><X className="h-4 w-4" /></button>
        <button type="button" onClick={() => setOpen(true)} className="relative flex w-full items-center gap-3 pr-6 text-left">
          <div className="flex-1">
            <p className="text-xs font-black uppercase tracking-widest text-primary">Retrospectiva {RECAP_YEAR}</p>
            <p className="mt-1 text-sm text-foreground">Sua retrospectiva {RECAP_YEAR} chegou. {data.treinos?.total ?? 0} treinos e muito mais. Toque para ver.</p>
          </div>
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-primary text-primary-foreground"><ChevronRight className="h-5 w-5" /></span>
        </button>
      </div>
      {open && <YearRecapStories recap={data} onClose={() => setOpen(false)} />}
    </>
  );
}
