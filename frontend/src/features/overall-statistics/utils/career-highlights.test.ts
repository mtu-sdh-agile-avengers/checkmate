import { describe, expect, it } from 'vitest';
import type { MonthlyRating } from '@/types/chess';
import { careerHighlights } from './career-highlights';

const month = (name: string, rating: number | null, games = 0): MonthlyRating => ({
    month: name,
    rating,
    results: { wins: games, draws: 0, losses: 0 },
});

describe('careerHighlights', () => {
    it('finds the best and worst month by change, and the busiest by games', () => {
        const highlights = careerHighlights([
            month('2026-01', 1500, 10),
            month('2026-02', 1560, 40), // +60
            month('2026-03', 1520, 5), // -40
            month('2026-04', 1530, 12), // +10
        ]);
        expect(highlights).toEqual({
            change: 30,
            best: { month: '2026-02', change: 60 },
            worst: { month: '2026-03', change: -40 },
            busiest: { month: '2026-02', games: 40 },
        });
    });

    it('measures a month after a break from the last month with a rating', () => {
        const highlights = careerHighlights([
            month('2026-01', 1500, 3),
            month('2026-02', null),
            month('2026-03', 1450, 2),
        ]);
        expect(highlights?.worst).toEqual({ month: '2026-03', change: -50 });
    });

    it('has nothing to say with fewer than two months with a rating', () => {
        expect(careerHighlights([month('2026-01', 1500, 3), month('2026-02', null)])).toBeNull();
    });
});