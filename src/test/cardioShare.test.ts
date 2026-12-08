import { describe, it, expect } from 'vitest';
import { cardioShareBadge, cardioShareStats, protocolShareInfo, readShareInfo, tabataShareStats } from '@/lib/cardioShare';
import { cardioFinishRow } from '@/lib/cardioSessionApi';

const block = (o: Record<string, unknown>) => ({ name: 'x', type: 'pico', durationSec: 60, intensityLabel: 'forte', ...o }) as any;

describe('imagem de compartilhar do cardio', () => {
  it('nunca mostra zero nem campo vazio', () => {
    expect(cardioShareStats({ modality: 'bike', durationSec: 1200, distanceKm: 0, avgHeartRate: null, kcal: 0, rpe: null })).toEqual([]);
  });

  it('esteira com distância: distância, velocidade média, FC, calorias e esforço', () => {
    const stats = cardioShareStats({ modality: 'passadeira', durationSec: 1800, distanceKm: 5, avgHeartRate: 142, kcal: 320, rpe: 3, info: { modality: 'passadeira', peakSpeedKmh: 12 } });
    expect(stats).toEqual([
      { label: 'Distância', value: '5 km' },
      { label: 'Velocidade média', value: '10 km/h' },
      { label: 'FC média', value: '142 bpm' },
      { label: 'Calorias', value: '~320 kcal' },
      { label: 'Esforço', value: 'Moderado' },
    ]);
  });

  it('sem distância usa a velocidade máxima do roteiro; bike mostra a faixa de cadência', () => {
    const esteira = protocolShareInfo({ modality: 'passadeira', blocks: [block({ speedKmh: 4 }), block({ speedKmh: 9.5 })] });
    expect(cardioShareStats({ modality: 'passadeira', durationSec: 900, info: esteira })).toEqual([{ label: 'Velocidade máx.', value: '9,5 km/h' }]);
    const bike = protocolShareInfo({ modality: 'bike', blocks: [block({ cadenceRpm: 70 }), block({ cadenceRpm: 95 }), block({})] });
    expect(cardioShareStats({ modality: 'bike', durationSec: 900, info: bike })).toEqual([{ label: 'Cadência', value: '70–95 rpm' }]);
  });

  it('modalidade trocada no Finalizar não leva números do roteiro de outra máquina', () => {
    const bike = protocolShareInfo({ modality: 'bike', blocks: [block({ cadenceRpm: 80 })] });
    expect(cardioShareStats({ modality: 'corrida_ar_livre', durationSec: 900, info: bike })).toEqual([]);
  });

  it('o resumo do roteiro vai junto da sessão concluída e é lido de volta', () => {
    const share = { modality: 'bike', rpmMin: 70, rpmMax: 90 };
    const row = cardioFinishRow({ planId: null, name: 'Bike', startedAt: new Date(), durationSeconds: 600, pauseMs: 0, completedBlocks: 1, totalBlocks: 1, modality: 'bike', kcal: null, share });
    expect(readShareInfo(row.session_state)).toEqual(share);
    expect(readShareInfo({ ended_early: false })).toEqual({});
    expect(readShareInfo(null)).toEqual({});
  });

  it('selo com o tipo de cardio; TABATA mostra rodadas, calorias e esforço', () => {
    expect(cardioShareBadge('passadeira')).toBe('ESTEIRA');
    expect(cardioShareBadge(null)).toBe('CARDIO');
    expect(tabataShareStats({ completedRounds: 8, totalRounds: 8, kcal: 0, rpe: 7 })).toEqual([
      { label: 'Rodadas', value: '8/8' }, { label: 'Esforço', value: '7/10' },
    ]);
  });
});
