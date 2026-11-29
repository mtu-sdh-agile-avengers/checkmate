import { describe, expect, it, vi } from 'vitest';
import {
  HIKARU_BLITZ_HISTORY,
  HIKARU_OVERALL,
} from '@/features/overall-statistics/api/get-overall.fixtures';
import {
  getCareer,
  getMonthlyRatings,
  toCareer,
} from '@/features/overall-statistics/api/get-overall';
import { mockFetchJson } from '@/testing/mock-fetch';

describe('overall-statistics api', () => {
  it('asks the overall endpoint once for every time class (live)', async () => {
    vi.stubEnv('VITE_API_MODE', 'live');
    const fetchMock = mockFetchJson(HIKARU_OVERALL);

    const career = await getCareer('hikaru');

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith('/api/v1/players/hikaru/overall', expect.anything());
    expect(career.timeClasses.map((item) => item.timeClass)).toEqual(['bullet', 'blitz']);
  });

  it('maps a time class: ratings, peak with its date and game, record in whole percent', () => {
    const career = toCareer(HIKARU_OVERALL);
    expect(career.timeClasses[1]).toEqual({
      timeClass: 'blitz',
      currentRating: 3467,
      peakRating: 3503,
      peakDate: 'Oct 6, 2026',
      peakGameUrl: 'https://www.chess.com/game/live/184580310677',
      games: 31010,
      wins: 24518,
      draws: 2981,
      losses: 3511,
      winRate: 79,
      timePerMove: null,
      timeoutPercent: null,
    });
    expect(career).toMatchObject({
      fide: 2814,
      tacticsPeak: 2730,
      tacticsPeakDate: 'Jan 6, 2014',
      puzzleRushBest: 123,
    });
  });

  it('leaves the puzzles out for a player who never solved any', () => {
    const career = toCareer({ ...HIKARU_OVERALL, puzzles: null });
    expect(career).toMatchObject({
      tacticsPeak: null,
      tacticsPeakDate: null,
      puzzleRushBest: null,
    });
  });

  it('asks for a year of months, then the year before the earliest one shown', async () => {
    vi.stubEnv('VITE_API_MODE', 'live');
    const fetchMock = mockFetchJson(HIKARU_BLITZ_HISTORY);

    const page = await getMonthlyRatings('hikaru', 'blitz');
    expect(fetchMock).toHaveBeenLastCalledWith(
        '/api/v1/players/hikaru/history?timeClass=blitz&months=12',
        expect.anything(),
    );
    expect(page.months.map((month) => month.rating)).toEqual([3410, null, 3467]);
    expect(page.earlier).toBe('2026-09');

    await getMonthlyRatings('hikaru', 'blitz', page.earlier ?? undefined);
    expect(fetchMock).toHaveBeenLastCalledWith(
        '/api/v1/players/hikaru/history?timeClass=blitz&months=12&before=2026-09',
        expect.anything(),
    );
  });

  it('uses demo data in mock mode without calling the API', async () => {
    const fetchMock = mockFetchJson({});
    const career = await getCareer('hikaru');
    const latest = await getMonthlyRatings('hikaru', 'blitz');
    const earlier = await getMonthlyRatings('hikaru', 'blitz', latest.earlier ?? undefined);

    expect(career.timeClasses).toHaveLength(4);
    expect(latest.months).toHaveLength(12);
    expect(earlier.months.at(-1)!.month < latest.months[0]!.month).toBe(true);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
