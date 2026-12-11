/**
 * Filtro One Euro (Casiez et al.): passa-baixa cuja frequência de corte cresce com a velocidade.
 * Parado, o corte fica baixo e o ponto não treme; em movimento, o corte sobe e o ponto
 * acompanha quase sem atraso. Lógica pura.
 */
export interface OneEuroParams {
  /** Corte (Hz) com o ponto parado: menor = mais firme, porém mais lento para sair do lugar. */
  minCutoff: number;
  /** Quanto o corte sobe por unidade de velocidade: maior = menos atraso em movimento. */
  beta: number;
  /** Corte (Hz) do filtro da própria velocidade. */
  dCutoff: number;
}

/**
 * Valores escolhidos para coordenadas normalizadas (0–1) do MediaPipe a 15–30 quadros/s:
 * - minCutoff 0,8 Hz: ruído de ponto parado cai para ~1/3 (a média de 5 quadros deixava ~45%);
 * - beta 20: num agachamento normal (≈0,2 tela/s) o corte sobe para ~5 Hz (atraso ≈ 30 ms, contra
 *   ≈ 66 ms da média de 5 quadros); num movimento rápido passa de 20 Hz (atraso < 10 ms);
 * - dCutoff 1 Hz: valor padrão do artigo.
 */
export const ONE_EURO_DEFAULTS: OneEuroParams = { minCutoff: 0.8, beta: 20, dCutoff: 1 };

const alpha = (cutoffHz: number, dtSeconds: number) => 1 / (1 + 1 / (2 * Math.PI * cutoffHz) / dtSeconds);

export class OneEuroFilter {
  private value: number | null = null;
  private rawPrev = 0;
  private speed = 0;
  private tPrev = 0;

  constructor(private readonly params: OneEuroParams = ONE_EURO_DEFAULTS) {}

  get current() { return this.value; }
  reset() { this.value = null; this.speed = 0; }

  /** `tMs` = horário do quadro em ms. */
  filter(v: number, tMs: number): number {
    if (this.value == null || !(tMs > this.tPrev)) {
      if (this.value == null) { this.value = v; this.speed = 0; }
      this.rawPrev = v;
      this.tPrev = tMs;
      return this.value;
    }
    const dt = (tMs - this.tPrev) / 1000;
    const aD = alpha(this.params.dCutoff, dt);
    this.speed = aD * ((v - this.rawPrev) / dt) + (1 - aD) * this.speed;
    const a = alpha(this.params.minCutoff + this.params.beta * Math.abs(this.speed), dt);
    this.value = a * v + (1 - a) * this.value;
    this.rawPrev = v;
    this.tPrev = tMs;
    return this.value;
  }
}
