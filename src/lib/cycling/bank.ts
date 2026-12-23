import type { CyclingBlock, CyclingModality, SessionKind } from './types';

/**
 * Banco de sessões de ciclismo. Cada sessão é montada para uma duração alvo (min):
 * aquecimento + parte principal + volta à calma; o que sobrar vira endurance Z2.
 */

const warm = (min = 12): CyclingBlock => ({ name: 'Aquecimento', min, lo: 0.5, hi: 0.65, cadence: 90, notes: 'Progressivo, solta as pernas' });
const cool = (min = 8): CyclingBlock => ({ name: 'Volta à calma', min, lo: 0.4, hi: 0.55, cadence: 85 });
const z2 = (min: number, name = 'Endurance'): CyclingBlock => ({ name, min, lo: 0.6, hi: 0.72, cadence: 90 });
const spins = (): CyclingBlock => ({ name: 'Ativação', min: 0.5, lo: 0.8, hi: 0.9, reps: 3, restMin: 0.5, restPct: 0.5, cadence: 110, notes: 'Cadência alta, sem força' });

export const blockMinutes = (b: CyclingBlock) => (b.reps ?? 1) * b.min + Math.max(0, (b.reps ?? 1) - 1) * (b.restMin ?? 0);
export const blocksMinutes = (bs: CyclingBlock[]) => bs.reduce((s, b) => s + blockMinutes(b), 0);

/** Completa com Z2 até a duração alvo (antes da volta à calma). */
function fill(core: CyclingBlock[], target: number, warmMin = 12, coolMin = 8): CyclingBlock[] {
  const head = [warm(warmMin), ...core];
  const used = blocksMinutes(head) + coolMin;
  const rest = Math.round(target - used);
  return [...head, ...(rest >= 5 ? [z2(rest)] : []), cool(coolMin)];
}

export interface BankEntry { kind: SessionKind; title: string; build: (target: number, modality: CyclingModality) => CyclingBlock[]; description: string }

export const SESSION_BANK: Record<SessionKind, BankEntry> = {
  recuperacao: {
    kind: 'recuperacao', title: 'Recuperação ativa', description: 'Pedal leve só para circular sangue. Sem força.',
    build: (t) => [{ name: 'Pedal leve', min: Math.max(20, t), lo: 0.4, hi: 0.55, cadence: 90 }],
  },
  endurance: {
    kind: 'endurance', title: 'Endurance Z2', description: 'Ritmo de conversa, cadência solta. Base aeróbia.',
    build: (t) => [warm(10), z2(Math.max(10, t - 15)), cool(5)],
  },
  longo: {
    kind: 'longo', title: 'Pedal longo Z2', description: 'O treino mais importante da base. Come e bebe durante.',
    build: (t) => [warm(15), z2(Math.max(20, t - 25), 'Longo Z2'), cool(10)],
  },
  tempo: {
    kind: 'tempo', title: 'Tempo 3 × 15 min', description: 'Ritmo firme e sustentável, respiração controlada.',
    build: (t) => fill([{ name: 'Tempo', min: 15, lo: 0.76, hi: 0.88, reps: 3, restMin: 5, restPct: 0.55, cadence: 88 }], t),
  },
  sweetspot: {
    kind: 'sweetspot', title: 'Sweet spot 2 × 20 min', description: 'Logo abaixo do limiar: muito ganho de FTP com fadiga controlada.',
    build: (t) => fill([{ name: 'Sweet spot', min: t >= 90 ? 15 : 20, lo: 0.88, hi: 0.93, reps: t >= 90 ? 3 : 2, restMin: 5, restPct: 0.55, cadence: 88 }], t),
  },
  limiar: {
    kind: 'limiar', title: 'Limiar 3 × 12 min', description: 'No limite do sustentável. Ritmo constante do início ao fim.',
    build: (t) => fill([{ name: 'Limiar', min: 12, lo: 0.95, hi: 1.02, reps: 3, restMin: 5, restPct: 0.5, cadence: 90 }], t, 15),
  },
  vo2: {
    kind: 'vo2', title: 'VO₂máx 5 × 4 min', description: 'Esforço muito forte. Recuperação de verdade entre os tiros.',
    build: (t) => fill([spins(), { name: 'VO₂máx', min: 4, lo: 1.1, hi: 1.18, reps: 5, restMin: 4, restPct: 0.5, cadence: 95 }], t, 15),
  },
  anaerobio: {
    kind: 'anaerobio', title: 'Anaeróbio 8 × 1 min', description: 'Tiros curtos muito fortes, para ataques e subidas curtas.',
    build: (t) => fill([spins(), { name: 'Tiro', min: 1, lo: 1.3, hi: 1.5, reps: 8, restMin: 3, restPct: 0.45, cadence: 100 }], t, 15),
  },
  sprints: {
    kind: 'sprints', title: 'Sprints 6 × 15 s', description: 'Explosão máxima em pé. Recupera bem entre eles.',
    build: (t) => fill([{ name: 'Sprint', min: 0.25, lo: 1.6, hi: 2.2, reps: 6, restMin: 4.75, restPct: 0.45, cadence: 110, position: 'em_pe' }], t),
  },
  cadencia: {
    kind: 'cadencia', title: 'Cadência e técnica', description: 'Pedalada redonda: cadência alta com tronco parado.',
    build: (t) => fill([{ name: 'Cadência alta', min: 2, lo: 0.65, hi: 0.75, reps: 6, restMin: 2, restPct: 0.6, cadence: 110 }], t),
  },
  teste_ftp: {
    kind: 'teste_ftp', title: 'Teste de FTP (20 min)', description: 'FTP = 95% da média dos 20 min. A FC média dos últimos 10 min vira a FC de limiar.',
    build: () => [warm(20), { name: 'Forte (tira a energia rápida)', min: 5, lo: 1.05, hi: 1.15, cadence: 95 }, { name: 'Leve', min: 10, lo: 0.5, hi: 0.6 }, { name: 'TESTE: máximo sustentável', min: 20, lo: 1.0, hi: 1.05, cadence: 90, notes: 'Ritmo constante, sem estourar no começo' }, cool(10)],
  },
  simulacao: {
    kind: 'simulacao', title: 'Simulação de prova', description: 'Esforços no ritmo da prova.',
    build: (t, modality) => {
      if (modality === 'mtb_xco') return fill([spins(), { name: 'Subida forte + ataque', min: 5.5, lo: 1.0, hi: 1.12, reps: 6, restMin: 3, restPct: 0.5, cadence: 85, notes: '5 min forte + 30 s sprint em pé no fim' }], t, 15);
      if (modality === 'contra_relogio') return fill([{ name: 'Ritmo de contra-relógio', min: 15, lo: 0.98, hi: 1.03, reps: 2, restMin: 5, restPct: 0.5, cadence: 95 }], t, 15);
      if (modality === 'estrada') return fill([spins(), { name: 'Bloco de prova', min: 8, lo: 0.9, hi: 1.0, reps: 3, restMin: 4, restPct: 0.55, cadence: 90, notes: 'Termina cada um com 20 s de sprint' }], t, 15);
      return fill([{ name: 'Ritmo de prova', min: 20, lo: 0.82, hi: 0.9, reps: 2, restMin: 5, restPct: 0.55, cadence: 88 }], t, 15);
    },
  },
  ativacao: {
    kind: 'ativacao', title: 'Abre pernas', description: 'Curto, com poucos esforços para chegar afiada sem cansar.',
    build: () => [warm(15), { name: 'Esforço curto', min: 1, lo: 1.05, hi: 1.15, reps: 3, restMin: 3, restPct: 0.5, cadence: 95 }, z2(10), cool(5)],
  },
  prova: {
    kind: 'prova', title: 'PROVA', description: 'Dia de prova. Aquece 20–30 min antes da largada.',
    build: () => [warm(25)],
  },
};
