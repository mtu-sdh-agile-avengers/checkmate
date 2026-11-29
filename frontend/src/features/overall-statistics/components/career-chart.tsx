import { useState, type PointerEvent } from 'react';
import { monthGames } from '@/features/overall-statistics/utils/career-highlights';
import type { MonthlyRating } from '@/types/chess';
import { niceTicks } from '@/utils/chart-axis';
import { formatNumber, signedNumber } from '@/utils/format';
import { ChartTooltip } from '@/components/ui/chart-tooltip';
import './career-chart.css';

type Rated = MonthlyRating & { rating: number; index: number };

/** "2026-03" -> "Mar 2026"; short: "Mar". */
const monthText = (month: string, short = false) =>
    new Date(`${month}-01T00:00:00Z`).toLocaleDateString('en-US', {
        month: 'short',
        ...(short ? {} : { year: 'numeric' }),
        timeZone: 'UTC',
    });

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "Jun 1, 2025" (how the API client formats a day, see formatDay) -> "2025-06"; null if unreadable. */
function monthOfDay(day: string | null): string | null {
    const match = day?.match(/^([A-Z][a-z]{2}) \d{1,2}, (\d{4})$/);
    const number = match ? MONTHS.indexOf(match[1]!) + 1 : 0;
    return match && number > 0 ? `${match[2]}-${String(number).padStart(2, '0')}` : null;
}

/** How many steps the rating scale aims for: a line about every 100-200 points on a career. */
const TICK_TARGET = 10;

/** A label near the left or right edge of the plot is anchored there, so it stays inside. */
const edgeOf = (x: number) => (x > 82 ? 'end' : x < 18 ? 'start' : undefined);

/**
 * The rating over the whole career, a month at a time: a line chart like the Recent channel's,
 * on an even calendar axis (one step per month, from the first month with games to the latest).
 * The line joins the rating at the end of each month; across months without games of this time
 * class it is dashed (nothing was played, the rating stood still). On the line: the peak and the
 * low, the best and the worst month (their climb or fall drawn heavier), and on the floor of the
 * plot the busiest month; a dashed rule marks the all-time peak from Chess.com (reached during a
 * month, so it can be above every month's end). Pointing at the plot reads the nearest month on
 * the same ink sticker as the Recent chart.
 *
 * `months`: every calendar month, oldest first (see calendarMonths).
 */
export function CareerChart({months, peak, peakDate = null}: {
    months: MonthlyRating[];
    peak: number | null;
    peakDate?: string | null;
}) {
    const [active, setActive] = useState<number | null>(null);
    const rated: Rated[] = months.flatMap((month, index) =>
        month.rating === null ? [] : [{ ...month, rating: month.rating, index }],
    );
    const first = rated[0];
    const last = rated.at(-1);
    if (!first || !last) return <p className="empty-copy">No rating history available.</p>;

    // The month the all-time peak was reached in, when it is one of the months shown.
    const peakMonth = monthOfDay(peakDate);
    const peakIndex = peak === null || peakMonth === null ? -1 : months.findIndex((m) => m.month === peakMonth);
    const peakShown = peak !== null && peakIndex >= 0;

    // --- Scales ---------------------------------------------------------------------------------
    const ratings = rated.map((month) => month.rating);
    const low = Math.min(...ratings);
    const high = Math.max(...ratings, peakShown ? peak : -Infinity);
    const pad = Math.max(5, (high - low) * 0.16); // room for the labels above and under the line
    // About ten steps on the scale (niceTicks rounds the step to 1, 2 or 5 × 10^n).
    const ticks = niceTicks(low - pad, high + pad, TICK_TARGET);
    const bottom = ticks[0] ?? low;
    const top = ticks.at(-1) ?? high;
    const yOf = (rating: number) => ((top - rating) / Math.max(1, top - bottom)) * 100; // % from the top

    // % from the left: the first month on the left edge, the latest on the right edge.
    const xOf = (index: number) => (months.length === 1 ? 50 : (index / (months.length - 1)) * 100);

    // The rating standing in a month: its own, or (no games) the one it was left at before.
    const standingAt = (index: number) => [...rated].reverse().find((m) => m.index <= index) ?? first;

    // Where the line is in the peak's month: when the peak is above it, a dashed stem joins them.
    const peakBase = peakShown ? standingAt(peakIndex).rating : null;
    const peakFloats = peakShown && peakBase !== null && peak > peakBase;

    // --- The line: solid between neighbouring months, dashed across months without games ----------
    const segment = (a: Rated, b: Rated) =>
        `M${xOf(a.index)},${yOf(a.rating)} L${xOf(b.index)},${yOf(b.rating)}`;
    const solid: string[] = [];
    const dashed: string[] = [];
    rated.slice(1).forEach((month, k) => {
        const before = rated[k]!;
        (month.index === before.index + 1 ? solid : dashed).push(segment(before, month));
    });

    const highest = Math.max(...ratings);

    // --- Time axis: a year at each January (the first month too); a short history, every month ---
    const short = months.length <= 15;
    const yearStep = Math.max(1, Math.ceil(months.length / 12 / 12)); // over 12 years: every 2nd year…
    const labelled = months.map((month, index) => {
        if (short) return monthText(month.month, true);
        if (index === 0)
            return months.slice(1, 5).some((m) => m.month.endsWith('-01')) ? '' : monthText(month.month);
        if (!month.month.endsWith('-01')) return '';
        return Number(month.month.slice(0, 4)) % yearStep === 0 ? month.month.slice(0, 4) : '';
    });

    // --- Reading a month -------------------------------------------------------------------------
    const shown = active === null ? null : months[active];
    const shownAt = active === null ? null : standingAt(active);
    const previous = active === null ? undefined : [...rated].reverse().find((m) => m.index < active);

    /** Pointing anywhere over the plot picks the nearest month. */
    function point(event: PointerEvent<HTMLDivElement>) {
        const box = event.currentTarget.getBoundingClientRect();
        if (box.width === 0) return;
        const share = (event.clientX - box.left) / box.width;
        setActive(Math.min(months.length - 1, Math.max(0, Math.round(share * (months.length - 1)))));
    }

    return (
        <div className="career-chart">
            <div
                className="career-chart__frame"
                role="img"
                aria-label={`Rating at the end of each month, ${monthText(months[0]!.month)} to ${monthText(months.at(-1)!.month)}: from ${formatNumber(first.rating)} to ${formatNumber(last.rating)}, highest ${formatNumber(highest)}${peakShown ? `; all-time peak ${formatNumber(peak)} in ${monthText(peakMonth!)}` : ''}`}
            >
                <div className="career-chart__scale" aria-hidden="true">
                    {ticks.map((tick) => (
                        <span key={tick} style={{ top: `${yOf(tick)}%` }}>
              {formatNumber(tick)}
            </span>
                    ))}
                </div>
                <div
                    className="career-chart__plot"
                    aria-hidden="true"
                    onPointerMove={point}
                    onPointerLeave={() => setActive(null)}
                >
                    {ticks.map((tick) => (
                        <i key={tick} className="career-chart__grid" style={{ top: `${yOf(tick)}%` }} />
                    ))}
                    <svg viewBox="0 0 100 100" preserveAspectRatio="none">
                        <path
                            className="career-chart__line"
                            d={solid.join(' ')}
                            vectorEffect="non-scaling-stroke"
                        />
                        <path
                            className="career-chart__line career-chart__line--gap"
                            d={dashed.join(' ')}
                            vectorEffect="non-scaling-stroke"
                        />
                    </svg>
                    {/* The all-time peak: a dot and its label above it. */}
                    {peakShown && (
                        <>
                            {/* Reached during the month, above its end: a dashed stem down to the line. */}
                            {peakFloats && peakBase !== null && (
                                <i
                                    className="career-chart__peak-stem"
                                    style={{
                                        left: `${xOf(peakIndex)}%`,
                                        top: `${yOf(peak)}%`,
                                        height: `${yOf(peakBase) - yOf(peak)}%`,
                                    }}
                                />
                            )}
                            <i
                                className="career-chart__dot"
                                data-kind="peak"
                                style={{ left: `${xOf(peakIndex)}%`, top: `${yOf(peak)}%` }}
                            />
                            <span
                                className="career-chart__mark"
                                data-kind="peak"
                                data-side="above"
                                data-edge={edgeOf(xOf(peakIndex))}
                                style={{ left: `${xOf(peakIndex)}%`, top: `${yOf(peak)}%` }}
                            >
                                Peak {formatNumber(peak)}
                            </span>
                        </>
                    )}
                    {shown && shownAt && active !== null && (
                        <>
                            {/* The same read-out as the Recent chart (components/ui/chart-tooltip). */}
                            <i className="rating-guide" style={{ left: `${xOf(active)}%` }} />
                            <i
                                className="rating-hover-dot"
                                style={{ left: `${xOf(active)}%`, top: `${yOf(shownAt.rating)}%` }}
                            />
                            <ChartTooltip
                                announce
                                place={xOf(active) > 50 ? 'left' : 'right'}
                                left={`${xOf(active)}%`}
                                top={`${yOf(shownAt.rating)}%`}
                                label={monthText(shown.month)}
                                value={
                                    shown.rating === null ? (
                                        formatNumber(shownAt.rating)
                                    ) : (
                                        <>
                                            {formatNumber(shown.rating)}
                                            {previous && <small>{signedNumber(shown.rating - previous.rating)}</small>}
                                        </>
                                    )
                                }
                                details={
                                    shown.rating === null
                                        ? ['No games this month']
                                        : [
                                            `${formatNumber(monthGames(shown))} games · ${shown.results.wins} W · ${shown.results.draws} D · ${shown.results.losses} L`,
                                        ]
                                }
                            />
                        </>
                    )}
                </div>
                <ol className="career-chart__months" aria-hidden="true">
                    {months.map((month, index) =>
                        labelled[index] ? (
                            <li
                                key={month.month}
                                style={{ left: `${xOf(index)}%` }}
                                data-edge={index === 0 ? 'start' : index === months.length - 1 ? 'end' : undefined}
                            >
                                {labelled[index]}
                            </li>
                        ) : null,
                    )}
                </ol>
            </div>
            <ul className="career-chart__key" aria-hidden="true">
                <li>
                    <i data-key="line" /> Rating at month end
                </li>
                <li>
                    <i data-key="gap" /> No games that month
                </li>
                {peakShown && (
                    <li>
                        <i data-key="peak" /> All-time peak (reached during the month)
                    </li>
                )}
            </ul>
        </div>
    );
}
