import { describe, expect, it } from 'vitest';
import type { GameResult, RatingPoint } from '@/types/chess.ts';
import {
    activity,
    bucketLabel,
    byTimeOfDay,
    dailyChanges,
    endingLabel,
    endingShares,
    everyDay,
    heatLevel,
    niceLimit, opponentVerdict,
    overPerformance,
    streaks, weekday,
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

describe('activity', () => {
    it('counts games by local weekday (Monday first) and hour', () => {
        // Monday 2 Nov 2026, 10:00, 11:00 and 12:00.
        const grid = activity(games(['win', 'loss', 'draw']));
        expect(grid).toHaveLength(7);
        expect(grid[0]).toHaveLength(24);
        expect(grid[0]?.[10]).toEqual({ games: 1, wins: 1, draws: 0, losses: 0 });
        expect(grid[0]?.[11]).toEqual({ games: 1, wins: 0, draws: 0, losses: 1 });
        expect(grid[0]?.[12]).toEqual({ games: 1, wins: 0, draws: 1, losses: 0 });
        expect(grid.flat().reduce((sum, cell) => sum + cell.games, 0)).toBe(3);
    });

    it('adds the hours of the week up into blocks of three', () => {
        const blocks = byTimeOfDay(activity(games(['win', 'loss', 'draw'])));
        expect(blocks).toHaveLength(8);
        expect(blocks[3]).toEqual({ games: 2, wins: 1, draws: 0, losses: 1 }); // 09–12
        expect(blocks[4]).toEqual({ games: 1, wins: 0, draws: 1, losses: 0 }); // 12–15
    });

    it('shades a cell in four steps of the busiest one', () => {
        expect([0, 1, 3, 5, 8].map((count) => heatLevel(count, 8))).toEqual([0, 1, 2, 3, 4]);
        expect(heatLevel(0, 0)).toBe(0);
    });

    it('leaves out games with a calendar day only (no hour to place them at)', () => {
        const grid = activity([{ date: '2026-11-02', rating: 1500, result: 'win' }]);
        expect(grid.flat().every((cell) => cell.games === 0)).toBe(true);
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

describe('opponent strength', () => {
    it('names a bucket by its rating range', () => {
        expect(bucketLabel({ low: null, high: -200 })).toBe('200+ weaker');
        expect(bucketLabel({ low: -100, high: 0 })).toBe('0-100 weaker');
        expect(bucketLabel({ low: 0, high: 100 })).toBe('0-100 stronger');
        expect(bucketLabel({ low: 200, high: null })).toBe('200+ stronger');
    });

    it('gives the points per game above or below the prediction', () => {
        expect(overPerformance({ low: 0, high: 100, games: 10, score: 6, expected: 4.5 })).toBe(15);
        expect(overPerformance({ low: 0, high: 100, games: 0, score: 0, expected: 0 })).toBe(0);
    });

    it('gives a win rate in whole percent', () => {
        expect(winRate({ wins: 2, draws: 1, losses: 0 })).toBe(67);
        expect(winRate({ wins: 0, draws: 0, losses: 0 })).toBe(0);
    });
});

describe('opponentVerdict', () => {
    const band = (low: number | null, high: number | null, games: number, scored: number, expected: number) =>
        ({ low, high, games, score: (games * scored) / 100, expected: (games * expected) / 100 });

    it('names both sides when each has enough games', () => {
        expect(opponentVerdict([band(-100, 0, 40, 80, 54), band(0, 100, 32, 25, 48)]).pattern).toMatch(
            /^Beats weaker players more often than expected, but drops points to stronger ones\./,
        );
    });
    it('says the ratings were right when every side is within five points', () => {
        expect(opponentVerdict([band(-100, 0, 20, 56, 54), band(0, 100, 20, 46, 48)]).pattern).toBe(
            'Scores almost exactly as the ratings predict, whatever the opponent.',
        );
    });
    it('speaks of one side when the other has too few games', () => {
        expect(opponentVerdict([band(-100, 0, 30, 70, 54), band(0, 100, 3, 0, 48)]).pattern).toMatch(
            /Hardly any games against stronger players\./,
        );
    });
    it('says nothing firm with too few games anywhere', () => {
        expect(opponentVerdict([band(-100, 0, 4, 50, 54)]).pattern).toBe(
            'Too few games against either side to see a pattern.',
        );
    });
});
