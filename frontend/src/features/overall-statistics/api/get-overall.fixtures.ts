import type {
  PlayerOverallDto,
  RatingHistoryDto,
} from '@/features/overall-statistics/api/get-overall';

// Our API response for hikaru (GET /players/hikaru/overall): every time class from
// Chess.com's stats, FIDE and puzzles. Hikaru has no daily games in this sample.
export const HIKARU_OVERALL: PlayerOverallDto = {
  username: 'hikaru',
  timeClasses: [
    {
      timeClass: 'bullet',
      current: 3393,
      highest: 3570,
      highestDate: '2020-11-11T23:07:27Z',
      highestGameUrl: 'https://www.chess.com/game/live/5710095242',
      record: { wins: 17232, losses: 2539, draws: 1186, games: 20957 },
      timePerMove: null,
      timeoutPercent: null,
      winRate: 0.8223,
    },
    {
      timeClass: 'blitz',
      current: 3467,
      highest: 3503,
      highestDate: '2026-10-06T08:21:39Z',
      highestGameUrl: 'https://www.chess.com/game/live/184580310677',
      record: { wins: 24518, losses: 3511, draws: 2981, games: 31010 },
      timePerMove: null,
      timeoutPercent: null,
      winRate: 0.7907,
    },
  ],
  fideRating: 2814,
  puzzles: {
    tacticsHighest: 2730,
    tacticsHighestDate: '2014-01-06T21:20:58Z',
    puzzleRushBest: 123,
  },
};

// GET /players/hikaru/history?timeClass=blitz&months=12: three months, and earlier ones exist.
export const HIKARU_BLITZ_HISTORY: RatingHistoryDto = {
  username: 'hikaru',
  timeClass: 'blitz',
  months: [
    { month: '2026-09', rating: 3410, results: { wins: 80, losses: 12, draws: 9, games: 101 } },
    { month: '2026-10', rating: null, results: { wins: 0, losses: 0, draws: 0, games: 0 } },
    { month: '2026-11', rating: 3467, results: { wins: 40, losses: 6, draws: 4, games: 50 } },
  ],
  earlier: '2026-09',
};

export const HIKARU_BLITZ_EARLIER: RatingHistoryDto = {
  username: 'hikaru',
  timeClass: 'blitz',
  months: [
    { month: '2026-08', rating: 3388, results: { wins: 30, losses: 5, draws: 5, games: 40 } },
  ],
  earlier: null,
};
