/** Tipos do plano de ciclismo (guardado em ai_plans.conteudo_json com tipo 'ciclismo'). */

export type CyclingModality = 'mtb_xco' | 'estrada' | 'gran_fondo' | 'contra_relogio' | 'gravel' | 'indoor';
export type CyclingLevel = 'iniciante' | 'amador' | 'elite';
export type CyclingMetric = 'potencia' | 'fc' | 'rpe';
export type CyclingModel = 'polarizado' | 'tradicional' | 'blocos';
export type EventPriority = 'A' | 'B' | 'C';
export type CyclingPhase = 'base' | 'construcao' | 'especifico' | 'polimento' | 'descarga';

export interface CyclingAthlete {
  modality: CyclingModality;
  level: CyclingLevel;
  ftp: number | null;
  weightKg: number | null;
  hrMax: number | null;
  lthr: number | null;
  metric: CyclingMetric;
  smartTrainer: boolean;
  hoursPerWeek: number;
  /** 0 = segunda … 6 = domingo */
  rideDays: number[];
  longDay: number;
  /** Musculação por semana na Base (cai para 1 no Específico e 0 no polimento). */
  strengthPerWeek: 0 | 1 | 2;
}

export interface CyclingEvent { name: string; date: string; priority: EventPriority }

export interface CyclingBlock {
  name: string;
  /** Minutos de cada repetição. */
  min: number;
  /** Faixa de intensidade em fração do FTP. */
  lo: number;
  hi: number;
  reps?: number;
  /** Recuperação entre repetições. */
  restMin?: number;
  restPct?: number;
  cadence?: number;
  position?: 'sentado' | 'em_pe' | 'alternado';
  notes?: string;
}

export type SessionKind =
  | 'recuperacao' | 'endurance' | 'longo' | 'tempo' | 'sweetspot' | 'limiar' | 'vo2' | 'anaerobio'
  | 'sprints' | 'cadencia' | 'teste_ftp' | 'simulacao' | 'ativacao' | 'prova';

export interface CyclingSession {
  day: number; // 0 = segunda
  kind: SessionKind;
  title: string;
  durationMin: number;
  tss: number;
  blocks: CyclingBlock[];
  description?: string;
}

export interface CyclingWeek {
  index: number; // 1..N
  start: string; // AAAA-MM-DD (segunda)
  phase: CyclingPhase;
  phaseLabel: string;
  hours: number;
  tss: number;
  focus: string;
  sessions: CyclingSession[];
  strength: number;
  event?: CyclingEvent | null;
}

export interface FtpEntry { date: string; ftp: number; method: '20min' | 'rampa' | 'manual' }

export interface CyclingPlan {
  version: 1;
  athlete: CyclingAthlete;
  events: CyclingEvent[];
  model: { type: CyclingModel; loadWeeks: 2 | 3; taperDays: 7 | 10 | 14 };
  startDate: string;
  weeks: CyclingWeek[];
  ftpHistory: FtpEntry[];
}
