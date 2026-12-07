import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { toPng } from 'html-to-image';
import { toast } from 'sonner';
import './recap.css';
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

const LOGO = '/pwa-512.png';
const W = 1080, H = 1920;
// glow1 / glow2 positions per slide (canvas px)
const GLOWS: Record<string, [React.CSSProperties, React.CSSProperties]> = {
  abertura: [{ left: -110, top: -620 }, { left: -560, bottom: -420 }],
  treinos: [{ right: -520, top: -560 }, { left: -560, bottom: -420 }],
  forca: [{ right: -520, top: -560 }, { left: -560, bottom: -420 }],
  estilo: [{ left: -620, top: -480 }, { right: -520, bottom: -380 }],
  cardio: [{ right: -560, top: 200 }, { left: -600, top: -500 }],
  dieta: [{ left: -540, top: -560 }, { right: -500, bottom: -360 }],
  corpo: [{ right: -480, top: -620 }, { left: -520, top: 700 }],
  constancia: [{ left: -600, top: -520 }, { right: -560, bottom: -300 }],
  niveis: [{ right: -300, top: -700 }, { left: -560, bottom: -420 }],
  final: [{ right: -520, top: -560 }, { left: -560, bottom: -420 }],
};

function Canvas({ k, children, foot = true }: { k: string; children: ReactNode; foot?: boolean }) {
  const [g1, g2] = GLOWS[k] ?? GLOWS.forca;
  return (
    <div className="st">
      <div className="glow1" style={g1} />
      <div className="glow2" style={g2} />
      <div className="wm">2026</div>
      <div className="rx-grain" />
      {children}
      {foot && <div className="foot"><img src={LOGO} alt="Marombiew" /><span>MAROMBIEW</span></div>}
    </div>
  );
}

const Item = ({ title, sub, badge, pct }: { title: ReactNode; sub?: ReactNode; badge: ReactNode; pct?: number }) => (
  <div className="it">
    <h4>{title}</h4>
    <span className="bd">{badge}</span>
    {pct != null ? <div className="bar"><i style={{ width: `${Math.max(3, Math.min(100, pct))}%` }} /></div> : sub ? <span>{sub}</span> : null}
    {pct != null && sub && <span style={{ gridColumn: 1 }}>{sub}</span>}
  </div>
);
const Cell = ({ label, children, y = false }: { label: string; children: ReactNode; y?: boolean }) => (
  <div className={`cell ${y ? 'y' : ''}`}><p>{label}</p><b>{children}</b></div>
);

function Slide({ k, r }: { k: SlideKey; r: YearRecap }) {
  const first = (r.nome || '').split(' ')[0] || 'Você';
  switch (k) {
    case 'abertura':
      return (<div className="rx-body" style={{ alignItems: 'center', justifyContent: 'center', textAlign: 'center', bottom: 120 }}>
        <img src={LOGO} alt="Marombiew" style={{ width: 300, height: 300, borderRadius: '50%', filter: 'drop-shadow(0 20px 80px rgba(255,196,0,.45))' }} />
        <p className="rx-k" style={{ marginTop: 60 }}>Retrospectiva</p>
        <p className="rx-big" style={{ margin: 0 }}>{r.ano}</p>
        <h2 className="rx-h" style={{ fontSize: 96 }}>{first}, seu {r.ano} foi <em>enorme.</em></h2>
        <p className="rx-cap" style={{ marginTop: 70, fontSize: 32, letterSpacing: '.24em', textTransform: 'uppercase' }} >Toque para começar →</p>
      </div>);
    case 'treinos': {
      const max = Math.max(1, ...r.treinos.por_mes); const best = strongestMonth(r.treinos.por_mes);
      return (<div className="rx-body">
        <p className="rx-k">Treinos</p>
        <h2 className="rx-h">Você não <em>parou.</em></h2>
        <p className="rx-big"><Num value={r.treinos.total} /></p>
        <p className="rx-cap">treinos concluídos · mais forte em <b>{MONTH_NAMES[best]}</b></p>
        <div className="rx-month">
          {r.treinos.por_mes.map((v, i) => (<div key={i}><i className={i === best ? 'on' : ''} style={{ height: `${Math.max(2, (v / max) * 100)}%` }} /><span>{MONTH_LETTERS[i]}</span></div>))}
        </div>
        <div className="rx-grid" style={{ marginTop: 44 }}>
          {r.treinos.toneladas > 0 && <Cell label="Toneladas" y><Num value={r.treinos.toneladas} digits={1} /><small>t</small></Cell>}
          {r.treinos.favorito && <Cell label="Favorito"><span style={{ fontSize: 44 }}>{r.treinos.favorito}</span></Cell>}
        </div>
      </div>);
    }
    case 'forca': {
      const max = Math.max(...r.forca.map((x) => x.pct));
      return (<div className="rx-body">
        <p className="rx-k">Força</p>
        <h2 className="rx-h">Você ficou<br />mais forte.</h2>
        <p className="rx-big" style={{ fontSize: r.forca[0].pct >= 100 ? 230 : 270 }}>+<Num value={r.forca[0].pct} />%</p>
        <p className="rx-cap" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', marginTop: 8, lineHeight: 1.3, flex: 'none' }}>de carga no {r.forca[0].nome}</p>
        <div className="rx-lst" style={{ marginTop: 34, gap: 18 }}>
          {r.forca.map((f) => <Item key={f.nome} title={f.nome} badge={`+${fmtNum(f.pct)}%`} pct={(f.pct / max) * 100} sub={`${fmtNum(f.de, 1)} kg → ${fmtNum(f.ate, 1)} kg`} />)}
        </div>
      </div>);
    }
    case 'estilo': {
      const top = r.estilo.grupos[0];
      return (<div className="rx-body">
        <p className="rx-k">Seu estilo</p>
        <h2 className="rx-h">Time <em>{top?.nome ?? 'Marombiew'}</em></h2>
        <div className="rx-lst">
          {r.estilo.grupos.slice(0, 4).map((g) => <Item key={g.nome} title={g.nome} badge={`${g.pct}%`} pct={(g.pct / (top?.pct || 1)) * 100} />)}
        </div>
        <div className="rx-grid" style={{ marginTop: 34, gridTemplateColumns: '1fr 1fr 1fr' }}>
          {r.estilo.periodo && <Cell label="Horário" y><span style={{ fontSize: 50 }}>{r.estilo.periodo}</span></Cell>}
          {r.estilo.dia && <Cell label="Dia"><span style={{ fontSize: 50 }}>{r.estilo.dia}</span></Cell>}
          {r.estilo.horas > 0 && <Cell label="Horas"><Num value={r.estilo.horas} /><small>h</small></Cell>}
        </div>
      </div>);
    }
    case 'cardio':
      return (<>
        {r.cardio.modalidade && <div className="rx-marq">{[0, 1, 2].map((row) => <div key={row} style={{ animationDirection: row % 2 ? 'reverse' : 'normal' }}>{Array(8).fill(r.cardio.modalidade).join(' · ')} · </div>)}</div>}
        <div className="rx-body">
          <p className="rx-k">Cardio</p>
          <h2 className="rx-h">Fôlego <em>de sobra.</em></h2>
          <p className="rx-big"><Num value={r.cardio.sessoes} /></p>
          <p className="rx-cap">sessões de cardio</p>
          <div className="rx-grid" style={{ marginTop: 'auto' }}>
            {!!r.cardio.horas && <Cell label="Horas" y><Num value={r.cardio.horas} digits={1} /><small>h</small></Cell>}
            {r.cardio.modalidade && <Cell label="Favorita"><span style={{ fontSize: 50 }}>{r.cardio.modalidade}</span></Cell>}
          </div>
        </div></>);
    case 'dieta':
      return (<div className="rx-body">
        <p className="rx-k">Dieta</p>
        <h2 className="rx-h">Prato <em>no foco.</em></h2>
        <p className="rx-big"><Num value={r.dieta.dias} /></p>
        <p className="rx-cap">dias com a dieta registrada</p>
        <div className="rx-grid" style={{ marginTop: 60 }}>
          <Cell label="Refeições" y><Num value={r.dieta.refeicoes} /></Cell>
          <Cell label="Maior sequência"><Num value={r.dieta.sequencia} /><small>dias</small></Cell>
        </div>
      </div>);
    case 'corpo': {
      const c = r.corpo!; const rows: [string, number | null | undefined, number | null | undefined, string][] = [
        ['Peso', c.peso_de, c.peso_ate, 'kg'], ['% de gordura', c.gord_de, c.gord_ate, '%'], ['Massa magra', c.mm_de, c.mm_ate, 'kg']];
      return (<div className="rx-body">
        <p className="rx-k">Corpo</p>
        <h2 className="rx-h">Seu corpo<br />em <em>números.</em></h2>
        <p className="rx-cap" style={{ marginTop: 24, fontSize: 34 }}>{c.fonte === 'avaliacao' ? 'Da primeira à última avaliação do ano' : 'Da primeira à última pesagem do ano'}</p>
        <div className="rx-lst">
          {rows.filter(([, a, b]) => a != null && b != null).map(([l, a, b, u]) => {
            const d = Number(b) - Number(a);
            return <Item key={l} title={l} badge={`${d > 0 ? '+' : ''}${fmtNum(d, 1)}`} sub={`${fmtNum(a, 1)} ${u} → ${fmtNum(b, 1)} ${u}`} />;
          })}
        </div>
      </div>);
    }
    case 'constancia': {
      const set = new Set(r.constancia.datas); const days: string[] = [];
      for (let d = new Date(r.ano, 0, 1); d.getFullYear() === r.ano; d.setDate(d.getDate() + 1))
        days.push(`${r.ano}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`);
      const lead = (new Date(r.ano, 0, 1).getDay() + 6) % 7;
      return (<div className="rx-body">
        <p className="rx-k">Constância</p>
        <h2 className="rx-h">Dia após <em>dia.</em></h2>
        <p className="rx-big"><Num value={r.constancia.dias_ativos} /></p>
        <p className="rx-cap">dias ativos no ano</p>
        <div className="rx-heat">
          {Array(lead).fill(0).map((_, i) => <i key={`l${i}`} style={{ background: 'transparent' }} />)}
          {days.map((d) => <i key={d} className={set.has(d) ? 'on' : ''} />)}
        </div>
        <div className="rx-grid" style={{ marginTop: 'auto', gridTemplateColumns: '1fr 1fr 1fr' }}>
          <Cell label="Sequência" y><Num value={r.constancia.sequencia} /><small>d</small></Cell>
          <Cell label="Pesagens"><Num value={r.constancia.pesagens} /></Cell>
          <Cell label="Fotos"><Num value={r.constancia.fotos} /></Cell>
        </div>
      </div>);
    }
    case 'niveis': {
      const n = r.niveis; const best = levelInfo(n.melhor);
      return (<div className="rx-body">
        <p className="rx-k">Níveis</p>
        <h2 className="rx-h">Seu melhor nível</h2>
        <p className="rx-big" style={{ fontSize: 220 }}>{best.label}</p>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 18, marginTop: 30 }}>
          {['diamante', 'platina', 'ouro', 'prata', 'bronze'].filter((x) => n.meses[x]).map((x) => (
            <span key={x} className="rx-chip" style={{ color: levelInfo(x).color }}>{n.meses[x]} {n.meses[x] === 1 ? 'mês' : 'meses'} {levelInfo(x).label}</span>))}
        </div>
        <div className="rx-grid" style={{ marginTop: 'auto' }}>
          <Cell label="XP no ano" y><Num value={n.xp_ano} /></Cell>
          {n.ranking && <Cell label="Ranking"><Num value={n.ranking} />º<small>de {n.total_alunos}</small></Cell>}
          {n.top_pct && <Cell label="Entre os alunos" y>Top {n.top_pct}%</Cell>}
          {n.sequencia > 1 && <Cell label="Sequência"><Num value={n.sequencia} /><small>meses</small></Cell>}
        </div>
      </div>);
    }
    default: return null;
  }
}

type Stat = { label: string; value: ReactNode; y?: boolean };
/** Six share cells; a missing figure is replaced by another real one, never by a zero. */
export function shareCells(r: YearRecap): Stat[] {
  const main: (Stat | null)[] = [
    r.treinos?.toneladas ? { label: 'Toneladas', value: <>{fmtNum(r.treinos.toneladas, 1)}<small>t</small></>, y: true } : null,
    r.constancia?.dias_ativos ? { label: 'Dias ativos', value: fmtNum(r.constancia.dias_ativos) } : null,
    r.constancia?.sequencia ? { label: 'Maior sequência', value: <>{fmtNum(r.constancia.sequencia)}<small>dias</small></> } : null,
    r.forca?.[0]?.pct ? { label: `Mais forte · ${r.forca[0].nome}`, value: `+${fmtNum(r.forca[0].pct)}%`, y: true } : null,
    r.niveis?.top_pct ? { label: 'Ranking', value: `Top ${r.niveis.top_pct}%` } : null,
    r.niveis?.melhor ? { label: 'Melhor nível', value: levelInfo(r.niveis.melhor).label, y: true } : null,
  ];
  const extra: (Stat | null)[] = [
    r.cardio?.sessoes ? { label: 'Cardio', value: <>{fmtNum(r.cardio.sessoes)}<small>sessões</small></> } : null,
    r.dieta?.dias ? { label: 'Dieta registrada', value: <>{fmtNum(r.dieta.dias)}<small>dias</small></> } : null,
    r.estilo?.horas ? { label: 'Horas de treino', value: <>{fmtNum(r.estilo.horas)}<small>h</small></> } : null,
    r.constancia?.pesagens ? { label: 'Pesagens', value: fmtNum(r.constancia.pesagens) } : null,
  ];
  const pool = extra.filter(Boolean) as Stat[];
  return main.map((m) => m ?? pool.shift() ?? null).filter(Boolean).slice(0, 6) as Stat[];
}

function ShareBody({ r }: { r: YearRecap }) {
  const cells = shareCells(r);
  const best = strongestMonth(r.treinos?.por_mes ?? []);
  const hasT = (r.treinos?.total ?? 0) > 0;
  return (<>
    <div className="sh-head">
      <span className="sh-pill"><i />{(r.nome || 'Aluno').toUpperCase()} · {r.ano}</span>
      <h1 className="sh-t">Meu {r.ano}<br /><em>em números.</em></h1>
    </div>
    <div className="hero">
      <b>{fmtNum(hasT ? r.treinos.total : r.constancia?.dias_ativos ?? 0)}</b>
      <div><p>{hasT ? 'treinos concluídos' : 'dias ativos'}</p>
        {hasT && r.treinos.por_mes[best] > 0 && <p>Mês mais forte: {MONTH_NAMES[best]} · {r.treinos.por_mes[best]} treinos</p>}</div>
    </div>
    <div className="sh-grid rx-grid">{cells.map((c) => <Cell key={c.label} label={c.label} y={c.y}>{c.value}</Cell>)}</div>
  </>);
}

function ShareImage({ r }: { r: YearRecap }) {
  return (
    <div className="rx"><Canvas k="final" foot={false}>
      <ShareBody r={r} />
      <div className="sh-foot"><img src={LOGO} alt="Marombiew" /><strong>MAROMBIEW</strong><span>@marombiew</span></div>
    </Canvas></div>
  );
}

function useScale() {
  const [s, setS] = useState(() => Math.min(window.innerWidth / W, window.innerHeight / H));
  useEffect(() => {
    const f = () => setS(Math.min(window.innerWidth / W, window.innerHeight / H));
    window.addEventListener('resize', f); return () => window.removeEventListener('resize', f);
  }, []);
  return s;
}

export default function YearRecapStories({ recap, onClose }: { recap: YearRecap; onClose: () => void }) {
  const slides = useMemo(() => recapSlides(recap), [recap]);
  const [i, setI] = useState(0);
  const [paused, setPaused] = useState(false);
  const [progress, setProgress] = useState(0);
  const holdRef = useRef<{ t: number; x: number } | null>(null);
  const exportRef = useRef<HTMLDivElement>(null);
  const isFinal = slides[i] === 'final';
  const scale = useScale();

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
    <div className="rx fixed inset-0 z-[100] flex items-center justify-center select-none" style={{ background: '#060709', paddingTop: 'env(safe-area-inset-top)', paddingBottom: 'env(safe-area-inset-bottom)' }}>
      <div style={{ width: W * scale, height: H * scale, position: 'relative' }}>
        <div style={{ width: W, height: H, transform: `scale(${scale})`, transformOrigin: 'top left', position: 'absolute', left: 0, top: 0 }}
          onPointerDown={onDown} onPointerUp={onUp} onPointerCancel={() => setPaused(false)}>
          <Canvas k={slides[i]}>
            <div key={i} style={{ position: 'absolute', inset: 0 }}>
              {isFinal ? (<>
                <ShareBody r={recap} />
                <div style={{ position: 'absolute', top: 1490, left: 84, right: 84, display: 'grid', gridTemplateColumns: '1.4fr 1fr', gap: 22 }}
                  onPointerDown={(e) => e.stopPropagation()} onPointerUp={(e) => e.stopPropagation()}>
                  <button type="button" onClick={share} className="rx-btn" style={{ height: 100, background: 'linear-gradient(90deg,#FFC400,#FFE27A)', color: '#111', animation: 'rx-pulse 2.2s infinite' }}>Compartilhar</button>
                  <button type="button" onClick={() => setI(0)} className="rx-btn" style={{ height: 100, background: 'rgba(255,255,255,.07)', border: '2px solid rgba(255,255,255,.12)', color: '#F4F2EC' }}>Ver de novo</button>
                </div>
                <p style={{ position: 'absolute', top: 1604, left: 0, right: 0, textAlign: 'center', fontSize: 26, color: '#8A8F98' }}>Obrigado por treinar com a gente em {recap.ano}.</p>
              </>) : <Slide k={slides[i]} r={recap} />}
            </div>
          </Canvas>
          <div className="rx-bars">
            {slides.map((sk, idx) => <i key={sk}><b style={{ width: `${idx < i ? 100 : idx === i ? (isFinal ? 100 : progress * 100) : 0}%` }} /></i>)}
          </div>
          <button type="button" aria-label="Fechar retrospectiva" onClick={onClose} className="rx-close"
            onPointerDown={(e) => e.stopPropagation()} onPointerUp={(e) => e.stopPropagation()}><X style={{ width: 56, height: 56 }} /></button>
        </div>
      </div>
      <div className="pointer-events-none fixed left-[-9999px] top-0" aria-hidden>
        <div ref={exportRef}><ShareImage r={recap} /></div>
      </div>
    </div>,
    document.body,
  );
}
