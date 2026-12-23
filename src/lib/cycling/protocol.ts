import type { CardioBlock, CardioProtocol } from '@/lib/cardioParser';
import { blockIF } from './load';
import type { CyclingAthlete, CyclingBlock, CyclingSession } from './types';
import { hrRange, wattsRange, zoneOf, RPE_BY_ZONE } from './zones';

/** Alvo do bloco no que a aluna tem: watts, FC ou esforço. */
export function blockTarget(b: { lo: number; hi: number }, athlete: Pick<CyclingAthlete, 'ftp' | 'lthr' | 'metric'>) {
  const z = zoneOf(blockIF(b));
  const w = athlete.metric === 'potencia' ? wattsRange(athlete.ftp, b.lo, b.hi) : null;
  const hr = athlete.metric !== 'rpe' ? hrRange(athlete.lthr, b.lo, b.hi) : null;
  return { zone: z, watts: w, hr, rpe: RPE_BY_ZONE[z.id] };
}

/** "Z4 · 190–215 W · FC 160–167" (só o que existir). */
export function blockTargetText(b: CyclingBlock, athlete: Pick<CyclingAthlete, 'ftp' | 'lthr' | 'metric'>) {
  const t = blockTarget(b, athlete);
  return [t.zone.short, t.watts, t.hr ? `FC ${t.hr}` : null, !t.watts && !t.hr ? `esforço ${t.rpe}/10` : null].filter(Boolean).join(' · ');
}

const intensityOf = (f: number): CardioBlock['intensityLabel'] => (f < 0.6 ? 'leve' : f < 0.9 ? 'moderada' : f < 1.05 ? 'forte' : 'maxima');

function toBlock(b: CyclingBlock, name: string, lo: number, hi: number, min: number, athlete: CyclingAthlete, rest = false): CardioBlock {
  const f = (lo + hi) / 2;
  const t = blockTarget({ lo, hi }, athlete);
  const isWarm = /aquecimento/i.test(name);
  const isCool = /calma/i.test(name);
  return {
    name,
    type: isWarm ? 'aquecimento' : isCool ? 'desaceleracao' : rest ? 'recuperacao' : f >= 1.05 ? 'pico' : 'principal',
    durationSec: Math.round(min * 60),
    intensityLabel: intensityOf(f),
    targetZone: [t.zone.short, t.watts, !t.watts && !t.hr ? `esforço ${t.rpe}/10` : null].filter(Boolean).join(' · '),
    targetHrRange: t.hr ?? undefined,
    cadenceRpm: rest ? undefined : b.cadence,
    bikePosition: rest ? undefined : b.position,
    notes: rest ? 'Recupera girando leve' : b.notes,
  };
}

/** Sessão de ciclismo → protocolo do player de cardio (bike), com as repetições abertas. */
export function cyclingSessionToProtocol(s: CyclingSession, athlete: CyclingAthlete, sessionsPerWeek = 1): CardioProtocol {
  const blocks: CardioBlock[] = [];
  for (const b of s.blocks) {
    const reps = b.reps ?? 1;
    for (let r = 0; r < reps; r++) {
      blocks.push(toBlock(b, reps > 1 ? `${b.name} ${r + 1}/${reps}` : b.name, b.lo, b.hi, b.min, athlete));
      if (r < reps - 1 && b.restMin) {
        const p = b.restPct ?? 0.5;
        blocks.push(toBlock(b, 'Recuperação', p - 0.05, p + 0.05, b.restMin, athlete, true));
      }
    }
  }
  const hard = blocks.some((b) => b.type === 'pico');
  return {
    title: s.title,
    modality: 'bike',
    objective: s.description ?? '',
    level: athlete.level === 'iniciante' ? 'iniciante' : athlete.level === 'elite' ? 'avancado' : 'intermediario',
    intensity: hard ? 'intensa' : s.tss / Math.max(1, s.durationMin / 60) > 60 ? 'moderada' : 'leve',
    structure: hard ? 'hiit' : 'continuo',
    totalDurationMin: s.durationMin,
    frequencyPerWeek: sessionsPerWeek,
    blocks,
  };
}
