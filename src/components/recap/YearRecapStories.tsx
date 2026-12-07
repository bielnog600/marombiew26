import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { toPng } from 'html-to-image';
import { toast } from 'sonner';
import logo from '@/assets/logo_marombiew.png';
import { levelInfo } from '@/lib/xpLevels';
import { MONTH_LETTERS, MONTH_NAMES, fmtNum, recapSlides, strongestMonth, type SlideKey, type YearRecap } from '@/lib/yearRecap';

const SLIDE_MS = 6500;
const GRAIN = "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='2' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)' opacity='.5'/%3E%3C/svg%3E\")";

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

function Backdrop({ children }: { children: ReactNode }) {
  return (
    <div className="relative h-full w-full overflow-hidden bg-background">
      <div className="pointer-events-none absolute -left-1/3 -top-1/4 h-[70%] w-[120%] rounded-full bg-primary/25 blur-[110px]" />
      <div className="pointer-events-none absolute -bottom-1/4 -right-1/3 h-[60%] w-[110%] rounded-full bg-primary/15 blur-[120px]" />
      <div className="pointer-events-none absolute inset-0 opacity-[0.12] mix-blend-overlay" style={{ backgroundImage: GRAIN }} />
      <div className="relative flex h-full flex-col px-7 pb-24 pt-20">{children}</div>
      <img src={logo} alt="Marombiew" className="absolute bottom-7 left-1/2 h-6 -translate-x-1/2 object-contain opacity-80" />
    </div>
  );
}

const Kicker = ({ children }: { children: ReactNode }) => <p className="text-xs font-bold uppercase tracking-[0.25em] text-primary">{children}</p>;
const Big = ({ children }: { children: ReactNode }) => <h2 className="mt-3 text-[2.6rem] font-black leading-[0.95] tracking-tight text-foreground">{children}</h2>;
const Tile = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="rounded-2xl border border-border/60 bg-card/70 p-4 backdrop-blur">
    <p className="text-[11px] uppercase tracking-wider text-muted-foreground">{label}</p>
    <div className="mt-1 text-2xl font-black leading-tight text-foreground">{children}</div>
  </div>
);

function Slide({ k, r }: { k: SlideKey; r: YearRecap }) {
  const first = (r.nome || '').split(' ')[0] || 'Você';
  switch (k) {
    case 'abertura':
      return (<div className="flex flex-1 flex-col justify-center">
        <Kicker>Retrospectiva {r.ano}</Kicker>
        <Big>{first}, seu {r.ano} foi <span className="text-primary">enorme.</span></Big>
        <p className="mt-10 animate-pulse text-sm text-muted-foreground">Toque para começar →</p>
      </div>);
    case 'treinos': {
      const max = Math.max(1, ...r.treinos.por_mes); const best = strongestMonth(r.treinos.por_mes);
      return (<div className="flex flex-1 flex-col">
        <Kicker>Treinos</Kicker>
        <p className="mt-4 text-[6rem] font-black leading-none text-primary"><Num value={r.treinos.total} /></p>
        <p className="text-xl font-bold text-foreground">treinos feitos em {r.ano}</p>
        <div className="mt-6 flex h-32 items-end gap-1.5">
          {r.treinos.por_mes.map((v, i) => (
            <div key={i} className="flex flex-1 flex-col items-center gap-1">
              <div className={`w-full rounded-t-md transition-all duration-700 ${i === best ? 'bg-primary' : 'bg-primary/35'}`} style={{ height: `${(v / max) * 100}%`, minHeight: v ? 4 : 2 }} />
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
        <Kicker>Força</Kicker><Big>Você ficou <span className="text-primary">mais forte.</span></Big>
        <div className="mt-8 space-y-5">
          {r.forca.map((f, i) => (<div key={f.nome}>
            <div className="flex items-baseline justify-between gap-3">
              <p className="truncate text-sm font-bold text-foreground">{i + 1}. {f.nome}</p>
              <p className="text-2xl font-black text-primary">+<Num value={f.pct} />%</p>
            </div>
            <div className="mt-1 h-2.5 overflow-hidden rounded-full bg-secondary"><div className="h-full rounded-full bg-primary transition-all duration-1000" style={{ width: `${Math.min(100, (f.pct / Math.max(...r.forca.map((x) => x.pct))) * 100)}%` }} /></div>
            <p className="mt-1 text-xs text-muted-foreground">{fmtNum(f.de, 1)} kg → {fmtNum(f.ate, 1)} kg</p>
          </div>))}
        </div>
      </div>);
    case 'estilo': {
      const top = r.estilo.grupos[0];
      return (<div className="flex flex-1 flex-col">
        <Kicker>Seu estilo</Kicker>
        {top ? <Big>Time <span className="text-primary">{top.nome}</span></Big> : <Big>Seu jeito de treinar</Big>}
        <div className="mt-6 space-y-2">
          {r.estilo.grupos.map((g) => (<div key={g.nome} className="flex items-center gap-3">
            <span className="w-28 truncate text-sm text-foreground">{g.nome}</span>
            <div className="h-2 flex-1 overflow-hidden rounded-full bg-secondary"><div className="h-full rounded-full bg-primary" style={{ width: `${g.pct}%` }} /></div>
            <span className="w-10 text-right text-sm font-bold text-primary">{g.pct}%</span>
          </div>))}
        </div>
        <div className="mt-6 grid grid-cols-3 gap-2">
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
        <p className="mt-4 text-[6rem] font-black leading-none text-primary"><Num value={r.cardio.sessoes} /></p>
        <p className="text-xl font-bold text-foreground">sessões de cardio</p>
        <div className="relative mt-auto grid grid-cols-2 gap-3">
          {!!r.cardio.horas && <Tile label="Horas"><Num value={r.cardio.horas} digits={1} />h</Tile>}
          {r.cardio.modalidade && <Tile label="Modalidade favorita"><span className="text-base">{r.cardio.modalidade}</span></Tile>}
        </div>
      </div>);
    case 'dieta':
      return (<div className="flex flex-1 flex-col">
        <Kicker>Dieta</Kicker>
        <p className="mt-4 text-[6rem] font-black leading-none text-primary"><Num value={r.dieta.dias} /></p>
        <p className="text-xl font-bold text-foreground">dias com a dieta registrada</p>
        <div className="mt-8 grid grid-cols-2 gap-3">
          <Tile label="Refeições registradas"><Num value={r.dieta.refeicoes} /></Tile>
          <Tile label="Maior sequência"><Num value={r.dieta.sequencia} /> dias</Tile>
        </div>
      </div>);
    case 'corpo': {
      const c = r.corpo!; const rows: [string, number | null | undefined, number | null | undefined, string, number][] = [
        ['Peso', c.peso_de, c.peso_ate, 'kg', 1], ['% de gordura', c.gord_de, c.gord_ate, '%', 1], ['Massa magra', c.mm_de, c.mm_ate, 'kg', 1]];
      return (<div className="flex flex-1 flex-col">
        <Kicker>Corpo</Kicker><Big>Seu corpo em <span className="text-primary">números.</span></Big>
        <p className="mt-2 text-xs text-muted-foreground">{c.fonte === 'avaliacao' ? 'Da primeira à última avaliação do ano' : 'Da primeira à última pesagem do ano'}</p>
        <div className="mt-6 space-y-3">
          {rows.filter(([, a, b]) => a != null && b != null).map(([l, a, b, u, d]) => {
            const diff = Number(b) - Number(a);
            return (<div key={l} className="rounded-2xl border border-border/60 bg-card/70 p-4">
              <p className="text-[11px] uppercase tracking-wider text-muted-foreground">{l}</p>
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
        <p className="mt-4 text-[5rem] font-black leading-none text-primary"><Num value={r.constancia.dias_ativos} /></p>
        <p className="text-xl font-bold text-foreground">dias ativos</p>
        <div className="mt-5 grid grid-flow-col grid-rows-7 gap-[2px]">
          {Array(lead).fill(0).map((_, i) => <div key={`l${i}`} className="aspect-square" />)}
          {days.map((d) => <div key={d} className={`aspect-square rounded-[2px] ${set.has(d) ? 'bg-primary' : 'bg-secondary'}`} />)}
        </div>
        <div className="mt-5 grid grid-cols-3 gap-2">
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
            <span key={k} className="rounded-full border border-border/60 bg-card/70 px-3 py-1.5 text-sm font-bold" style={{ color: levelInfo(k).color }}>
              {n.meses[k]} {n.meses[k] === 1 ? 'mês' : 'meses'} {levelInfo(k).label}</span>))}
        </div>
        <div className="mt-6 grid grid-cols-2 gap-3">
          <Tile label="XP no ano"><Num value={n.xp_ano} /></Tile>
          {n.sequencia > 1 && <Tile label="Maior sequência"><Num value={n.sequencia} /> meses</Tile>}
          {n.ranking && <Tile label="Ranking"><Num value={n.ranking} />º de {n.total_alunos}</Tile>}
          {n.top_pct && <Tile label="Entre os alunos"><span className="text-primary">Top {n.top_pct}%</span></Tile>}
        </div>
      </div>);
    }
    default: return null;
  }
}

function finalStats(r: YearRecap) {
  const s: [string, string][] = [];
  if (r.treinos?.total) s.push(['Treinos', fmtNum(r.treinos.total)]);
  if (r.treinos?.toneladas) s.push(['Toneladas', fmtNum(r.treinos.toneladas, 1)]);
  if (r.constancia?.dias_ativos) s.push(['Dias ativos', fmtNum(r.constancia.dias_ativos)]);
  if (r.constancia?.sequencia) s.push(['Maior sequência', `${r.constancia.sequencia} dias`]);
  if (r.niveis?.melhor) s.push(['Melhor nível', levelInfo(r.niveis.melhor).label]);
  if (r.niveis?.top_pct) s.push(['Ranking', `Top ${r.niveis.top_pct}%`]);
  return s.slice(0, 6);
}

function FinalCard({ r, big = false }: { r: YearRecap; big?: boolean }) {
  const stats = finalStats(r);
  return (
    <div className={`flex h-full flex-col ${big ? 'p-24' : ''}`}>
      <Kicker>{(r.nome || 'Aluno').toUpperCase()} · {r.ano}</Kicker>
      <h2 className={`mt-3 font-black leading-[0.95] tracking-tight text-foreground ${big ? 'text-[120px]' : 'text-[2.4rem]'}`}>Meu {r.ano} em <span className="text-primary">números.</span></h2>
      <div className={`mt-8 grid grid-cols-2 ${big ? 'gap-10' : 'gap-3'}`}>
        {stats.map(([l, v]) => (
          <div key={l} className={`rounded-2xl border border-border/60 bg-card/70 ${big ? 'p-10' : 'p-3'}`}>
            <p className={`uppercase tracking-wider text-muted-foreground ${big ? 'text-3xl' : 'text-[10px]'}`}>{l}</p>
            <p className={`font-black text-primary ${big ? 'text-7xl' : 'text-2xl'}`}>{v}</p>
          </div>))}
      </div>
      {big && <img src={logo} alt="Marombiew" className="mx-auto mt-auto h-20 object-contain" />}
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
      const url = await toPng(exportRef.current, { width: 1080, height: 1920, pixelRatio: 1, cacheBust: true });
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
          <Backdrop>
            {isFinal ? (<div className="flex flex-1 flex-col">
              <FinalCard r={recap} />
              <div className="mt-auto space-y-2 pt-6" onPointerDown={(e) => e.stopPropagation()} onPointerUp={(e) => e.stopPropagation()}>
                <button type="button" onClick={share} className="h-12 w-full rounded-2xl bg-primary text-base font-black text-primary-foreground">Compartilhar</button>
                <button type="button" onClick={() => setI(0)} className="h-11 w-full rounded-2xl border border-border text-sm font-bold text-foreground">Ver de novo</button>
                <p className="pt-1 text-center text-xs text-muted-foreground">Obrigado por treinar com a gente em {recap.ano}.</p>
              </div>
            </div>) : <Slide k={slides[i]} r={recap} />}
          </Backdrop>
        </div>
      </div>
      <div className="pointer-events-none fixed left-[-9999px] top-0" aria-hidden>
        <div ref={exportRef} style={{ width: 1080, height: 1920 }} className="relative overflow-hidden bg-background">
          <div className="absolute -left-1/3 -top-1/4 h-[70%] w-[120%] rounded-full bg-primary/25 blur-[200px]" />
          <div className="absolute -bottom-1/4 -right-1/3 h-[60%] w-[110%] rounded-full bg-primary/15 blur-[200px]" />
          <div className="relative h-full"><FinalCard r={recap} big /></div>
          <p className="absolute bottom-48 w-full text-center text-3xl text-muted-foreground">Obrigado por treinar com a gente em {recap.ano}.</p>
        </div>
      </div>
    </div>,
    document.body,
  );
}
