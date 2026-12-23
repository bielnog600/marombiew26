import { SESSION_BANK, blocksMinutes } from './bank';
import { tssOf } from './load';
import type {
  CyclingAthlete, CyclingEvent, CyclingModel, CyclingPhase, CyclingPlan, CyclingSession, CyclingWeek, SessionKind,
} from './types';

/**
 * Gerador de periodização de ciclismo (regras fixas, sem IA):
 * - semanas da segunda de início até a semana da prova A (sem prova A: 12 semanas);
 * - fases Base → Construção → Específico → Polimento (7–14 dias);
 * - descarga a cada `loadWeeks` semanas de carga (−40% do volume, com teste de FTP);
 * - volume sobe ~10% dentro de cada bloco de carga; polarizado = 1–2 sessões fortes, resto Z2;
 * - provas B ganham mini-polimento (abre pernas na véspera), C entram como pedal longo.
 */

export const PHASE_LABEL: Record<CyclingPhase, string> = {
  base: 'Base', construcao: 'Construção', especifico: 'Específico', polimento: 'Polimento', descarga: 'Descarga',
};
export const PHASE_COLOR: Record<CyclingPhase, string> = {
  base: '#3b82f6', construcao: '#22c55e', especifico: '#f97316', polimento: '#facc15', descarga: '#93c5fd',
};
export const WEEKDAY_SHORT = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];

const DAY_MS = 86400000;
const pad = (n: number) => String(n).padStart(2, '0');
export const dateKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const parseKey = (k: string) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, (m || 1) - 1, d || 1); };
/** Segunda-feira da semana da data. */
export const mondayOf = (d: Date) => { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; };
const addDays = (d: Date, n: number) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const weekdayIdx = (d: Date) => (d.getDay() + 6) % 7;

export interface GenerateInput {
  athlete: CyclingAthlete;
  events: CyclingEvent[];
  model: { type: CyclingModel; loadWeeks: 2 | 3; taperDays: 7 | 10 | 14 };
  startDate: string; // AAAA-MM-DD
  defaultWeeks?: number;
}

type Slot = { phase: CyclingPhase; loadStep: number; taperStep?: number };

function phaseSlots(nWeeks: number, model: GenerateInput['model'], hasA: boolean): Slot[] {
  const taper = hasA ? (model.taperDays >= 14 ? 2 : 1) : 0;
  const rest = nWeeks - taper;
  const spec = hasA ? Math.max(1, Math.round(rest * 0.15)) : 0;
  const build = Math.max(1, Math.round(rest * 0.35));
  const base = Math.max(1, rest - spec - build);
  const phases: CyclingPhase[] = [
    ...Array(base).fill('base'), ...Array(build).fill('construcao'), ...Array(spec).fill('especifico'),
  ];
  const slots: Slot[] = [];
  let counter = 0;
  phases.forEach((p, i) => {
    const last = i === phases.length - 1;
    if (counter === model.loadWeeks && !last) {
      slots.push({ phase: 'descarga', loadStep: 0 });
      counter = 0;
      return;
    }
    slots.push({ phase: p, loadStep: counter });
    counter += 1;
  });
  for (let t = 0; t < taper; t++) slots.push({ phase: 'polimento', loadStep: 0, taperStep: taper - t });
  return slots.slice(0, nWeeks);
}

/** Sessões fortes por fase e modelo. */
function keyKinds(phase: CyclingPhase, model: CyclingModel, athlete: CyclingAthlete, weekInPhase: number): SessionKind[] {
  const m = athlete.modality;
  switch (phase) {
    case 'base':
      if (model === 'blocos') return ['sweetspot', 'sweetspot'];
      if (model === 'tradicional') return weekInPhase < 2 ? ['tempo', 'cadencia'] : ['sweetspot', 'tempo'];
      return weekInPhase < 2 ? ['tempo'] : ['sweetspot'];
    case 'construcao':
      if (model === 'blocos') return ['vo2', 'vo2', 'limiar'];
      return ['limiar', 'vo2'];
    case 'especifico': {
      const second: SessionKind = m === 'contra_relogio' ? 'limiar' : m === 'gran_fondo' || m === 'gravel' || m === 'indoor' ? 'sweetspot' : 'anaerobio';
      return ['simulacao', second];
    }
    case 'descarga':
      return ['teste_ftp'];
    case 'polimento':
      return ['vo2'];
  }
}

function makeSession(kind: SessionKind, day: number, target: number, athlete: CyclingAthlete, titleOverride?: string): CyclingSession {
  const e = SESSION_BANK[kind];
  const blocks = e.build(Math.round(target), athlete.modality);
  return {
    day, kind, title: titleOverride ?? e.title,
    durationMin: Math.round(blocksMinutes(blocks)), tss: tssOf(blocks), blocks, description: e.description,
  };
}

export function generateCyclingPlan(input: GenerateInput): CyclingPlan {
  const { athlete, model } = input;
  const start = mondayOf(parseKey(input.startDate));
  const events = [...input.events].filter((e) => e.date && parseKey(e.date) >= start).sort((a, b) => a.date.localeCompare(b.date));
  const aEvent = events.find((e) => e.priority === 'A') ?? null;
  const nWeeks = aEvent
    ? Math.min(30, Math.max(4, Math.floor((mondayOf(parseKey(aEvent.date)).getTime() - start.getTime()) / (7 * DAY_MS)) + 1))
    : input.defaultWeeks ?? 12;
  const slots = phaseSlots(nWeeks, model, !!aEvent);
  const rideDays = [...new Set(athlete.rideDays)].filter((d) => d >= 0 && d <= 6).sort((a, b) => a - b);
  if (rideDays.length === 0) rideDays.push(1, 3, 6);
  const longDay = rideDays.includes(athlete.longDay) ? athlete.longDay : rideDays[rideDays.length - 1];
  const others = rideDays.filter((d) => d !== longDay);
  const maxKeys = athlete.level === 'iniciante' ? 1 : model.type === 'blocos' ? 3 : 2;
  const phaseWeekCount: Record<string, number> = {};

  const weeks: CyclingWeek[] = slots.map((slot, wi) => {
    const monday = addDays(start, wi * 7);
    const sunday = addDays(monday, 6);
    const inPhase = phaseWeekCount[slot.phase] ?? 0;
    phaseWeekCount[slot.phase] = inPhase + 1;
    const phaseMult = slot.phase === 'construcao' ? 1.05 : slot.phase === 'especifico' ? 0.95 : 1;
    const factor = slot.phase === 'descarga' ? 0.6
      : slot.phase === 'polimento' ? (slot.taperStep === 1 ? 0.45 : 0.7)
        : (0.9 + 0.1 * slot.loadStep) * phaseMult;
    const minutes = Math.round(athlete.hoursPerWeek * 60 * factor);
    const weekEvents = events.filter((e) => { const d = parseKey(e.date); return d >= monday && d <= sunday; });

    // Dias e tipos.
    const plan = new Map<number, { kind: SessionKind; title?: string }>();
    const keys = keyKinds(slot.phase, model.type, athlete, inPhase).slice(0, maxKeys);
    const keyDays: number[] = [];
    for (const d of others) {
      if (keyDays.length >= keys.length) break;
      if (keyDays.some((k) => Math.abs(k - d) < 2)) continue;
      if (Math.abs(d - longDay) < 1) continue;
      keyDays.push(d);
    }
    for (const d of others) { if (keyDays.length >= keys.length) break; if (!keyDays.includes(d)) keyDays.push(d); }
    keyDays.sort((a, b) => a - b).forEach((d, i) => plan.set(d, { kind: keys[i] }));
    const longKind: SessionKind = slot.phase === 'especifico' ? 'simulacao'
      : slot.phase === 'polimento' || slot.phase === 'descarga' ? 'endurance' : 'longo';
    plan.set(longDay, { kind: longKind, title: slot.phase === 'especifico' ? 'Simulação longa de prova' : undefined });
    for (const d of rideDays) if (!plan.has(d)) plan.set(d, { kind: slot.phase === 'polimento' || slot.phase === 'descarga' ? 'recuperacao' : 'endurance' });

    // Provas da semana.
    for (const ev of weekEvents) {
      const d = weekdayIdx(parseKey(ev.date));
      if (ev.priority === 'C') { plan.set(d, { kind: 'longo', title: `Prova C · ${ev.name}` }); continue; }
      plan.set(d, { kind: 'prova', title: `PROVA ${ev.priority} · ${ev.name}` });
      if (d > 0) plan.set(d - 1, { kind: 'ativacao' });
      if (d > 1 && plan.get(d - 2) && SESSION_BANK[plan.get(d - 2)!.kind] && plan.get(d - 2)!.kind !== 'prova') plan.set(d - 2, { kind: 'recuperacao' });
    }

    // Minutos por sessão: longo ~35%, fortes ~75 min, o resto dividido.
    const entries = [...plan.entries()].sort((a, b) => a[0] - b[0]);
    const strong = new Set<SessionKind>(['tempo', 'sweetspot', 'limiar', 'vo2', 'anaerobio', 'sprints', 'simulacao', 'teste_ftp', 'cadencia']);
    const longMin = Math.min(300, Math.max(60, minutes * 0.35));
    const keyMin = Math.min(90, Math.max(50, minutes * 0.2));
    const fixed = entries.reduce((s, [, v]) => s + (v.kind === 'longo' || (v.kind === 'simulacao' && v.title) ? longMin : strong.has(v.kind) ? keyMin : 0), 0);
    const easyCount = entries.filter(([, v]) => !(v.kind === 'longo' || (v.kind === 'simulacao' && v.title) || strong.has(v.kind))).length;
    const easyMin = easyCount ? Math.min(90, Math.max(30, (minutes - fixed) / easyCount)) : 0;
    const sessions = entries.map(([d, v]) => {
      const target = v.kind === 'longo' || (v.kind === 'simulacao' && v.title) ? longMin : strong.has(v.kind) ? keyMin : easyMin;
      return makeSession(v.kind, d, target, athlete, v.title);
    });

    const strength = athlete.strengthPerWeek === 0 ? 0
      : slot.phase === 'polimento' ? 0
        : slot.phase === 'especifico' ? 1
          : slot.phase === 'descarga' ? 1 : athlete.strengthPerWeek;
    const tss = sessions.reduce((s, x) => s + x.tss, 0);
    const mins = sessions.reduce((s, x) => s + x.durationMin, 0);
    const focus = weekEvents.length
      ? weekEvents.map((e) => `Prova ${e.priority}: ${e.name}`).join(' · ')
      : sessions.filter((s) => strong.has(s.kind)).map((s) => s.title).join(' + ') || 'Endurance Z2';
    return {
      index: wi + 1, start: dateKey(monday), phase: slot.phase, phaseLabel: PHASE_LABEL[slot.phase],
      hours: Math.round((mins / 60) * 10) / 10, tss, focus, sessions, strength,
      event: weekEvents.find((e) => e.priority !== 'C') ?? null,
    };
  });

  return {
    version: 1, athlete, events, model, startDate: dateKey(start), weeks,
    ftpHistory: athlete.ftp ? [{ date: dateKey(start), ftp: athlete.ftp, method: 'manual' }] : [],
  };
}

/** Semana atual (pela data do aparelho); antes do início = semana 1, depois do fim = última. */
export function currentWeek(plan: CyclingPlan, now = new Date()): CyclingWeek | null {
  if (!plan.weeks.length) return null;
  const mon = dateKey(mondayOf(now));
  const w = plan.weeks.find((x) => x.start === mon);
  if (w) return w;
  return mon < plan.weeks[0].start ? plan.weeks[0] : null;
}

export const todaySession = (week: CyclingWeek | null, now = new Date()) =>
  week?.sessions.find((s) => s.day === weekdayIdx(now)) ?? null;

/** Próxima prova A (ou a primeira prova futura). */
export function nextEvent(plan: CyclingPlan, now = new Date()) {
  const today = dateKey(now);
  const fut = plan.events.filter((e) => e.date >= today).sort((a, b) => a.date.localeCompare(b.date));
  const ev = fut.find((e) => e.priority === 'A') ?? fut[0] ?? null;
  if (!ev) return null;
  const days = Math.round((parseKey(ev.date).getTime() - parseKey(today).getTime()) / DAY_MS);
  return { event: ev, days };
}
