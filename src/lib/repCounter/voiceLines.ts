/**
 * Falas do "Contar com câmera" (lógica pura). Só a voz gravada do personal toca:
 * cada fala é montada com áudios aprovados; sem áudio a fala fica muda (no máximo
 * um bipe curto nos avisos que o aluno precisa ouvir de longe). Nunca voz sintética.
 */
import { numberWord, repSpeech, slowSpeech } from './counter';

/** Mesma chave dos números da Correção ao vivo (1 a 30 gravados). */
export const repNumberKey = (n: number) => `numero_${n}`;

export interface RepVoicePhrase { key: string; text: string }

/** Falas próprias do contador (aparecem em "Voz da Correção ao vivo" para gerar e aprovar). */
export const REP_VOICE = {
  serie: { key: 'contador_serie', text: 'Série' },
  valendo: { key: 'contador_valendo', text: 'Valendo!' },
  reps: { key: 'contador_reps', text: 'reps' },
  descansa: { key: 'contador_descansa', text: 'Descansa' },
  metade: { key: 'contador_passou_da_metade', text: 'Passou da metade' },
  faltamDuas: { key: 'contador_faltam_duas', text: 'Faltam duas' },
  ultima: { key: 'contador_ultima', text: 'Última' },
  lento: { key: 'contador_ficando_lento', text: 'Ficando lento' },
  prepara: { key: 'contador_prepara', text: 'Prepara' },
  concluido: { key: 'contador_exercicio_concluido', text: 'Exercício concluído' },
  s30: { key: 'contador_trinta_segundos', text: 'trinta segundos' },
  s45: { key: 'contador_quarenta_e_cinco_segundos', text: 'quarenta e cinco segundos' },
  m1: { key: 'contador_um_minuto', text: 'um minuto' },
  m1h: { key: 'contador_um_minuto_e_meio', text: 'um minuto e meio' },
  m2: { key: 'contador_dois_minutos', text: 'dois minutos' },
  m3: { key: 'contador_tres_minutos', text: 'três minutos' },
} as const satisfies Record<string, RepVoicePhrase>;

export const REP_VOICE_PHRASES: RepVoicePhrase[] = Object.values(REP_VOICE);

/** Áudios já gravados para outras telas, usados enquanto a fala própria não existe. */
export const REP_VOICE_BORROWED = {
  podeComecar: 'pode_comecar',
  fechouASerie: 'fechou_a_serie',
  boaDescansa: 'tabatav_descanso_boa',
  preparado: 'tabata_preparado',
} as const;

const REST_CLIPS: Record<number, string> = {
  30: REP_VOICE.s30.key, 45: REP_VOICE.s45.key, 60: REP_VOICE.m1.key,
  90: REP_VOICE.m1h.key, 120: REP_VOICE.m2.key, 180: REP_VOICE.m3.key,
};

/** Trecho da fala: toca só com todos os áudios prontos; `after` = só se o trecho anterior tocou. */
export interface RepVoiceGroup { keys: string[]; after?: boolean }

export interface RepLine {
  /** Texto mostrado no balão da tela. */
  text: string;
  groups: RepVoiceGroup[];
  /** Usado quando nenhum trecho próprio está gravado. */
  fallback?: string[];
  /** Aviso que não pode passar em branco: sem áudio nenhum, um bipe curto. */
  beep?: boolean;
}

const serieN = (n: number): RepVoiceGroup => ({ keys: [REP_VOICE.serie.key, repNumberKey(n)] });

/** "Série 2. Valendo." */
export const startLine = (setNumber: number): RepLine => ({
  text: `Série ${setNumber}. Valendo.`,
  groups: [serieN(setNumber), { keys: [REP_VOICE.valendo.key] }],
  fallback: [REP_VOICE_BORROWED.podeComecar],
  beep: true,
});

/** "Série 3." (fim do descanso) */
export const nextLine = (setNumber: number): RepLine => ({
  text: `Série ${setNumber}.`,
  groups: [serieN(setNumber)],
  fallback: [REP_VOICE_BORROWED.podeComecar],
  beep: true,
});

const durationText = (seconds: number): string => {
  const m = Math.floor(seconds / 60), s = Math.round(seconds % 60);
  const min = m === 1 ? '1 minuto' : m > 1 ? `${m} minutos` : '';
  const sec = s === 30 && m ? 'meio' : s ? `${s} segundos` : '';
  return [min, sec].filter(Boolean).join(' e ');
};

/** "Série 2: 9 reps. Descansa 3 minutos." · na última: "… Exercício concluído." */
export function savedLine(setNumber: number, reps: number, restSeconds: number, exerciseDone: boolean): RepLine {
  const head = `Série ${setNumber}: ${reps} ${reps === 1 ? 'rep' : 'reps'}.`;
  const groups: RepVoiceGroup[] = [serieN(setNumber), { keys: [repNumberKey(reps), REP_VOICE.reps.key] }];
  if (exerciseDone) {
    return { text: `${head} Exercício concluído.`, groups: [...groups, { keys: [REP_VOICE.concluido.key] }], fallback: [REP_VOICE_BORROWED.fechouASerie], beep: true };
  }
  if (restSeconds <= 0) return { text: head, groups, fallback: [REP_VOICE_BORROWED.fechouASerie], beep: true };
  groups.push({ keys: [REP_VOICE.descansa.key] });
  const rest = REST_CLIPS[Math.round(restSeconds)];
  if (rest) groups.push({ keys: [rest], after: true });
  return {
    text: `${head} Descansa ${durationText(restSeconds)}.`,
    groups,
    fallback: [REP_VOICE_BORROWED.fechouASerie, REP_VOICE_BORROWED.boaDescansa],
    beep: true,
  };
}

/** "Prepara." (10 s finais do descanso) */
export const prepareLine = (): RepLine => ({
  text: 'Prepara.',
  groups: [{ keys: [REP_VOICE.prepara.key] }],
  fallback: [REP_VOICE_BORROWED.preparado],
});

const leftGroup = (n: number, target: number | null): RepVoiceGroup | null => {
  if (!target || n >= target) return null;
  const left = target - n;
  if (left === 1) return { keys: [REP_VOICE.ultima.key] };
  if (left === 2) return { keys: [REP_VOICE.faltamDuas.key] };
  return null;
};

/** Número da rep, mais "Passou da metade" / "Faltam duas" / "Última". */
export function repLine(n: number, target: number | null): RepLine {
  const groups: RepVoiceGroup[] = [{ keys: [repNumberKey(n)] }];
  const left = leftGroup(n, target);
  if (left) groups.push(left);
  else if (target && n < target && target >= 4 && n === Math.ceil(target / 2)) groups.push({ keys: [REP_VOICE.metade.key] });
  return { text: repSpeech(n, target), groups, beep: true };
}

/** "sete. Ficando lento, faltam três" — a voz diz o número, "Ficando lento" e, perto do fim, "Faltam duas"/"Última". */
export function slowLine(n: number, target: number | null, withNumber: boolean): RepLine {
  const groups: RepVoiceGroup[] = [];
  if (withNumber) groups.push({ keys: [repNumberKey(n)] });
  groups.push({ keys: [REP_VOICE.lento.key] });
  const left = leftGroup(n, target);
  if (left) groups.push({ ...left, after: true });
  const phrase = slowSpeech(n, target);
  return { text: withNumber ? `${numberWord(n)}. ${phrase}` : phrase, groups, beep: withNumber };
}

/** Áudios (na ordem) que a fala toca com o que está pronto; vazio = fica muda. */
export function resolveRepLine(line: RepLine, has: (key: string) => boolean): string[] {
  const out: string[] = [];
  let previousPlayed = false;
  for (const g of line.groups) {
    const ok = g.keys.every(has) && (!g.after || previousPlayed);
    if (ok) out.push(...g.keys);
    previousPlayed = ok;
  }
  if (!out.length && line.fallback?.every(has)) return [...line.fallback];
  return out;
}

/** Tudo o que o contador pode tocar (para baixar só isso ao abrir a câmera). */
export const REP_VOICE_KEYS: ReadonlySet<string> = new Set([
  ...Array.from({ length: 30 }, (_, i) => repNumberKey(i + 1)),
  ...REP_VOICE_PHRASES.map((p) => p.key),
  ...Object.values(REP_VOICE_BORROWED),
]);

/** Ordem de download: o que a 1ª série precisa primeiro. */
export const REP_VOICE_PRIORITY: string[] = [
  REP_VOICE.serie.key, REP_VOICE.valendo.key, REP_VOICE_BORROWED.podeComecar,
  ...Array.from({ length: 15 }, (_, i) => repNumberKey(i + 1)),
];

/** Falas do contador que ainda não têm gravação aprovada (para o personal gravar). */
export const missingRepVoicePhrases = (has: (key: string) => boolean): RepVoicePhrase[] =>
  REP_VOICE_PHRASES.filter((p) => !has(p.key));
