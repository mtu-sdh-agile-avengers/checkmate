import { describe, expect, it } from 'vitest';
import type { MonthlyRating } from '@/types/chess';
import { calendarMonths, nextMonth } from './calendar-months';

const month = (name: string, rating: number | null, games = 0): MonthlyRating => ({
    month: name,
    rating,
    results: { wins: games, draws: 0, losses: 0 },
});

describe('calendarMonths', () => {
    it('steps to the next month, across the end of a year', () => {
        expect(nextMonth('2026-11')).toBe('2026-12');
        expect(nextMonth('2026-12')).toBe('2027-01');
    });

    it('fills in the months Chess.com does not list, without a rating or games', () => {
        const months = calendarMonths([month('2025-11', 1500, 9), month('2026-02', 1530, 4)]);
        expect(months.map((m) => m.month)).toEqual(['2025-11', '2025-12', '2026-01', '2026-02']);
        expect(months[1]).toEqual(month('2025-12', null));
    });

    it('starts at the first month with a rating in this time class', () => {
        // March had games of other time classes only.
        const months = calendarMonths([month('2026-03', null, 0), month('2026-04', 1400, 3)]);
        expect(months.map((m) => m.month)).toEqual(['2026-04']);
    });

    it('is empty without any rating', () => {
        expect(calendarMonths([month('2026-03', null)])).toEqual([]);
        expect(calendarMonths([])).toEqual([]);
    });
});
