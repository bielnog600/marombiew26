import { describe, it, expect } from 'vitest';
import { applyTempoGate, minRepSeconds, TEMPO_ERROR, TEMPO_MESSAGE, ALL_ERROR_MESSAGES, getExerciseRule } from '@/lib/liveCorrection/exercises';
import { VOICE_CATALOG } from '@/lib/liveCorrection/voice/phrases';
import type { LiveRep } from '@/lib/liveCorrection/exercises';

const rep = (over: Partial<LiveRep> = {}): LiveRep => ({ index: 1, complete: true, errors: [], descentSeconds: 2.5, fastDescent: false, ...over });

describe('Rep rápida não conta ("Mais devagar")', () => {
  const stiff = getExerciseRule('stiff');

  it('descida rápida: vira incompleta e "Mais devagar" substitui o "Controla a descida"', () => {
    const r = rep({ fastDescent: true, descentSeconds: 1, errors: ['descent', 'knee'] });
    expect(applyTempoGate(r, stiff, null)).toBe(true);
    expect(r).toMatchObject({ complete: false, errors: [TEMPO_ERROR, 'knee'] });
  });

  it('rep inteira curta (fim a fim) também não conta, mesmo com descida medida ok', () => {
    const r = rep();
    expect(applyTempoGate(r, stiff, minRepSeconds(stiff.minDescentSeconds) - 0.1)).toBe(true);
    expect(r.complete).toBe(false);
    const ok = rep();
    expect(applyTempoGate(ok, stiff, minRepSeconds(stiff.minDescentSeconds))).toBe(false);
    expect(ok).toMatchObject({ complete: true, errors: [] });
  });

  it('primeira rep sem rep anterior só olha a descida; prancha nunca', () => {
    expect(applyTempoGate(rep(), stiff, null)).toBe(false);
    expect(applyTempoGate(rep({ fastDescent: true }), getExerciseRule('plank'), 0.5)).toBe(false);
  });

  it('mínimo nunca abaixo de 1,5 s; mensagem e áudio no catálogo', () => {
    expect(minRepSeconds(0.5)).toBe(1.5);
    expect(minRepSeconds(2)).toBe(2.5);
    expect(ALL_ERROR_MESSAGES[TEMPO_ERROR]).toBe(TEMPO_MESSAGE);
    expect(VOICE_CATALOG.some((p) => p.text === 'Mais devagar')).toBe(true);
  });
});

describe('Câmera do treino (RuleSeriesCounter): rep rápida', () => {
  it('fala "Mais devagar" mesmo logo depois de outra correção e não fala número', async () => {
    const { ruleRepSpeech } = await import('@/lib/repCounter/ruleCounter');
    const rule = getExerciseRule('curl');
    const r = rep({ complete: false, errors: [TEMPO_ERROR] });
    const speech = ruleRepSpeech({ rule, rep: r, completeCount: 3, target: 10, lastCorrectionAt: 1000, now: 1500, spokenOnce: new Set() });
    expect(speech.correctionSpoken).toBe(true);
    expect(speech.text).toBe('Mais devagar');
    expect(speech.clips).toEqual(['mais_devagar']);
  });
});
