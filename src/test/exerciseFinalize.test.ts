import { describe, expect, it, vi } from 'vitest';
import { failedStep, finalizeDone, finalizeSteps, runFinalize, skipStep, type FinalizeStep, type StepActions } from '@/lib/exerciseMedia/finalize';
import { hintWorthShowing, planAiFill } from '@/lib/exerciseIdentify/suggestion';
import type { IdentifyResult } from '@/lib/exerciseIdentify/core';

vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));
import { thumbnailBlob } from '@/lib/exerciseMedia/videoAsImage';

function actions(log: string[], fail: Partial<Record<string, number>> = {}): StepActions {
  const make = (key: string) => async (report: (d: string) => void) => {
    log.push(key);
    report('50%');
    if ((fail[key] ?? 0) > 0) { fail[key]! -= 1; throw new Error(`falhou ${key}`); }
  };
  return { upload: make('upload'), clip: make('clip'), cover: make('cover'), mp4: make('mp4'), identify: make('identify') };
}

describe('FINALIZAR: passos', () => {
  it('modo vídeo: envio (se preciso), imagem, MP4 e IA, nesta ordem', async () => {
    expect(finalizeSteps('video', true).map((s) => s.key)).toEqual(['upload', 'cover', 'mp4', 'identify']);
    expect(finalizeSteps('video', false).map((s) => s.label)).toEqual(['Salvando imagem', 'Preparando vídeo', 'Identificando exercício']);
    const log: string[] = [];
    const seen: FinalizeStep[][] = [];
    const out = await runFinalize(finalizeSteps('video', true), actions(log), (s) => seen.push(s));
    expect(log).toEqual(['upload', 'cover', 'mp4', 'identify']);
    expect(finalizeDone(out)).toBe(true);
    // A tela sempre mostra um passo andando: nunca "nada aconteceu".
    expect(seen[0].map((s) => s.status)).toEqual(['running', 'pending', 'pending', 'pending']);
    expect(seen.some((l) => l[0].detail === '50%')).toBe(true);
  });

  it('vídeo cortado: "Cortando vídeo" entra logo depois do envio e antes da imagem e do MP4; sem corte não entra', async () => {
    expect(finalizeSteps('video', true, true).map((s) => s.key)).toEqual(['upload', 'clip', 'cover', 'mp4', 'identify']);
    expect(finalizeSteps('still', false, true).map((s) => s.label)).toEqual(['Cortando vídeo', 'Salvando imagem', 'Identificando exercício']);
    expect(finalizeSteps('video', true).some((s) => s.key === 'clip')).toBe(false);
    // "Tentar de novo" no corte não refaz o envio.
    const log: string[] = [];
    const acts = actions(log, { clip: 1 });
    const first = await runFinalize(finalizeSteps('video', true, true), acts, () => {});
    expect(failedStep(first)?.key).toBe('clip');
    await runFinalize(first, acts, () => {});
    expect(log).toEqual(['upload', 'clip', 'clip', 'cover', 'mp4', 'identify']);
  });

  it('modo imagem parada não tem o passo do MP4', async () => {
    expect(finalizeSteps('still', false).map((s) => s.key)).toEqual(['cover', 'identify']);
    const log: string[] = [];
    await runFinalize(finalizeSteps('still', true), actions(log), () => {});
    expect(log).toEqual(['upload', 'cover', 'identify']);
  });

  it('falha num passo: para ali, mostra o erro e "Tentar de novo" não repete os concluídos', async () => {
    const log: string[] = [];
    const acts = actions(log, { mp4: 1 });
    const first = await runFinalize(finalizeSteps('video', true), acts, () => {});
    expect(first.map((s) => s.status)).toEqual(['done', 'done', 'error', 'pending']);
    expect(failedStep(first)?.error).toBe('falhou mp4');
    expect(finalizeDone(first)).toBe(false);
    const second = await runFinalize(first, acts, () => {});
    expect(log).toEqual(['upload', 'cover', 'mp4', 'mp4', 'identify']);
    expect(finalizeDone(second)).toBe(true);
  });

  it('a IA pode ser pulada depois de falhar, sem refazer a mídia', async () => {
    const log: string[] = [];
    const acts = actions(log, { identify: 5 });
    const first = await runFinalize(finalizeSteps('still', false), acts, () => {});
    const out = await runFinalize(skipStep(first, 'identify'), acts, () => {});
    expect(log).toEqual(['cover', 'identify']);
    expect(out.map((s) => s.status)).toEqual(['done', 'skipped']);
    expect(finalizeDone(out)).toBe(true);
  });
});

const ai = (over: Partial<IdentifyResult> = {}): IdentifyResult => ({
  nome_maquina: 'Remada sentada articulada', marca: '', nome_exercicio: 'REMADA PRONADA MÁQ.', variacoes: [],
  grupo_muscular: 'Costas', grupos_secundarios: ['Bíceps'], musculos: 'dorsal, bíceps', confianca: 'alta', observacao: '', sugestoes: [], ...over,
});
const bank = [{ id: 'a', nome: 'REMADA PRONADA MÁQUINA' }, { id: 'b', nome: 'SUPINO RETO' }];

describe('FINALIZAR: sugestão da IA no formulário', () => {
  it('formulário vazio: preenche nome e grupos (principal primeiro) e avisa que já existe', () => {
    const { form, hint } = planAiFill({ nome: '', grupos: [] }, ai(), bank);
    expect(form).toEqual({ nome: 'REMADA PRONADA MÁQ.', grupos: ['Costas', 'Bíceps'] });
    expect(hint.nomeFilled && hint.gruposFilled).toBe(true);
    expect(hint.nomeOffer || hint.gruposOffer).toBe(false);
    expect(hint.exact?.id).toBe('a');
  });

  it('nome digitado pelo coach não é sobrescrito: a sugestão fica ao lado', () => {
    const { form, hint } = planAiFill({ nome: 'Minha remada', grupos: ['Ombros'] }, ai(), []);
    expect(form).toEqual({ nome: 'Minha remada', grupos: ['Ombros'] });
    expect(hint.nomeFilled).toBe(false);
    expect(hint.nomeOffer).toBe(true);
    expect(hint.gruposOffer).toBe(true);
    expect(hint.nome).toBe('REMADA PRONADA MÁQ.');
  });

  it('nome digitado e grupos vazios: só os grupos entram', () => {
    const { form, hint } = planAiFill({ nome: 'Minha remada', grupos: [] }, ai(), []);
    expect(form).toEqual({ nome: 'Minha remada', grupos: ['Costas', 'Bíceps'] });
    expect(hint.gruposFilled).toBe(true);
  });

  it('exercício existente com o mesmo nome e grupos: nada a avisar', () => {
    const { hint } = planAiFill({ nome: 'remada pronada máq.', grupos: ['Bíceps', 'Costas'] }, ai(), []);
    expect(hintWorthShowing(hint)).toBe(false);
  });

  it('IA sem certeza: não preenche nada e devolve as opções para tocar', () => {
    const { form, hint } = planAiFill({ nome: '', grupos: [] }, ai({ confianca: 'baixa', sugestoes: ['REMADA BAIXA'] }), bank);
    expect(form).toEqual({ nome: '', grupos: [] });
    expect(hint.uncertain).toBe(true);
    expect(hint.options).toEqual(['REMADA PRONADA MÁQ.', 'REMADA BAIXA']);
    expect(planAiFill({ nome: '', grupos: [] }, null, bank).hint.uncertain).toBe(true);
  });
});

describe('miniatura do Cloudflare como imagem de reserva', () => {
  const ID = '0c9d0d80da0d793ba764cd48ae9f3cbd';
  it('tenta de novo até a miniatura existir e pede o mesmo segundo da capa', async () => {
    const urls: string[] = [];
    let n = 0;
    let clock = 0;
    const blob = await thumbnailBlob(ID, 4.5, 20_000, async (url) => {
      urls.push(url);
      n += 1;
      return (n < 3 ? { ok: false } : { ok: true, blob: async () => new Blob(['jpg'], { type: 'image/jpeg' }) }) as Response;
    }, async (ms) => { clock += ms; }, () => clock);
    expect(blob?.size).toBe(3);
    expect(n).toBe(3);
    expect(urls[0]).toContain(`${ID}/thumbnails/thumbnail.jpg?time=4.5s`);
  });
  it('sem miniatura até o prazo: devolve null em vez de travar', async () => {
    let clock = 0;
    const blob = await thumbnailBlob(ID, 1, 6000, async () => ({ ok: false }) as Response, async (ms) => { clock += ms; }, () => clock);
    expect(blob).toBeNull();
  });
});
