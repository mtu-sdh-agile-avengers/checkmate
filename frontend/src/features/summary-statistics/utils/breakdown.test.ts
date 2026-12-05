import { describe, expect, it } from 'vitest';
import type { GameResult, RatingPoint } from '@/types/chess.ts';
import {
    dailyChanges,
    endingLabel,
    endingShares,
    everyDay,
    niceLimit,
    streaks,
    weekday,
    winRate,
} from './breakdown';

/** Games an hour apart from 2 Nov 2026 10:00 local time, with these results and ratings. */
function games(results: GameResult[], ratings?: number[]): RatingPoint[] {
    return results.map((result, index) => ({
        date: new Date(2026, 10, 2, 10 + index).toISOString(),
        rating: ratings?.[index] ?? 1500,
        result,
    }));
}

describe('streaks', () => {
    it('finds the longest runs and the run the period ends on (a draw ends a run)', () => {
        const found = streaks(games(['win', 'win', 'win', 'loss', 'draw', 'loss', 'loss']));
        expect(found.longestWin).toBe(3);
        expect(found.longestLoss).toBe(2);
        expect(found.current).toEqual({ result: 'loss', length: 2 });
    });

    it('compares the game after a loss with the game after a win (tilt)', () => {
        // After a win: win, loss -> 50%. After a loss: loss, loss, win -> 33%.
        const found = streaks(games(['win', 'win', 'loss', 'loss', 'loss', 'win']));
        expect(found.afterWin).toEqual({ games: 2, winRate: 50 });
        expect(found.afterLoss).toEqual({ games: 3, winRate: 33 });
    });

    it('has nothing to say without results', () => {
        expect(streaks([{ date: '2026-11-02', rating: 1500 }])).toEqual({
            longestWin: 0,
            longestLoss: 0,
            current: null,
            afterLoss: null,
            afterWin: null,
        });
    });
});

describe('everyDay', () => {
    it('fills the days without games in, so the bars stand on an even time axis', () => {
        const played = (day: string, change: number, rating: number) => ({
            day,
            change,
            games: 1,
            wins: change > 0 ? 1 : 0,
            draws: 0,
            losses: change > 0 ? 0 : 1,
            rating,
        });
        const days = everyDay([played('2026-10-30', 12, 1512), played('2026-11-02', -5, 1507)]);
        expect(days.map((day) => day.day)).toEqual([
            '2026-10-30',
            '2026-10-31',
            '2026-11-01',
            '2026-11-02',
        ]);
        // A day off keeps the rating the last day closed on.
        expect(days[1]).toEqual({
            day: '2026-10-31',
            change: 0,
            games: 0,
            wins: 0,
            draws: 0,
            losses: 0,
            rating: 1512,
        });
        expect(everyDay([])).toEqual([]);
    });

    it('tells the day of the week, Monday first', () => {
        expect(weekday('2026-11-02')).toBe(0); // a Monday
        expect(weekday('2026-11-08')).toBe(6); // a Sunday
    });

    it('rounds the scale up to a round number', () => {
        expect([3, 7, 18, 34, 61, 260, 730].map(niceLimit)).toEqual([10, 10, 20, 40, 80, 300, 800]);
    });
});

describe('dailyChanges', () => {
    it('nets each day: the rating after its last game minus the one before its first', () => {
        const day = (date: number, hour: number) => new Date(2026, 10, date, hour).toISOString();
        const points: RatingPoint[] = [
            { date: day(2, 10), rating: 1508, result: 'win' },
            { date: day(2, 18), rating: 1512, result: 'win' },
            { date: day(4, 9), rating: 1490, result: 'loss' },
        ];
        expect(dailyChanges(points, 1500)).toEqual([
            { day: '2026-11-02', games: 2, wins: 2, draws: 0, losses: 0, change: 12, rating: 1512 },
            { day: '2026-11-04', games: 1, wins: 0, draws: 0, losses: 1, change: -22, rating: 1490 },
        ]);
        // Without the rating before the period, the first day starts from its first game.
        expect(dailyChanges(points, null)[0]?.change).toBe(4);
    });
});

describe('endings', () => {
    it('names the result codes and sorts them by share', () => {
        expect(endingLabel('timeout')).toBe('On time');
        expect(endingLabel('kingofthehill')).toBe('kingofthehill');
        expect(endingShares({ timeout: 4, resigned: 5, checkmated: 1, abandoned: 0 })).toEqual([
            { code: 'resigned', label: 'Resignation', games: 5, percent: 50 },
            { code: 'timeout', label: 'On time', games: 4, percent: 40 },
            { code: 'checkmated', label: 'Checkmate', games: 1, percent: 10 },
        ]);
    });
});

describe('winRate', () => {
    it('gives a win rate in whole percent', () => {
        expect(winRate({ wins: 2, draws: 1, losses: 0 })).toBe(67);
        expect(winRate({ wins: 0, draws: 0, losses: 0 })).toBe(0);
    });
});

