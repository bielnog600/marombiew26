import { describe, expect, it } from 'vitest';
import {
  MAX_PROMPT_CORRECTIONS, VISUAL_GLOSSARY, buildIdentifyPrompt, correctionLines, matchGroup, parseIdentifyResponse,
  type IdentifyResult,
} from '@/lib/exerciseIdentify/core';
import { aiTraceOf, correctionFor } from '@/lib/exerciseIdentify/corrections';

const GROUPS = ['DORSAL', 'PEITORAL', 'DELTÓIDES', 'ISQUIOTIBIAIS', 'GASTROCNEMIUS', 'QUADRÍCEPS', 'GLÚTEOS', 'ADUTORES'];
const DESC = 'máquina articulada de anilhas em A, braços de alavanca com pegadas múltiplas, apoio de peito, pessoa em pé inclinada puxando as alças';

const ai = (over: Partial<IdentifyResult> = {}): IdentifyResult => ({
  nome_maquina: '', marca: '', nome_exercicio: 'REMADA ART. APOIADA', variacoes: [], grupo_muscular: 'DORSAL', grupos_secundarios: [],
  musculos: '', confianca: 'alta', observacao: '', sugestoes: [], descricao_visual: DESC, ...over,
});

describe('IA aprende com as correções do coach', () => {
  it('nome salvo diferente do sugerido grava a correção com a descrição visual', () => {
    const row = correctionFor(aiTraceOf(ai()), { nome: ' Remada cavalinho ', grupo: 'DORSAL', exerciseId: 'ex-1' });
    expect(row).toEqual({
      ai_nome_sugerido: 'REMADA ART. APOIADA', ai_descricao_visual: DESC,
      nome_correto: 'REMADA CAVALINHO', grupo_correto: 'DORSAL', exercise_id: 'ex-1',
    });
  });

  it('nome igual ao sugerido (sem acento/maiúsculas) não grava nada', () => {
    expect(correctionFor(aiTraceOf(ai({ nome_exercicio: 'REMADA MÁQUINA' })), { nome: 'remada maquina', grupo: 'DORSAL' })).toBeNull();
  });

  it('IA sem certeza grava o nome que o coach digitou ou escolheu, mesmo sendo uma das opções', () => {
    const semNome = correctionFor(aiTraceOf(ai({ nome_exercicio: '', confianca: 'baixa' })), { nome: 'REMADA CAVALINHO', grupo: 'DORSAL' });
    expect(semNome?.nome_correto).toBe('REMADA CAVALINHO');
    expect(semNome?.ai_nome_sugerido).toBe('');
    expect(semNome?.exercise_id).toBeNull();
    const escolhida = correctionFor(aiTraceOf(ai({ nome_exercicio: 'REMADA CAVALINHO', confianca: 'baixa' })), { nome: 'REMADA CAVALINHO' });
    expect(escolhida?.nome_correto).toBe('REMADA CAVALINHO');
  });

  it('sem sugestão da IA, sem descrição visual ou sem nome salvo não grava', () => {
    expect(correctionFor(null, { nome: 'REMADA CAVALINHO' })).toBeNull();
    expect(aiTraceOf(ai({ descricao_visual: '  ' }))).toBeNull();
    expect(aiTraceOf(null)).toBeNull();
    expect(correctionFor(aiTraceOf(ai()), { nome: '   ' })).toBeNull();
  });

  it('o pedido seguinte leva as correções como "descrição → nome (grupo)", sem repetidas e no máximo 40', () => {
    const p = buildIdentifyPrompt(GROUPS, ['REMADA CAVALINHO'], [
      { ai_descricao_visual: DESC, nome_correto: 'remada cavalinho', grupo_correto: 'DORSAL' },
      { ai_descricao_visual: DESC, nome_correto: 'REMADA CAVALINHO', grupo_correto: 'DORSAL' },
      { ai_descricao_visual: '', nome_correto: 'X' },
    ]);
    expect(p.user).toContain('CORREÇÕES DO COACH');
    expect(p.user).toContain(`- ${DESC} → REMADA CAVALINHO (DORSAL)`);
    expect(p.user.split('→ REMADA CAVALINHO').length - 1).toBe(1);
    const many = Array.from({ length: 60 }, (_, i) => ({ ai_descricao_visual: `máquina ${i}`, nome_correto: `NOME ${i}` }));
    expect(correctionLines(many)).toHaveLength(MAX_PROMPT_CORRECTIONS);
    expect(buildIdentifyPrompt(GROUPS, []).user).not.toContain('CORREÇÕES DO COACH');
  });

  it('glossário visual está no pedido, com cavalinho, hack, abdutora e adutora', () => {
    const { system } = buildIdentifyPrompt(GROUPS, []);
    expect(system).toContain('GLOSSÁRIO VISUAL');
    for (const line of VISUAL_GLOSSARY) expect(system).toContain(line);
    expect(system).toMatch(/apoio de peito.*REMADA CAVALINHO.*\(Costas\)/);
    expect(system).toMatch(/HACK MACHINE \(Quadríceps\)/);
    expect(system).toMatch(/CADEIRA ABDUTORA \(Glúteos\)/);
    expect(system).toMatch(/CADEIRA ADUTORA \(Adutores\)/);
    expect(system).toContain('descricao_visual');
  });

  it('a resposta traz a descrição visual e "Costas" vira o nome da lista do app', () => {
    const r = parseIdentifyResponse({ nome_exercicio: 'remada cavalinho', grupo_muscular: 'Costas', confianca: 'alta', descricao_visual: `  ${DESC} ` }, GROUPS)!;
    expect(r.descricao_visual).toBe(DESC);
    expect(r.grupo_muscular).toBe('DORSAL');
    expect(matchGroup('Peito', GROUPS)).toBe('PEITORAL');
    expect(matchGroup('Ombros', GROUPS)).toBe('DELTÓIDES');
    expect(matchGroup('Posterior', GROUPS)).toBe('ISQUIOTIBIAIS');
    expect(matchGroup('Panturrilha', GROUPS)).toBe('GASTROCNEMIUS');
    expect(matchGroup('Costas', ['Costas', 'DORSAL'])).toBe('Costas');
    expect(matchGroup('Pescoço', GROUPS)).toBeNull();
  });
});
