import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { EvalBar } from '@/features/play-computer/components/eval-bar';

const bar = () => screen.getByRole('meter', { name: 'Evaluation' });
const white = () => bar().style.getPropertyValue('--white');

describe('the evaluation bar', () => {
  it('fills with White’s chances and writes the evaluation at the end of the side ahead', () => {
    const { rerender } = render(<EvalBar evaluation={{ evalCp: 131, mateIn: null }} ready />);
    expect(bar()).toHaveAttribute('aria-valuenow', '62');
    expect(bar()).toHaveAttribute('aria-valuetext', '+1.3: You are slightly better');
    expect(Number(white())).toBeCloseTo(0.618, 2);
    expect(screen.getByText('+1.3')).toHaveAttribute('data-side', 'white');

    rerender(<EvalBar evaluation={{ evalCp: -9998, mateIn: -2 }} ready />);
    expect(bar()).toHaveAttribute('aria-valuenow', '0');
    expect(bar()).toHaveAttribute('aria-valuetext', '−M2: The computer can force mate in 2');
    expect(screen.getByText('−M2')).toHaveAttribute('data-side', 'black');

    rerender(<EvalBar evaluation={null} ready />); // the starting position: level
    expect(bar()).toHaveAttribute('aria-valuenow', '50');
    expect(screen.getByText('0.0')).toHaveAttribute('data-side', 'white');
  });

  it('waits half and half, with no figure, until the analysis has arrived', () => {
    render(<EvalBar evaluation={null} ready={false} />);

    expect(bar()).toHaveAttribute('data-state', 'pending');
    expect(bar()).toHaveAttribute('aria-valuenow', '50');
    expect(bar()).toHaveAttribute('aria-valuetext', 'Not analysed yet');
    expect(bar().querySelector('.eval-bar__value')).toBeNull();
  });
});
