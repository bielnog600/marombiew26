import { useState } from 'react';
import { ChevronRight, X } from 'lucide-react';
import { useYearRecap } from '@/hooks/useYearRecap';
import { RECAP_YEAR, fmtNum, canPreviewRecap, recapCardVisible } from '@/lib/yearRecap';
import YearRecapStories from './YearRecapStories';
import './recap.css';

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
      <div className="rx relative">
        <button type="button" onClick={() => setOpen(true)} className="rc" aria-label={`Seu ${RECAP_YEAR} em números chegou. Ver retrospectiva`}>
          <span className="shine" />
          <span className="wm" aria-hidden>{RECAP_YEAR}</span>
          <span className="rx-grain" />
          <span className="pill"><i />RETROSPECTIVA {RECAP_YEAR}</span>
          <h3>Seu {RECAP_YEAR} <em>em números</em> chegou.</h3>
          <p className="s"><b>{fmtNum(data.treinos?.total ?? 0)} treinos</b>{data.treinos?.toneladas ? <>, <b>{fmtNum(data.treinos.toneladas, 1)} toneladas</b></> : null} e muito mais.</p>
          <span className="lg"><img src="/pwa-512.png" alt="" />MAROMBIEW</span>
          <span className="go"><ChevronRight className="h-6 w-6" strokeWidth={3} /></span>
        </button>
        <button type="button" aria-label="Dispensar retrospectiva" className="rc-x x" onClick={() => { localStorage.setItem(key, '1'); setDismissed(true); }}
          style={{ position: 'absolute', top: 14, right: 14, width: 26, height: 26, borderRadius: '50%', background: 'rgba(255,255,255,.07)', color: '#9aa0a8', display: 'grid', placeItems: 'center', zIndex: 4 }}><X className="h-3.5 w-3.5" /></button>
      </div>
      {open && <YearRecapStories recap={data} onClose={() => setOpen(false)} />}
    </>
  );
}
