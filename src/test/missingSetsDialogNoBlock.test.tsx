import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MissingSetsDialog } from '@/components/training/MissingSetsDialog';

describe('Faltou registrar séries: nunca trava o fim do treino', () => {
  it('sem motivo marcado, "Finalizar assim mesmo" finaliza', () => {
    const onFinish = vi.fn();
    render(<MissingSetsDialog open items={[{ exIdx: 1, name: 'MOBILIDADE OMBRO 4', missing: 1, total: 1 }]} reasons={{}} onReason={() => {}} onFill={() => {}} onBack={() => {}} onFinish={onFinish} />);
    const btn = screen.getByRole('button', { name: 'Finalizar assim mesmo' });
    expect((btn as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(btn);
    expect(onFinish).toHaveBeenCalledTimes(1);
  });
});
