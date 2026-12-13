import { describe, it, expect } from 'vitest';
import {
  AngleRuleCounter, matchExerciseRule, EXERCISE_RULES, StiffRepCounter, ShoulderPressCounter,
  legExtensionSpec, legCurlSpec, rowSpec, rowTrunkError, judgeRowPull, pulldownSpec, pulldownFrame, judgePulldown,
  pushdownSpec, skullSpec, frontRaiseSpec, pushUpSpec, squatRule, legExtensionRule, bulgaroRule,
  LEG_EXT_MESSAGES, type AngleFrame, type AngleRuleSpec, type LiveRep,
} from '@/lib/liveCorrection/exercises';
import { VOICE_CATALOG, phraseKeyForText } from '@/lib/liveCorrection/voice/phrases';
import {
  RuleSeriesCounter, buildRuleCameraMetrics, cameraModeFor, cameraSessionRow, ruleRepSpeech, type RuleSample,
} from '@/lib/repCounter/ruleCounter';
import { RepSessionFlow, type FlowAction, type FlowSet } from '@/lib/repCounter/sessionFlow';
import { RepCounter } from '@/lib/repCounter/counter';
import { legSpreadAngle, repExerciseFor, repSignal, POSE, type PosePoint } from '@/lib/repCounter/exercises';

type Key = [signal: number, ms: number, aux?: Record<string, number>];
/** Alimenta o contador com pontos-chave [ângulo, ms, auxiliares], interpolando a cada 33 ms. */
function feed(c: AngleRuleCounter, keys: Key[], t0 = 0): { reps: LiveRep[]; t: number } {
  const reps: LiveRep[] = [];
  let t = t0;
  for (let i = 1; i < keys.length; i++) {
    const [a0, , x0 = {}] = keys[i - 1], [a1, ms, x1 = {}] = keys[i];
    const steps = Math.max(1, Math.round(ms / 33));
    for (let k = 1; k <= steps; k++) {
      const f = k / steps;
      const aux: Record<string, number> = {};
      for (const key of Object.keys(x1)) aux[key] = (x0[key] ?? x1[key]) + (x1[key] - (x0[key] ?? x1[key])) * f;
      t += ms / steps;
      const r = c.pushFrame({ signal: a0 + (a1 - a0) * f, aux } as AngleFrame, t);
      if (r) reps.push(r);
    }
  }
  return { reps, t };
}
const counter = (spec: AngleRuleSpec, level?: string) => new AngleRuleCounter(spec, level);

describe('Câmera única — nomes do banco e regra usada', () => {
  it.each([
    ['CADEIRA EXTENSORA', 'leg_extension'], ['CADEIRA EXTENSORA UNIL.', 'leg_extension'],
    ['CADEIRA FLEXORA', 'leg_curl'], ['CADEIRA FLEXORA 2', 'leg_curl'], ['MESA FLEXORA', 'leg_curl'], ['FLEXORA EM PÉ', 'leg_curl'],
    ['FLEXORA UNILATERAL', 'leg_curl'], ['FLEXORA ALTERNANDO', 'leg_curl'],
    ['REMADA CURVADA PRONADA', 'row'], ['REMADA MÁQUINA UNIL.', 'row'], ['REMADA CAVALINHO', 'row'], ['CAVALINHO NEUTRA', 'row'],
    ['REMADA LINEAR NEUTRA', 'row'], ['REMADA NEUTRA MAQ.2', 'row'], ['REMADA TRIÂNGULO', 'row'], ['REMO', 'row'], ['REMADA UNILATERAL 2', 'row'],
    ['PUXADA ALTA ABERTA', 'pulldown'], ['PULLDOWN', 'pulldown'], ['PULL DOWN', 'pulldown'], ['PUXADA NA POLIA 2', 'pulldown'],
    ['PUXADA GRAVITON', 'pulldown'], ['PUXADA UNIL. NEUTRA ART.', 'pulldown'],
    ['TRÍCEPS CORDA 2', 'triceps_pushdown'], ['TRÍCEPS BARRA', 'triceps_pushdown'], ['TRÍCEPS POLIA UNIL.', 'triceps_pushdown'], ['TRÍCEPS UNILATERAL', 'triceps_pushdown'],
    ['TRÍCEPS TESTA C/ BARRA', 'triceps_skull'], ['TRÍCEPS TESTA HALTERES', 'triceps_skull'],
    ['TRÍCEPS FRANCÊS POLIA', 'triceps_french'], ['TRÍCEPS FRANCÊS UNIL. POLIA', 'triceps_french'],
    ['ELEVAÇÃO FRONTAL POLIA 2', 'front_raise'], ['ELEVAÇÃO UNIL. FRONTAL NEUTRA', 'front_raise'], ['ELEVAÇÃO LATERAL UNIL.', 'lateral_raise'],
    ['GOOD MORNING', 'stiff'], ['GOOD MORNING SMITH', 'stiff'], ['GOOD MORNING HACK', 'stiff'], ['PESO MORTO', 'stiff'], ['SUMÔ TERRA', 'sumo_deadlift'],
    ['FLEXÃO DE BRAÇO', 'push_up'], ['FLEXÃO DE BRAÇO ADAP.', 'push_up'],
    ['PONTE DE GLÚTEO UNILATERAL', 'hip_thrust'], ['DESENV. HALTERES', 'shoulder_press'],
  ])('"%s" usa a regra %s', (name, id) => { expect(matchExerciseRule(name)?.id).toBe(id); });

  it.each([
    'REMADA ALTA POLIA', 'FLEXÃO DE PUNHO BARRA', 'FLEXÃO NORDICA', 'FLEXÃO+ALPINISTA', 'TRÍCEPS CAIXA', 'TRÍCEPS SMITH',
    'ALONGAMENTO ADUTORES', 'CRUCIFIXO RETO', 'PECK DECK', 'FLY MACHINE', 'CRUCIFIXO INVERSO', 'REAR DELT FLY', 'FACE PULL',
    'GÊMEOS EM PÉ', 'CADEIRA ABDUTORA', 'CADEIRA ADUTORA', 'EXTENSÃO DE PUNHO',
  ])('"%s" não ganha correção', (name) => { expect(matchExerciseRule(name)).toBeNull(); });

  it('panturrilha e abdução/adução só contam (sem correção), com ou sem Premium', () => {
    for (const [name, id] of [
      ['GÊMEOS EM PÉ MAQ', 'calf'], ['GÊMEOS SENTADO', 'calf'], ['GEMEOS SMITH', 'calf'], ['GÊMEOS LEG PRESS', 'calf'], ['GÊMEOS NO HACK', 'calf'],
      ['CADEIRA ABDUTORA', 'abduction'], ['CADEIRA ADUTORA', 'adduction'],
      ['ABDUÇAO DE QUADRIL EM PÉ', 'hip_abduction'], ['ABDUÇÃO EM PÉ MAQ.', 'hip_abduction'], ['ABDUÇÃO QUADRIL POLIA', 'hip_abduction'],
    ] as const) {
      for (const premium of [true, false]) {
        const mode = cameraModeFor(name, premium);
        expect(mode?.kind).toBe('count');
        expect(mode?.kind === 'count' && mode.config.id).toBe(id);
      }
    }
    expect(repExerciseFor('ALONGAMENTO ADUTORES')).toBeNull();
  });

  it('Premium usa a regra com correções; sem Premium só conta', () => {
    const premium = cameraModeFor('CADEIRA EXTENSORA', true);
    expect(premium).toMatchObject({ kind: 'rule', corrections: true });
    expect(premium?.kind === 'rule' && premium.rule.id).toBe('leg_extension');
    // Sem Premium e sem contador simples: a regra conta, sem corrigir.
    expect(cameraModeFor('CADEIRA EXTENSORA', false)).toMatchObject({ kind: 'rule', corrections: false });
    // Onde já havia o contador simples, sem Premium nada muda.
    expect(cameraModeFor('AGACHAMENTO SMITH', false)).toMatchObject({ kind: 'count' });
    const squat = cameraModeFor('AGACHAMENTO SMITH', true);
    expect(squat).toMatchObject({ kind: 'rule', corrections: true });
    expect(squat?.kind === 'rule' && squat.timing?.id).toBe('squat');
    // Prancha é por tempo: só Premium, na tela de tempo.
    expect(cameraModeFor('PRANCHA FRONTAL', true)?.kind).toBe('timed');
    expect(cameraModeFor('PRANCHA FRONTAL', false)).toBeNull();
    expect(cameraModeFor('CROSS OVER', true)).toBeNull();
  });

  it('todo exercício com regra de reps ganha o botão de câmera', () => {
    for (const r of EXERCISE_RULES.filter((x) => !x.timed)) {
      const name = r.keywords[0];
      expect(cameraModeFor(name, false), name).not.toBeNull();
      expect(cameraModeFor(name, true), name).not.toBeNull();
    }
  });

  it('falas novas entram no catálogo de voz (aparecem como "sem áudio" para gerar)', () => {
    for (const text of [
      'Estica o joelho todo', 'Estica um pouco mais', 'Dobra mais o joelho', 'Dobra um pouco mais',
      'Puxa até o cotovelo passar do tronco', 'Puxa um pouco mais', 'Mantém a inclinação', 'Peito no apoio',
      'Puxa até o queixo', 'Puxa os dois iguais', 'Controla a subida', 'Estica tudo embaixo', 'Desce o peito',
    ]) expect(phraseKeyForText(text), text).not.toBeNull();
    expect(new Set(VOICE_CATALOG.map((p) => p.key)).size).toBe(VOICE_CATALOG.length);
  });
});

describe('Cadeira extensora', () => {
  const rep = (top: number, backMs = 1800, hipLift = 0): Key[] => [
    [90, 0, { hip: 2 }], [top, 1000, { hip: 2 - hipLift }], [top, 300, { hip: 2 - hipLift }], [90, backMs, { hip: 2 }], [90, 300, { hip: 2 }],
  ];
  it('joelho quase reto e volta controlada = completa, sem aviso', () => {
    const { reps } = feed(counter(legExtensionSpec()), rep(168));
    expect(reps).toHaveLength(1);
    expect(reps[0]).toMatchObject({ complete: true, errors: [] });
  });
  it('faltou pouco = "Estica um pouco mais"; faltou muito = "Estica o joelho todo"', () => {
    expect(feed(counter(legExtensionSpec()), rep(154)).reps[0]).toMatchObject({ complete: false, errors: ['ext_near'] });
    expect(feed(counter(legExtensionSpec()), rep(140)).reps[0]).toMatchObject({ complete: false, errors: ['ext_low'] });
    expect(LEG_EXT_MESSAGES.ext_low).toBe('Estica o joelho todo');
  });
  it('volta rápida = "Controla a volta" e quadril subindo = "Quadril no banco" (a rep conta)', () => {
    expect(feed(counter(legExtensionSpec()), rep(168, 600)).reps[0]).toMatchObject({ complete: true, errors: ['ext_return'], fastDescent: true });
    expect(feed(counter(legExtensionSpec()), rep(168, 1800, 0.2)).reps[0]).toMatchObject({ complete: true, errors: ['ext_hip'] });
  });
  it('conta várias reps seguidas e não conta tremida abaixo do início', () => {
    const c = counter(legExtensionSpec());
    let t = 0;
    for (let i = 0; i < 3; i++) t = feed(c, rep(168), t).t;
    feed(c, [[90, 0], [115, 400], [90, 400]], t);
    expect(c.reps).toHaveLength(3);
  });
});

describe('Flexoras', () => {
  const rep = (bottom: number, backMs = 1800, hipLift = 0): Key[] => [
    [170, 0, { hip: 2 }], [bottom, 1000, { hip: 2 - hipLift }], [170, backMs, { hip: 2 }], [170, 300, { hip: 2 }],
  ];
  it('cadeira aceita 95°, mesa e em pé pedem 90°', () => {
    expect(feed(counter(legCurlSpec('CADEIRA FLEXORA')), rep(94)).reps[0]).toMatchObject({ complete: true, errors: [] });
    expect(feed(counter(legCurlSpec('MESA FLEXORA')), rep(94)).reps[0]).toMatchObject({ complete: false, errors: ['flex_near'] });
    expect(feed(counter(legCurlSpec('FLEXORA EM PÉ')), rep(120)).reps[0]).toMatchObject({ complete: false, errors: ['flex_low'] });
  });
  it('quadril descolando só é cobrado na mesa; volta rápida vale para todas', () => {
    expect(feed(counter(legCurlSpec('MESA FLEXORA')), rep(80, 1800, 0.2)).reps[0].errors).toEqual(['flex_hip']);
    expect(feed(counter(legCurlSpec('CADEIRA FLEXORA')), rep(80, 1800, 0.2)).reps[0].errors).toEqual([]);
    expect(feed(counter(legCurlSpec('CADEIRA FLEXORA')), rep(80, 500)).reps[0].errors).toEqual(['flex_return']);
  });
});

describe('Remadas', () => {
  /** `behind`: quanto o cotovelo passa para trás da linha do tronco no fim da puxada (frações do tronco). */
  const rep = (behind: number, sway = 0, backMs = 1800): Key[] => [
    [165, 0, { wrist: 0.6, elbow: 0.3, lean: 40 }], [80, 900, { wrist: 0.2, elbow: -behind, lean: 40 + sway }],
    [165, backMs, { wrist: 0.6, elbow: 0.3, lean: 40 }], [165, 300, { wrist: 0.6, elbow: 0.3, lean: 40 }],
  ];
  it('cotovelo passou do tronco = completa; faltou = "Puxa um pouco mais" / "Puxa até o cotovelo passar do tronco"', () => {
    expect(feed(counter(rowSpec('REMADA CURVADA PRONADA')), rep(0.1)).reps[0]).toMatchObject({ complete: true, errors: [] });
    expect(feed(counter(rowSpec('REMADA CURVADA PRONADA')), rep(-0.1)).reps[0]).toMatchObject({ complete: false, errors: ['row_near'] });
    expect(feed(counter(rowSpec('REMADA CURVADA PRONADA')), rep(-0.3)).reps[0]).toMatchObject({ complete: false, errors: ['row_short'] });
    expect(judgeRowPull(-0.05)).toBe('ok');
  });
  it('vale com a pessoa virada para o outro lado (punho do lado negativo da linha)', () => {
    const mirrored: Key[] = rep(0.1).map(([a, ms, x]) => [a, ms, { ...x!, wrist: -x!.wrist, elbow: -x!.elbow }]);
    expect(feed(counter(rowSpec('REMADA SUPINADA')), mirrored).reps[0]).toMatchObject({ complete: true });
  });
  it('tronco mexendo: curvada = "Mantém a inclinação", máquina/cavalinho = "Peito no apoio", demais = "Sem balanço"', () => {
    expect(rowTrunkError('REMADA CURVADA SUPINADA')).toBe('row_lean');
    for (const n of ['REMADA CAVALINHO', 'CAVALINHO PRONADA', 'REMADA MÁQUINA', 'REMADA NEUTRA MAQ.2', 'REMADA SUPINADA ART.', 'REMADA PRONADA BANCO']) expect(rowTrunkError(n), n).toBe('row_chest');
    for (const n of ['REMADA TRIÂNGULO', 'REMO', 'REMADA UNILATERAL']) expect(rowTrunkError(n), n).toBe('row_swing');
    expect(feed(counter(rowSpec('REMADA CURVADA PRONADA')), rep(0.1, 20)).reps[0].errors).toEqual(['row_lean']);
    expect(feed(counter(rowSpec('REMADA CAVALINHO')), rep(0.1, 20)).reps[0].errors).toEqual(['row_chest']);
    expect(feed(counter(rowSpec('REMADA TRIÂNGULO')), rep(0.1, 0, 500)).reps[0].errors).toEqual(['row_return']);
  });
});

describe('Puxadas', () => {
  const m = (elbow: number, wrist: number, diff = 0, trunk = 200) => ({ leftElbow: elbow + diff / 2, rightElbow: elbow - diff / 2, leftWrist: wrist, rightWrist: wrist, trunk });
  const rep = (wrist: number, diff = 0, trunkBottom = 200, backMs = 1800): Key[] => {
    const f = (e: number, w: number, d: number, tr: number) => pulldownFrame(m(e, w, d, tr), false);
    const top = f(170, 1.2, 0, 200), bottom = f(75, wrist, diff, trunkBottom);
    return [[top.signal, 0, top.aux], [bottom.signal, 1000, bottom.aux], [top.signal, backMs, top.aux], [top.signal, 300, top.aux]];
  };
  it('punhos até perto do queixo = completa; mais alto = incompleta', () => {
    expect(feed(counter(pulldownSpec('PUXADA ALTA ABERTA')), rep(0.2)).reps[0]).toMatchObject({ complete: true, errors: [] });
    expect(feed(counter(pulldownSpec('PUXADA ALTA ABERTA')), rep(0.35)).reps[0]).toMatchObject({ complete: false, errors: ['pull_near'] });
    expect(feed(counter(pulldownSpec('PUXADA ALTA ABERTA')), rep(0.7)).reps[0]).toMatchObject({ complete: false, errors: ['pull_short'] });
    expect(judgePulldown(0.25)).toBe('ok');
  });
  it('lados diferentes, tronco balançando e subida rápida viram avisos', () => {
    expect(feed(counter(pulldownSpec('PULLDOWN')), rep(0.2, 30)).reps[0].errors).toEqual(['pull_asymmetry']);
    expect(feed(counter(pulldownSpec('PULLDOWN')), rep(0.2, 0, 160)).reps[0].errors).toEqual(['pull_swing']);
    expect(feed(counter(pulldownSpec('PULLDOWN')), rep(0.2, 0, 200, 500)).reps[0].errors).toEqual(['pull_return']);
  });
  it('unilateral mede só o braço que puxa e não cobra simetria', () => {
    const f = pulldownFrame({ leftElbow: 170, rightElbow: 70, leftWrist: 1.2, rightWrist: 0.1, trunk: 200 }, true);
    expect(f.signal).toBe(70);
    expect(f.aux).toEqual({ wrist: 0.1, trunk: 200 });
  });
});

describe('Tríceps (polia e testa)', () => {
  it('polia: estender tudo embaixo, cotovelo parado, volta controlada', () => {
    const rep = (bottom: number, armMove = 0, backMs = 1800): Key[] => [
      [85, 0, { arm: 5, lean: 0 }], [bottom, 900, { arm: 5 + armMove, lean: 0 }], [85, backMs, { arm: 5, lean: 0 }], [85, 300, { arm: 5, lean: 0 }],
    ];
    expect(feed(counter(pushdownSpec()), rep(172)).reps[0]).toMatchObject({ complete: true, errors: [] });
    expect(feed(counter(pushdownSpec()), rep(158)).reps[0]).toMatchObject({ complete: false, errors: ['pushdown_near'] });
    expect(feed(counter(pushdownSpec()), rep(140)).reps[0]).toMatchObject({ complete: false, errors: ['pushdown_low'] });
    expect(feed(counter(pushdownSpec()), rep(172, 30)).reps[0].errors).toEqual(['pushdown_elbow']);
    expect(feed(counter(pushdownSpec()), rep(172, 0, 500)).reps[0].errors).toEqual(['pushdown_return']);
  });
  it('testa: amplitude, esticar em cima e cotovelo parado', () => {
    const rep = (bottom: number, top = 172, armMove = 0): Key[] => [
      [172, 0, { arm: 0 }], [bottom, 1800, { arm: armMove }], [top, 900, { arm: 0 }], [top, 1200, { arm: 0 }],
    ];
    expect(feed(counter(skullSpec()), rep(80)).reps[0]).toMatchObject({ complete: true, errors: [] });
    expect(feed(counter(skullSpec()), rep(110)).reps[0]).toMatchObject({ complete: false, errors: ['skull_low'] });
    expect(feed(counter(skullSpec()), rep(80, 155)).reps[0].errors).toEqual(['skull_lockout']);
    expect(feed(counter(skullSpec()), rep(80, 172, 30)).reps[0].errors).toEqual(['skull_elbow']);
  });
});

describe('Elevação frontal e flexão de braço', () => {
  it('elevação frontal: até a altura do ombro, sem passar, sem balanço', () => {
    const rep = (peak: number, sway = 0, downMs = 1800): Key[] => [
      [10, 0, { lean: 0 }], [peak, 900, { lean: sway }], [10, downMs, { lean: 0 }], [10, 300, { lean: 0 }],
    ];
    expect(feed(counter(frontRaiseSpec()), rep(88)).reps[0]).toMatchObject({ complete: true, errors: [] });
    expect(feed(counter(frontRaiseSpec()), rep(74)).reps[0]).toMatchObject({ complete: false, errors: ['front_near'] });
    expect(feed(counter(frontRaiseSpec()), rep(55)).reps[0]).toMatchObject({ complete: false, errors: ['front_low'] });
    expect(feed(counter(frontRaiseSpec()), rep(125)).reps[0]).toMatchObject({ complete: true, errors: ['front_high'] });
    expect(feed(counter(frontRaiseSpec()), rep(88, 15)).reps[0].errors).toEqual(['front_swing']);
    expect(feed(counter(frontRaiseSpec()), rep(88, 0, 500)).reps[0].errors).toEqual(['front_descent']);
  });
  it('flexão: descer o peito e manter o corpo alinhado', () => {
    const rep = (bottom: number, line = 0, downMs = 1800): Key[] => [
      [170, 0, { line: 0 }], [bottom, downMs, { line }], [170, 900, { line: 0 }], [170, 300, { line: 0 }],
    ];
    expect(feed(counter(pushUpSpec('FLEXÃO DE BRAÇO')), rep(88)).reps[0]).toMatchObject({ complete: true, errors: [] });
    expect(feed(counter(pushUpSpec('FLEXÃO DE BRAÇO')), rep(120)).reps[0]).toMatchObject({ complete: false, errors: ['pushup_low'] });
    expect(feed(counter(pushUpSpec('FLEXÃO DE BRAÇO')), rep(88, 30)).reps[0].errors).toEqual(['pushup_hip_low']);
    expect(feed(counter(pushUpSpec('FLEXÃO DE BRAÇO ADAP.')), rep(88, -30)).reps[0].errors).toEqual(['pushup_hip_high']);
    expect(feed(counter(pushUpSpec('FLEXÃO DE BRAÇO')), rep(88, 0, 500)).reps[0].errors).toEqual(['pushup_descent']);
  });
});

describe('Regras revisadas', () => {
  it('peso morto não cobra "Menos joelho"; good morning e stiff continuam cobrando', () => {
    const run = (c: StiffRepCounter) => {
      let out = null as ReturnType<StiffRepCounter['push']>;
      const seq: [number, number, number][] = [[170, 170, 5], [120, 110, 40], [80, 100, 70], [120, 120, 40], [170, 170, 5]];
      // 2 reps: no stiff/good morning, a 1ª agachando é tratada como pegar a barra e não conta.
      [...seq, ...seq].forEach(([hipAngle, kneeAngle, trunkLean], i) => { out = c.push({ hipAngle, kneeAngle, trunkLean }, i * 1500) ?? out; });
      return out!;
    };
    expect(run(matchExerciseRule('PESO MORTO')!.createCounter('intermediario', undefined, 'PESO MORTO') as StiffRepCounter).errors).not.toContain('knee');
    expect(run(matchExerciseRule('GOOD MORNING')!.createCounter('intermediario', undefined, 'GOOD MORNING') as StiffRepCounter).errors).toContain('knee');
  });
  it('desenvolvimento com halteres: mão na altura da orelha completa mesmo com o cotovelo acima de 95°', () => {
    const run = (handsAtEar: boolean) => {
      const c = new ShoulderPressCounter();
      const seq: [number, boolean][] = [[170, false], [130, false], [105, handsAtEar], [130, false], [170, false], [172, false], [172, false]];
      seq.forEach(([a, ear], i) => c.push({ leftElbow: a, rightElbow: a, handsAtEar: ear }, i * 1000));
      c.flush();
      return c.reps[0];
    };
    expect(run(true)).toMatchObject({ complete: true });
    expect(run(false)).toMatchObject({ complete: false, errors: expect.arrayContaining(['press_near']) });
  });
});

/** Amostra falsa: as regras de teste abaixo leem o ângulo direto de `width`. */
const sample = (angle: number): RuleSample => ({ lms: [], width: angle, height: 0, side: 'left' });
const fakeRule = { ...legExtensionRule, createCounter: (level: unknown) => {
  const c = new AngleRuleCounter({ ...legExtensionSpec(), frame: (_l, w) => ({ signal: w, aux: { hip: 2 } }) }, level);
  return c;
} };
/** Faz reps na extensora falsa: cada item é o ângulo do topo. */
function doReps(c: RuleSeriesCounter, tops: number[], t0 = 0): number {
  let t = t0;
  for (const top of tops) {
    for (const [a, ms] of [[90, 0], [top, 1000], [top, 300], [90, 1800], [90, 300]] as [number, number][]) {
      const steps = Math.max(1, Math.round(ms / 33));
      const from = c.smoothed;
      for (let k = 1; k <= steps; k++) { t += ms / steps; c.push(t, sample(from + (a - from) * (k / steps))); c.smoothed = from + (a - from) * (k / steps); }
      c.smoothed = a;
    }
  }
  return t;
}

describe('Regra dentro do fluxo sem toque', () => {
  it('com correções: só as completas vão para a série, erros e completas ficam nas medições', () => {
    const c = new RuleSeriesCounter(fakeRule, { corrections: true, level: 'avancado' });
    c.smoothed = 90;
    const t = doReps(c, [168, 168, 140, 168]);
    expect(c.count).toBe(4);
    expect(c.completeCount).toBe(3);
    expect(c.savedCount()).toBe(3);
    expect(c.status(t + 1000)).not.toBe('ended');
    expect(c.status(t + 4500)).toBe('ended');
    c.finish();
    const metrics = buildRuleCameraMetrics(c, c.savedCount());
    expect(metrics).toMatchObject({
      reps_detectadas: 4, reps_salvas: 3, regra: 'leg_extension', exercicio_config: 'leg_extension', correcoes: true,
      reps_completas: 3, reps_incompletas: 1, erros: { ext_low: 1 }, nivel: 'avancado', rir_estimado: null,
    });
    const row = cameraSessionRow({ studentId: 's1', exerciseName: 'CADEIRA EXTENSORA', counter: c, side: 'left', startedAt: new Date(0), endedAt: new Date(30000) });
    expect(row).toMatchObject({ student_id: 's1', exercise_rule: 'leg_extension', total_reps: 4, complete_reps: 3, incomplete_reps: 1, errors: { ext_low: 1 }, duration_seconds: 30, depth_level: 'avancado' });
  });

  it('sem Premium: conta todas as reps e não guarda correções', () => {
    const c = new RuleSeriesCounter(fakeRule, { corrections: false });
    c.smoothed = 90;
    doReps(c, [168, 140, 168]);
    expect(c.savedCount()).toBe(3);
    c.finish();
    const metrics = buildRuleCameraMetrics(c, 3);
    expect(metrics).toMatchObject({ reps_detectadas: 3, reps_salvas: 3, correcoes: false });
    expect(metrics.erros).toBeUndefined();
    expect(metrics.reps_completas).toBeUndefined();
  });

  it('sem nenhuma rep completa, salva as contadas (nunca zero)', () => {
    const c = new RuleSeriesCounter(fakeRule, { corrections: true });
    c.smoothed = 90;
    doReps(c, [140, 140]);
    expect(c.savedCount()).toBe(2);
  });

  it('o fluxo começa, salva sozinho as completas e arma a próxima série com o contador da regra', () => {
    const sets: FlowSet[] = [{ completed: false, countable: true, restSeconds: 60 }, { completed: false, countable: true, restSeconds: 60 }];
    const flow = new RepSessionFlow(() => new RuleSeriesCounter(fakeRule, { corrections: true }), sets);
    const actions: FlowAction[] = [];
    let t = 0;
    const frame = (angle: number, ms: number) => { t += ms; actions.push(...flow.frame(t, true, sample(angle))); };
    for (let i = 0; i < 70; i++) frame(90, 33);
    expect(flow.phase).toBe('counting');
    for (const top of [168, 140, 168]) {
      for (let k = 1; k <= 30; k++) frame(90 + ((top - 90) * k) / 30, 33);
      for (let k = 0; k < 9; k++) frame(top, 33);
      for (let k = 1; k <= 55; k++) frame(top - ((top - 90) * k) / 55, 33);
      for (let k = 0; k < 9; k++) frame(90, 33);
    }
    for (let i = 0; i < 140 && flow.phase === 'counting'; i++) frame(90, 33);
    const save = actions.find((a) => a.type === 'save');
    expect(save).toMatchObject({ type: 'save', setIndex: 0, count: 2, last: false });
    expect(save?.type === 'save' && save.reps).toHaveLength(3);
    expect(save?.type === 'save' && save.counter).toBeInstanceOf(RuleSeriesCounter);
    expect(actions.filter((a) => a.type === 'save')).toHaveLength(1);
    expect(actions.some((a) => a.type === 'speak' && a.text.startsWith('Série 1: 2 reps.'))).toBe(true);
    expect(flow.phase).toBe('rest');
    expect(flow.activeIndex).toBe(1);
    expect(flow.counter).not.toBe(save?.type === 'save' ? save.counter : null);
  });

  it('búlgaro/afundo só fecha sozinho depois de reps nas duas pernas', () => {
    const c = new RuleSeriesCounter(bulgaroRule, { corrections: true, frontLeg: 'left' });
    const rep = (leg: 'left' | 'right', countedAt: number) => {
      const live: LiveRep = { index: c.live.reps.length + 1, complete: true, errors: [], descentSeconds: 2, fastDescent: false, leg };
      (c.live.reps as LiveRep[]).push(live);
      c.reps.push({ n: c.reps.length + 1, bottomAt: countedAt, countedAt, closingS: 2, openingS: null, amplitudeDeg: 1, short: false, slow: false, live });
    };
    rep('left', 1000); rep('left', 4000);
    expect(c.status(20000)).not.toBe('ended');
    rep('right', 21000); rep('right', 24000);
    expect(c.status(29000)).toBe('ended');
  });

  it('tempos do contador simples entram quando casam com todas as reps (RIR estimado)', () => {
    const timing = repExerciseFor('AGACHAMENTO')!;
    const rule = { ...squatRule, createCounter: (level: unknown) => new AngleRuleCounter({
      ruleId: 'squat', direction: 'closing', start: 150, end: 165, target: 100, nearMargin: 10, farError: 'depth', nearError: 'depth_near',
      measureSide: () => 'left', frame: (_l, w) => ({ signal: w }),
    }, level) };
    const c = new RuleSeriesCounter(rule, { corrections: true, timing });
    let t = 0;
    const push = (a: number, ms: number) => { t += ms; c.push(t, { ...sample(a), angle: a }); };
    for (let i = 0; i < 20; i++) push(175, 33);
    for (let r = 0; r < 4; r++) {
      for (let k = 1; k <= 40; k++) push(175 - (85 * k) / 40, 33);
      for (let k = 1; k <= 30 + r * 6; k++) push(90 + (85 * k) / (30 + r * 6), 33);
      for (let k = 0; k < 25; k++) push(175, 33);
    }
    c.finish();
    expect(c.count).toBe(4);
    expect(c.timed).toBe(true);
    expect(c.concentric).toBe('opening');
    const metrics = buildRuleCameraMetrics(c, 4);
    expect(metrics.tempos).toHaveLength(4);
    expect(metrics.tempos[0].ida).toBeGreaterThan(0.5);
  });
});

describe('Fala da rep com correções', () => {
  const base = { rule: legExtensionRule, target: 10, now: 10_000 };
  const live = (complete: boolean, errors: string[]): LiveRep => ({ index: 1, complete, errors, descentSeconds: 2, fastDescent: false });
  it('rep completa fala o número; incompleta não fala número e fala a correção', () => {
    const ok = ruleRepSpeech({ ...base, rep: live(true, []), completeCount: 3, lastCorrectionAt: null, spokenOnce: new Set() });
    expect(ok).toMatchObject({ clips: ['numero_3'], text: 'Boa!', tone: 'ok', correctionSpoken: false });
    const bad = ruleRepSpeech({ ...base, rep: live(false, ['ext_low']), completeCount: 3, lastCorrectionAt: null, spokenOnce: new Set() });
    expect(bad).toMatchObject({ clips: ['estica_o_joelho_todo'], text: 'Estica o joelho todo', tone: 'error', correctionSpoken: true });
  });
  it('correção respeita 1 fala a cada 3 s, mas continua na tela; "Quadril no banco" só é falado 1x por série', () => {
    const quiet = ruleRepSpeech({ ...base, rep: live(true, ['ext_return']), completeCount: 4, lastCorrectionAt: 9_000, spokenOnce: new Set() });
    expect(quiet).toMatchObject({ clips: ['numero_4'], text: 'Controla a volta', correctionSpoken: false });
    const once = new Set<string>();
    const first = ruleRepSpeech({ ...base, rep: live(true, ['ext_hip']), completeCount: 1, lastCorrectionAt: null, spokenOnce: once });
    expect(first.clips).toEqual(['numero_1', 'quadril_no_banco']);
    const second = ruleRepSpeech({ ...base, rep: live(true, ['ext_hip']), completeCount: 2, lastCorrectionAt: null, spokenOnce: once });
    expect(second.clips).toEqual(['numero_2']);
    expect(second.text).toBe('Quadril no banco');
  });
  it('perto do fim avisa "Faltam duas" e "Última" quando não há correção', () => {
    const two = ruleRepSpeech({ ...base, rep: live(true, []), completeCount: 8, lastCorrectionAt: null, spokenOnce: new Set() });
    expect(two.clips).toEqual(['numero_8', 'contador_faltam_duas']);
    const one = ruleRepSpeech({ ...base, rep: live(true, []), completeCount: 9, lastCorrectionAt: null, spokenOnce: new Set() });
    expect(one.clips).toEqual(['numero_9', 'contador_ultima']);
  });
});

describe('Só contagem: panturrilha e abdução/adução', () => {
  const pts = (): PosePoint[] => Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 1 }));
  it('abertura das pernas: joelhos juntos = ângulo pequeno, abertos = grande', () => {
    const p = pts();
    p[POSE.leftHip] = { x: 0.45, y: 0.5, visibility: 1 }; p[POSE.rightHip] = { x: 0.55, y: 0.5, visibility: 1 };
    p[POSE.leftKnee] = { x: 0.46, y: 0.7, visibility: 1 }; p[POSE.rightKnee] = { x: 0.54, y: 0.7, visibility: 1 };
    const closed = legSpreadAngle(p, 1, 'knees');
    p[POSE.leftKnee] = { x: 0.3, y: 0.68, visibility: 1 }; p[POSE.rightKnee] = { x: 0.7, y: 0.68, visibility: 1 };
    const open = legSpreadAngle(p, 1, 'knees');
    expect(closed).toBeLessThan(30);
    expect(open).toBeGreaterThan(80);
    const abd = repExerciseFor('CADEIRA ABDUTORA')!, add = repExerciseFor('CADEIRA ADUTORA')!;
    // Abdutora conta com as pernas abertas; adutora, fechadas.
    expect(repSignal(abd, p, 'left', 1)).toBeCloseTo(180 - open, 5);
    expect(repSignal(add, p, 'left', 1)).toBeCloseTo(open, 5);
    p[POSE.rightKnee] = { x: 0.7, y: 0.68, visibility: 0.1 };
    expect(repSignal(abd, p, 'left', 1)).toBeNull();
  });
  it.each(['GÊMEOS EM PÉ', 'CADEIRA ABDUTORA', 'CADEIRA ADUTORA', 'ABDUÇÃO QUADRIL POLIA'])('"%s" conta 5 reps com o sinal simulado', (name) => {
    const cfg = repExerciseFor(name)!;
    const c = new RepCounter(cfg);
    const amp = cfg.typicalAmplitudeDeg;
    let t = 0;
    for (let i = 0; i < 20; i++) { t += 33; c.push(t, 150); }
    for (let r = 0; r < 5; r++) {
      for (let k = 1; k <= 25; k++) { t += 33; c.push(t, 150 - (amp * k) / 25); }
      for (let k = 1; k <= 35; k++) { t += 33; c.push(t, 150 - amp + (amp * k) / 35); }
      for (let k = 0; k < 10; k++) { t += 33; c.push(t, 150); }
    }
    expect(c.count).toBe(5);
  });
});
