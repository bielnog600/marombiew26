// Regras puras da imagem "Compartilhar resultado" do cardio e do TABATA concluídos:
// o que entra na imagem (nunca zeros nem campos vazios). Só lê; nada aqui grava.
import type { CardioProtocol } from './cardioParser';
import { ptNumber } from './cardioIntervals';
import { effortLabel, finishModalityLabel } from './cardioPlayerView';

/** Resumo do roteiro guardado junto da sessão concluída, para compartilhar depois. */
export interface CardioShareInfo {
  modality?: string;
  peakSpeedKmh?: number;
  rpmMin?: number;
  rpmMax?: number;
}

export interface ShareStat { label: string; value: string }

const pos = (v: unknown): number | undefined => {
  const n = typeof v === 'number' ? v : NaN;
  return Number.isFinite(n) && n > 0 ? n : undefined;
};

export function protocolShareInfo(p: Pick<CardioProtocol, 'modality' | 'blocks'> | null | undefined): CardioShareInfo {
  if (!p) return {};
  const speeds = p.blocks.map(b => pos(b.speedKmh)).filter((v): v is number => v != null);
  const rpms = p.blocks.map(b => pos(b.cadenceRpm)).filter((v): v is number => v != null);
  const out: CardioShareInfo = { modality: p.modality };
  if (p.modality === 'passadeira' && speeds.length) out.peakSpeedKmh = Math.max(...speeds);
  if (p.modality === 'bike' && rpms.length) { out.rpmMin = Math.min(...rpms); out.rpmMax = Math.max(...rpms); }
  return out;
}

/** Lê o resumo guardado em session_state.share (sessões antigas não têm). */
export function readShareInfo(state: unknown): CardioShareInfo {
  const s = (state as { share?: Record<string, unknown> } | null | undefined)?.share;
  if (!s || typeof s !== 'object') return {};
  return {
    modality: typeof s.modality === 'string' ? s.modality : undefined,
    peakSpeedKmh: pos(s.peakSpeedKmh), rpmMin: pos(s.rpmMin), rpmMax: pos(s.rpmMax),
  };
}

export interface CardioShareInput {
  modality?: string | null;
  durationSec: number;
  distanceKm?: number | null;
  avgHeartRate?: number | null;
  kcal?: number | null;
  rpe?: number | null;
  info?: CardioShareInfo | null;
}

/** Tipo de cardio em letras grandes ("ESTEIRA", "BIKE"); sem modalidade = "CARDIO". */
export const cardioShareBadge = (modality: string | null | undefined) =>
  (finishModalityLabel(modality) || 'Cardio').toUpperCase();

export function cardioShareStats(i: CardioShareInput): ShareStat[] {
  const out: ShareStat[] = [];
  const dist = pos(Number(i.distanceKm));
  if (dist) out.push({ label: 'Distância', value: `${ptNumber(dist)} km` });
  // O roteiro só vale se a modalidade marcada no fim for a do roteiro.
  const info = i.info && (!i.info.modality || !i.modality || i.info.modality === i.modality) ? i.info : null;
  if (dist && i.durationSec >= 60) {
    out.push({ label: 'Velocidade média', value: `${ptNumber(dist / (i.durationSec / 3600))} km/h` });
  } else if (info?.peakSpeedKmh) {
    out.push({ label: 'Velocidade máx.', value: `${ptNumber(info.peakSpeedKmh)} km/h` });
  }
  if (info?.rpmMin && info?.rpmMax) {
    out.push({
      label: 'Cadência',
      value: info.rpmMin === info.rpmMax ? `${Math.round(info.rpmMax)} rpm` : `${Math.round(info.rpmMin)}–${Math.round(info.rpmMax)} rpm`,
    });
  }
  const hr = pos(Number(i.avgHeartRate));
  if (hr) out.push({ label: 'FC média', value: `${Math.round(hr)} bpm` });
  const kcal = pos(Number(i.kcal));
  if (kcal) out.push({ label: 'Calorias', value: `~${Math.round(kcal)} kcal` });
  const effort = effortLabel(i.rpe);
  if (effort) out.push({ label: 'Esforço', value: effort });
  return out;
}

export function tabataShareStats(i: { completedRounds?: number | null; totalRounds?: number | null; kcal?: number | null; rpe?: number | null }): ShareStat[] {
  const out: ShareStat[] = [];
  const done = pos(Number(i.completedRounds));
  const total = pos(Number(i.totalRounds));
  if (done) out.push({ label: 'Rodadas', value: total ? `${done}/${total}` : String(done) });
  const kcal = pos(Number(i.kcal));
  if (kcal) out.push({ label: 'Calorias', value: `~${Math.round(kcal)} kcal` });
  const rpe = pos(Number(i.rpe));
  if (rpe) out.push({ label: 'Esforço', value: `${Math.round(rpe)}/10` });
  return out;
}
