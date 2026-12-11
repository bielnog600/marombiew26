import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  matchExerciseRule, EXERCISE_RULES, EXERCISE_RULE_ORDER, ALL_ERROR_MESSAGES,
  HackCounter, hackRule, judgeHackDepth,
  ChestPressCounter, chestPressRule, chestPressMetrics, type ChestPressMetrics,
  SumoSquatCounter, sumoSquatRule, SumoDeadliftCounter, sumoDeadliftRule,
  frontLegMetrics, isKneeCaving, isFrontBodyVisible, ARM_LM, type FrontLegMetrics,
} from '@/lib/liveCorrection/exercises';
import { LM, type Landmark } from '@/lib/liveCorrection/squatAnalysis';
import { repExerciseFor } from '@/lib/repCounter/exercises';
import { phraseKeyForText } from '@/lib/liveCorrection/voice/phrases';

describe('Correção ao vivo — nomes das regras novas (exercícios do banco)', () => {
  it.each([
    ['HACK MACHINE', 'hack'], ['HACK MACHINE 2', 'hack'], ['HACK MACHINE ART.', 'hack'], ['AGACHAMENTO HACK', 'hack'],
    ['SUPINO VERTICAL', 'chest_press'], ['SUPINO VERTICAL 2', 'chest_press'], ['SUPINO VERTICAL LINEAR', 'chest_press'],
    ['SUPINO VERTICAL NEUTRA', 'chest_press'], ['SUPINO VERT. INCLINADO', 'chest_press'], ['SUPINO VERT. INCLINADO 2', 'chest_press'],
    ['SUMÔ COM HALTER', 'sumo_squat'], ['SUMÔ COM HALTER 2', 'sumo_squat'],
    ['SUMÔ TERRA', 'sumo_deadlift'], ['SUMÔ TERRA SMITH', 'sumo_deadlift'], ['LEVANTAMENTO TERRA SUMÔ', 'sumo_deadlift'],
    ['MARTELO ALTERNANDO', 'curl'], ['BÍCEPS MARTELO SENTADO', 'curl'],
    ['LEG PRESS', 'leg_press'], ['LEG 180 UNIL.', 'leg_press'], ['LEG PRESS 45 ART', 'leg_press'],
    ['SUPINO RETO', 'bench_press'], ['SUPINO INCLINADO', 'bench_press'], ['AGACHAMENTO SMITH', 'squat'],
  ])('"%s" usa a regra %s', (name, id) => {
    expect(matchExerciseRule(name)?.id).toBe(id);
  });

  it.each(['GÊMEOS LEG PRESS', 'GÊMEOS NO HACK', 'GOOD MORNING HACK', 'AGACHAMENTO ISOMETRIA', 'ISOMETRIA PAREDE', 'GEMEOS SMITH'])(
    '"%s" fica sem correção ao vivo', (name) => { expect(matchExerciseRule(name)).toBeNull(); },
  );

  it('seletor do admin, registro e limite do banco conhecem as 4 regras novas', () => {
    const ids = ['hack', 'chest_press', 'sumo_squat', 'sumo_deadlift'];
    expect(EXERCISE_RULE_ORDER.slice(-4)).toEqual(ids);
    expect(EXERCISE_RULES.map((r) => r.id)).toEqual(expect.arrayContaining(ids));
    const dir = path.resolve(__dirname, '../../drizzle/migrations');
    const last = fs.readdirSync(dir).filter((f) => f.includes('camera_sessions_exercise_rule')).sort().pop()!;
    const sql = fs.readFileSync(path.join(dir, last), 'utf8');
    for (const r of EXERCISE_RULES) expect(sql).toContain(`'${r.id}'`);
  });

  it('vista e instrução: hack e supino vertical de lado, sumô de frente com corpo inteiro', () => {
    expect(hackRule.view).toBe('side');
    expect(hackRule.instruction()).toMatch(/ao lado da máquina.*corpo inteiro/);
    expect(chestPressRule.view).toBe('side');
    expect(chestPressRule.silhouette()).toBe('side_upper');
    for (const r of [sumoSquatRule, sumoDeadliftRule]) {
      expect(r.view).toBe('front');
      expect(r.instruction()).toMatch(/de frente.*corpo inteiro/);
      expect(r.silhouette()).toBe('front_full');
      expect(r.skeleton).toBe('legs_front');
    }
  });

  it('falas que já têm gravação são reaproveitadas; as novas entram no catálogo', () => {
    expect(ALL_ERROR_MESSAGES.knee_lock).toBe('Não trava o joelho');
    expect(ALL_ERROR_MESSAGES.knee_out).toBe('Joelho pra fora');
    expect(ALL_ERROR_MESSAGES.chest_seat).toBe('Costas no encosto');
    for (const t of ['Joelho pra fora', 'Costas no encosto', 'Volta mais', 'Encaixa o quadril em cima', 'Não trava o cotovelo', 'Controla a volta']) {
      expect(phraseKeyForText(t)).toBeTruthy();
    }
    expect(phraseKeyForText('Desce mais')).toBe(phraseKeyForText(hackRule.messages.hack_low));
  });

  it('Contar com câmera não trata panturrilha/isometria no hack como agachamento', () => {
    expect(repExerciseFor('HACK MACHINE')?.id).toBe('squat');
    expect(repExerciseFor('GÊMEOS NO HACK')).toBeNull();
    expect(repExerciseFor('GOOD MORNING HACK')).toBeNull();
    expect(repExerciseFor('AGACHAMENTO ISOMETRIA')).toBeNull();
    expect(repExerciseFor('AGACHAMENTO SMITH')?.id).toBe('squat');
  });
});

/** Alimenta um contador com uma sequência [ângulo, ms]. */
function feed<R>(push: (v: number, t: number) => R | null, pts: [number, number][]): R[] {
  const out: R[] = [];
  for (const [v, t] of pts) { const r = push(v, t); if (r) out.push(r); }
  return out;
}

describe('Hack machine', () => {
  const rep = (bottom: number, top = 170, descentMs = 2000) => {
    const c = new HackCounter('intermediario');
    c.waitForStanding();
    const reps = feed((v, t) => c.push(v, t), [
      [170, 0], [160, 100], [140, 100 + descentMs / 2], [bottom, 100 + descentMs], [140, 3000], [166, 3400], [top, 3600], [top, 4700],
    ]);
    return reps[0];
  };

  it('profundidade por nível, sem cobrar tronco', () => {
    expect(rep(88)).toMatchObject({ complete: true, errors: [] });
    expect(rep(96)).toMatchObject({ complete: false, errors: ['hack_near'] });
    expect(rep(120)).toMatchObject({ complete: false, errors: ['hack_low'] });
    expect(judgeHackDepth(98, 'iniciante').deepEnough).toBe(true);
    expect(judgeHackDepth(75, 'pro').deepEnough).toBe(false);
    expect(Object.keys(hackRule.messages)).not.toContain('trunk');
  });

  it('travar o joelho em cima e descida rápida são avisos (a rep continua completa)', () => {
    expect(rep(85, 178)).toMatchObject({ complete: true, errors: ['knee_lock'] });
    expect(rep(85, 170, 800)).toMatchObject({ complete: true, errors: ['descent'], fastDescent: true });
  });
});

const chest = (elbowAngle: number, over: Partial<ChestPressMetrics> = {}): ChestPressMetrics =>
  ({ elbowAngle, elbowPerp: elbowAngle < 100 ? 0.05 : 0.3, wristPerp: elbowAngle < 100 ? 0.3 : 0.9, trunkTilt: 0, ...over });

describe('Supino vertical', () => {
  it('começa com o braço dobrado: a primeira empurrada já conta', () => {
    const c = new ChestPressCounter();
    c.waitForStanding();
    const reps = feed((v, t) => c.push(chest(v), t), [[80, 0], [120, 300], [160, 600], [168, 800], [168, 1900]]);
    expect(reps).toHaveLength(1);
    expect(reps[0]).toMatchObject({ complete: true, errors: [], descentSeconds: null });
  });

  it('volta curta, volta rápida e cotovelo travado', () => {
    const c = new ChestPressCounter();
    const reps = feed((v, t) => c.push(chest(v), t), [
      [85, 0], [168, 600], [168, 1700],          // 1ª: completa
      [150, 2000], [120, 2400], [168, 3000], [168, 4100], // 2ª: voltou só até 120° em 0,4 s
      [150, 4400], [85, 6200], [178, 7000], [178, 8100],  // 3ª: completa, travou em cima
    ]);
    expect(reps.map((r) => r.errors)).toEqual([[], ['chest_back', 'chest_return'], ['elbow_lock']]);
    expect(reps.map((r) => r.complete)).toEqual([true, false, true]);
  });

  it('cotovelo que não volta até a linha do tronco deixa a rep incompleta', () => {
    const c = new ChestPressCounter();
    const reps = feed((v, t) => c.push(chest(v, { elbowPerp: 0.4, wristPerp: 0.9 }), t), [[85, 0], [168, 600], [168, 1700]]);
    expect(reps[0]).toMatchObject({ complete: false, errors: ['chest_back_near'] });
  });

  it('não estendeu em cima = "Estica em cima"; tronco descolando = "Costas no encosto"', () => {
    const c = new ChestPressCounter();
    const partial = feed((v, t) => c.push(chest(v), t), [[85, 0], [130, 500], [115, 800]]);
    expect(partial[0].errors).toContain('lockout');
    const d = new ChestPressCounter();
    const swing = feed((v, t) => d.push(chest(v, { trunkTilt: v > 150 ? 14 : 0 }), t), [[85, 0], [140, 300], [168, 600], [168, 1700]]);
    expect(swing[0].errors).toEqual(['chest_seat']);
  });

  it('mede pelo braço: só ombro, cotovelo, punho e quadril', () => {
    const l: Landmark[] = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 0 }));
    const set = (i: number, x: number, y: number) => { l[i] = { x, y, visibility: 0.9 }; };
    set(LM.leftShoulder, 0.5, 0.3); set(LM.leftHip, 0.5, 0.7); set(ARM_LM.leftElbow, 0.5, 0.5); set(ARM_LM.leftWrist, 0.7, 0.5);
    expect(chestPressRule.isBodyVisible!(l, 'left')).toBe(true);
    const m = chestPressMetrics(l, 100, 100, 'left');
    expect(Math.round(m.elbowAngle)).toBe(90);
    expect(m.elbowPerp).toBeCloseTo(0);
    expect(Math.abs(m.wristPerp)).toBeCloseTo(0.5);
  });
});

/** Pessoa de frente, pés afastados; `drop` = quanto o quadril desceu (0 em pé, 1 = altura do joelho); `kneeX` = joelho esquerdo. */
function frontPose(drop: number, kneeX = 0.66): Landmark[] {
  const l: Landmark[] = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.2, visibility: 0.9 }));
  const hipY = 0.5 + 0.2 * drop;
  const set = (i: number, x: number, y: number) => { l[i] = { x, y, visibility: 0.9 }; };
  set(LM.nose, 0.5, hipY - 0.4);
  set(LM.leftShoulder, 0.58, hipY - 0.3); set(LM.rightShoulder, 0.42, hipY - 0.3);
  set(LM.leftHip, 0.56, hipY); set(LM.rightHip, 0.44, hipY);
  set(LM.leftKnee, kneeX, 0.7); set(LM.rightKnee, 1 - kneeX, 0.7);
  set(LM.leftAnkle, 0.7, 0.9); set(LM.rightAnkle, 0.3, 0.9);
  return l;
}

describe('Sumô — medidas de frente', () => {
  it('em pé ≈ −1, quadril na altura do joelho = 0, corpo inteiro exigido', () => {
    expect(frontLegMetrics(frontPose(0), 100, 100).hipDepth).toBeCloseTo(-0.98, 1);
    expect(frontLegMetrics(frontPose(1), 100, 100).hipDepth).toBeCloseTo(0, 5);
    expect(isFrontBodyVisible(frontPose(0))).toBe(true);
    const cut = frontPose(0); cut[LM.rightAnkle] = { x: 0.3, y: 0.9, visibility: 0.1 };
    expect(isFrontBodyVisible(cut)).toBe(false);
  });

  it('joelho fechando para dentro no fundo é valgo; perna reta não é avaliada', () => {
    const good = frontLegMetrics(frontPose(0.9, 0.68), 100, 100);
    const caved = frontLegMetrics(frontPose(0.9, 0.56), 100, 100);
    expect(isKneeCaving(good)).toBe(false);
    expect(isKneeCaving(caved)).toBe(true);
    expect(isKneeCaving({ hipDepth: -0.95, kneeOut: 0 })).toBe(false);
  });
});

const fl = (hipDepth: number, kneeOut = 0.4, ext = 3): FrontLegMetrics => ({ hipDepth, kneeOut, ext });

describe('Agachamento sumô', () => {
  const run = (bottom: number, kneeOut = 0.4, level = 'intermediario', descentMs = 2000) => {
    const c = new SumoSquatCounter(level);
    c.waitForStanding();
    return feed((v, t) => c.push(fl(v, v > -0.5 ? kneeOut : 0.4), t), [
      [-0.95, 0], [-0.78, 100], [-0.5, 100 + descentMs / 2], [bottom, 100 + descentMs], [-0.5, 3000], [-0.9, 3600],
    ])[0];
  };

  it('profundidade pelos mesmos níveis do agachamento', () => {
    expect(run(-0.1)).toMatchObject({ complete: true, errors: [] });
    expect(run(-0.2)).toMatchObject({ complete: false, errors: ['depth_near'] });
    expect(run(-0.45)).toMatchObject({ complete: false, errors: ['depth'] });
    expect(run(-0.2, 0.4, 'iniciante').complete).toBe(true);
    expect(run(-0.1, 0.4, 'pro').complete).toBe(false);
  });

  it('"Joelho pra fora" e descida rápida avisam sem invalidar', () => {
    expect(run(-0.1, 0.0)).toMatchObject({ complete: true, errors: ['knee_out'] });
    expect(run(-0.1, 0.4, 'intermediario', 800)).toMatchObject({ complete: true, errors: ['descent'] });
  });
});

describe('Sumô terra', () => {
  const m = (ext: number, kneeOut = 0.4) => fl(ext < 2.8 ? -0.5 : -0.95, kneeOut, ext);

  it('começando em pé: desce, sobe e encaixa = completa', () => {
    const c = new SumoDeadliftCounter();
    c.waitForStanding();
    const reps = feed((v, t) => c.push(m(v), t), [[3.2, 0], [2.9, 200], [2.4, 1900], [2.2, 2200], [2.6, 2800], [3.05, 3300], [3.2, 3500], [3.2, 4600]]);
    expect(reps).toHaveLength(1);
    expect(reps[0]).toMatchObject({ complete: true, errors: [] });
  });

  it('começando embaixo com a barra: a primeira subida conta', () => {
    const c = new SumoDeadliftCounter();
    c.waitForStanding();
    const reps = feed((v, t) => c.push(m(v), t), [[2.2, 0], [2.2, 300], [2.7, 800], [3.2, 1300], [3.2, 2400]]);
    expect(reps).toHaveLength(1);
    expect(reps[0]).toMatchObject({ complete: true, descentSeconds: null });
  });

  it('não encaixou o quadril, joelho fechando e descida rápida', () => {
    const c = new SumoDeadliftCounter();
    const reps = feed((v, t) => c.push(m(v, t > 5000 && t < 9000 ? 0 : 0.4), t), [
      [3.2, 0], [3.2, 1100],
      [2.9, 1300], [2.2, 3200], [3.05, 4000], [3.05, 5100],                 // parou em 95%
      [2.9, 5300], [2.2, 7200], [3.2, 8000], [3.2, 9100],                   // joelho para dentro no fundo
      [2.9, 9300], [2.2, 9900], [3.2, 10600], [3.2, 11700],                 // desceu em 0,6 s
    ]);
    expect(reps.map((r) => r.errors)).toEqual([['hip_lock'], ['knee_out'], ['descent']]);
    expect(reps.map((r) => r.complete)).toEqual([false, true, true]);
  });
});
