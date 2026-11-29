import { describe, expect, it } from 'vitest';
import { bucketDays, granularityFor, type DailyChange } from './breakdown';

/** A day of the daily-change chart: `change` Elo over `games` games, all of them won. */
const day = (date: string, change: number, games = 1, rating = 2000): DailyChange => ({
    day: date,
    change,
    games,
    wins: games,
    draws: 0,
    losses: 0,
    rating,
});

describe('granularityFor', () => {
    it('draws a bar per day up to 45 days, per week up to 200, per month beyond', () => {
        expect(granularityFor(30)).toBe('day');
        expect(granularityFor(45)).toBe('day');
        expect(granularityFor(46)).toBe('week');
        expect(granularityFor(200)).toBe('week');
        expect(granularityFor(365)).toBe('month');
    });
});

describe('bucketDays', () => {
    const days = [
        day('2026-10-30', 5, 1, 2005), // Friday
        day('2026-11-01', -3, 2, 2002), // Sunday: same week
        day('2026-11-02', 8, 1, 2010), // Monday: next week, next month already
        day('2026-11-04', 2, 3, 2012),
    ];

    it('keeps one bar per day', () => {
        const buckets = bucketDays(days, 'day');
        expect(buckets).toHaveLength(4);
        expect(buckets[0]).toMatchObject({ day: '2026-10-30', to: '2026-10-30', days: 1 });
    });

    it('sums calendar weeks, Monday first, ending on the last rating of the week', () => {
        const buckets = bucketDays(days, 'week');
        expect(buckets).toHaveLength(2);
        expect(buckets[0]).toMatchObject({
            day: '2026-10-30',
            to: '2026-11-01',
            days: 2,
            change: 2,
            games: 3,
            wins: 3,
            rating: 2002,
        });
        expect(buckets[1]).toMatchObject({ day: '2026-11-02', to: '2026-11-04', change: 10, games: 4 });
    });

    it('sums calendar months', () => {
        const buckets = bucketDays(days, 'month');
        expect(buckets.map(({ day: first, to, change }) => [first, to, change])).toEqual([
            ['2026-10-30', '2026-10-30', 5],
            ['2026-11-01', '2026-11-04', 7],
        ]);
    });
});
