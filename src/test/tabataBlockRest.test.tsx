import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { TabataStructuredEditor } from '@/components/tabata/TabataStructuredEditor';
import type { ParsedTabata } from '@/lib/tabataParser';

const plan: ParsedTabata = {
  title: 'T', type: 'Intenso', duration: '40 min', objective: '', level: '', warmup: [], warmupBlock: null, cooldown: [], rawMarkdown: '',
  blocks: [{
    name: 'Bloco 1', format: '2 rounds × 60s / 20s', rounds: 2, workSeconds: 60, restSeconds: 20, restAfterBlock: 120,
    exercises: [{ name: 'SKI', workSeconds: 60, restSeconds: 20 }, { name: 'BURPEES', workSeconds: 60, restSeconds: 20 }],
  }],
};

describe('Tabata: descanso do bloco vale para todos os exercícios', () => {
  it('mudar "Descanso (s)" do bloco muda o descanso de cada exercício (o player usa o do exercício)', () => {
    const onChange = vi.fn();
    render(<TabataStructuredEditor value={plan} onChange={onChange} />);
    const inputs = screen.getAllByRole('spinbutton').filter((el) => (el as HTMLInputElement).value === '20');
    fireEvent.change(inputs[0], { target: { value: '15' } });
    const next = onChange.mock.calls.at(-1)![0] as ParsedTabata;
    expect(next.blocks[0].restSeconds).toBe(15);
    expect(next.blocks[0].exercises.map((e) => e.restSeconds)).toEqual([15, 15]);
    expect(next.blocks[0].restAfterBlock).toBe(120);
  });
});
