import type { MonthlyRating } from '@/types/chess';

export const monthGames = ({ results }: MonthlyRating) =>
    results.wins + results.draws + results.losses;

/** A month's change: its rating at the end minus the rating at the end of the month before it
 *  with games (the months between had none, so the rating stood still). */
export type MonthChange = { month: string; change: number };

export type CareerHighlights = {
    change: number; // first month-end to the last
    best: MonthChange; // the biggest climb in one month
    worst: MonthChange; // the biggest fall in one month
    busiest: { month: string; games: number }; // the most games in one month
};

/**
 * What the career's months stand out for: the climb over all of them, the best and the worst
 * month (by the change of the rating) and the busiest month (by games). Shown in figures under
 * the chart and marked on it, from this one place so the two always agree. Null with fewer than
 * two months with a rating: there is no change to speak of.
 */
export function careerHighlights(months: MonthlyRating[]): CareerHighlights | null {
    const rated = months.filter(
        (month): month is MonthlyRating & { rating: number } => month.rating !== null,
    );
    if (rated.length < 2) return null;
    const steps: MonthChange[] = rated.slice(1).map((month, index) => ({
        month: month.month,
        change: month.rating - rated[index]!.rating,
    }));
    const busiest = months.reduce((a, b) => (monthGames(b) > monthGames(a) ? b : a));
    return {
        change: rated[rated.length - 1]!.rating - rated[0]!.rating,
        best: steps.reduce((a, b) => (b.change > a.change ? b : a)),
        worst: steps.reduce((a, b) => (b.change < a.change ? b : a)),
        busiest: { month: busiest.month, games: monthGames(busiest) },
    };
}
