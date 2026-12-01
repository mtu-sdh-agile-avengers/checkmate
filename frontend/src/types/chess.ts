export type TimeFrame = '1' | '7' | '15' | '30' | '90' | '180' | '365' | 'all';
export type TimeClass = 'bullet' | 'blitz' | 'rapid' | 'daily';

export type Player = {
  id: string;
  username: string;
  url: string;
  avatar: string | null;
  title: string | null;
  location: string | null;
  country: string | null;
  joined: number;
  lastOnline: number | null;
  followers: number;
  isStreamer: boolean;
  twitchUrl: string | null;
  fide: number | null;
};

/** An account suggested while typing in the search (GET /players/suggestions). */
export type PlayerSuggestion = {
  username: string; // lowercase, as the player page's address writes it
  url: string;
  avatar: string | null; // only the exact account has one
  title: string | null; // "GM", "IM", ...
  exact: boolean; // the account with exactly the username typed
};

/** The rating after a game (or at the end of a month); `result`: the player's result in that game. */
export type RatingPoint = { date: string; rating: number; result?: GameResult };

/** Wins, draws and losses of a set of games. */
export type ResultCounts = { wins: number; draws: number; losses: number };

/** Games against opponents rated `low` .. `high` (exclusive) above the player; null: open-ended. */
export type OpponentBucket = {
  low: number | null;
  high: number | null;
  games: number;
  score: number; // points scored: a win 1, a draw 0.5
  expected: number; // points the ratings predicted (Elo)
};

/** Breakdowns of a period's games (the summary's insights). */
export type SummaryInsights = {
  byColor: { white: ResultCounts; black: ResultCounts };
  // How the games ended, by Chess.com result code ("resigned", "timeout", "agreed", ...)
  endings: {
    wins: Record<string, number>;
    losses: Record<string, number>;
    draws: Record<string, number>;
  };
  averageOpponent: number;
  performanceRating: number;
  opponentBuckets: OpponentBucket[];
};

export type SummaryStats = {
  timeFrame: TimeFrame;
  timeClass: TimeClass;
  from: string;
  to: string;
  games: number;
  wins: number;
  draws: number;
  losses: number;
  winRate: number;
  expectedRating: number | null; // null until the ML rating model exists (CMG4-11)
  actualRating: number | null; // null if the player never played this time class
  difference: number | null;
  lastChange: number | null; // rating change over the period; null for 'all' or no games
  ratingHistory: RatingPoint[];
  insights: SummaryInsights | null; // null for 'all' or without games
};

/** All-time record and ratings of one time class (from Chess.com stats). */
export type TimeClassCareer = {
  timeClass: TimeClass;
  currentRating: number | null;
  peakRating: number | null;
  peakDate: string | null; // e.g. "Jun 1, 2025"
  peakGameUrl: string | null; // the game that reached the peak, on Chess.com
  games: number;
  wins: number;
  draws: number;
  losses: number;
  winRate: number; // whole percent
  timePerMove: number | null; // daily only: average seconds per move
  timeoutPercent: number | null; // daily only: share of games lost on time, 0..100
};

/** The player's whole career: every time class played, FIDE and puzzles. */
export type PlayerCareer = {
  timeClasses: TimeClassCareer[]; // only the time classes played: bullet, blitz, rapid, daily
  fide: number | null;
  tacticsPeak: number | null; // highest puzzle rating
  tacticsPeakDate: string | null;
  puzzleRushBest: number | null;
};

/** One month of a time class: the rating after its last game, and its results. */
export type MonthlyRating = {
  month: string; // "2026-10"
  rating: number | null; // null: no games of the time class that month
  results: ResultCounts;
};

/** A page of monthly ratings, oldest first; `earlier` asks for the months before them. */
export type MonthlyRatingPage = {
  months: MonthlyRating[];
  earlier: string | null; // pass as `before`; null: these are the earliest months
};

/** All-time results in one time class. Chess.com keeps records per time class, so there is no
 *  combined total. Fields that the API does not provide (yet) are null; the page leaves them out. */
export type OverallStats = {
  timeClass: TimeClass;
  from: string | null; // first day covered; null when the record covers the whole account
  to: string;
  games: number;
  wins: number;
  draws: number;
  losses: number;
  winRate: number; // whole percent
  currentRating: number | null; // null if the player never played this time class
  peakRating: number | null;
  peakDate: string | null;
  averageOpponent: number | null;
  ratingHistory: RatingPoint[]; // empty when no history is available
};

export type PlayerColor = 'white' | 'black';
export type GameResult = 'win' | 'loss' | 'draw';

/** One side of a game; `rating` is the player's rating after the game. */
export type GamePlayer = { username: string; rating: number; color: PlayerColor };

/** A game seen by `player` (the player whose page it is): what the game list and the game page show. */
export type GameSummary = {
  id: string;
  url: string;
  timeClass: TimeClass;
  timeControl: string; // e.g. "3 min + 2 s", "1 day / move"
  endTime: number; // unix seconds (UTC)
  date: string; // e.g. "Oct 31, 2026"
  rated: boolean;
  rules: string; // "chess" for standard chess, otherwise the variant ("chess960", ...)
  result: GameResult; // result of `player`
  player: GamePlayer;
  opponent: GamePlayer;
  averageRating: number;
};

/** One game for the game page (CMG4-17). */
export type GameDetails = GameSummary & {
  pgn: string; // whole game in PGN (headers, moves and clock comments) for the replay
  initialFen: string;
  finalFen: string;
};

/** Chess.com monthly archive of a game: the month the game ended (UTC). */
export type GameArchive = { year: number; month: number };

/** One row of the game history list (CMG4-14). Open its game page with `id` + `archive`. */
export type GameListItem = GameSummary & {
  dateTime: string; // e.g. "31 Oct 2026, 19:39 UTC"
  archive: GameArchive;
};

export type GameSortBy = 'matchDateTime' | 'avgRating';
export type SortOrder = 'asc' | 'desc';
export type GamePageSize = 5 | 10 | 15 | 30 | 50 | 100;

/** Filters, sorting and paging of the game history list; everything is optional. */
export type GameHistoryFilters = {
  archive?: GameArchive; // month to list; the latest month with games when left out
  opponent?: string; // opponent username contains this text; all opponents when left out
  timeClass?: TimeClass; // all time classes when left out
  sortBy?: GameSortBy; // matchDateTime (default) or avgRating
  sortOrder?: SortOrder; // desc (default) = newest / highest first
  pageSize?: GamePageSize; // 50 by default
  page?: number; // starts at 1
};

/** One page of the game history list. */
export type GameHistoryPage = {
  archive: GameArchive | null; // month shown; null when the player has no games
  items: GameListItem[];
  pageSize: number;
  totalGames: number; // in the month, after the time class filter
  totalPages: number;
  page: number;
  hasNext: boolean;
};

/** The two sides of a comparison (CMG4-15). */
export type ComparisonSide = 'player1' | 'player2';

/** One row of the comparison: the same statistic for both players. */
export type ComparisonMetric = {
  key: 'games' | 'wins' | 'draws' | 'losses' | 'winRate' | 'currentRating' | 'highestRating';
  label: string; // e.g. "Games played"
  player1: number | null; // null if the player has no value (e.g. no rating in this time class)
  player2: number | null;
  // Who is better in this row: highlight it green and the other one red; null = no highlight
  better: ComparisonSide | null;
};

/** Two players side by side in one time class, with all-time statistics (CMG4-15). */
export type PlayerComparison = {
  timeClass: TimeClass;
  player1: string; // username
  player2: string;
  metrics: ComparisonMetric[];
  // Expected score of each player in percent (one decimal); null without both ratings
  winLikelihood: { player1: number; player2: number } | null;
  winner: string | null; // username of the more likely winner; null if even or unknown
};
