import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  IDENTIFY_IMAGE_PREFIX, MAX_IDENTIFY_IMAGES, buildIdentifyPrompt, findExistingExercise, fitWithin, identifyGroups,
  identifyUncertain, normalizeExerciseName, parseIdentifyResponse,
} from '@/lib/exerciseIdentify/core';

const GROUPS = ['DORSAL', 'BÍCEPS', 'DELTÓIDES', 'DELTOÍDE POSTERIOR', 'QUADRÍCEPS', 'GLÚTEOS'];

describe('Identificar com IA: resposta da IA', () => {
  const good = {
    nome_maquina: 'Remada sentada articulada', marca: 'Hammer Strength', nome_exercicio: 'remada pronada máquina',
    variacoes: ['pegada pronada', 'sentado'], grupo_muscular: 'dorsal', grupos_secundarios: ['Biceps', 'PANTURRILHA', 'dorsal'],
    musculos_ativados: 'dorsal, romboides, trapézio médio, bíceps', confianca: 'Alta', observacao: '', sugestoes: ['Remada supinada art.'],
  };

  it('aceita o JSON da IA, põe o nome em MAIÚSCULAS e usa os grupos como estão na lista do app', () => {
    const r = parseIdentifyResponse(good, GROUPS)!;
    expect(r.nome_exercicio).toBe('REMADA PRONADA MÁQUINA');
    expect(r.grupo_muscular).toBe('DORSAL');
    expect(r.grupos_secundarios).toEqual(['BÍCEPS']); // fora da lista e o principal repetido saem
    expect(r.confianca).toBe('alta');
    expect(r.sugestoes).toEqual(['REMADA SUPINADA ART.']);
    expect(r.musculos).toBe('dorsal, romboides, trapézio médio, bíceps');
    expect(identifyGroups(r)).toEqual(['DORSAL']);
    expect(identifyUncertain(r)).toBe(false);
  });

  it('lê texto com cerca de código e texto em volta', () => {
    const r = parseIdentifyResponse('Aqui está:\n```json\n' + JSON.stringify(good) + '\n```', GROUPS);
    expect(r?.nome_exercicio).toBe('REMADA PRONADA MÁQUINA');
  });

  it('nunca inventa grupo: grupo fora da lista vira null e a confiança alta cai para média', () => {
    const r = parseIdentifyResponse({ ...good, grupo_muscular: 'Pescoço' }, GROUPS)!;
    expect(r.grupo_muscular).toBeNull();
    expect(r.confianca).toBe('media');
    expect(identifyGroups(r)).toEqual([]);
  });

  it('confiança baixa ou sem nome = "não consegui identificar com certeza", mantendo as sugestões', () => {
    const low = parseIdentifyResponse({ ...good, confianca: 'baixa' }, GROUPS)!;
    expect(identifyUncertain(low)).toBe(true);
    const noName = parseIdentifyResponse({ nome_exercicio: '', confianca: 'alta', sugestoes: ['PUXADA ALTA ART.', 'PUXADA ALTA UNIL.'] }, GROUPS)!;
    expect(noName.confianca).toBe('baixa');
    expect(noName.sugestoes).toEqual(['PUXADA ALTA ART.', 'PUXADA ALTA UNIL.']);
    expect(identifyUncertain(noName)).toBe(true);
  });

  it('resposta que não serve devolve null', () => {
    expect(parseIdentifyResponse('não sei', GROUPS)).toBeNull();
    expect(parseIdentifyResponse([], GROUPS)).toBeNull();
    expect(parseIdentifyResponse({ nome_exercicio: '', sugestoes: [] }, GROUPS)).toBeNull();
    expect(identifyUncertain(null)).toBe(true);
  });

  it('o pedido leva a lista de grupos e os nomes existentes', () => {
    const p = buildIdentifyPrompt(GROUPS, ['PUXADA ALTA ART.', 'REMADA PRONADA MÁQUINA']);
    for (const g of GROUPS) expect(p.user).toContain(g);
    expect(p.user).toContain('PUXADA ALTA ART.');
    expect(p.system).toContain('EXATAMENTE');
  });
});

describe('Identificar com IA: já existe?', () => {
  const db = [
    { id: '1', nome: 'REMADA PRONADA MÁQUINA' },
    { id: '2', nome: 'PUXADA ALTA ART.' },
    { id: '3', nome: 'PUXADA ALTA UNIL.' },
    { id: '4', nome: 'AFUNDO C/ BARRA' },
    { id: '5', nome: 'SUPINO RETO ARTICULADO' },
  ];
  it('compara sem acento e sem diferença de maiúsculas', () => {
    expect(normalizeExerciseName('  Remada pronada Máquina ')).toBe('REMADA PRONADA MAQUINA');
    expect(findExistingExercise('remada pronada maquina', db).exact?.id).toBe('1');
  });
  it('trata as abreviações do banco como a palavra inteira', () => {
    expect(findExistingExercise('Puxada alta articulada', db).exact?.id).toBe('2');
    expect(findExistingExercise('REMADA PRONADA MÁQ.', db).exact?.id).toBe('1');
    expect(findExistingExercise('Afundo com barra', db).exact?.id).toBe('4');
    expect(findExistingExercise('PUXADA ALTA UNILATERAL', db).exact?.id).toBe('3');
  });
  it('nome novo não é dado como existente, mas mostra os parecidos', () => {
    const m = findExistingExercise('PUXADA ALTA ART. UNIL.', db);
    expect(m.exact).toBeNull();
    expect(m.similar.map((e) => e.id).sort()).toEqual(['2', '3']);
    expect(findExistingExercise('LEG PRESS 45', db)).toEqual({ exact: null, similar: [] });
    expect(findExistingExercise('', db)).toEqual({ exact: null, similar: [] });
  });
});

describe('Identificar com IA: imagem enviada', () => {
  it('o maior lado cai para 1024 px e imagem pequena não é ampliada', () => {
    expect(fitWithin(4032, 3024)).toEqual({ width: 1024, height: 768 });
    expect(fitWithin(1080, 1920)).toEqual({ width: 576, height: 1024 });
    expect(fitWithin(800, 600)).toEqual({ width: 800, height: 600 });
  });
  it('aceita só data URL de imagem e no máximo 3', () => {
    expect(MAX_IDENTIFY_IMAGES).toBe(3);
    expect(IDENTIFY_IMAGE_PREFIX.test('data:image/jpeg;base64,AAAA')).toBe(true);
    expect(IDENTIFY_IMAGE_PREFIX.test('https://exemplo.com/a.jpg')).toBe(false);
    expect(IDENTIFY_IMAGE_PREFIX.test('data:text/html;base64,AAAA')).toBe(false);
  });
});

describe('identify-exercise exige admin', () => {
  const src = readFileSync(join(__dirname, '../../supabase/functions/identify-exercise/index.ts'), 'utf8');
  const guard = readFileSync(join(__dirname, '../../supabase/functions/_shared/authorizePrivilegedRequest.ts'), 'utf8');
  it('confere o admin antes de ler o corpo e antes de chamar a IA', () => {
    const at = src.indexOf('requireAdminCaller(req');
    expect(at).toBeGreaterThan(0);
    expect(src.slice(at, at + 120)).toMatch(/if \(denied\) return denied;/);
    expect(at).toBeLessThan(src.indexOf('req.json()'));
    expect(at).toBeLessThan(src.indexOf('aiFetch('));
    expect(at).toBeLessThan(src.indexOf('SUPABASE_SERVICE_ROLE_KEY'));
  });
  it('a guarda compartilhada só deixa passar quem tem o papel admin', () => {
    expect(guard).toMatch(/admin_role_required/);
    expect(guard).toMatch(/has_role|user_roles/);
  });
});
