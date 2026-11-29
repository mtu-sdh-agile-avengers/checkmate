import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { RatingChart } from './rating-chart.tsx';

const points = (count: number) =>
  Array.from({ length: count }, (_, index) => ({
    date: `2026-10-${String((index % 28) + 1).padStart(2, '0')}`,
    rating: 2300 + index,
  }));

describe('trend switch', () => {
  beforeEach(() => window.localStorage.clear());

  it('hides and shows the trend line from its legend entry', async () => {
    const user = userEvent.setup();
    const { container } = render(<RatingChart points={points(30)} />);
    const toggle = screen.getByRole('button', { name: 'Trend: 5-game average' });
    expect(toggle).toHaveAttribute('aria-pressed', 'true');

    await user.click(toggle);
    expect(container.querySelector('.rating-trend')).toBeNull();
    expect(toggle).toHaveAttribute('aria-pressed', 'false');

    await user.click(toggle);
    expect(container.querySelector('.rating-trend')).not.toBeNull();
  });

  it('remembers the choice for the next chart, and switches every chart on screen', async () => {
    const user = userEvent.setup();
    const { container } = render(
        <>
          <RatingChart points={points(30)} title="Recent" />
          <RatingChart points={points(20)} title="Overall" />
        </>,
    );
    await user.click(screen.getAllByRole('button', { name: /^Trend:/ })[0]!);
    expect(container.querySelectorAll('.rating-trend')).toHaveLength(0);

    // A chart drawn later (another visit) starts with the trend off too.
    const later = render(<RatingChart points={points(30)} />);
    expect(later.container.querySelector('.rating-trend')).toBeNull();
  });

  it('offers no switch when there are too few points for a trend', () => {
    render(<RatingChart points={points(5)} />);
    expect(screen.queryByRole('button', { name: /^Trend:/ })).not.toBeInTheDocument();
  });
});

describe('rating chart', () => {
  it('says when there is no history', () => {
    render(<RatingChart points={[]} />);
    expect(screen.getByText('No rating history available.')).toBeInTheDocument();
  });

  it('draws one game and names its rating', () => {
    render(<RatingChart points={points(1)} title="Rating" />);
    expect(screen.getByRole('img', { name: 'Rating: from 2,300 to 2,300' })).toBeInTheDocument();
  });

  it('shows months and years for a history of several years, ending at the last point', () => {
    // Like the Overall tab: one point every two months from Jan 2023 to Nov 2026.
    const years = Array.from({ length: 24 }, (_, index) => {
      const date = new Date(Date.UTC(2023, index * 2, 12));
      return { date: date.toISOString().slice(0, 10), rating: 1238 + index * 13 };
    });
    const { container } = render(<RatingChart points={years} subtitle="All available history" />);

    expect(screen.getByText('All available history')).toBeInTheDocument();
    const labels = [...container.querySelectorAll<HTMLElement>('.chart-dates span')];
    expect(labels.map((label) => label.textContent)).toEqual([
      'Jan 2023',
      'Jan 2024',
      'Jan 2025',
      'Nov 2025',
      'Nov 2026',
    ]);
    expect(labels.at(-1)?.style.left).toBe('100%'); // the last label sits under the last point
  });

  it('puts the start caption where the line is furthest from the start line', () => {
    const { container } = render(
      <RatingChart
        points={[
          { date: '2026-10-01', rating: 1238 },
          { date: '2026-10-15', rating: 1400 },
          { date: '2026-10-30', rating: 1548 },
        ]}
      />,
    );
    // Growing line: it starts on the start line, so the caption goes to the right end, under the rule.
    const caption = container.querySelector<HTMLElement>('.rating-start-label');
    expect(caption?.dataset.end).toBe('end');
    expect(caption?.dataset.side).toBe('below');
  });

  it('shows the date and rating of the point under the pointer', () => {
    const { container } = render(<RatingChart points={points(5)} />);
    const area = container.querySelector<HTMLElement>('.chart-area')!;
    // jsdom has no layout: give the plot a size, so the pointer position means something.
    area.getBoundingClientRect = () => ({ left: 0, width: 400, top: 0, height: 100 }) as DOMRect;

    // A quarter across: the 2nd of 5 points (jsdom drops clientX from fireEvent.pointerMove).
    fireEvent(area, new MouseEvent('pointermove', { bubbles: true, clientX: 100 }));
    expect(screen.getByRole('status')).toHaveTextContent('2 Oct 2026');
    expect(screen.getByRole('status')).toHaveTextContent('2,301');

    fireEvent.pointerLeave(area);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('reads the points with the keyboard', async () => {
    const user = userEvent.setup();
    render(<RatingChart points={points(5)} title="Rating" />);

    await user.tab(); // focus the plot: it starts on the latest point
    expect(screen.getByRole('status')).toHaveTextContent('2,304');
    await user.keyboard('{ArrowLeft}{ArrowLeft}');
    expect(screen.getByRole('status')).toHaveTextContent('2,302');
    await user.keyboard('{Home}');
    expect(screen.getByRole('status')).toHaveTextContent('1 Oct 2026');
  });

  it('labels the peak and the low of the period', () => {
    render(
      <RatingChart
        points={[
          { date: '2026-10-01', rating: 1450 },
          { date: '2026-10-02', rating: 1512 },
          { date: '2026-10-03', rating: 1398 },
          { date: '2026-10-04', rating: 1480 },
        ]}
      />,
    );
    expect(screen.getByText('Peak 1,512')).toBeInTheDocument();
    expect(screen.getByText('Low 1,398')).toBeInTheDocument();
  });

  it('uses round ticks on the rating scale', () => {
    const { container } = render(
      <RatingChart
        points={[
          { date: '2026-10-01', rating: 1398 },
          { date: '2026-10-02', rating: 1512 },
        ]}
      />,
    );
    const ticks = [...container.querySelectorAll('.chart-scale span')].map(
      (tick) => tick.textContent,
    );
    expect(ticks).toEqual(['1,350', '1,400', '1,450', '1,500', '1,550']);
  });

  it('marks where the period started and shows its change', () => {
    render(<RatingChart points={points(5)} change={14} />); // 2,300 … 2,304: started at 2,304 - 14
    expect(screen.getByText('Start 2,290')).toBeInTheDocument();
    expect(screen.getByText('+14 Elo')).toBeInTheDocument();
  });

  it('shows times of day when the whole history fits in a day', () => {
    const { container } = render(
      <RatingChart
        points={[
          { date: '2026-10-31T19:11:46Z', rating: 3455 },
          { date: '2026-10-31T21:15:41Z', rating: 3444 },
          { date: '2026-10-31T23:29:21Z', rating: 3449 },
        ]}
      />,
    );
    expect(container.querySelector('.chart-dates')?.textContent).toBe('19:1121:1523:29');
  });

  it('draws a dotted trend line from ten points on, and says what it is', () => {
    const { container, rerender } = render(<RatingChart points={points(5)} />);
    expect(container.querySelector('.rating-trend')).toBeNull();

    rerender(<RatingChart points={points(30)} />);
    expect(container.querySelector('.rating-trend')).not.toBeNull();
    expect(screen.getByText('Trend: 5-game average')).toBeInTheDocument();
  });

  it('puts dots on the peak and the low (the latest point keeps its own dot)', () => {
    const { container } = render(
        <RatingChart
            points={[
              { date: '2026-10-01', rating: 1450 },
              { date: '2026-10-02', rating: 1512 },
              { date: '2026-10-03', rating: 1398 },
              { date: '2026-10-04', rating: 1480 },
            ]}
        />,
    );
    expect(container.querySelector('.rating-extreme-dot[data-kind="peak"]')).not.toBeNull();
    expect(container.querySelector('.rating-extreme-dot[data-kind="low"]')).not.toBeNull();

    // A growing line peaks on its latest point: no second dot there.
    const growing = render(<RatingChart points={points(5)} />);
    expect(growing.container.querySelector('.rating-extreme-dot[data-kind="peak"]')).toBeNull();
  });

  it('sums up a stretch dragged across the plot, and a click clears it', () => {
    const { container } = render(<RatingChart points={points(5)} />); // 2,300 … 2,304
    const area = container.querySelector<HTMLElement>('.chart-area')!;
    area.getBoundingClientRect = () => ({ left: 0, width: 400, top: 0, height: 100 }) as DOMRect;
    const pointer = (type: string, clientX: number) =>
        fireEvent(area, new MouseEvent(type, { bubbles: true, clientX }));

    pointer('pointerdown', 0); // 1st point
    pointer('pointermove', 300); // 4th point
    pointer('pointerup', 300);
    const summary = container.querySelector('.rating-range-summary');
    expect(summary).toHaveTextContent('2,300 → 2,303');
    expect(summary).toHaveTextContent('+3 Elo');
    expect(summary).toHaveTextContent('+3 Elo');
    expect(summary).toHaveTextContent('3 games');
    expect(container.querySelector('.rating-range')).not.toBeNull();

    pointer('pointerdown', 200); // a click, no drag
    pointer('pointerup', 200);
    expect(container.querySelector('.rating-range-summary')).toBeNull();
  });

  it('selects a stretch with Shift and the arrows, and Escape clears it', async () => {
    const user = userEvent.setup();
    const { container } = render(<RatingChart points={points(5)} />);

    await user.tab(); // on the latest point
    await user.keyboard('{Shift>}{ArrowLeft}{ArrowLeft}{/Shift}');
    expect(container.querySelector('.rating-range-summary')).toHaveTextContent('2 games');

    await user.keyboard('{Escape}');
    expect(container.querySelector('.rating-range-summary')).toBeNull();
  });

  it('keeps the stretch sticker inside the plot: it grows away from the nearer edge', () => {
    const { container } = render(<RatingChart points={points(5)} />);
    const area = container.querySelector<HTMLElement>('.chart-area')!;
    area.getBoundingClientRect = () => ({ left: 0, width: 400, top: 0, height: 100 }) as DOMRect;
    const drag = (from: number, to: number) => {
      fireEvent(area, new MouseEvent('pointerdown', { bubbles: true, clientX: from }));
      fireEvent(area, new MouseEvent('pointermove', { bubbles: true, clientX: to }));
      fireEvent(area, new MouseEvent('pointerup', { bubbles: true, clientX: to }));
      return container.querySelector<HTMLElement>('.rating-range-summary');
    };

    // A stretch in the left half: the sticker starts at its left end and grows right.
    expect(drag(0, 200)).toHaveAttribute('data-align', 'start');
    expect(drag(0, 200)?.style.left).toBe('0%');
    // A stretch at the right edge: the sticker ends at its right end and grows left.
    expect(drag(300, 400)).toHaveAttribute('data-align', 'end');
    expect(drag(300, 400)?.style.left).toBe('100%');
  });
});
