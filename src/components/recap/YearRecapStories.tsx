import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { toPng } from 'html-to-image';
import { toast } from 'sonner';
import logo from '@/assets/logo_marombiew.png';
import { levelInfo } from '@/lib/xpLevels';
import { MONTH_LETTERS, MONTH_NAMES, fmtNum, recapSlides, strongestMonth, type SlideKey, type YearRecap } from '@/lib/yearRecap';

const SLIDE_MS = 6500;

function useCountUp(target: number, active: boolean, ms = 1100) {
  const [v, setV] = useState(0);
  useEffect(() => {
    if (!active) { setV(0); return; }
    let raf = 0; const t0 = performance.now();
    const tick = (t: number) => {
      const p = Math.min(1, (t - t0) / ms);
      setV(target * (1 - Math.pow(1 - p, 3)));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, active, ms]);
  return v;
}

function Num({ value, digits = 0, className = '' }: { value: number; digits?: number; className?: string }) {
  const v = useCountUp(value || 0, true);
  return <span className={`tabular-nums ${className}`}>{fmtNum(v, digits)}</span>;
}

const GLOWS: Record<string, [string, string]> = {
  abertura: ['-left-1/4 -top-1/4 bg-primary/40', '-bottom-1/3 -right-1/4 bg-gold/25'],
  treinos: ['-right-1/3 -top-1/4 bg-primary/35', '-bottom-1/4 -left-1/3 bg-gold-deep/30'],
  forca: ['-left-1/3 top-1/4 bg-gold/30', '-right-1/4 -top-1/3 bg-primary/30'],
  estilo: ['-right-1/4 top-1/3 bg-primary/30', '-left-1/3 -top-1/4 bg-gold-deep/35'],
  cardio: ['-left-1/4 -bottom-1/4 bg-primary/35', '-right-1/3 -top-1/4 bg-gold/25'],
  dieta: ['-right-1/3 -bottom-1/4 bg-gold/30', '-left-1/4 -top-1/4 bg-primary/30'],
  corpo: ['-left-1/3 -top-1/3 bg-gold-deep/40', '-right-1/4 bottom-0 bg-primary/30'],
  constancia: ['-right-1/4 -top-1/4 bg-primary/30', '-left-1/4 bottom-0 bg-gold/25'],
  niveis: ['left-0 -top-1/3 bg-gold/35', '-right-1/3 -bottom-1/4 bg-primary/30'],
  final: ['-left-1/4 -top-1/4 bg-primary/40', '-bottom-1/4 -right-1/4 bg-gold/30'],
};

function Backdrop({ k, children }: { k: string; children: ReactNode }) {
  const final = k === 'final';
  const [g1, g2] = GLOWS[k] ?? GLOWS.abertura;
  return (
    <div className="recap-surface relative h-full w-full overflow-hidden">
      <div className={`recap-glow-pulse pointer-events-none absolute h-[65%] w-[110%] rounded-full blur-[100px] ${g1}`} />
      <div className={`pointer-events-none absolute h-[55%] w-[100%] rounded-full blur-[110px] ${g2}`} />
      <div className="recap-grain pointer-events-none absolute inset-0 opacity-[0.13] mix-blend-overlay" />
      <div className={`relative flex h-full flex-col overflow-hidden px-6 pt-[4.5rem] sm:px-7 ${final ? 'pb-5' : 'pb-[5.5rem]'}`}>{children}</div>
      {!final && <img src={logo} alt="Marombiew" className="pointer-events-none absolute bottom-5 left-1/2 h-12 w-12 -translate-x-1/2 object-contain drop-shadow-[0_4px_18px_hsl(var(--primary)/0.45)]" />}
    </div>
  );
}

const Kicker = ({ children }: { children: ReactNode }) => (
  <p className="inline-flex w-fit items-center gap-2 text-[11px] font-bold uppercase tracking-[0.3em] text-primary">
    <span className="h-px w-6 bg-gradient-to-r from-transparent to-primary" />{children}</p>);
const Big = ({ children }: { children: ReactNode }) => <h2 className="mt-3 text-[clamp(2rem,10.5vw,2.75rem)] font-black leading-[0.95] tracking-tight text-foreground">{children}</h2>;
const Hero = ({ children }: { children: ReactNode }) => <p className="recap-gold-text mt-3 text-[clamp(4.25rem,24vw,6.5rem)] font-black leading-[0.9] tracking-tighter drop-shadow-[0_6px_30px_hsl(var(--primary)/0.35)]">{children}</p>;
const Sub = ({ children }: { children: ReactNode }) => <p className="text-[clamp(1.05rem,5vw,1.3rem)] font-extrabold text-foreground">{children}</p>;
const Tile = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="recap-glass min-w-0 rounded-2xl p-3.5">
    <p className="text-[10px] font-bold uppercase leading-tight tracking-[0.14em] text-gold">{label}</p>
    <div className="mt-1 break-words text-[clamp(1.1rem,5.5vw,1.5rem)] font-black leading-tight text-foreground">{children}</div>
  </div>
);
const Gold = ({ children }: { children: ReactNode }) => <span className="recap-gold-text">{children}</span>;

function Slide({ k, r }: { k: SlideKey; r: YearRecap }) {
  const first = (r.nome || '').split(' ')[0] || 'Você';
  switch (k) {
    case 'abertura':
      return (<div className="flex flex-1 flex-col items-center justify-center text-center">
        <img src={logo} alt="Marombiew" className="h-[clamp(6.5rem,32vw,9rem)] w-[clamp(6.5rem,32vw,9rem)] object-contain drop-shadow-[0_10px_40px_hsl(var(--primary)/0.5)]" />
        <p className="mt-6 text-[11px] font-bold uppercase tracking-[0.35em] text-primary">Retrospectiva</p>
        <p className="recap-gold-text text-[clamp(4.5rem,26vw,7rem)] font-black leading-[0.9] tracking-tighter">{r.ano}</p>
        <h2 className="mt-4 text-[clamp(1.6rem,8vw,2.2rem)] font-black leading-[1] tracking-tight text-foreground">{first}, seu {r.ano} foi <Gold>enorme.</Gold></h2>
        <p className="mt-8 animate-pulse text-xs font-bold uppercase tracking-[0.25em] text-muted-foreground">Toque para começar →</p>
      </div>);
    case 'treinos': {
      const max = Math.max(1, ...r.treinos.por_mes); const best = strongestMonth(r.treinos.por_mes);
      return (<div className="flex flex-1 flex-col">
        <Kicker>Treinos</Kicker>
        <Hero><Num value={r.treinos.total} /></Hero>
        <Sub>treinos feitos em {r.ano}</Sub>
        <div className="mt-5 flex h-[clamp(5.5rem,22vh,8rem)] items-end gap-1.5">
          {r.treinos.por_mes.map((v, i) => (
            <div key={i} className="flex flex-1 flex-col items-center gap-1">
              <div className={`w-full rounded-t-md transition-all duration-700 ${i === best ? 'bg-gradient-to-t from-gold-deep to-primary shadow-[0_0_18px_hsl(var(--primary)/0.5)]' : 'bg-foreground/15'}`} style={{ height: `${(v / max) * 100}%`, minHeight: v ? 4 : 2 }} />
              <span className="text-[10px] text-muted-foreground">{MONTH_LETTERS[i]}</span>
            </div>))}
        </div>
        <p className="mt-3 text-sm text-foreground">Seu mês mais forte foi <b className="text-primary">{MONTH_NAMES[best]}</b>, com {r.treinos.por_mes[best]} treinos.</p>
        <div className="mt-5 grid grid-cols-2 gap-3">
          {r.treinos.toneladas > 0 && <Tile label="Toneladas levantadas"><Num value={r.treinos.toneladas} digits={1} /> t</Tile>}
          {r.treinos.favorito && <Tile label="Exercício favorito"><span className="text-base font-extrabold">{r.treinos.favorito}</span></Tile>}
        </div>
      </div>);
    }
    case 'forca':
      return (<div className="flex flex-1 flex-col">
        <Kicker>Força</Kicker><Big>Você ficou <span className="recap-gold-text">mais forte.</span></Big>
        <div className="mt-7 space-y-5">
          {r.forca.map((f, i) => (<div key={f.nome}>
            <div className="flex items-baseline justify-between gap-3">
              <p className="truncate text-sm font-bold text-foreground">{i + 1}. {f.nome}</p>
              <p className="recap-gold-text text-3xl font-black">+<Num value={f.pct} />%</p>
            </div>
            <div className="mt-1 h-2.5 overflow-hidden rounded-full bg-foreground/10"><div className="h-full rounded-full bg-gradient-to-r from-gold-deep to-primary transition-all duration-1000" style={{ width: `${Math.min(100, (f.pct / Math.max(...r.forca.map((x) => x.pct))) * 100)}%` }} /></div>
            <p className="mt-1 text-xs text-muted-foreground">{fmtNum(f.de, 1)} kg → {fmtNum(f.ate, 1)} kg</p>
          </div>))}
        </div>
      </div>);
    case 'estilo': {
      const top = r.estilo.grupos[0];
      return (<div className="flex flex-1 flex-col">
        <Kicker>Seu estilo</Kicker>
        {top ? <Big>Time <span className="recap-gold-text">{top.nome}</span></Big> : <Big>Seu jeito de treinar</Big>}
        <div className="mt-6 space-y-2">
          {r.estilo.grupos.map((g) => (<div key={g.nome} className="flex items-center gap-3">
            <span className="w-28 truncate text-sm text-foreground">{g.nome}</span>
            <div className="h-2 flex-1 overflow-hidden rounded-full bg-foreground/10"><div className="h-full rounded-full bg-gradient-to-r from-gold-deep to-primary" style={{ width: `${g.pct}%` }} /></div>
            <span className="w-10 text-right text-sm font-bold text-primary">{g.pct}%</span>
          </div>))}
        </div>
        <div className="mt-auto grid grid-cols-3 gap-2 pt-5">
          {r.estilo.periodo && <Tile label="Horário"><span className="text-base">Time {r.estilo.periodo}</span></Tile>}
          {r.estilo.dia && <Tile label="Dia favorito"><span className="text-base">{r.estilo.dia}</span></Tile>}
          {r.estilo.horas > 0 && <Tile label="Horas"><Num value={r.estilo.horas} />h</Tile>}
        </div>
      </div>);
    }
    case 'cardio':
      return (<div className="relative flex flex-1 flex-col">
        {r.cardio.modalidade && (<div className="pointer-events-none absolute -inset-x-24 top-1/3 -rotate-12 space-y-2 opacity-20">
          {[0, 1, 2].map((row) => (<div key={row} className="recap-marquee whitespace-nowrap text-5xl font-black uppercase text-primary" style={{ animationDirection: row % 2 ? 'reverse' : 'normal' }}>
            {Array(8).fill(r.cardio.modalidade).join(' · ')}</div>))}
        </div>)}
        <Kicker>Cardio</Kicker>
        <Hero><Num value={r.cardio.sessoes} /></Hero>
        <Sub>sessões de cardio</Sub>
        <div className="relative mt-auto grid grid-cols-2 gap-3">
          {!!r.cardio.horas && <Tile label="Horas"><Num value={r.cardio.horas} digits={1} />h</Tile>}
          {r.cardio.modalidade && <Tile label="Modalidade favorita"><span className="text-base">{r.cardio.modalidade}</span></Tile>}
        </div>
      </div>);
    case 'dieta':
      return (<div className="flex flex-1 flex-col">
        <Kicker>Dieta</Kicker>
        <Hero><Num value={r.dieta.dias} /></Hero>
        <Sub>dias com a dieta registrada</Sub>
        <div className="mt-8 grid grid-cols-2 gap-3">
          <Tile label="Refeições registradas"><Num value={r.dieta.refeicoes} /></Tile>
          <Tile label="Maior sequência"><Num value={r.dieta.sequencia} /> dias</Tile>
        </div>
      </div>);
    case 'corpo': {
      const c = r.corpo!; const rows: [string, number | null | undefined, number | null | undefined, string, number][] = [
        ['Peso', c.peso_de, c.peso_ate, 'kg', 1], ['% de gordura', c.gord_de, c.gord_ate, '%', 1], ['Massa magra', c.mm_de, c.mm_ate, 'kg', 1]];
      return (<div className="flex flex-1 flex-col">
        <Kicker>Corpo</Kicker><Big>Seu corpo em <span className="recap-gold-text">números.</span></Big>
        <p className="mt-2 text-xs text-muted-foreground">{c.fonte === 'avaliacao' ? 'Da primeira à última avaliação do ano' : 'Da primeira à última pesagem do ano'}</p>
        <div className="mt-6 space-y-3">
          {rows.filter(([, a, b]) => a != null && b != null).map(([l, a, b, u, d]) => {
            const diff = Number(b) - Number(a);
            return (<div key={l} className="recap-glass rounded-2xl p-4">
              <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-gold">{l}</p>
              <div className="flex items-baseline justify-between">
                <p className="text-xl font-black text-foreground">{fmtNum(a, d)} → <Num value={Number(b)} digits={d} /> {u}</p>
                <p className="text-lg font-black text-primary">{diff > 0 ? '+' : ''}{fmtNum(diff, d)}</p>
              </div>
            </div>);
          })}
        </div>
      </div>);
    }
    case 'constancia': {
      const set = new Set(r.constancia.datas); const days: string[] = [];
      for (let d = new Date(r.ano, 0, 1); d.getFullYear() === r.ano; d.setDate(d.getDate() + 1))
        days.push(`${r.ano}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`);
      const lead = (new Date(r.ano, 0, 1).getDay() + 6) % 7;
      return (<div className="flex flex-1 flex-col">
        <Kicker>Constância</Kicker>
        <Hero><Num value={r.constancia.dias_ativos} /></Hero>
        <Sub>dias ativos</Sub>
        <div className="mt-5 grid grid-flow-col grid-rows-7 gap-[2px]">
          {Array(lead).fill(0).map((_, i) => <div key={`l${i}`} className="aspect-square" />)}
          {days.map((d) => <div key={d} className={`aspect-square rounded-[2px] ${set.has(d) ? 'bg-primary shadow-[0_0_4px_hsl(var(--primary)/0.6)]' : 'bg-foreground/[0.07]'}`} />)}
        </div>
        <div className="mt-auto grid grid-cols-3 gap-2 pt-5">
          <Tile label="Maior sequência"><Num value={r.constancia.sequencia} /> d</Tile>
          <Tile label="Pesagens"><Num value={r.constancia.pesagens} /></Tile>
          <Tile label="Fotos"><Num value={r.constancia.fotos} /></Tile>
        </div>
      </div>);
    }
    case 'niveis': {
      const n = r.niveis; const best = levelInfo(n.melhor);
      return (<div className="flex flex-1 flex-col">
        <Kicker>Níveis</Kicker><Big>Seu melhor nível: <span style={{ color: best.color }}>{best.label} {best.emoji}</span></Big>
        <div className="mt-6 flex flex-wrap gap-2">
          {['diamante', 'platina', 'ouro', 'prata', 'bronze'].filter((k) => n.meses[k]).map((k) => (
            <span key={k} className="recap-glass rounded-full px-3 py-1.5 text-sm font-bold" style={{ color: levelInfo(k).color }}>
              {n.meses[k]} {n.meses[k] === 1 ? 'mês' : 'meses'} {levelInfo(k).label}</span>))}
        </div>
        <div className="mt-6 grid grid-cols-2 gap-3">
          <Tile label="XP no ano"><Num value={n.xp_ano} /></Tile>
          {n.sequencia > 1 && <Tile label="Maior sequência"><Num value={n.sequencia} /> meses</Tile>}
          {n.ranking && <Tile label="Ranking"><Num value={n.ranking} />º de {n.total_alunos}</Tile>}
          {n.top_pct && <Tile label="Entre os alunos"><span className="recap-gold-text">Top {n.top_pct}%</span></Tile>}
        </div>
      </div>);
    }
    default: return null;
  }
}

type Stat = { label: string; value: string; note?: string; wide?: boolean };
function finalStats(r: YearRecap): Stat[] {
  const s: Stat[] = [];
  if (r.treinos?.total) s.push({ label: 'Treinos', value: fmtNum(r.treinos.total) });
  if (r.treinos?.toneladas) s.push({ label: 'Toneladas', value: `${fmtNum(r.treinos.toneladas, 1)} t` });
  if (r.constancia?.dias_ativos) s.push({ label: 'Dias ativos', value: fmtNum(r.constancia.dias_ativos) });
  if (r.constancia?.sequencia) s.push({ label: 'Maior sequência', value: `${r.constancia.sequencia} dias` });
  if (r.niveis?.melhor) s.push({ label: 'Melhor nível', value: levelInfo(r.niveis.melhor).label });
  if (r.cardio?.sessoes) s.push({ label: 'Cardio', value: `${fmtNum(r.cardio.sessoes)} sessões` });
  if (s.length % 2 === 1 && r.niveis?.top_pct) s.push({ label: 'Ranking', value: `Top ${r.niveis.top_pct}%` });
  const f = r.forca?.[0];
  if (f?.pct) s.push({ label: 'Maior evolução de carga', value: `+${fmtNum(f.pct)}%`, note: `${f.nome} · ${fmtNum(f.de, 1)} → ${fmtNum(f.ate, 1)} kg`, wide: true });
  return s;
}

function FinalCard({ r }: { r: YearRecap }) {
  const stats = finalStats(r);
  return (
    <div className="flex flex-col">
      <Kicker>{(r.nome || 'Aluno').toUpperCase()} · {r.ano}</Kicker>
      <h2 className="mt-2 text-[clamp(1.9rem,9.5vw,2.5rem)] font-black leading-[0.95] tracking-tight text-foreground">Meu {r.ano} em <Gold>números.</Gold></h2>
      <div className="mt-4 grid grid-cols-2 gap-2">
        {stats.map((st) => (
          <div key={st.label} className={`recap-glass min-w-0 rounded-2xl px-3 py-2.5 ${st.wide ? 'col-span-2' : ''}`}>
            <p className="truncate text-[10px] font-bold uppercase tracking-[0.18em] text-gold">{st.label}</p>
            <p className="recap-gold-text truncate text-[clamp(1.2rem,6vw,1.6rem)] font-black leading-tight">{st.value}</p>
            {st.note && <p className="truncate text-[11px] text-muted-foreground">{st.note}</p>}
          </div>))}
      </div>
    </div>
  );
}

/** 1080×1920 Instagram story: 250px top and 300px bottom stay free of information. */
function ExportCard({ r }: { r: YearRecap }) {
  const stats = finalStats(r);
  const rows = Math.ceil(stats.reduce((n, st) => n + (st.wide ? 2 : 1), 0) / 2);
  const tileH = rows >= 4 ? 168 : 200;
  return (
    <div className="relative overflow-hidden" style={{ width: 1080, height: 1920, background: 'linear-gradient(155deg, hsl(var(--background)) 0%, hsl(var(--graphite)) 52%, hsl(var(--background)) 100%)' }}>
      <div className="absolute" style={{ left: -380, top: -320, width: 1300, height: 1100, background: 'radial-gradient(closest-side, hsl(var(--primary) / 0.42), transparent)' }} />
      <div className="absolute" style={{ right: -420, bottom: -300, width: 1200, height: 1000, background: 'radial-gradient(closest-side, hsl(var(--gold) / 0.28), transparent)' }} />
      <div className="recap-grain absolute inset-0" style={{ opacity: 0.12, backgroundSize: '320px 320px' }} />
      <div className="absolute flex flex-col" style={{ left: 90, right: 90, top: 260, bottom: 310 }}>
        <p className="font-bold uppercase text-primary" style={{ fontSize: 34, letterSpacing: '0.28em' }}>{(r.nome || 'Aluno').toUpperCase()} · {r.ano}</p>
        <h2 className="font-black text-foreground" style={{ fontSize: 112, lineHeight: 0.95, letterSpacing: '-0.03em', marginTop: 18 }}>Meu {r.ano} em <span className="recap-gold-text">números.</span></h2>
        <div className="grid grid-cols-2" style={{ gap: 26, marginTop: 48 }}>
          {stats.map((st) => (
            <div key={st.label} className="flex flex-col justify-center overflow-hidden" style={{ gridColumn: st.wide ? 'span 2' : undefined, height: tileH, padding: '0 36px', borderRadius: 36, border: '2px solid hsl(var(--gold) / 0.35)', background: 'linear-gradient(160deg, hsl(var(--foreground) / 0.08), hsl(var(--foreground) / 0.02))' }}>
              <p className="font-bold uppercase text-gold" style={{ fontSize: 26, letterSpacing: '0.16em', whiteSpace: 'nowrap' }}>{st.label}</p>
              <p className="recap-gold-text font-black" style={{ fontSize: st.value.length > 10 ? 58 : 76, lineHeight: 1.05, whiteSpace: 'nowrap' }}>{st.value}</p>
              {st.note && <p className="text-muted-foreground" style={{ fontSize: 28, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{st.note}</p>}
            </div>))}
        </div>
        <div className="mt-auto flex flex-col items-center">
          <img src={logo} alt="Marombiew" style={{ width: 150, height: 150, objectFit: 'contain' }} />
          <p className="font-black text-foreground" style={{ fontSize: 38, marginTop: 14, letterSpacing: '0.04em' }}>@marombiew</p>
        </div>
      </div>
    </div>
  );
}

export default function YearRecapStories({ recap, onClose }: { recap: YearRecap; onClose: () => void }) {
  const slides = useMemo(() => recapSlides(recap), [recap]);
  const [i, setI] = useState(0);
  const [paused, setPaused] = useState(false);
  const [progress, setProgress] = useState(0);
  const holdRef = useRef<{ t: number; x: number } | null>(null);
  const exportRef = useRef<HTMLDivElement>(null);
  const isFinal = slides[i] === 'final';

  const next = useCallback(() => setI((v) => Math.min(slides.length - 1, v + 1)), [slides.length]);
  const prev = useCallback(() => setI((v) => Math.max(0, v - 1)), []);

  useEffect(() => { setProgress(0); }, [i]);
  useEffect(() => {
    if (paused || isFinal) return;
    let raf = 0; let last = performance.now();
    const tick = (t: number) => {
      const dt = t - last; last = t;
      setProgress((p) => {
        const np = p + dt / SLIDE_MS;
        if (np >= 1) { next(); return 1; }
        return np;
      });
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [paused, isFinal, i, next]);

  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); if (e.key === 'ArrowRight') next(); if (e.key === 'ArrowLeft') prev(); };
    window.addEventListener('keydown', onKey);
    return () => { document.body.style.overflow = prevOverflow; window.removeEventListener('keydown', onKey); };
  }, [onClose, next, prev]);

  const onDown = (e: React.PointerEvent) => { holdRef.current = { t: Date.now(), x: e.clientX }; setPaused(true); };
  const onUp = (e: React.PointerEvent) => {
    const h = holdRef.current; holdRef.current = null; setPaused(false);
    if (!h || Date.now() - h.t > 300 || isFinal) return;
    if (e.clientX > window.innerWidth / 3) next(); else prev();
  };

  const share = async () => {
    if (!exportRef.current) return;
    try {
      const url = await toPng(exportRef.current, { width: 1080, height: 1920, pixelRatio: 1, cacheBust: true, canvasWidth: 1080, canvasHeight: 1920 });
      const blob = await (await fetch(url)).blob();
      const file = new File([blob], `retrospectiva-${recap.ano}.png`, { type: 'image/png' });
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: `Meu ${recap.ano} na Marombiew` });
      } else {
        const a = document.createElement('a'); a.href = url; a.download = file.name; a.click();
      }
    } catch (err) {
      if ((err as Error)?.name !== 'AbortError') toast.error('Não foi possível gerar a imagem.');
    }
  };

  return createPortal(
    <div className="fixed inset-0 z-[100] bg-background" style={{ paddingTop: 'env(safe-area-inset-top)', paddingBottom: 'env(safe-area-inset-bottom)' }}>
      <style>{`@keyframes recapMarquee{from{transform:translateX(0)}to{transform:translateX(-50%)}}.recap-marquee{animation:recapMarquee 14s linear infinite}@keyframes recapIn{from{opacity:0;transform:translateY(14px)}to{opacity:1;transform:none}}.recap-in{animation:recapIn .45s ease-out}`}</style>
      <div className="relative mx-auto h-full max-w-md select-none">
        <div className="absolute inset-x-3 top-3 z-20 flex gap-1" style={{ marginTop: 'env(safe-area-inset-top)' }}>
          {slides.map((s, idx) => (<div key={s} className="h-1 flex-1 overflow-hidden rounded-full bg-foreground/20">
            <div className="h-full bg-primary" style={{ width: `${idx < i ? 100 : idx === i ? (isFinal ? 100 : progress * 100) : 0}%` }} /></div>))}
        </div>
        <button type="button" aria-label="Fechar retrospectiva" onClick={onClose} className="absolute right-3 top-6 z-30 flex h-11 w-11 items-center justify-center rounded-full text-foreground" style={{ marginTop: 'env(safe-area-inset-top)' }}>
          <X className="h-6 w-6" />
        </button>
        <div key={i} className="recap-in h-full" onPointerDown={onDown} onPointerUp={onUp} onPointerCancel={() => setPaused(false)}>
          <Backdrop k={slides[i]}>
            {isFinal ? (<div className="flex flex-1 flex-col">
              <FinalCard r={recap} />
              <div className="mt-auto space-y-2 pt-4" onPointerDown={(e) => e.stopPropagation()} onPointerUp={(e) => e.stopPropagation()}>
                <button type="button" onClick={share} className="recap-btn-pulse h-12 w-full rounded-2xl bg-gradient-to-r from-primary to-gold text-base font-black text-primary-foreground">Compartilhar</button>
                <button type="button" onClick={() => setI(0)} className="recap-glass h-11 w-full rounded-2xl text-sm font-bold text-foreground">Ver de novo</button>
                <div className="flex items-center justify-center gap-2.5 pt-1"><img src={logo} alt="Marombiew" className="h-11 w-11 object-contain" /><p className="text-xs text-muted-foreground">Obrigado por treinar com a gente em {recap.ano}.</p></div>
              </div>
            </div>) : <Slide k={slides[i]} r={recap} />}
          </Backdrop>
        </div>
      </div>
      <div className="pointer-events-none fixed left-[-9999px] top-0" aria-hidden>
        <div ref={exportRef}><ExportCard r={recap} /></div>
      </div>
    </div>,
    document.body,
  );
}
