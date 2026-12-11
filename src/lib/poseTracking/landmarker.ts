/**
 * Carrega o reconhecimento de pose (MediaPipe) para as telas de câmera. Import dinâmico: a
 * biblioteca só entra quando uma tela de câmera abre.
 */
import type { PoseLandmarker } from '@mediapipe/tasks-vision';
import { POSE_MIN_CONFIDENCE, POSE_MODEL_URLS, type PoseModelTier } from './modelPolicy';

const MP_VERSION = '0.10.17';
const WASM_URL = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MP_VERSION}/wasm`;

/** GPU primeiro; se o aparelho não aceitar, CPU. */
export async function createPoseLandmarker(tier: PoseModelTier): Promise<PoseLandmarker> {
  const vision = await import('@mediapipe/tasks-vision');
  const fileset = await vision.FilesetResolver.forVisionTasks(WASM_URL);
  const create = (delegate: 'GPU' | 'CPU') => vision.PoseLandmarker.createFromOptions(fileset, {
    baseOptions: { modelAssetPath: POSE_MODEL_URLS[tier], delegate },
    runningMode: 'VIDEO',
    numPoses: 1,
    minPoseDetectionConfidence: POSE_MIN_CONFIDENCE,
    minPosePresenceConfidence: POSE_MIN_CONFIDENCE,
    minTrackingConfidence: POSE_MIN_CONFIDENCE,
  });
  return create('GPU').catch(() => create('CPU'));
}
