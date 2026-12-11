/**
 * "Contar com câmera" sem toque: decide, quadro a quadro, quando a série começa,
 * termina, é salva e quando a próxima arma. Puro (sem câmera, React ou relógio):
 * a tela só entrega quadros e o descanso do app e executa as ações devolvidas.
 */
import type { RepExerciseConfig } from './exercises';
import { RepCounter, type RepEvent, type RepRecord, type SeriesCounter } from './counter';
import { nextLine, prepareLine, savedLine, startLine, type RepLine } from './voiceLines';

/** Corpo visível por este tempo arma a série sozinho. */
export const AUTO_START_STABLE_MS = 2000;
/** Nos últimos segundos do descanso a voz avisa "Prepara." */
export const PREPARE_AT_S = 10;
/** Sem descanso do app depois deste tempo, a próxima série arma direto. */
const REST_GRACE_MS = 1500;

export interface FlowSet {
  completed: boolean;
  /** Série comum por repetições (nunca cluster/rest-pause/drop set). */
  countable: boolean;
  restSeconds: number;
}

export type FlowPhase = 'position' | 'counting' | 'rest' | 'finished';

export type FlowAction =
  /** Fala: `text` vai para o balão; `line` diz quais áudios gravados tocam. */
  | { type: 'speak'; text: string; line: RepLine }
  | { type: 'events'; events: RepEvent[] }
  /** Grava a série uma única vez, pelo mesmo caminho do ✓ manual. */
  | { type: 'save'; setIndex: number; reps: RepRecord[]; last: boolean; count: number; counter: SeriesCounter }
  /** O aluno começou antes do fim do descanso: encerra o descanso do app. */
  | { type: 'skipRest' }
  /** Série encerrada sem nenhuma rep: volta a posicionar. */
  | { type: 'empty' }
  /** Movimento solto no descanso (1 rep só): descartado, descanso segue. */
  | { type: 'discard' };

const speak = (line: RepLine): FlowAction => ({ type: 'speak', text: line.text, line });

export class RepSessionFlow {
  phase: FlowPhase = 'position';
  counter: SeriesCounter;
  /** Série sendo contada ou a próxima a contar; null = exercício concluído. */
  activeIndex: number | null;
  /** Contagem iniciada dentro do descanso, ainda sem a 2ª rep. */
  provisional = false;
  private sets: FlowSet[];
  private saved = new Set<number>();
  private visibleSince: number | null = null;
  private restFrom = 0;
  private restSeen = false;
  private prepared = false;

  private readonly makeCounter: () => SeriesCounter;

  /** `source` = config do contador simples, ou uma fábrica de contador (regra da Correção ao vivo). */
  constructor(source: Pick<RepExerciseConfig, 'concentric' | 'countAt' | 'typicalAmplitudeDeg'> | (() => SeriesCounter), sets: FlowSet[]) {
    this.sets = sets;
    this.makeCounter = typeof source === 'function' ? source : () => new RepCounter(source);
    this.counter = this.makeCounter();
    this.activeIndex = this.nextPending();
    if (this.activeIndex == null) this.phase = 'finished';
  }

  /** Séries do exercício como o app as tem agora (a cada render). */
  setSets(sets: FlowSet[]) {
    this.sets = sets;
    if (this.phase === 'position' || this.phase === 'rest') {
      this.activeIndex = this.nextPending();
      if (this.activeIndex == null) this.phase = 'finished';
    }
  }

  private nextPending(): number | null {
    const i = this.sets.findIndex((s, idx) => !s.completed && s.countable && !this.saved.has(idx));
    return i >= 0 ? i : null;
  }

  private resetCounter() {
    this.counter = this.makeCounter();
    this.visibleSince = null;
  }

  private stable(t: number, visible: boolean): boolean {
    if (!visible) { this.visibleSince = null; return false; }
    if (this.visibleSince == null) this.visibleSince = t;
    return t - this.visibleSince >= AUTO_START_STABLE_MS;
  }

  /** Atalho opcional do botão "Começar agora" (e início automático). */
  begin(): FlowAction[] {
    if (this.phase !== 'position' || this.activeIndex == null) return [];
    this.resetCounter();
    this.provisional = false;
    this.phase = 'counting';
    return [speak(startLine(this.activeIndex + 1))];
  }

  /** Um quadro da câmera: `visible` = pontos do exercício visíveis; `angle` (ângulo ou amostra da regra) null = ilegível. */
  frame(t: number, visible: boolean, angle: unknown | null): FlowAction[] {
    if (this.phase === 'position') return this.stable(t, visible) ? this.begin() : [];
    if (this.phase === 'rest') {
      // Só depois de 2 s com o corpo visível o movimento volta a ser lido.
      if (!this.stable(t, visible) || angle == null || this.activeIndex == null) return [];
      const events = this.counter.push(t, angle);
      if (!events.some((e) => e.type === 'rep')) return [];
      this.phase = 'counting';
      this.provisional = true;
      return [{ type: 'events', events }];
    }
    if (this.phase !== 'counting') return [];
    const out: FlowAction[] = [];
    if (angle != null) {
      const events = this.counter.push(t, angle);
      if (events.length) {
        if (this.provisional && this.counter.count >= 2) { this.provisional = false; out.push({ type: 'skipRest' }); }
        out.push({ type: 'events', events });
      }
    }
    if (this.counter.status(t) === 'ended') out.push(...this.end(t));
    return out;
  }

  /** Fim da série: 4 s sem rep ou botão Encerrar. */
  end(t: number): FlowAction[] {
    if (this.phase !== 'counting' || this.activeIndex == null) return [];
    if (this.provisional) {
      this.provisional = false;
      this.resetCounter();
      this.phase = 'rest';
      return [{ type: 'discard' }];
    }
    const reps = this.counter.finish();
    if (!reps.length) {
      this.resetCounter();
      this.phase = 'position';
      return [{ type: 'empty' }];
    }
    const setIndex = this.activeIndex;
    if (this.saved.has(setIndex)) return [];
    this.saved.add(setIndex);
    const counter = this.counter;
    const count = counter.savedCount?.() ?? reps.length;
    const next = this.nextPending();
    const last = next == null;
    // "Exercício concluído" só quando não sobra série nenhuma (nem as de método, fora da câmera).
    const allDone = this.sets.every((set, i) => set.completed || this.saved.has(i));
    this.resetCounter();
    this.activeIndex = next;
    this.phase = last ? 'finished' : 'rest';
    this.restFrom = t;
    this.restSeen = false;
    this.prepared = false;
    return [
      { type: 'save', setIndex, reps, last, count, counter },
      speak(savedLine(setIndex + 1, count, this.sets[setIndex]?.restSeconds ?? 0, last && allDone)),
    ];
  }

  /** Descanso do app: segundos restantes, ou null quando não há descanso rodando. */
  rest(t: number, remainingS: number | null): FlowAction[] {
    if (this.phase !== 'rest' && !(this.phase === 'counting' && this.provisional)) return [];
    if (remainingS != null && remainingS > 0) {
      if (!this.restSeen) { this.restSeen = true; if (remainingS <= PREPARE_AT_S) this.prepared = true; }
      if (this.phase === 'rest' && !this.prepared && remainingS <= PREPARE_AT_S) {
        this.prepared = true;
        return [speak(prepareLine())];
      }
      return [];
    }
    if (!this.restSeen && t - this.restFrom < REST_GRACE_MS) return [];
    // Descanso acabou: quem já estava contando segue; senão a próxima série arma.
    if (this.phase === 'counting') { this.provisional = false; return []; }
    if (this.activeIndex == null) { this.phase = 'finished'; return []; }
    this.resetCounter();
    this.phase = 'counting';
    return [speak(nextLine(this.activeIndex + 1))];
  }
}
