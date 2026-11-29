import type { GameArchive } from '@/types/chess';

/** How many months `a` is after `b` (negative when it is before). */
export const compareMonths = (a: GameArchive, b: GameArchive): number =>
  (a.year - b.year) * 12 + (a.month - b.month);

export const sameMonth = (a?: GameArchive | null, b?: GameArchive | null): boolean =>
  a?.year === b?.year && a?.month === b?.month;

export const previousMonth = ({ year, month }: GameArchive): GameArchive =>
  month === 1 ? { year: year - 1, month: 12 } : { year, month: month - 1 };

export const nextMonth = ({ year, month }: GameArchive): GameArchive =>
  month === 12 ? { year: year + 1, month: 1 } : { year, month: month + 1 };

/** The first month Chess.com has archives for (the site opened in 2007; the API's lower bound). */
export const CHESS_COM_FIRST_MONTH: GameArchive = { year: 2007, month: 1 };

/** The month (UTC) of a moment given in Unix seconds, e.g. the day a player joined. */
export const monthOf = (unixSeconds: number): GameArchive => {
    const date = new Date(unixSeconds * 1000);
    return { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1 };
};

/** `month`, moved inside first..last if it is outside. */
export const clampMonth = (
    month: GameArchive,
    first: GameArchive,
    last: GameArchive,
): GameArchive =>
    compareMonths(month, first) < 0 ? first : compareMonths(month, last) > 0 ? last : month;

/** The years from `last` back to `first`, newest first: the year picker's options. */
export const yearsBetween = (first: GameArchive, last: GameArchive): number[] =>
    Array.from({ length: last.year - first.year + 1 }, (_, index) => last.year - index);

/** The months (1–12) of `year` that lie inside first..last: the month picker's options. */
export const monthsOfYear = (year: number, first: GameArchive, last: GameArchive): number[] =>
    Array.from({ length: 12 }, (_, index) => index + 1).filter(
        (month) =>
            compareMonths({ year, month }, first) >= 0 && compareMonths({ year, month }, last) <= 0,
    );
