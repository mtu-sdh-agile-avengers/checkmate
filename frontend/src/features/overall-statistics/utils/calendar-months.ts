import type { MonthlyRating } from '@/types/chess';

/** "2026-11" -> the month after it, "2026-12"; "2026-12" -> "2027-01". */
export function nextMonth(month: string): string {
    const [year = 2000, number = 1] = month.split('-').map(Number);
    const date = new Date(Date.UTC(year, number, 1)); // month is 1-based, Date.UTC 0-based: + 1
    return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
}

/**
 * Every calendar month from the first month with a rating to the last month given, oldest
 * first. Chess.com only lists months with games (of any time class), and a month can have none
 * of this one: such months are filled in without a rating and without games, so the chart's
 * time axis is even and a break in play shows as a break, not as two months side by side.
 */
export function calendarMonths(months: MonthlyRating[]): MonthlyRating[] {
    const firstRated = months.find((month) => month.rating !== null);
    const last = months.at(-1);
    if (!firstRated || !last) return [];
    const byMonth = new Map(months.map((month) => [month.month, month]));
    const all: MonthlyRating[] = [];
    for (let month = firstRated.month; month <= last.month; month = nextMonth(month)) {
        all.push(
            byMonth.get(month) ?? { month, rating: null, results: { wins: 0, draws: 0, losses: 0 } },
        );
    }
    return all;
}
