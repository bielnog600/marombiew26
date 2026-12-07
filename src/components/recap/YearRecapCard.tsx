import { useState } from 'react';
import { ChevronRight, X } from 'lucide-react';
import { useYearRecap } from '@/hooks/useYearRecap';
import { RECAP_YEAR, canPreviewRecap, recapCardVisible } from '@/lib/yearRecap';
import YearRecapStories from './YearRecapStories';
import logo from '@/assets/logo_marombiew.png';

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
      <div className="recap-card-in relative overflow-hidden rounded-[28px] p-px shadow-[0_18px_40px_-18px_hsl(var(--primary)/0.45)]">
        <div className="recap-border-spin pointer-events-none absolute left-1/2 top-1/2 aspect-square w-[160%] -translate-x-1/2 -translate-y-1/2" />
        <div className="recap-surface relative min-h-[160px] overflow-hidden rounded-[27px]">
          <div className="recap-glow-pulse pointer-events-none absolute -right-12 -top-16 h-48 w-48 rounded-full bg-primary/35 blur-3xl" />
          <div className="pointer-events-none absolute -bottom-20 -left-10 h-40 w-40 rounded-full bg-gold/15 blur-3xl" />
          <div className="recap-grain pointer-events-none absolute inset-0 opacity-[0.10] mix-blend-overlay" />
          <span aria-hidden className="recap-gold-text pointer-events-none absolute -bottom-6 -right-2 select-none text-[7.5rem] font-black leading-none tracking-tighter opacity-[0.13]">{RECAP_YEAR}</span>
          <button type="button" aria-label="Dispensar retrospectiva" onClick={() => { localStorage.setItem(key, '1'); setDismissed(true); }}
            className="absolute right-1.5 top-1.5 z-10 flex h-9 w-9 items-center justify-center rounded-full text-muted-foreground/70 hover:text-foreground"><X className="h-4 w-4" /></button>
          <button type="button" onClick={() => setOpen(true)} className="relative flex min-h-[160px] w-full flex-col p-5 text-left">
            <span className="inline-flex w-fit items-center gap-1.5 rounded-full border border-primary/30 bg-primary/10 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.22em] text-primary backdrop-blur">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-primary" />Retrospectiva {RECAP_YEAR}
            </span>
            <div className="mt-3 flex flex-1 items-end gap-3">
              <div className="min-w-0 flex-1">
                <p className="text-[1.45rem] font-black leading-[1.05] tracking-tight text-foreground">Sua retrospectiva {RECAP_YEAR} <span className="recap-gold-text">chegou.</span></p>
                <p className="mt-1.5 text-sm text-muted-foreground"><b className="text-foreground">{data.treinos?.total ?? 0} treinos</b> e muito mais. Toque para ver.</p>
                <img src={logo} alt="Marombiew" className="mt-3 h-7 w-7 object-contain opacity-90" />
              </div>
              <span className="recap-btn-pulse flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground"><ChevronRight className="h-6 w-6" /></span>
            </div>
          </button>
        </div>
      </div>
      {open && <YearRecapStories recap={data} onClose={() => setOpen(false)} />}
    </>
  );
}
