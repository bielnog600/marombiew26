import { describe, expect, it } from 'vitest';
import {
  readBgBeepsEnabled, renderBeepTrackWav, segmentTones, writeBgBeepsEnabled, TRACK_SAMPLE_RATE,
} from '@/lib/backgroundBeepTrack';
import { PLAYER_TONES } from '@/lib/playerBeeper';
import { cardioPhaseSequence, locateByClock } from '@/lib/cardioPlayerView';
import { tabataPhaseSequence } from '@/lib/tabataPlayerView';
import { buildCardioSnapshot, cardioCardWhere, projectCardioSnapshot } from '@/lib/cardioResume';
import { parseTabata } from '@/lib/tabataParser';
import { tabataPlayerSteps } from '@/lib/tabataProgression';
import type { CardioBlock, CardioProtocol } from '@/lib/cardioParser';

const blocks = [
  { name: 'Aquecimento', type: 'aquecimento', durationSec: 300, intensityLabel: 'leve' },
  { name: 'Pico', type: 'pico', durationSec: 120, intensityLabel: 'forte', cadenceRpm: 90 },
  { name: 'Recuperação', type: 'recuperacao', durationSec: 60, intensityLabel: 'leve' },
] as unknown as CardioBlock[];
const protocol = { title: 'HIIT Bike', modality: 'bike', structure: 'hiit', blocks } as unknown as CardioProtocol;

const at = (tones: { atSec: number; freq: number }[], freq: number) => tones.filter(t => t.freq === freq).map(t => +t.atSec.toFixed(3));

describe('Faixa de bipes com o app minimizado', () => {
  it('bipes 3-2-1 e de troca caem exatamente no fim de cada fase da sessão que falta', () => {
    const seq = cardioPhaseSequence(blocks, 'prep', 0, 10);
    expect(seq.map(s => s.durSec)).toEqual([10, 300, 120, 60]);
    const { tones, durationSec } = segmentTones(seq.map(s => ({ durSec: s.durSec })));
    expect(at(tones, PLAYER_TONES.transition.freq)).toEqual([10, 310, 430, 490]);
    expect(at(tones, PLAYER_TONES.countdown.freq)).toEqual([7, 8, 9, 307, 308, 309, 427, 428, 429, 487, 488, 489]);
    expect(durationSec).toBe(491);
  });

  it('começando no meio de uma fase, só entram os bipes que ainda vão acontecer', () => {
    // Pico de 120 s com 118,5 s já feitos: sobra o "1" e a troca; depois a recuperação inteira.
    const seq = cardioPhaseSequence(blocks, 'block', 1, 120);
    const { tones } = segmentTones(seq.map(s => ({ durSec: s.durSec })), 118.5);
    expect(at(tones, PLAYER_TONES.countdown.freq)).toEqual([0.5, 58.5, 59.5, 60.5]);
    expect(at(tones, PLAYER_TONES.transition.freq)).toEqual([1.5, 61.5]);
  });

  it('cadência da bike entra na faixa no ritmo do bloco, calada na troca e nos 3 s finais; mudo = sem cadência', () => {
    const seg = { durSec: 120, cadence: { rpm: 90, mode: 'volta' as const, sound: 'beep' as const } };
    const { tones } = segmentTones([seg]);
    const cadence = tones.filter(t => t.freq !== PLAYER_TONES.countdown.freq && t.freq !== PLAYER_TONES.transition.freq);
    // 90 rpm = uma volta a cada 0,667 s
    expect(cadence[1].atSec - cadence[0].atSec).toBeCloseTo(60 / 90, 5);
    expect(cadence[0].atSec).toBeGreaterThanOrEqual(0.42);
    expect(cadence[cadence.length - 1].atSec).toBeLessThan(120 - 3.05);
    expect(cadence.length).toBeGreaterThan(170);
    const muted = segmentTones([{ ...seg, cadence: { ...seg.cadence, sound: 'mute' as const } }]).tones;
    expect(muted).toHaveLength(4);
  });

  it('fase com a contagem na voz gravada não repete os bipes 3-2-1 (só a troca)', () => {
    const { tones } = segmentTones([{ durSec: 10, countdown: false }, { durSec: 20 }]);
    expect(at(tones, PLAYER_TONES.countdown.freq)).toEqual([27, 28, 29]);
    expect(at(tones, PLAYER_TONES.transition.freq)).toEqual([10, 30]);
  });

  it('gera um WAV válido: silêncio fora dos bipes e som no instante do bipe', () => {
    const wav = renderBeepTrackWav([{ atSec: 1, freq: 880, durSec: 0.14, vol: 0.8 }], 3);
    const head = String.fromCharCode(...wav.slice(0, 4)) + String.fromCharCode(...wav.slice(8, 12));
    expect(head).toBe('RIFFWAVE');
    expect(wav.length).toBe(44 + 3 * TRACK_SAMPLE_RATE);
    const sample = (sec: number) => wav[44 + Math.round(sec * TRACK_SAMPLE_RATE)];
    expect(sample(0.5)).toBe(128);
    expect(sample(2.5)).toBe(128);
    const beep = Array.from(wav.slice(44 + TRACK_SAMPLE_RATE, 44 + TRACK_SAMPLE_RATE + 400));
    expect(Math.max(...beep) - Math.min(...beep)).toBeGreaterThan(100);
  });

  it('interruptor vem LIGADO e lembra a escolha', () => {
    const m = new Map<string, string>();
    const storage = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
    expect(readBgBeepsEnabled(storage)).toBe(true);
    writeBgBeepsEnabled(false, storage);
    expect(readBgBeepsEnabled(storage)).toBe(false);
    writeBgBeepsEnabled(true, storage);
    expect(readBgBeepsEnabled(storage)).toBe(true);
  });
});

describe('Tempo pelo relógio real', () => {
  it('acha a fase de agora: 6 min fora cai na fase certa; depois do fim, terminou no horário exato', () => {
    const T = 1_000_000;
    expect(locateByClock([300, 120, 60], T, T + 10_000)).toEqual({ index: 0, startMs: T, finishedAtMs: null });
    expect(locateByClock([300, 120, 60], T, T + 360_000)).toEqual({ index: 1, startMs: T + 300_000, finishedAtMs: null });
    expect(locateByClock([300, 120, 60], T, T + 900_000)).toEqual({ index: 2, startMs: T + 420_000, finishedAtMs: T + 480_000 });
  });

  it('retrato "rodando" do cardio anda sozinho; retrato pausado fica onde parou', () => {
    const T = 5_000_000;
    const base = {
      sessionId: 's', studentId: 'a', planId: 'p', protocol, phase: 'block', blockIndex: 0, remainingMs: 240_000,
      phaseTotalSeconds: 300, startedAt: T - 70_000, totalPauseMs: 0, doneBlocks: [], pausedAt: T, reason: 'away' as const,
    };
    const running = buildCardioSnapshot({ ...base, running: true }, T)!;
    expect(running.running).toBe(true);
    // 6 min depois: passaram os 4 min que faltavam do aquecimento + 2 min de pico → começa a recuperação
    const later = projectCardioSnapshot(running, T + 6 * 60_000 + 15_000);
    expect(later.finishedAt).toBeNull();
    expect(later.snapshot).toMatchObject({ phase: 'block', blockIndex: 2, remainingMs: 45_000, doneBlocks: [0, 1], blockName: 'Recuperação' });
    expect(cardioCardWhere(running, T + 6 * 60_000 + 15_000)).toBe('Fase 3 de 3 · Recuperação · rodando');
    const over = projectCardioSnapshot(running, T + 30 * 60_000);
    expect(over.finishedAt).toBe(T + 240_000 + 120_000 + 60_000);
    expect(over.snapshot.doneBlocks).toEqual([0, 1, 2]);
    expect(cardioCardWhere(running, T + 30 * 60_000)).toMatch(/concluído/);

    const paused = buildCardioSnapshot({ ...base, reason: 'manual' }, T)!;
    expect(paused.running).toBeUndefined();
    expect(projectCardioSnapshot(paused, T + 6 * 60_000).snapshot).toBe(paused);
    expect(cardioCardWhere(paused, T + 6 * 60_000)).toBe('Fase 1 de 3 · Aquecimento · parou há 6 min');
  });

  it('sequência do TABATA: exercício → descanso → exercício → descanso do bloco, e o último não tem pausa', () => {
    const steps = tabataPlayerSteps(parseTabata(`# T

## Blocos

### Bloco 1
**Formato:** 2 rounds × 20s / 10s

| # | Exercício | Trabalho | Descanso | Observação |
|---|---|---|---|---|
| 1 | SKIPS | 20s | 10s | a |
| 2 | BURPEES | 20s | 10s | b |

**Descanso após bloco:** 1 min

### Bloco 2
**Formato:** 1 rounds × 20s / 10s

| # | Exercício | Trabalho | Descanso | Observação |
|---|---|---|---|---|
| 1 | JUMPS | 20s | 10s | c |
`));
    const seq = tabataPhaseSequence(steps, 'prep', 0, 10);
    expect(seq.map(s => `${s.phase}:${s.stepIndex}:${s.durSec}`)).toEqual([
      'prep:0:10', 'work:0:20', 'rest:0:10', 'work:1:20', 'block_rest:1:60', 'work:2:20',
    ]);
    expect(tabataPhaseSequence(steps, 'rest', 0, 10).map(s => s.phase)).toEqual(['rest', 'work', 'block_rest', 'work']);
  });
});
