import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { pointer } from '@/testing/pointer';
import type { MonthlyRating } from '@/types/chess';
import { CareerChart } from './career-chart';

const RESULTS = { wins: 6, draws: 2, losses: 4 };

/** `count` months from January 2024 on, the rating climbing 10 a month; `gaps`: months without games. */
function career(count: number, gaps: number[] = []): MonthlyRating[] {
    return Array.from({ length: count }, (_, index) => {
        const year = 2024 + Math.floor(index / 12);
        const month = String((index % 12) + 1).padStart(2, '0');
        return {
            month: `${year}-${month}`,
            rating: gaps.includes(index) ? null : 2000 + index * 10,
            results: gaps.includes(index) ? { wins: 0, draws: 0, losses: 0 } : RESULTS,
        };
    });
}

/** The plot under the pointer, laid out 300 px wide (jsdom lays nothing out). */
function plot(container: HTMLElement) {
    const element = container.querySelector('.career-chart__plot')!;
    element.getBoundingClientRect = () =>
        ({ left: 0, top: 0, width: 300, height: 100, right: 300, bottom: 100 }) as DOMRect;
    return element;
}

describe('career chart', () => {
    it('says so when no month has a rating', () => {
        render(<CareerChart months={career(3, [0, 1, 2])} peak={null} />);
        expect(screen.getByText('No rating history available.')).toBeInTheDocument();
    });

    it('labels the first month, then each January, on a long career', () => {
        const { container } = render(<CareerChart months={career(30)} peak={null} />);
        const labels = [...container.querySelectorAll('.career-chart__months li')].map(
            (label) => label.textContent,
        );
        expect(labels).toEqual(['Jan 2024', '2025', '2026']);
    });

    it('reads the month under the pointer, and lets go when the pointer leaves', () => {
        const { container } = render(<CareerChart months={career(12, [5])} peak={2200} />);
        const area = plot(container);

        // 12 months over 300 px: x 300 is the last month (December 2024).
        pointer(area, 'pointermove', 300, 50, { buttons: 0 });
        expect(screen.getByText('2,110')).toBeInTheDocument();
        expect(screen.getByText('+10')).toBeInTheDocument();
        expect(screen.getByText('12 games · 6 W · 2 D · 4 L')).toBeInTheDocument();

        // June (index 5) has no games: the line holds the rating before it.
        pointer(area, 'pointermove', (5 / 11) * 300, 50, { buttons: 0 });
        expect(screen.getByText('No games this month')).toBeInTheDocument();

        fireEvent.pointerLeave(area);
        expect(screen.queryByText('No games this month')).not.toBeInTheDocument();
    });
});
