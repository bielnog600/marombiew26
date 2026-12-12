import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { VoiceQueue, type VoiceOutputs } from '@/lib/liveCorrection/voice/queue';
import { VOICE_CATALOG, phraseKeyForText } from '@/lib/liveCorrection/voice/phrases';
import {
  REP_VOICE, REP_VOICE_PHRASES, missingRepVoicePhrases, nextLine, prepareLine, repLine, resolveRepLine,
  savedLine, slowLine, startLine,
} from '@/lib/repCounter/voiceLines';

/** Áudios do Fabiew aprovados hoje que o contador usa (números e falas de outras telas). */
const TODAY = new Set([...Array.from({ length: 30 }, (_, i) => `numero_${i + 1}`), 'pode_comecar', 'fechou_a_serie', 'tabatav_descanso_boa', 'tabata_preparado']);
const today = (k: string) => TODAY.has(k);
const all = () => true;

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) { if (name !== 'test' && name !== 'node_modules') walk(path, out); }
    else if (/\.(ts|tsx|js|mjs)$/.test(name)) out.push(path);
  }
  return out;
}

describe('só a voz gravada do Fabiew — nunca voz sintética', () => {
  it('nenhum arquivo do app ou das funções do servidor chama a voz sintética do navegador', () => {
    const offenders = [...walk('src'), ...walk('supabase/functions')]
      .filter((file) => /speechSynthesis|SpeechSynthesisUtterance/.test(readFileSync(file, 'utf8')));
    expect(offenders).toEqual([]);
  });

  it('a fila de voz não tem mais saída de voz do celular', () => {
    const out: VoiceOutputs = { hasClip: () => false, playClip: async () => undefined, stop: () => undefined };
    expect(Object.keys(out).sort()).toEqual(['hasClip', 'playClip', 'stop']);
  });
});

describe('contar com câmera — falas com os áudios do Fabiew', () => {
  it('número da rep toca o áudio gravado dele, pela fila da Correção ao vivo', async () => {
    const played: string[] = [];
    const queue = new VoiceQueue({ hasClip: today, playClip: async (k) => { played.push(k); }, stop: () => undefined });
    const keys = resolveRepLine(repLine(7, 12), today);
    expect(keys).toEqual(['numero_7']);
    await queue.say(keys.map((clip) => ({ clip, text: '' })));
    expect(played).toEqual(['numero_7']);
  });

  it('rep sem gravação (acima de 30) não fala nada: só o bipe', () => {
    const line = repLine(31, null);
    expect(resolveRepLine(line, today)).toEqual([]);
    expect(line.beep).toBe(true);
  });

  it('com as gravações de hoje: usa as falas que já existem, sem inventar voz', () => {
    expect(resolveRepLine(startLine(2), today)).toEqual(['pode_comecar']);
    expect(resolveRepLine(nextLine(3), today)).toEqual(['pode_comecar']);
    expect(resolveRepLine(savedLine(2, 9, 180, false), today)).toEqual(['fechou_a_serie', 'tabatav_descanso_boa']);
    expect(resolveRepLine(savedLine(3, 8, 180, true), today)).toEqual(['fechou_a_serie']);
    expect(resolveRepLine(prepareLine(), today)).toEqual(['tabata_preparado']);
    // "Faltam duas", "Última", "Passou da metade" e "Ficando lento" ainda não têm gravação: só o número.
    expect(resolveRepLine(repLine(8, 10), today)).toEqual(['numero_8']);
    expect(resolveRepLine(repLine(9, 10), today)).toEqual(['numero_9']);
    expect(resolveRepLine(repLine(5, 10), today)).toEqual(['numero_5']);
    expect(resolveRepLine(slowLine(7, 10, true), today)).toEqual(['numero_7']);
  });

  it('com tudo gravado: fala completa, montada só com áudios dele', () => {
    expect(resolveRepLine(startLine(2), all)).toEqual(['contador_serie', 'numero_2', 'contador_valendo']);
    expect(resolveRepLine(savedLine(2, 9, 180, false), all)).toEqual(['contador_serie', 'numero_2', 'numero_9', 'contador_reps', 'contador_descansa', 'contador_tres_minutos']);
    expect(resolveRepLine(savedLine(3, 8, 180, true), all)).toEqual(['contador_serie', 'numero_3', 'numero_8', 'contador_reps', 'contador_exercicio_concluido']);
    // Descanso sem gravação do tempo (ex.: 75 s): só "Descansa".
    expect(resolveRepLine(savedLine(1, 6, 75, false), all).at(-1)).toBe('contador_descansa');
    expect(resolveRepLine(repLine(8, 10), all)).toEqual(['numero_8', 'contador_faltam_duas']);
    expect(resolveRepLine(repLine(9, 10), all)).toEqual(['numero_9', 'contador_ultima']);
    expect(resolveRepLine(repLine(5, 10), all)).toEqual(['numero_5', 'contador_passou_da_metade']);
    expect(resolveRepLine(slowLine(8, 10, true), all)).toEqual(['numero_8', 'contador_ficando_lento', 'contador_faltam_duas']);
    expect(resolveRepLine(nextLine(3), all)).toEqual(['contador_serie', 'numero_3']);
    expect(resolveRepLine(prepareLine(), all)).toEqual(['contador_prepara']);
  });

  it('o tempo do descanso só toca depois de "Descansa"', () => {
    const noDescansa = (k: string) => k !== REP_VOICE.descansa.key;
    expect(resolveRepLine(savedLine(2, 9, 180, false), noDescansa)).toEqual(['contador_serie', 'numero_2', 'numero_9', 'contador_reps']);
  });

  it('as falas do contador aparecem na tela de voz do admin, sem mudar as da Correção ao vivo', () => {
    const contador = VOICE_CATALOG.filter((p) => p.category === 'contador');
    expect(contador.map((p) => p.key).sort()).toEqual(REP_VOICE_PHRASES.map((p) => p.key).sort());
    expect(contador.find((p) => p.key === 'contador_faltam_duas')?.voiceText).toBe('Faltam duas, vai!');
    // Textos do contador não entram na busca por texto da Correção ao vivo.
    expect(phraseKeyForText('Descansa')).toBeNull();
    expect(phraseKeyForText('Pode começar')).toBe('pode_comecar');
  });

  it('lista do que falta gravar: hoje, todas as 16 falas próprias do contador', () => {
    expect(missingRepVoicePhrases(today).map((p) => p.text)).toEqual([
      'Série', 'Valendo!', 'reps', 'Descansa', 'Passou da metade', 'Faltam duas', 'Última', 'Ficando lento',
      'Prepara', 'Exercício concluído', 'trinta segundos', 'quarenta e cinco segundos', 'um minuto',
      'um minuto e meio', 'dois minutos', 'três minutos',
    ]);
    expect(missingRepVoicePhrases(all)).toEqual([]);
  });
});
