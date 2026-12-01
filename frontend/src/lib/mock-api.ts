import { MOCK_DELAY_MS } from '@/config/constants';
import type {
  GameDetails,
  GameHistoryFilters,
  GameHistoryPage,
  GameListItem,
  GameResult,
  MonthlyRatingPage,
  OverallStats,
  Player,
  PlayerCareer,
  PlayerComparison,
  PlayerSuggestion,
  RatingPoint,
  ResultCounts,
  SummaryInsights,
  SummaryStats,
  TimeClass,
  TimeFrame,
} from '@/types/chess';
import { compareMetrics, type ComparedStats } from '@/utils/comparison';
import { formatDay, formatUtc } from '@/utils/format';

// Mock repository: all figures are fictional design fixtures, NOT live Chess.com records.
const currentUtc = 1793743200; // 2026-11-03 UTC; fixed for reproducible screenshots.
const historyOffsets = [
  0, 4, 6, 5, 10, 13, 11, 16, 19, 17, 21, 24, 27, 25, 31, 34, 33, 38, 41, 44, 42, 48, 52, 50, 56,
];

// A drawn stand-in for a profile picture, so the demo player shows how an avatar is used.
const DEMO_AVATAR = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><rect width="96" height="96" fill="#2c2b29"/><circle cx="48" cy="48" r="40" fill="#80796d"/><path d="M30 80 C26 56 33 40 50 30 L46 16 L60 26 C76 32 82 50 78 64 L68 70 L56 58 C52 64 56 72 66 80 Z" fill="#f7f6f3" stroke="#121213" stroke-width="3" stroke-linejoin="round"/><circle cx="62" cy="42" r="3.4" fill="#121213"/></svg>')}`;

async function mockDelay(): Promise<void> {
  await new Promise<void>((resolve) => setTimeout(resolve, MOCK_DELAY_MS));
}

function ensureAvailable(username: string): void {
  if (username === 'notfound') throw new Error('This profile is not in the demo data. Try hikaru.');
  if (username === 'error') throw new Error('Demo service unavailable. Please retry.');
}

function makeHistory(endRating: number, frame: TimeFrame): RatingPoint[] {
  const total =
    frame === '1' ? 5 : frame === '7' ? 7 : frame === '15' ? 15 : frame === '30' ? 30 : 24;
  const start =
    frame === 'all' ? new Date('2023-01-12T12:00:00Z') : new Date('2026-11-03T12:00:00Z');
  if (frame !== 'all' && frame !== '1') start.setUTCDate(start.getUTCDate() - (total - 1));
  const spread = frame === 'all' ? 310 : frame === '1' ? 12 : 85;
  const endingWave = historyOffsets[(total - 1) % historyOffsets.length] ?? 0;
  return Array.from({ length: total }, (_, i) => {
    const date = new Date(start);
    if (frame === 'all') date.setUTCMonth(date.getUTCMonth() + i * 2);
    else if (frame === '1')
      date.setUTCHours(8 + i * 3); // games through one day, three hours apart
    else date.setUTCDate(date.getUTCDate() + i);
    const offset = historyOffsets[i % historyOffsets.length] ?? 0;
    const fraction = i / Math.max(1, total - 1);
    const trend = endRating - spread + spread * fraction;
    // Calendar days, like the API's history once mapped; the last 24 hours keep the time of day.
    const day =
      frame === '1' ? date.toISOString().replace('.000', '') : date.toISOString().slice(0, 10);
    return { date: day, rating: Math.round(trend + offset - endingWave * fraction) };
  });
}

/** Recent games at the hours people play (evenings mostly), each with its result: the
 *  rating goes up after a win, down after a loss, and stays after a draw. */
function withResults(history: RatingPoint[]): RatingPoint[] {
  const hours = [19, 21, 13, 22, 9, 20, 23, 17, 1, 18, 21, 15];
  return history.map((point, index) => {
    const previous = history[index - 1]?.rating ?? point.rating - 4;
    const result: GameResult =
      point.rating > previous ? 'win' : point.rating < previous ? 'loss' : 'draw';
    const date =
      point.date.length > 10
        ? point.date
        : `${point.date}T${String(hours[index % hours.length]).padStart(2, '0')}:14:00Z`;
    return { date, rating: point.rating, result };
  });
}

/** Splits `total` by the weights; the parts add up to `total` exactly. */
function split(total: number, weights: Record<string, number>): Record<string, number> {
  const parts: Record<string, number> = {};
  let left = total;
  let weightLeft = Object.values(weights).reduce((sum, weight) => sum + weight, 0);
  for (const [key, weight] of Object.entries(weights)) {
    const part = weightLeft ? Math.round((left * weight) / weightLeft) : 0;
    if (part > 0) parts[key] = part;
    left -= part;
    weightLeft -= weight;
  }
  return parts;
}

/** Breakdowns of the demo results that add up to them (backend DEV mock: _mock_insights). */
function mockInsights(
  wins: number,
  draws: number,
  losses: number,
  rating: number,
): SummaryInsights {
  const white: ResultCounts = {
    wins: Math.round(wins * 0.6),
    draws: Math.round(draws * 0.55),
    losses: Math.round(losses * 0.45),
  };
  const black: ResultCounts = {
    wins: wins - white.wins,
    draws: draws - white.draws,
    losses: losses - white.losses,
  };
  const games = wins + draws + losses;
  const edges: [number | null, number | null][] = [
    [null, -200],
    [-200, -100],
    [-100, 0],
    [0, 100],
    [100, 200],
    [200, null],
  ];
  const sizes = Object.values(split(games, { a: 1, b: 3, c: 6, d: 6, e: 3, f: 1 }));
  const winShare = [0.8, 0.68, 0.58, 0.48, 0.38, 0.25];
  return {
    byColor: { white, black },
    endings: {
      wins: split(wins, { resigned: 6, timeout: 3, checkmated: 2, abandoned: 1 }),
      losses: split(losses, { resigned: 5, timeout: 4, checkmated: 2 }),
      draws: split(draws, { agreed: 3, repetition: 2, insufficient: 1 }),
    },
    averageOpponent: rating - 12,
    performanceRating: rating - 12 + Math.round((400 * (wins - losses)) / games),
    opponentBuckets: edges.map(([low, high], index) => {
      const size = sizes[index] ?? 0;
      const middle = ((low ?? -300) + (high ?? 300)) / 2;
      return {
        low,
        high,
        games: size,
        score: Math.round(size * ((winShare[index] ?? 0.5) + 0.05) * 10) / 10,
        expected: Math.round((size / (1 + 10 ** (middle / 400))) * 100) / 100,
      };
    }),
  };
}

export async function mockFindPlayer(username: string): Promise<Player> {
  await mockDelay();
  ensureAvailable(username);
  return {
    id: '1029387',
    username,
    url: `https://www.chess.com/member/${encodeURIComponent(username)}`,
    avatar: username === 'hikaru' ? DEMO_AVATAR : null,
    title: username === 'hikaru' ? 'GM' : null,
    location: username === 'hikaru' ? 'Los Angeles, CA' : null,
    country: username === 'hikaru' ? 'United States (US)' : null,
    joined: 1263556800,
    lastOnline: 1793284200,
    followers: username === 'hikaru' ? 1245678 : 0,
    isStreamer: username === 'hikaru',
    twitchUrl: username === 'hikaru' ? 'https://www.twitch.tv/gmhikaru' : null,
    fide: username === 'hikaru' ? 2780 : null,
  };
}

// Demo titled players for the search suggestions (the backend's DEV mock has the same).
const DEMO_TITLED: readonly { username: string; title: string }[] = [
  { username: 'hikaru', title: 'GM' },
  { username: 'magnuscarlsen', title: 'GM' },
  { username: 'fabianocaruana', title: 'GM' },
  { username: 'danielnaroditsky', title: 'GM' },
  { username: 'firouzja2003', title: 'GM' },
  { username: 'lyonbeast', title: 'GM' },
  { username: 'gothamchess', title: 'IM' },
  { username: 'annacramling', title: 'WFM' },
  { username: 'alexandrabotez', title: 'WFM' },
];

/**
 * Demo suggestions while typing: the account typed (every username exists in the demo, as for
 * the search, except "notfound"), then the demo titled players starting with it. "error"
 * fails like an unavailable service.
 */
export async function mockSuggestPlayers(prefix: string): Promise<PlayerSuggestion[]> {
  await mockDelay();
  const query = prefix.toLowerCase();
  if (query === 'error') throw new Error('Demo service unavailable. Please retry.');
  const exact: PlayerSuggestion[] =
    query.length >= 3 && query !== 'notfound'
      ? [{
          username: query,
          url: `https://www.chess.com/member/${encodeURIComponent(query)}`,
          avatar: query === 'hikaru' ? DEMO_AVATAR : null,
          title: query === 'hikaru' ? 'GM' : null,
          exact: true,
        }]
      : [];
  const titled = DEMO_TITLED.filter((player) => player.username.startsWith(query) && player.username !== query).map(
    (player): PlayerSuggestion => ({ ...player, url: `https://www.chess.com/member/${player.username}`, avatar: null, exact: false }),
  );
  return [...exact, ...titled].slice(0, 8);
}

export async function mockGetSummary(
  username: string,
  frame: TimeFrame,
  timeClass: TimeClass,
): Promise<SummaryStats> {
  await mockDelay();
  ensureAvailable(username);
  const frameScale: Record<TimeFrame, number> = {
    '1': 0.05,
    '7': 0.26,
    '15': 0.52,
    '30': 1,
    '90': 3,
    '180': 6,
    '365': 10,
    all: 10.6,
  };
  const classScale: Record<TimeClass, number> = {
    bullet: 1.25,
    blitz: 1,
    rapid: 0.78,
    daily: 0.18,
  };
  const games = Math.max(2, Math.round(60 * frameScale[frame] * classScale[timeClass]));
  const wins = Math.round(games * 0.55);
  const draws = Math.round(games * 0.1);
  const losses = games - wins - draws;
  const classOffset: Record<TimeClass, number> = { bullet: -70, blitz: 0, rapid: 35, daily: -120 };
  const actualRating =
    1486 +
    classOffset[timeClass] +
    (frame === '1' ? -12 : frame === '7' ? -10 : frame === '15' ? -6 : 0);
  // Same sign as the API: difference = expected - actual, so +14 means the model rates the
  // player 14 Elo above their current rating (backend: RatingSummaryResponse.difference).
  const expectedRating = actualRating + 14;
  const history =
    frame === 'all'
      ? makeHistory(actualRating, frame)
      : withResults(makeHistory(actualRating, frame));
  return {
    timeFrame: frame,
    timeClass,
    from:
      frame === 'all'
        ? 'Jan 12, 2023'
        : frame === '30'
          ? 'Oct 5, 2026'
          : frame === '15'
            ? 'Oct 20, 2026'
            : frame === '7'
              ? 'Oct 28, 2026'
              : 'Nov 2, 2026',
    to: 'Nov 3, 2026',
    games,
    wins,
    draws,
    losses,
    winRate: Math.round((wins / games) * 100),
    expectedRating,
    actualRating,
    difference: expectedRating - actualRating,
    // The change agrees with the history: from just before its first game (the first game
    // moved the rating by about 4) to its last game.
    lastChange:
      frame === 'all' ? null : history[history.length - 1]!.rating - history[0]!.rating + 4,
    ratingHistory: history,
    insights: frame === 'all' ? null : mockInsights(wins, draws, losses, actualRating),
  };
}

/** The demo career: every time class, with blitz as the reference (like the summary demo). */
export async function mockGetCareer(username: string): Promise<PlayerCareer> {
  await mockDelay();
  ensureAvailable(username);
  const scale: Record<TimeClass, number> = { bullet: 1.25, blitz: 1, rapid: 0.78, daily: 0.18 };
  const offset: Record<TimeClass, number> = { bullet: -64, blitz: 0, rapid: 41, daily: -12 };
  const peakDates: Record<TimeClass, string> = {
    bullet: 'Mar 9, 2025',
    blitz: 'Oct 28, 2026',
    rapid: 'Jul 14, 2025',
    daily: 'Feb 2, 2024',
  };
  const classes: TimeClass[] = ['bullet', 'blitz', 'rapid', 'daily'];
  return {
    timeClasses: classes.map((timeClass, index) => {
      const count = (value: number) => Math.round(value * scale[timeClass]);
      const [wins, draws, losses] = [count(682), count(134), count(424)];
      const games = wins + draws + losses;
      return {
        timeClass,
        currentRating: 1548 + offset[timeClass],
        peakRating: 1562 + offset[timeClass],
        peakDate: peakDates[timeClass],
        peakGameUrl: `https://www.chess.com/game/live/${150000000000 + index}`,
        games,
        wins,
        draws,
        losses,
        winRate: Math.round((wins / games) * 100),
        timePerMove: timeClass === 'daily' ? 4 * 3600 : null,
        timeoutPercent: timeClass === 'daily' ? 2.5 : null,
      };
    }),
    fide: username === 'hikaru' ? 2780 : null,
    tacticsPeak: 2154,
    tacticsPeakDate: 'Jan 6, 2024',
    puzzleRushBest: 41,
  };
}

const MOCK_ARCHIVE_MONTHS = 30; // the demo player has played for two and a half years

/** The demo rating month by month: a slow climb with ups and downs, a year a page. */
export async function mockGetMonthlyRatings(
  username: string,
  timeClass: TimeClass,
  before?: string,
): Promise<MonthlyRatingPage> {
  await mockDelay();
  ensureAvailable(username);
  const offset: Record<TimeClass, number> = { bullet: -64, blitz: 0, rapid: 41, daily: -12 };
  const latest = new Date(currentUtc * 1000);
  const all = Array.from({ length: MOCK_ARCHIVE_MONTHS }, (_, back) => {
    const date = new Date(Date.UTC(latest.getUTCFullYear(), latest.getUTCMonth() - back, 1));
    const month = `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
    const wave = [0, 14, -6, 9, -11, 4][back % 6] ?? 0;
    const played = 20 + ((back * 7) % 23);
    return {
      month,
      // A month off now and then (no games of this time class): a gap in the line.
      rating: back % 11 === 7 ? null : 1548 + offset[timeClass] - back * 9 + wave,
      results: {
        wins: Math.floor(played / 2),
        draws: played - Math.floor(played / 2) - Math.floor(played / 3),
        losses: Math.floor(played / 3),
      },
    };
  }).reverse(); // oldest first
  const months = before ? all.filter(({ month }) => month < before) : all;
  const page = months.slice(-12);
  return {
    months: page,
    earlier: months.length > page.length ? (page[0]?.month ?? null) : null,
  };
}

export async function mockGetOverall(
  username: string,
  timeClass: TimeClass = 'blitz',
): Promise<OverallStats> {
  await mockDelay();
  ensureAvailable(username);
  // Blitz is the reference; the other classes scale it, like the summary demo data.
  const scale: Record<TimeClass, number> = { bullet: 1.25, blitz: 1, rapid: 0.78, daily: 0.18 };
  const offset: Record<TimeClass, number> = { bullet: -64, blitz: 0, rapid: 41, daily: -12 };
  const count = (value: number) => Math.round(value * scale[timeClass]);
  const [wins, draws, losses] = [count(682), count(134), count(424)];
  const games = wins + draws + losses;
  return {
    timeClass,
    from: 'Jan 12, 2023',
    to: 'Nov 3, 2026',
    games,
    wins,
    draws,
    losses,
    winRate: Math.round((wins / games) * 100),
    currentRating: 1548 + offset[timeClass],
    peakRating: 1562 + offset[timeClass],
    peakDate: 'Oct 28, 2026',
    averageOpponent: 1428 + offset[timeClass],
    ratingHistory: makeHistory(1548 + offset[timeClass], 'all'),
  };
}

// Demo game (same as the backend DEV mock): the "Opera game" (Morphy, 1858), 17 moves.
const MOCK_GAME_MOVES =
  '1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7 ' +
  '8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7 ' +
  '14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8# 1-0';
const MOCK_START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const MOCK_FINAL_FEN = '1n1Rkb1r/p4ppp/4q3/4p1B1/4P3/8/PPP2PPP/2K5 b k - 1 17';

export async function mockGetGame(
  username: string,
  gameId: string,
  archive?: { year: number; month: number },
): Promise<GameDetails> {
  await mockDelay();
  ensureAvailable(username);
  if (gameId === '0') throw new Error('This game is not in the demo data. Try any other game id.');
  // A game of the demo history list opens with that game's players, result and time control
  // (the moves are always the same demo game).
  const listed = archive
    ? mockMonthGames(username, archive).find((game) => game.id === gameId)
    : undefined;
  if (listed) {
    const [white, black] =
      listed.player.color === 'white'
        ? [listed.player, listed.opponent]
        : [listed.opponent, listed.player];
    return {
      id: listed.id,
      url: listed.url,
      timeClass: listed.timeClass,
      timeControl: listed.timeControl,
      endTime: listed.endTime,
      date: listed.date,
      rated: listed.rated,
      rules: listed.rules,
      result: listed.result,
      player: listed.player,
      opponent: listed.opponent,
      averageRating: listed.averageRating,
      pgn: `[White "${white.username}"]\n[Black "${black.username}"]\n\n${MOCK_GAME_MOVES}`,
      initialFen: MOCK_START_FEN,
      finalFen: MOCK_FINAL_FEN,
    };
  }
  const end = archive
    ? new Date(Date.UTC(archive.year, archive.month - 1, 15, 18, 30))
    : new Date('2026-11-03T18:30:00Z');
  return {
    id: gameId,
    url: `https://www.chess.com/game/live/${encodeURIComponent(gameId)}`,
    timeClass: 'blitz',
    timeControl: '3 min + 2 s',
    endTime: end.getTime() / 1000,
    date: formatDay(end),
    rated: true,
    rules: 'chess',
    result: 'win',
    player: { username, rating: 1512, color: 'white' },
    opponent: { username: 'mock_opponent', rating: 1488, color: 'black' },
    averageRating: 1500,
    pgn: `[White "${username}"]\n[Black "mock_opponent"]\n[Result "1-0"]\n\n${MOCK_GAME_MOVES}`,
    initialFen: MOCK_START_FEN,
    finalFen: MOCK_FINAL_FEN,
  };
}

/**
 * Demo comparison (same idea as the backend DEV mock): player 1 gets the demo all-time
 * statistics, player 2 the same with a 64-point lower rating, fewer wins and fewer losses,
 * so both players have fields where they are better. Usernames starting with "notfound"
 * are unavailable.
 */
export async function mockComparePlayers(
  p1: string,
  p2: string,
  timeClass: TimeClass,
): Promise<PlayerComparison> {
  const missing = [p1, p2].filter((username) => username.startsWith('notfound'));
  if (missing.length > 0) {
    await mockDelay();
    throw new Error(
      `${missing.length === 1 ? 'Player' : 'Players'} ${missing.join(', ')} data is unavailable`,
    );
  }
  // both lookups run, so the demo "error" username fails like a real lookup
  const [first] = await Promise.all([mockGetOverall(p1, timeClass), mockGetOverall(p2, timeClass)]);
  const toStats = (stats: OverallStats): ComparedStats => ({
    games: stats.games,
    wins: stats.wins,
    draws: stats.draws,
    losses: stats.losses,
    winRate: stats.winRate,
    currentRating: stats.currentRating,
    highestRating: stats.peakRating,
  });
  const player1 = toStats(first);
  const wins = first.wins - 60;
  const losses = first.losses - 30;
  const draws = first.draws + 10;
  const player2: ComparedStats = {
    games: wins + losses + draws,
    wins,
    draws,
    losses,
    winRate: Math.round((wins / (wins + losses + draws)) * 100),
    currentRating: (first.currentRating ?? 0) - 64,
    highestRating: (first.peakRating ?? 0) - 40,
  };
  const expected =
    1 / (1 + 10 ** (((player2.currentRating ?? 0) - (player1.currentRating ?? 0)) / 400));
  const percent = Math.round(expected * 1000) / 10;
  return {
    timeClass,
    player1: p1,
    player2: p2,
    metrics: compareMetrics(player1, player2),
    winLikelihood: { player1: percent, player2: Math.round((100 - percent) * 10) / 10 },
    winner: p1,
  };
}

// Demo game history (like the backend DEV mock): 60 games a month, one every 5 hours from the
// 1st of the month, cycling through time classes and results.
const HISTORY_CLASSES: TimeClass[] = ['blitz', 'bullet', 'rapid', 'blitz', 'daily', 'bullet'];
const HISTORY_RESULTS: GameResult[] = ['win', 'win', 'loss', 'draw', 'win', 'loss', 'loss'];
const HISTORY_TIME_CONTROLS: Record<TimeClass, string> = {
  bullet: '1 min',
  blitz: '3 min + 2 s',
  rapid: '10 min',
  daily: '1 day / move',
};
const HISTORY_GAMES_PER_MONTH = 60;

function mockMonthGames(
  username: string,
  archive: { year: number; month: number },
): GameListItem[] {
  const ratings: Record<TimeClass, number> = {
    bullet: 1450,
    blitz: 1520,
    rapid: 1580,
    daily: 1490,
  };
  const start = Date.UTC(archive.year, archive.month - 1, 1, 9, 0) / 1000;
  const prefix = `${archive.year}${String(archive.month).padStart(2, '0')}`;
  return Array.from({ length: HISTORY_GAMES_PER_MONTH }, (_, index) => {
    const timeClass = HISTORY_CLASSES[index % HISTORY_CLASSES.length] ?? 'blitz';
    const result = HISTORY_RESULTS[index % HISTORY_RESULTS.length] ?? 'win';
    ratings[timeClass] += result === 'win' ? 8 : result === 'loss' ? -8 : 0;
    const rating = ratings[timeClass];
    const opponentRating = rating + ((index * 37) % 120) - 60;
    const endTime = start + index * 5 * 60 * 60;
    const id = `${prefix}${String(index + 1).padStart(3, '0')}`;
    const white = index % 2 === 0;
    return {
      id,
      url: `https://www.chess.com/game/${timeClass === 'daily' ? 'daily' : 'live'}/${id}`,
      timeClass,
      timeControl: HISTORY_TIME_CONTROLS[timeClass],
      endTime,
      date: formatDay(new Date(endTime * 1000)),
      dateTime: formatUtc(endTime),
      rated: true,
      rules: 'chess',
      result,
      player: { username, rating, color: white ? 'white' : 'black' },
      opponent: {
        username: `mock_opponent_${(index % 5) + 1}`,
        rating: opponentRating,
        color: white ? 'black' : 'white',
      },
      averageRating: (rating + opponentRating) / 2,
      archive,
    };
  });
}

/** Demo game history list: filtered, sorted and paged like the real endpoint. */
export async function mockGetGameHistory(
  username: string,
  filters: GameHistoryFilters = {},
): Promise<GameHistoryPage> {
  await mockDelay();
  ensureAvailable(username);
  const pageSize = filters.pageSize ?? 50;
  const page = filters.page ?? 1;
  if (username === 'nogames') {
    return {
      archive: null,
      items: [],
      pageSize,
      totalGames: 0,
      totalPages: 0,
      page,
      hasNext: false,
    };
  }
  const archive = filters.archive ?? { year: 2026, month: 11 };
  const needle = filters.opponent?.trim().toLowerCase() ?? '';
  const byClass = mockMonthGames(username, archive).filter(
      (game) =>
          (!filters.timeClass || game.timeClass === filters.timeClass) &&
          (!needle || game.opponent.username.toLowerCase().includes(needle)),
  );
  const key = (game: GameListItem) =>
    filters.sortBy === 'avgRating' ? game.averageRating : game.endTime;
  const direction = filters.sortOrder === 'asc' ? 1 : -1;
  const sorted = [...byClass].sort(
    (a, b) => (key(a) - key(b) || a.endTime - b.endTime) * direction,
  );
  const totalPages = Math.ceil(sorted.length / pageSize);
  return {
    archive,
    items: sorted.slice((page - 1) * pageSize, page * pageSize),
    pageSize,
    totalGames: sorted.length,
    totalPages,
    page,
    hasNext: page < totalPages,
  };
}

// Static browser fixtures make it easy to replace the mock with a real API client later.
export const mockMetadata = { sample: true, asOf: currentUtc } as const;
