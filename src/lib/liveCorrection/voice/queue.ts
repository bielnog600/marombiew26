/**
 * Fila de voz da Correção ao vivo (lógica pura, com saídas injetadas).
 * - Cada fala vira trechos de áudio aprovado (voz gravada do personal). Trecho sem áudio
 *   fica mudo: nunca a voz sintética do celular.
 * - Um trecho por vez, na ordem (número primeiro, depois a correção), sem sobreposição.
 * - Uma fala nova interrompe a anterior.
 * - Falas de motivação entram como áudio direto ({ clip, text }), sempre no fim da fala;
 *   como a próxima fala interrompe a anterior, número e correção nunca esperam a motivação.
 */
import { phraseKeyForText, splitSpeech } from './phrases';

export type VoiceSegment = { kind: 'clip'; key: string; text: string };

/** Áudio aprovado tocado pela chave (falas de motivação); `text` é só o texto gravado. */
export interface VoiceClipItem { clip: string; text: string }
export type VoiceItem = string | VoiceClipItem;

/** Trechos de uma fala: só os que têm áudio aprovado; o resto não é falado. */
export function resolveVoiceSegments(texts: readonly VoiceItem[], hasClip: (key: string) => boolean): VoiceSegment[] {
  const out: VoiceSegment[] = [];
  for (const item of texts) {
    if (typeof item !== 'string') {
      if (hasClip(item.clip)) out.push({ kind: 'clip', key: item.clip, text: item.text });
      continue;
    }
    const parts = splitSpeech(item);
    // Trecho fora do catálogo ou sem gravação aprovada fica mudo.
    parts.forEach((part) => {
      const key = phraseKeyForText(part);
      if (key && hasClip(key)) out.push({ kind: 'clip', key, text: part });
    });
  }
  return out;
}

export interface VoiceOutputs {
  /** Toca o áudio aprovado; resolve quando termina; rejeita se não conseguir tocar. */
  playClip(key: string): Promise<void>;
  /** Para o que estiver tocando agora. */
  stop(): void;
  hasClip(key: string): boolean;
}

export class VoiceQueue {
  private generation = 0;
  private running: Promise<void> = Promise.resolve();

  constructor(private readonly out: VoiceOutputs) {}

  /** Interrompe a fala atual e fala `texts` em sequência. */
  say(texts: readonly VoiceItem[]): Promise<void> {
    const segments = resolveVoiceSegments(
      texts.filter((t) => (typeof t === 'string' ? t && t.trim() : t && t.clip)),
      (k) => this.out.hasClip(k),
    );
    const gen = ++this.generation;
    this.out.stop();
    const previous = this.running;
    const job = (async () => {
      // A anterior já foi parada; espera ela soltar a saída antes de começar.
      await previous.catch(() => undefined);
      for (const seg of segments) {
        if (gen !== this.generation) return;
        // Áudio que não tocar fica mudo; a fila segue para o próximo trecho.
        await this.out.playClip(seg.key).catch(() => undefined);
      }
    })();
    this.running = job;
    return job;
  }

  cancel(): void {
    this.generation++;
    this.out.stop();
  }
}
