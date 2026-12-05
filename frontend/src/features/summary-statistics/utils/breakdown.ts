import type { GameResult, RatingPoint, ResultCounts } from '@/types/chess.ts';

/** Every game of a period with a result, oldest first (the rating history from the API). */
type Game = RatingPoint & { result: GameResult };
const withResults = (points: RatingPoint[]): Game[] =>
    points.filter((point): point is Game => point.result !== undefined);

// --- Streaks and tilt ----------------------------------------------------------------------

export type Streaks = {
    longestWin: number;
    longestLoss: number;
    current: { result: GameResult; length: number } | null; // the run the period ended on
    // Win rate (whole percent) in the game right after a loss / a win; null: no such games
    afterLoss: { games: number; winRate: number } | null;
    afterWin: { games: number; winRate: number } | null;
};

/**
 * The longest run of wins and of losses (a draw ends both), the run the period ends on, and
 * how the next game went after a loss and after a win: tilt shows as a lower win rate after
 * a loss.
 */
export function streaks(points: RatingPoint[]): Streaks {
    const games = withResults(points);
    let longestWin = 0;
    let longestLoss = 0;
    let run = 0;
    games.forEach((game, index) => {
        run = index > 0 && games[index - 1]?.result === game.result ? run + 1 : 1;
        if (game.result === 'win') longestWin = Math.max(longestWin, run);
        if (game.result === 'loss') longestLoss = Math.max(longestLoss, run);
    });
    const last = games.at(-1);
    return {
        longestWin,
        longestLoss,
        current: last ? { result: last.result, length: run } : null,
        afterLoss: nextGames(games, 'loss'),
        afterWin: nextGames(games, 'win'),
    };
}

function nextGames(games: Game[], after: GameResult): Streaks['afterLoss'] {
    const next = games.filter((_, index) => index > 0 && games[index - 1]?.result === after);
    if (next.length === 0) return null;
    const wins = next.filter((game) => game.result === 'win').length;
    return { games: next.length, winRate: Math.round((wins / next.length) * 100) };
}

// --- Rating change day by day --------------------------------------------------------------

/** One calendar day ("2026-11-02"): its net rating change, its games and the rating it closed on. */
export type DailyChange = ResultCounts & {
    day: string;
    change: number;
    games: number;
    rating: number; // after the day's last game (a day off: the rating it was left at)
};

function count(day: DailyChange, result: GameResult | undefined): void {
    day.games += 1;
    if (result === 'win') day.wins += 1;
    else if (result === 'draw') day.draws += 1;
    else if (result === 'loss') day.losses += 1;
}

/**
 * The net rating change of each day with games (the viewer's calendar days), oldest first:
 * the rating after the day's last game minus the rating before its first. The period starts
 * from `start` (the rating before the first game, when known), else from the first game.
 */
export function dailyChanges(points: RatingPoint[], start: number | null): DailyChange[] {
    const days: DailyChange[] = [];
    // The rating each day starts from: the period's start, then each day's closing rating.
    let opening = start ?? points[0]?.rating ?? 0;
    for (const point of points) {
        const day = localDay(point.date);
        const today = days.at(-1);
        if (today?.day === day) {
            count(today, point.result);
            today.change = point.rating - opening;
            today.rating = point.rating;
        } else {
            if (today) opening += today.change;
            const next: DailyChange = {
                day,
                change: point.rating - opening,
                games: 0,
                wins: 0,
                draws: 0,
                losses: 0,
                rating: point.rating,
            };
            count(next, point.result);
            days.push(next);
        }
    }
    return days;
}

/**
 * Every calendar day from the first day with games to the last, oldest first: a day without
 * games is in the row too (change 0, games 0), so the bars stand on an even time axis.
 */
export function everyDay(days: DailyChange[], from?: string, to?: string): DailyChange[] {
    const first = days[0];
    const last = days.at(-1);
    if (!first || !last) return [];
    const byDay = new Map(days.map((day) => [day.day, day]));
    const all: DailyChange[] = [];
    let rating = first.rating - first.change;
    for (
        let date = new Date(`${from ?? first.day}T12:00:00Z`);
        date <= new Date(`${to ?? last.day}T12:00:00Z`);
        date.setUTCDate(date.getUTCDate() + 1)
    ) {
        const day = date.toISOString().slice(0, 10);
        const played = byDay.get(day);
        if (played) rating = played.rating;
        all.push(played ?? { day, change: 0, games: 0, wins: 0, draws: 0, losses: 0, rating });
    }
    return all;
}

export function calendarWindow(count: number, end: string): { from: string; to: string } {
    const date = new Date(`${end}T12:00:00Z`);
    date.setUTCDate(date.getUTCDate() - (count - 1));
    return { from: date.toISOString().slice(0, 10), to: end };
}

/** Monday first, as a week reads in most of the world. */
export const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;

/** The day of the week of a calendar day, Monday 0 to Sunday 6 (for week ticks and weekends). */
export function weekday(day: string): number {
    return (new Date(`${day}T12:00:00Z`).getUTCDay() + 6) % 7;
}

/** A round top for a scale holding `value` (the axis of the daily bars), with a whole half:
 *  7 -> 10, 34 -> 40, 61 -> 80. */
export function niceLimit(value: number): number {
    const steps = [10, 20, 30, 40, 50, 60, 80, 100, 150, 200, 300, 400, 500];
    return steps.find((step) => step >= value) ?? Math.ceil(value / 100) * 100;
}

/** The calendar day of an ISO date-time in the viewer's time zone ("YYYY-MM-DD"). */
function localDay(iso: string): string {
    if (!iso.includes('T')) return iso.slice(0, 10);
    const date = new Date(iso);
    const pad = (value: number) => String(value).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

// --- How games ended -----------------------------------------------------------------------

const ENDINGS: Record<string, string> = {
    checkmated: 'Checkmate',
    resigned: 'Resignation',
    timeout: 'On time',
    abandoned: 'Abandoned',
    agreed: 'Agreement',
    repetition: 'Repetition',
    stalemate: 'Stalemate',
    insufficient: 'Insufficient material',
    '50move': '50-move rule',
    timevsinsufficient: 'Time vs insufficient material',
};

/** A Chess.com result code in words: "timeout" -> "On time". */
export const endingLabel = (code: string): string => ENDINGS[code] ?? code;

export type EndingShare = { code: string; label: string; games: number; percent: number };

/** The endings of one result, most common first, with their share in whole percent. */
export function endingShares(endings: Record<string, number>): EndingShare[] {
    const total = Object.values(endings).reduce((sum, games) => sum + games, 0);
    return Object.entries(endings)
        .filter(([, games]) => games > 0)
        .sort(([, a], [, b]) => b - a)
        .map(([code, games]) => ({
            code,
            label: endingLabel(code),
            games,
            percent: Math.round((games / total) * 100),
        }));
}

/** Win rate of a set of results, whole percent; 0 without games. */
export function winRate({ wins, draws, losses }: ResultCounts): number {
    const games = wins + draws + losses;
    return games === 0 ? 0 : Math.round((wins / games) * 100);
}


export type Granularity = 'day' | 'week' | 'month';
/** A bar of the chart: one day, or a week / month of them summed. `day` is its first day. */
export type ChangeBucket = DailyChange & { to: string; days: number };

export const granularityFor = (days: number): Granularity =>
    days <= 45 ? 'day' : days <= 200 ? 'week' : 'month';

const mondayOf = (day: string) => {
    const date = new Date(`${day}T12:00:00Z`);
    date.setUTCDate(date.getUTCDate() - weekday(day));
    return date.toISOString().slice(0, 10);
};

/** Sums consecutive days (from `everyDay`) into calendar weeks or months. */
export function bucketDays(days: DailyChange[], by: Granularity): ChangeBucket[] {
    if (by === 'day') return days.map((day) => ({ ...day, to: day.day, days: 1 }));
    const keyOf = by === 'week' ? mondayOf : (day: string) => day.slice(0, 7);
    const buckets: ChangeBucket[] = [];
    let key = '';
    for (const day of days) {
        const current = buckets.at(-1);
        const next = keyOf(day.day);
        if (current && next === key) {
            current.change += day.change;
            current.games += day.games;
            current.wins += day.wins;
            current.draws += day.draws;
            current.losses += day.losses;
            current.rating = day.rating; // closing rating of the bucket
            current.to = day.day;
            current.days += 1;
        } else {
            key = next;
            buckets.push({ ...day, to: day.day, days: 1 });
        }
    }
    return buckets;
}
