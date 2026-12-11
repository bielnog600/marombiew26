/**
 * Escolha do modelo de pose (lógica pura): "full" por padrão (pontos mais precisos) e queda
 * automática para o "lite" quando o aparelho não acompanha. O "heavy" nunca é usado (pesado
 * demais para iPhone).
 */
export type PoseModelTier = 'full' | 'lite';

export const POSE_MODEL_URLS: Record<PoseModelTier, string> = {
  full: 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task',
  lite: 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task',
};
/** Confiança mínima de detecção, presença e rastreamento (antes 0,5: aceitava pontos chutados). */
export const POSE_MIN_CONFIDENCE = 0.6;
/** Resolução pedida à câmera (o aparelho entrega a mais próxima que tiver). */
export const POSE_VIDEO_SIZE = { width: 1280, height: 720 } as const;
/** Resolução usada depois de cair para o modelo leve. */
export const POSE_VIDEO_SIZE_LOW = { width: 640, height: 480 } as const;
/** Abaixo disto (quadros/s que o reconhecimento consegue processar)… */
export const POSE_MIN_FPS = 15;
/** …durante este tempo, troca para o modelo leve. */
export const POSE_FPS_WINDOW_MS = 3000;
/** Por quanto tempo o aparelho lembra que precisou do modelo leve (depois tenta o completo de novo). */
export const POSE_LITE_MEMORY_MS = 7 * 24 * 60 * 60 * 1000;
const STORAGE_KEY = 'pose-model-lite-until';

/**
 * Mede quantos quadros por segundo o reconhecimento consegue processar, pelo custo de cada
 * detecção (câmera lenta por pouca luz não conta como aparelho fraco).
 */
export class FpsMonitor {
  private frames: { t: number; cost: number }[] = [];
  private since: number | null = null;

  constructor(private readonly windowMs = POSE_FPS_WINDOW_MS, private readonly minFps = POSE_MIN_FPS) {}

  reset() { this.frames = []; this.since = null; }

  /** `t` = horário do quadro (ms); `costMs` = tempo gasto na detecção. Devolve o FPS médio da janela ou null se ela ainda não encheu. */
  push(t: number, costMs: number): number | null {
    if (this.since == null) this.since = t;
    this.frames.push({ t, cost: Math.max(0, costMs) });
    while (this.frames.length && t - this.frames[0].t > this.windowMs) this.frames.shift();
    if (t - this.since < this.windowMs) return null;
    const total = this.frames.reduce((s, f) => s + f.cost, 0);
    return total > 0 ? (this.frames.length * 1000) / total : Infinity;
  }

  isSlow(fps: number | null): boolean { return fps != null && fps < this.minFps; }
}

/** Decide a troca para o modelo leve; avisa uma única vez. */
export class PoseModelFallback {
  private monitor: FpsMonitor;
  private fired = false;

  constructor(public tier: PoseModelTier = 'full', windowMs = POSE_FPS_WINDOW_MS, minFps = POSE_MIN_FPS) {
    this.monitor = new FpsMonitor(windowMs, minFps);
  }

  /** true = trocar agora para o modelo leve. */
  frame(t: number, costMs: number): boolean {
    if (this.tier === 'lite' || this.fired) return false;
    if (!this.monitor.isSlow(this.monitor.push(t, costMs))) return false;
    this.fired = true;
    this.tier = 'lite';
    return true;
  }
}

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>;
const defaultStorage = (): StorageLike | null => {
  try { return typeof localStorage !== 'undefined' ? localStorage : null; } catch { return null; }
};

/** Modelo para abrir a câmera: leve se este aparelho precisou dele nos últimos dias. */
export function initialPoseTier(now = Date.now(), storage: StorageLike | null = defaultStorage()): PoseModelTier {
  try {
    const until = Number(storage?.getItem(STORAGE_KEY));
    return Number.isFinite(until) && until > now ? 'lite' : 'full';
  } catch { return 'full'; }
}

export function rememberLiteTier(now = Date.now(), storage: StorageLike | null = defaultStorage()): void {
  try { storage?.setItem(STORAGE_KEY, String(now + POSE_LITE_MEMORY_MS)); } catch { /* sem armazenamento */ }
}
