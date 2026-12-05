import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
vi.mock('@/components/diet/AddFoodDialog', () => ({ default: () => null }));
vi.mock('@/components/diet/FoodSubstitutionDialog', () => ({ default: () => null }));
import StudentMealCard from '@/components/diet/StudentMealCard';
afterEach(cleanup);

describe('Números dos alimentos no card', () => {
  it('exibe kcal inteiras e macros com uma casa, e uma edição em gramas grava inteiro', () => {
    const save = vi.fn();
    render(<StudentMealCard meal={{ name: 'Receita', foods: [{ food: 'Aveia', qty: '53.9 g', kcal: '140.8', p: '5.84', c: '23.36', g: '2.49' }] }}
      expanded onToggleExpand={vi.fn()} onFoodsChange={save} moveTargets={[]} onMoveFood={vi.fn()} />);
    expect(screen.getByText('141 kcal')).toBeInTheDocument();
    expect(screen.getByText('P 5.8')).toBeInTheDocument();
    expect(screen.getByText('C 23.4')).toBeInTheDocument();
    expect(screen.getByText('G 2.5')).toBeInTheDocument();
    expect(screen.getByText('54 g')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Ajustar' }));
    const input = screen.getByLabelText('Quantidade de Aveia');
    fireEvent.change(input, { target: { value: '23.3' } });
    fireEvent.blur(input);
    expect(save.mock.calls[0][0][0].qty).toBe('23 g');
  });
});