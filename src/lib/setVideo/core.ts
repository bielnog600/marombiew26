/**
 * "Vídeo da série para feedback do coach": regras puras (sem câmera, React ou rede).
 * Nome do arquivo, formato, marcas das reps, comentários do coach e mudanças de status.
 */
import { summarizeSeries, type RepRecord } from '@/lib/repCounter/counter';
import type { RepExerciseConfig } from '@/lib/repCounter/exercises';

export const SET_VIDEO_BUCKET = 'set-videos';
/** Limite de gravação por série e aviso antes de acabar. */
export const MAX_RECORD_S = 90;
export const WARN_RECORD_S = 80;
/** ~1,8 Mbps: dentro da faixa pedida (1,5–2 Mbps). */
export const VIDEO_BITRATE = 1_800_000;
/** O arquivo é apagado este tempo depois da revisão; a linha e os comentários ficam. */
export const RETENTION_DAYS = 60;

export type SetVideoStatus = 'pendente' | 'revisado' | 'novo_video_pedido';
export const SET_VIDEO_STATUS_LABEL: Record<SetVideoStatus, string> = {
  pendente: 'Pendente',
  revisado: 'Revisado',
  novo_video_pedido: 'Novo vídeo pedido',
};

export const COACH_TAGS = ['Amplitude', 'Cadência', 'Coluna', 'Joelho', 'Cotovelo', 'Pegada', 'Carga baixa', 'Carga alta', 'Boa execução'] as const;

export interface RepMark {
  n: number;
  /** Segundo do vídeo em que a rep foi contada. */
  t: number;
  /** Ida = fase concêntrica; volta = a outra fase (s). */
  ida: number | null;
  volta: number | null;
  /** Amplitude em relação às primeiras reps (1 = igual). */
  amplitude: number | null;
  lenta: boolean;
  curta: boolean;
}
export interface RepMarks {
  reps: RepMark[];
  rir_estimado: string | null;
  queda_velocidade: number | null;
  exercicio_config: string | null;
}
export interface CoachMark { t: number; texto: string; tag: string | null }

export const EMPTY_REP_MARKS: RepMarks = { reps: [], rir_estimado: null, queda_velocidade: null, exercicio_config: null };

const round = (v: number, d = 2) => Math.round(v * 10 ** d) / 10 ** d;

/** Mesmo exercício com ou sem acento/maiúsculas: chave para ligar pedido, vídeo e feedback. */
export const exerciseKey = (name: string | null | undefined): string =>
  String(name ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** mp4 (H.264) primeiro — no iPhone é o único formato; senão webm. */
export const RECORDER_MIMES = ['video/mp4;codecs=avc1.42E01E', 'video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
export const pickRecorderMime = (isSupported: (mime: string) => boolean): string | null =>
  RECORDER_MIMES.find((m) => { try { return isSupported(m); } catch { return false; } }) ?? null;

export const baseMime = (mime: string | null | undefined): 'video/mp4' | 'video/webm' =>
  String(mime ?? '').toLowerCase().startsWith('video/webm') ? 'video/webm' : 'video/mp4';
export const extForMime = (mime: string | null | undefined): 'mp4' | 'webm' => (baseMime(mime) === 'video/webm' ? 'webm' : 'mp4');

/** `<aluno>/<treino>/<id>.<ext>`: a 1ª pasta é sempre o aluno (é o que a regra de acesso confere). */
export const setVideoPath = (studentId: string, sessionId: string | null | undefined, id: string, mime: string | null | undefined): string =>
  `${studentId}/${sessionId || 'sem-sessao'}/${id}.${extForMime(mime)}`;

/** Tamanho esperado de um vídeo com a taxa configurada. */
export const estimateVideoBytes = (seconds: number, bitrate = VIDEO_BITRATE): number => Math.round((Math.max(0, seconds) * bitrate) / 8);

/** "42,5" → 42.5; vazio ou inválido → null. */
export const parseKg = (text: string | null | undefined): number | null => {
  const n = parseFloat(String(text ?? '').replace(',', '.'));
  return Number.isFinite(n) && n >= 0 ? n : null;
};
export const parseRepsInt = (text: string | number | null | undefined): number | null => {
  const n = parseInt(String(text ?? ''), 10);
  return Number.isFinite(n) && n > 0 ? n : null;
};

export const formatVideoTime = (t: number): string => {
  const s = Math.max(0, t);
  return `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
};

/** Marcas das reps no tempo do vídeo, a partir do que o contador mediu. */
export function buildRepMarks(
  records: RepRecord[],
  recordingStartedAt: number,
  cfg: Pick<RepExerciseConfig, 'id' | 'concentric'>,
  durationS?: number | null,
): RepMarks {
  if (!records.length) return { ...EMPTY_REP_MARKS, exercicio_config: cfg.id };
  const s = summarizeSeries(records, cfg.concentric);
  const reps = records.map((r, i): RepMark => {
    const ida = cfg.concentric === 'closing' ? r.closingS : r.openingS;
    const volta = cfg.concentric === 'closing' ? r.openingS : r.closingS;
    const amp = s.amplitudeRatio[i];
    return {
      n: r.n,
      t: round((r.countedAt - recordingStartedAt) / 1000, 1),
      ida: ida == null ? null : round(ida),
      volta: volta == null ? null : round(volta),
      amplitude: amp == null ? null : round(amp),
      lenta: !!r.slow,
      curta: !!r.short,
    };
  // Rep feita antes da gravação começar (ou depois do limite) não tem ponto no vídeo.
  }).filter((m) => m.t >= 0 && (durationS == null || m.t <= durationS + 0.5));
  return {
    reps,
    rir_estimado: s.rir?.label ?? null,
    queda_velocidade: s.velocityDrop == null ? null : round(s.velocityDrop),
    exercicio_config: cfg.id,
  };
}

export function parseRepMarks(value: unknown): RepMarks {
  const v = value as Partial<RepMarks> | null;
  if (!v || typeof v !== 'object' || !Array.isArray(v.reps)) return EMPTY_REP_MARKS;
  const num = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? x : null);
  return {
    reps: v.reps.filter((r) => r && num(r.t) != null).map((r, i) => ({
      n: num(r.n) ?? i + 1, t: num(r.t)!, ida: num(r.ida), volta: num(r.volta), amplitude: num(r.amplitude), lenta: !!r.lenta, curta: !!r.curta,
    })),
    rir_estimado: typeof v.rir_estimado === 'string' ? v.rir_estimado : null,
    queda_velocidade: num(v.queda_velocidade),
    exercicio_config: typeof v.exercicio_config === 'string' ? v.exercicio_config : null,
  };
}

export function parseCoachMarks(value: unknown): CoachMark[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((m) => m && typeof m.t === 'number' && Number.isFinite(m.t))
    .map((m) => ({ t: m.t, texto: typeof m.texto === 'string' ? m.texto : '', tag: typeof m.tag === 'string' && m.tag ? m.tag : null }))
    .sort((a, b) => a.t - b.t);
}

/** "Comentar neste ponto": precisa de texto ou tag; a lista fica na ordem do vídeo. */
export function addCoachMark(marks: CoachMark[], mark: { t: number; texto?: string | null; tag?: string | null }): CoachMark[] {
  const texto = (mark.texto ?? '').trim();
  const tag = mark.tag?.trim() || null;
  if (!texto && !tag) return marks;
  return [...marks, { t: round(Math.max(0, mark.t), 1), texto, tag }].sort((a, b) => a.t - b.t);
}
export const removeCoachMark = (marks: CoachMark[], index: number): CoachMark[] => marks.filter((_, i) => i !== index);

export interface ReviewDraft { marks: CoachMark[]; comment: string; tags: string[]; reviewerId: string | null }
const reviewPatch = (status: SetVideoStatus, d: ReviewDraft, now: Date) => ({
  status,
  coach_marks: d.marks,
  coach_comment: d.comment.trim() || null,
  // Tags gerais + as dos comentários marcados, sem repetir.
  tags: [...new Set([...d.tags, ...d.marks.map((m) => m.tag).filter((t): t is string => !!t)])],
  reviewed_at: now.toISOString(),
  reviewed_by: d.reviewerId,
});
/** "Enviar feedback": o vídeo passa a revisado. */
export const feedbackPatch = (d: ReviewDraft, now = new Date()) => reviewPatch('revisado', d, now);
/** "Pedir novo vídeo": guarda o que o coach escreveu e marca o pedido. */
export const newVideoPatch = (d: ReviewDraft, now = new Date()) => reviewPatch('novo_video_pedido', d, now);

/** A chave "Gravar série para o coach" só vem ligada quando o coach pediu vídeo daquele exercício. */
export const recordDefaultOn = (requestedKeys: Iterable<string>, exerciseName: string): boolean => {
  const key = exerciseKey(exerciseName);
  if (!key) return false;
  for (const k of requestedKeys) if (k === key) return true;
  return false;
};

/** Prazo em que o arquivo é apagado (a revisão fica). */
export const videoExpiresAt = (reviewedAt: string | null | undefined): Date | null => {
  if (!reviewedAt) return null;
  const t = Date.parse(reviewedAt);
  return Number.isFinite(t) ? new Date(t + RETENTION_DAYS * 86_400_000) : null;
};
