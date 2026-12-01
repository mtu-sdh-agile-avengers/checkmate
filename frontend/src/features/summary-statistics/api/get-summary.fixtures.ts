import type { PlayerSummaryDto } from '@/features/summary-statistics/api/get-summary';

// Our API response for hikaru, blitz, last day (values from the real Chess.com snapshot
// used by the backend tests: 7 blitz games on 31 Oct 2026)
export const HIKARU_BLITZ_SUMMARY: PlayerSummaryDto = {
  username: 'hikaru',
  dayPeriod: '1',
  timeClass: 'blitz',
  wins: 5,
  losses: 2,
  draws: 0,
  rating: { current: 3467, highest: 3503, expected: null, change: -30, difference: null },
  ratingHistory: [
    { date: '2026-10-31T19:11:46Z', rating: 3455 },
    { date: '2026-10-31T19:15:41Z', rating: 3444 },
    { date: '2026-10-31T19:19:14Z', rating: 3449 },
    { date: '2026-10-31T19:25:45Z', rating: 3454 },
    { date: '2026-10-31T19:29:21Z', rating: 3443 },
    { date: '2026-10-31T19:32:54Z', rating: 3448 },
    { date: '2026-10-31T19:39:20Z', rating: 3453 },
  ],
  totalGamesPlayed: 7,
  winRate: 0.7143,
};

export const NO_GAMES_SUMMARY: PlayerSummaryDto = {
  ...HIKARU_BLITZ_SUMMARY,
  dayPeriod: '30',
  wins: 0,
  losses: 0,
  draws: 0,
  rating: { current: 3467, highest: 3503, expected: null, change: null, difference: null },
  ratingHistory: [],
  totalGamesPlayed: 0,
  winRate: 0,
};

// The same day with what the API adds for the Breakdown view: each game's result, and the
// insights (results by colour, how games ended, results by opponent strength).
const RESULTS = ['win', 'loss', 'win', 'win', 'loss', 'win', 'win'] as const;
export const HIKARU_BLITZ_INSIGHTS: PlayerSummaryDto = {
  ...HIKARU_BLITZ_SUMMARY,
  ratingHistory: HIKARU_BLITZ_SUMMARY.ratingHistory.map((point, index) => ({
    ...point,
    result: RESULTS[index],
  })),
  insights: {
    byColor: {
      white: { wins: 3, losses: 1, draws: 0, games: 4 },
      black: { wins: 2, losses: 1, draws: 0, games: 3 },
    },
    endings: { wins: { resigned: 3, timeout: 2 }, losses: { timeout: 2 }, draws: {} },
    opponents: {
      averageRating: 3150,
      performanceRating: 3321,
      buckets: [
        { low: null, high: -200, games: 4, score: 4, expected: 3.6 },
        { low: -200, high: -100, games: 3, score: 1, expected: 2.1 },
        { low: -100, high: 0, games: 0, score: 0, expected: 0 },
        { low: 0, high: 100, games: 0, score: 0, expected: 0 },
        { low: 100, high: 200, games: 0, score: 0, expected: 0 },
        { low: 200, high: null, games: 0, score: 0, expected: 0 },
      ],
    },
  },
};
