/**
 * Contar com câmera — lista central: exercício → pontos do corpo → sinal.
 * Para suportar outro exercício, basta acrescentar uma entrada em REP_EXERCISES.
 */

/** Índices do MediaPipe Pose. */
export const POSE = {
  leftShoulder: 11, rightShoulder: 12,
  leftElbow: 13, rightElbow: 14,
  leftWrist: 15, rightWrist: 16,
  leftHip: 23, rightHip: 24,
  leftKnee: 25, rightKnee: 26,
  leftAnkle: 27, rightAnkle: 28,
} as const;

export type BodySide = 'left' | 'right';
export type RepExerciseId = 'row' | 'pull' | 'squat' | 'curl';
/** Trio A-B-C: o sinal é o ângulo em B. */
export type JointTriple = readonly [number, number, number];

export interface RepExerciseConfig {
  id: RepExerciseId;
  label: string;
  /** Articulação medida (texto do resumo). */
  joint: 'cotovelo' | 'joelho';
  /** Pontos do ângulo, por lado do corpo. */
  landmarks: Record<BodySide, JointTriple>;
  /** Pontos extras que precisam aparecer para liberar o início. */
  visible: Record<BodySide, readonly number[]>;
  /** Fase concêntrica: fechando (puxadas, roscas) ou abrindo a articulação (agachamento). */
  concentric: 'closing' | 'opening';
  /** Quando a rep conta: no ponto fechado ou só depois de voltar. */
  countAt: 'bottom' | 'return';
  /** Amplitude usada antes da 1ª rep (graus). */
  typicalAmplitudeDeg: number;
  /** Verbos da tela: ida e volta. */
  verbs: { closing: string; opening: string; concentricPast: string; concentricNoun: string };
  /** Casa quando o nome (sem acento, maiúsculo) contém uma destas. */
  keywords: readonly string[];
  /** Nunca casa quando contém uma destas. */
  exclude?: readonly string[];
}

const ARM: Record<BodySide, JointTriple> = {
  left: [POSE.leftShoulder, POSE.leftElbow, POSE.leftWrist],
  right: [POSE.rightShoulder, POSE.rightElbow, POSE.rightWrist],
};
const LEG: Record<BodySide, JointTriple> = {
  left: [POSE.leftHip, POSE.leftKnee, POSE.leftAnkle],
  right: [POSE.rightHip, POSE.rightKnee, POSE.rightAnkle],
};
const ARM_VISIBLE: Record<BodySide, readonly number[]> = { left: [POSE.leftHip], right: [POSE.rightHip] };
const LEG_VISIBLE: Record<BodySide, readonly number[]> = { left: [POSE.leftShoulder], right: [POSE.rightShoulder] };

export const REP_EXERCISES: readonly RepExerciseConfig[] = [
  {
    id: 'row', label: 'Remada', joint: 'cotovelo', landmarks: ARM, visible: ARM_VISIBLE,
    concentric: 'closing', countAt: 'bottom', typicalAmplitudeDeg: 70,
    verbs: { closing: 'puxa', opening: 'volta', concentricPast: 'puxou', concentricNoun: 'PUXADA' },
    keywords: ['REMADA'], exclude: ['REMADA ALTA'],
  },
  {
    id: 'pull', label: 'Puxada', joint: 'cotovelo', landmarks: ARM, visible: ARM_VISIBLE,
    concentric: 'closing', countAt: 'bottom', typicalAmplitudeDeg: 80,
    verbs: { closing: 'puxa', opening: 'volta', concentricPast: 'puxou', concentricNoun: 'PUXADA' },
    keywords: ['PUXADA', 'PULLDOWN', 'PULL DOWN', 'BARRA FIXA'], exclude: ['TRICEPS'],
  },
  {
    id: 'squat', label: 'Agachamento', joint: 'joelho', landmarks: LEG, visible: LEG_VISIBLE,
    concentric: 'opening', countAt: 'return', typicalAmplitudeDeg: 70,
    verbs: { closing: 'desce', opening: 'sobe', concentricPast: 'subiu', concentricNoun: 'SUBIDA' },
    // "GÊMEOS NO HACK" (panturrilha), "GOOD MORNING HACK" e "AGACHAMENTO ISOMETRIA" (parado) não são agachamento.
    keywords: ['AGACHAMENTO', 'HACK'], exclude: ['LEG PRESS', 'BULGARO', 'AFUNDO', 'GEMEOS', 'GOOD MORNING', 'ISOMETRIA'],
  },
  {
    id: 'curl', label: 'Rosca', joint: 'cotovelo', landmarks: ARM, visible: ARM_VISIBLE,
    concentric: 'closing', countAt: 'bottom', typicalAmplitudeDeg: 90,
    verbs: { closing: 'sobe', opening: 'desce', concentricPast: 'subiu', concentricNoun: 'SUBIDA' },
    keywords: ['ROSCA'], exclude: ['PUNHO'],
  },
];

/** Sem acento, maiúsculo, espaços simples. */
export const normalizeRepExerciseName = (name: string | null | undefined): string =>
  (name ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();

/** Config do exercício pelo nome do plano; null = não suportado (botão não aparece). */
export function repExerciseFor(name: string | null | undefined): RepExerciseConfig | null {
  const n = ` ${normalizeRepExerciseName(name)} `;
  if (n.trim() === '') return null;
  for (const cfg of REP_EXERCISES) {
    if (cfg.exclude?.some((k) => n.includes(` ${k}`))) continue;
    // Início de palavra: aceita plural ("REMADAS") sem casar no meio de outra palavra.
    if (cfg.keywords.some((k) => n.includes(` ${k}`))) return cfg;
  }
  return null;
}

export interface PosePoint { x: number; y: number; visibility?: number }

const vis = (p?: PosePoint) => (p ? p.visibility ?? 1 : 0);

/** Lado do corpo com os pontos do ângulo mais visíveis. */
export function pickRepSide(cfg: RepExerciseConfig, lms: readonly PosePoint[]): BodySide {
  const score = (s: BodySide) => cfg.landmarks[s].reduce((sum, i) => sum + vis(lms[i]), 0);
  return score('left') >= score('right') ? 'left' : 'right';
}

export const REP_MIN_VISIBILITY = 0.5;
const inFrame = (p?: PosePoint) => !!p && p.x > 0.02 && p.x < 0.98 && p.y > 0.02 && p.y < 0.98;

/** Os pontos usados aparecem e cabem na moldura. */
export function isRepBodyVisible(cfg: RepExerciseConfig, lms: readonly PosePoint[] | null | undefined, side: BodySide): boolean {
  if (!lms || lms.length < 29) return false;
  return [...cfg.landmarks[side], ...cfg.visible[side]].every((i) => vis(lms[i]) >= REP_MIN_VISIBILITY && inFrame(lms[i]));
}

/** Ângulo em B (graus, 0–180). `aspect` = largura ÷ altura do vídeo (coordenadas normalizadas). */
export function jointAngle(lms: readonly PosePoint[], triple: JointTriple, aspect = 1): number {
  const [a, b, c] = triple.map((i) => lms[i]);
  const v1x = (a.x - b.x) * aspect, v1y = a.y - b.y;
  const v2x = (c.x - b.x) * aspect, v2y = c.y - b.y;
  const d = Math.hypot(v1x, v1y) * Math.hypot(v2x, v2y);
  if (!d) return 180;
  return (Math.acos(Math.max(-1, Math.min(1, (v1x * v2x + v1y * v2y) / d))) * 180) / Math.PI;
}
