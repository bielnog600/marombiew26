import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { AiSuggestionNotice } from '@/components/admin/exerciseMedia/AiSuggestionNotice';
import { planAiFill } from '@/lib/exerciseIdentify/suggestion';
import { checkExerciseName } from '@/lib/exerciseIdentify/nameFamily';
import type { IdentifyResult } from '@/lib/exerciseIdentify/core';

describe('aviso da IA: nome já existe', () => {
  it('mostra o chip do próximo número junto do "Já existe" e troca o nome ao tocar', () => {
    const others = [{ id: 'a', nome: 'PUXADA ALTA ART' }, { id: 'b', nome: 'PUXADA ALTA ART. 2' }];
    const ai = {
      nome_exercicio: 'PUXADA ALTA ART', grupo_muscular: 'DORSAL', grupos_secundarios: [], confianca: 'alta',
      nome_maquina: '', marca: '', musculos: '', variacoes: [], observacao: '', sugestoes: [],
    } as unknown as IdentifyResult;
    const { hint } = planAiFill({ nome: '', grupos: [] }, ai, others);
    expect(hint.exact?.id).toBe('a');
    const onUseName = vi.fn();
    render(
      <AiSuggestionNotice
        hint={hint} onUseName={onUseName} onUseGroups={vi.fn()} onOpenExisting={vi.fn()} onDismiss={vi.fn()}
        nextName={checkExerciseName(hint.exact!.nome, others).next}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Usar PUXADA ALTA ART. 3' }));
    expect(onUseName).toHaveBeenCalledWith('PUXADA ALTA ART. 3');
  });
});
