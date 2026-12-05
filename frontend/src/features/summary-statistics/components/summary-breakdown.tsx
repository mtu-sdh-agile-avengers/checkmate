import { KingIcon } from '@/components/ui/king-icon';
import type {RatingPoint, ResultCounts, SummaryInsights, TimeFrame} from '@/types/chess';
import { useId, useState, type CSSProperties, type MouseEvent, type ReactNode } from 'react';
import {
    bucketDays,
    calendarWindow,
    dailyChanges,
    endingShares,
    everyDay,
    granularityFor,
    niceLimit,
    streaks,
    WEEKDAYS,
    weekday,
    winRate,
    type ChangeBucket,
    type DailyChange,
} from '@/features/summary-statistics/utils/breakdown';
import { formatNumber, signedNumber } from '@/utils/format';
import './summary-breakdown.css';
import { ChartTooltip, type TooltipData } from '@/components/ui/chart-tooltip';
import { tooltipAbove } from '@/components/ui/chart-tooltip-position';

/**
 * The Breakdown view of the Recent channel: the period's games taken apart. From the API's
 * insights: results with each colour and how games ended. From the games themselves (the
 * rating history, each with its result): streaks and tilt, and the rating change day by day.
 */
export function SummaryBreakdown({insights, history, change, timeFrame}: {
    insights: SummaryInsights | null;
    history: RatingPoint[];
    change: number | null;
    timeFrame: TimeFrame;
}) {
    return (
        <div className="summary-breakdown">
            {insights && <ColorPanel byColor={insights.byColor} />}
            {insights && <EndingsPanel endings={insights.endings} />}
            <StreaksPanel history={history} />
            <DailyChangePanel history={history} change={change} timeFrame={timeFrame} />
        </div>
    );
}

/** A panel of the breakdown: a small heading, a one-line finding, the picture. */
function BreakdownPanel({title, finding, className = '', children}: {
    title: string;
    finding?: ReactNode;
    className?: string;
    children: ReactNode;
}) {
    const id = useId();
    return (
        <section className={`panel breakdown-panel ${className}`.trim()} aria-labelledby={id}>
            <h3 id={id}>{title}</h3>
            {finding && <p className="breakdown-finding">{finding}</p>}
            {children}
        </section>
    );
}

// --- White and black -----------------------------------------------------------------------

/** Points per game in whole percent: a win 1, a draw ½ (chess's own measure of a result). */
const scorePercent = ({ wins, draws, losses }: ResultCounts) => {
    const games = wins + draws + losses;
    return games === 0 ? 0 : Math.round(((wins + draws / 2) / games) * 100);
};

/** Each colour side by side: its win rate in large type, its results as a bar, the details. */
function ColorPanel({ byColor }: { byColor: SummaryInsights['byColor'] }) {
    const white = winRate(byColor.white);
    const black = winRate(byColor.black);
    const gap = white - black;
    const finding =
        Math.abs(gap) < 5
            ? 'About the same with either colour.'
            : `${Math.abs(gap)} points better with ${gap > 0 ? 'white' : 'black'}.`;
    return (
        <BreakdownPanel title="White and black" className="color-panel" finding={finding}>
            <div className="color-results">
                <ColorSide color="white" results={byColor.white} />
                <ColorSide color="black" results={byColor.black} />
            </div>
        </BreakdownPanel>
    );
}

function ColorSide({ color, results }: { color: 'white' | 'black'; results: ResultCounts }) {
    const games = results.wins + results.draws + results.losses;
    const share = (count: number) => (games ? (count / games) * 100 : 0);
    const name = color === 'white' ? 'White' : 'Black';
    const [tip, setTip] = useState<TooltipData | null>(null);
    const parts = [
        ['Won', results.wins],
        ['Drawn', results.draws],
        ['Lost', results.losses],
    ] as const;
    return (
        <section className="color-side" aria-label={name} onMouseLeave={() => setTip(null)}>
            <span className="color-side__name">
                <KingIcon color={color} size={20} />
                {name} <small>· {gamesText(games)}</small>
            </span>
            <b className="color-side__rate">
                {winRate(results)}% <small>won</small>
            </b>
            <span
                className="outcome-bar"
                role="img"
                aria-label={`${name}: ${results.wins} wins, ${results.draws} draws, ${results.losses} losses`}
            >
                {parts.map(([part, count]) => (
                    <span
                        key={part}
                        style={{ width: `${share(count)}%` }}
                        onMouseEnter={(event) =>
                            setTip({
                                ...tooltipAbove(event.currentTarget, event.currentTarget.closest('.color-side')),
                                label: `${name} · ${part}`,
                                value: `${Math.round(share(count))}%`,
                                details: [gamesText(count)],
                            })
                        }
                    />
                ))}
            </span>
            <dl className="color-side__details">
                <div>
                    <dt>Won</dt>
                    <dd>{results.wins}</dd>
                </div>
                <div>
                    <dt>Drawn</dt>
                    <dd>{results.draws}</dd>
                </div>
                <div>
                    <dt>Lost</dt>
                    <dd>{results.losses}</dd>
                </div>
                <div>
                    <dt>Score</dt>
                    <dd>{scorePercent(results)}%</dd>
                </div>
            </dl>
            {tip && <ChartTooltip {...tip} />}
        </section>
    );
}

// --- How games ended -----------------------------------------------------------------------

/**
 * Wins, losses and draws, a bar each, split by how the games ended: the most common way first
 * and darkest. Under each bar its parts in words, so no label is cut short.
 */
function EndingsPanel({ endings }: { endings: SummaryInsights['endings'] }) {
    const losses = endingShares(endings.losses);
    const timeouts = losses.find((ending) => ending.code === 'timeout');
    const finding = timeouts
        ? `${timeouts.percent}% of losses on time.`
        : losses[0]
            ? `Most losses by ${losses[0].label.toLowerCase()}.`
            : 'No losses in this period.';
    return (
        <BreakdownPanel title="How games ended" className="endings-panel" finding={finding}>
            <div className="endings">
                <EndingBar title="Wins" shares={endingShares(endings.wins)} />
                <EndingBar title="Losses" shares={losses} />
                <EndingBar title="Draws" shares={endingShares(endings.draws)} />
            </div>
        </BreakdownPanel>
    );
}

function EndingBar({ title, shares }: { title: string; shares: ReturnType<typeof endingShares> }) {
    const [tip, setTip] = useState<TooltipData | null>(null);
    const games = shares.reduce((sum, ending) => sum + ending.games, 0);
    return (
        <section className="ending" aria-label={title} onMouseLeave={() => setTip(null)}>
            <h4>
                {title} <small>· {games === 0 ? 'none' : gamesText(games)}</small>
            </h4>
            {games > 0 && (
                <>
                    <span
                        className="ending__bar"
                        role="img"
                        aria-label={shares.map((ending) => `${ending.label} ${ending.percent}%`).join(', ')}
                    >
                        {shares.map((ending, rank) => (
                            <i
                                key={ending.code}
                                data-rank={Math.min(rank, 4)}
                                style={{ width: `${(ending.games / games) * 100}%` }}
                                onMouseEnter={(event) =>
                                    setTip({
                                        ...tooltipAbove(event.currentTarget, event.currentTarget.closest('.ending')),
                                        label: `${title} · ${ending.label}`,
                                        value: `${ending.percent}%`,
                                        details: [gamesText(ending.games)],
                                    })
                                }
                            />
                        ))}
                    </span>
                    <ul className="ending__key" aria-hidden="true">
                        {shares.map((ending, rank) => (
                            <li key={ending.code}>
                                <i data-rank={Math.min(rank, 4)} />
                                {ending.label} <b>{ending.percent}%</b>
                            </li>
                        ))}
                    </ul>
                </>
            )}
            {tip && <ChartTooltip {...tip} />}
        </section>
    );
}

// --- Streaks and tilt ----------------------------------------------------------------------

function StreaksPanel({ history }: { history: RatingPoint[] }) {
    const found = streaks(history);
    if (!found.current) return null;
    const { afterLoss, afterWin } = found;
    const tilt =
        afterLoss && afterWin && afterLoss.games >= 3
            ? afterWin.winRate - afterLoss.winRate >= 10
                ? 'Wins less often right after a loss: a sign of tilt.'
                : 'A loss does not throw the next game off.'
            : undefined;
    const runName = { win: 'win', loss: 'loss', draw: 'draw' }[found.current.result];
    return (
        <BreakdownPanel title="Streaks and tilt" className="streaks-panel" finding={tilt}>
            <dl className="streaks">
                <Streak label="Longest winning streak" value={found.longestWin} unit="wins" />
                <Streak label="Longest losing streak" value={found.longestLoss} unit="losses" />
                <Streak
                    label="Ended the period on"
                    value={found.current.length}
                    unit={`${runName}${found.current.length === 1 ? '' : runName === 'loss' ? 'es' : 's'}`}
                />
                <div>
                    <dt>After a loss</dt>
                    <dd>
                        <b>{afterLoss ? `${afterLoss.winRate}%` : '—'}</b> wins
                        {afterWin && <small> (after a win {afterWin.winRate}%)</small>}
                    </dd>
                </div>
            </dl>
        </BreakdownPanel>
    );
}

function Streak({ label, value, unit }: { label: string; value: number; unit: string }) {
    return (
        <div>
            <dt>{label}</dt>
            <dd>
                <b>{value}</b> {unit}
            </dd>
        </div>
    );
}

/** "3 W · 1 D · 2 L" */
const record = ({ wins, draws, losses }: ResultCounts) => `${wins} W · ${draws} D · ${losses} L`;
const gamesText = (games: number) => `${games} ${games === 1 ? 'game' : 'games'}`;

/** A first or last date is written only this many bars or more away from a Monday's. */
const LABEL_GAP = 5;

/** Up to this many days every bar has its own date under it; beyond it only the Mondays do. */
const LABEL_EVERY_DAY_UP_TO = 31;

// Above this many days Mondays are too many to date: only the first of each month is labeled.
const LABEL_BY_MONTH_ABOVE = 100;

// Above this many days a bar is thinner than 3px: the chart packs them instead of overflowing.
const DENSE_ABOVE = 150;

// --- Rating change day by day ----------------------------------------------------------------

/**
 * A bar per calendar day from the first day with games to the last: up bars above the zero
 * line, down bars under it, an empty slot for a day off, weekends shaded. A scale with half
 * steps on the left, a tick under every Monday, the best and worst bars labelled, and a card
 * with the day's games and closing rating under the pointer.
 */
function DailyChangePanel({ history, change, timeFrame }: { history: RatingPoint[]; change: number | null, timeFrame: TimeFrame }) {
    const [tip, setTip] = useState<TooltipData | null>(null);
    const last = history.at(-1);
    const all = dailyChanges(history, last && change !== null ? last.rating - change : null);
    const lastDay = all.at(-1)?.day;
    const span = timeFrame !== 'all' && lastDay ? calendarWindow(Number(timeFrame), lastDay) : null;
    const played = span ? all.filter((day) => day.day >= span.from && day.day <= span.to) : all;
    if (played.length < 2) return null;
    // The axis starts at the first day with games, not at the start of the period: a player
    // who began playing a month ago gets a month of bars, not a year of hatching.
    const days = everyDay(played, played[0]!.day, span?.to);

    // --- What is drawn: a bar per day, or per week / month for long periods ---
    const by = granularityFor(days.length);
    const bars = bucketDays(days, by);
    const withGames = bars.filter((bar) => bar.games > 0);
    // A quarter of headroom over the longest bar: room for its label inside the plot.
    const limit = niceLimit(Math.max(...withGames.map((bar) => Math.abs(bar.change))) * 1.25);
    const bestBar = withGames.reduce((a, b) => (b.change > a.change ? b : a));
    const worstBar = withGames.reduce((a, b) => (b.change < a.change ? b : a));
    const labelEveryBar = by === 'day' && bars.length <= LABEL_EVERY_DAY_UP_TO;

    // --- The summary under the chart: always by days, whatever the bars are ---
    const net = played.reduce((sum, day) => sum + day.change, 0);
    const best = played.reduce((a, b) => (b.change > a.change ? b : a));
    const worst = played.reduce((a, b) => (b.change < a.change ? b : a));
    const up = played.filter((day) => day.change > 0).length;
    const down = played.filter((day) => day.change < 0).length;
    const scale = [limit, limit / 2, 0, -limit / 2, -limit];

    const monthStarts = days.some((day, index) => index > 0 && dayOfMonth(day.day) === 1);

    function point(event: MouseEvent<HTMLLIElement>, bar: ChangeBucket) {
        setTip({
            ...tooltipAbove(event.currentTarget, event.currentTarget.closest('.daily-plot')),
            label: by === 'day' ? `${weekdayName(bar.day)} ${dayName(bar.day)}` : `${dayName(bar.day)} – ${dayName(bar.to)}`,
            value: bar.games === 0 ? formatNumber(bar.rating) : `${signedNumber(bar.change)} Elo`,
            details:
                bar.games === 0
                    ? ['No games']
                    : [`${gamesText(bar.games)} · ${record(bar)}`, `Closed at ${formatNumber(bar.rating)}`],
        });
    }

    return (
        <BreakdownPanel
            title={`Rating change by ${by}`}
            className="daily-panel"
            finding={`${net === 0 ? 'Even' : net > 0 ? `Up ${net}` : `Down ${-net}`} Elo, ${played.length} days with games, ${days.length - played.length} without.`}
        >
            {/* What the marks mean, before the chart. */}
            <ul className="daily-legend" aria-hidden="true">
                <li>
                    <i data-key="up" />
                    Rating went up that {by}
                </li>
                <li>
                    <i data-key="down" />
                    Went down
                </li>
                {labelEveryBar && (
                    <li>
                        <i data-key="weekend" />
                        Weekend
                    </li>
                )}
                <li>
                    <i data-key="off" />
                    No games
                </li>
            </ul>
            <div className="daily-chart">
                <div className="daily-chart__scale" aria-hidden="true">
                    <b className="daily-chart__unit">Elo</b>
                    { scale.map((value) => (
                        <span key={value}>{value === 0 ? '0' : signedNumber(value)}</span>
                    ))}
                </div>
                <div className="daily-plot" onMouseLeave={() => setTip(null)}>
                    {/* Grid lines at the scale's steps; the zero line in ink. */}
                    {scale.map((value, index) => (
                        <i
                            key={value}
                            className="daily-plot__line"
                            data-zero={value === 0 || undefined}
                            style={{ top: `${index * 25}%` } as CSSProperties}
                            aria-hidden="true"
                        />
                    ))}
                    <ol
                        className="daily-changes"
                        data-by={by}
                        data-dense={bars.length > DENSE_ABOVE || undefined}
                    >
                        {bars.map((bar) => {
                            const mark =
                                bar === bestBar && bar.change > 0 ? 'best' : bar === worstBar && bar.change < 0 ? 'worst' : undefined;
                            return (
                                <li
                                    key={bar.day}
                                    data-side={bar.games === 0 ? 'none' : bar.change >= 0 ? 'up' : 'down'}
                                    data-weekend={(labelEveryBar && weekday(bar.day) >= 5) || undefined}
                                    data-mark={mark}
                                    style={{ '--size': `${(Math.abs(bar.change) / limit) * 50}%` } as CSSProperties}
                                    onMouseEnter={(event) => point(event, bar)}
                                >
                                    <i className="daily-changes__tick" aria-hidden="true" />
                                    {mark && (
                                        <b className="daily-changes__value" aria-hidden="true">
                                            {signedNumber(bar.change)}
                                        </b>
                                    )}
                                    <span className="sr-only">
                                        {bar.games === 0
                                            ? `${dayName(bar.day)}: no games`
                                            : `${dayName(bar.day)}: ${signedNumber(bar.change)} Elo in ${gamesText(bar.games)}`}
                                    </span>
                                </li>
                            );
                        })}
                    </ol>
                    {tip && <ChartTooltip {...tip} />}
                </div>

                {/* The date axis: a short tick under every bar (one bar, one day), and under every Monday
              and the first and last day, its date. */}
                <ol
                    className="daily-ticks"
                    aria-hidden="true"
                    data-every={labelEveryBar || undefined}
                    data-dense={bars.length > DENSE_ABOVE || undefined}
                    data-months={monthStarts || undefined}
                >
                    {bars.map((bar, index) => {
                        // Weeks / months: the bar that holds the 1st of a month is named.
                        if (by !== 'day') {
                            // Months: every bar is named; the first one and each January also get the year ("Nov 25").
                            if (by === 'month') {
                                const withYear = index === 0 || bar.day.slice(5, 7) === '01';
                                return (
                                    <li key={bar.day} data-labelled>
                                        <span>
                                            {monthName(bar.day)}
                                            {withYear && ` ${bar.day.slice(2, 4)}`}
                                        </span>
                                    </li>
                                );
                            }
                            // Up to ~5 months of weeks: every week is dated by its first day ("14 Sept").
                            if (bars.length <= 22) {
                                return (
                                    <li key={bar.day} data-labelled>
                                        <span>{dayName(bar.day)}</span>
                                    </li>
                                );
                            }
                            const startsMonth = (b: ChangeBucket) =>
                                dayOfMonth(b.day) === 1 || b.day.slice(0, 7) !== b.to.slice(0, 7);
                            // The first bar is named only when no month starts in the next three.
                            const label = index === 0
                                ? !bars.slice(1, 4).some(startsMonth)
                                : startsMonth(bar);
                            return (
                                <li key={bar.day} data-labelled={label || undefined}>
                                    {label && <span>{monthName(bar.to)}</span>}
                                </li>
                            );
                        }

                        if (labelEveryBar) {
                            const newMonth = index > 0 && dayOfMonth(bar.day) === 1;
                            return (
                                <li
                                    key={bar.day}
                                    data-weekend={weekday(bar.day) >= 5 || undefined}
                                    data-month={newMonth || undefined}
                                >
                                    <span className="daily-ticks__date">{dayOfMonth(bar.day)}</span>
                                    <span className="daily-ticks__weekday">{weekdayName(bar.day).slice(0, 2)}</span>
                                    {newMonth && <span className="daily-ticks__month">{monthName(bar.day)}</span>}
                                </li>
                            );
                        }
                        // 32–120 days: Mondays dated; over ~3 months, the months.
                        const byMonth = days.length > LABEL_BY_MONTH_ABOVE;
                        const label = byMonth ? monthLabelled(days, index) : dateLabelled(days, index);
                        return (
                            <li key={bar.day} data-labelled={label || undefined}>
                                {label && (
                                    <span>{byMonth ? monthName(bar.day) : dayName(bar.day)}</span>
                                )}
                            </li>
                        );
                    })}
                </ol>
            </div>
            <dl className="daily-summary">
                <div>
                    <dt>Days up</dt>
                    <dd>{up}</dd>
                </div>
                <div>
                    <dt>Days down</dt>
                    <dd>{down}</dd>
                </div>
                <div>
                    <dt>Even</dt>
                    <dd>{played.length - up - down}</dd>
                </div>
                <div>
                    <dt>Days off</dt>
                    <dd>{days.length - played.length}</dd>
                </div>
                <div>
                    <dt>Best day</dt>
                    <dd>
                        {signedNumber(best.change)} <small>{dayName(best.day)}</small>
                    </dd>
                </div>
                <div>
                    <dt>Worst day</dt>
                    <dd>
                        {signedNumber(worst.change)} <small>{dayName(worst.day)}</small>
                    </dd>
                </div>
            </dl>
        </BreakdownPanel>
    );
}

/**
 * Whether a day's date is written under the axis: every Monday (the start of a week), and the
 * first and last day unless a Monday is too close to them (the labels would collide).
 */
function dateLabelled(days: DailyChange[], index: number): boolean {
    const day = days[index];
    if (!day) return false;
    if (weekday(day.day) === 0) return true;
    const near = (from: number, to: number) =>
        days.slice(Math.max(0, from), to).some((other) => weekday(other.day) === 0);
    if (index === 0) return !near(1, LABEL_GAP);
    if (index === days.length - 1) return !near(index - LABEL_GAP + 1, index);
    return false;
}

/** Long periods: the first of each month is dated; the first bar too, unless a month starts right after it. */
function monthLabelled(days: DailyChange[], index: number): boolean {
    const day = days[index];
    if (!day) return false;
    if (dayOfMonth(day.day) === 1) return true;
    if (index !== 0) return false;
    return !days.slice(1, 10).some((other) => dayOfMonth(other.day) === 1);
}

/** "2026-11-02" -> "Mon". */
const weekdayName = (day: string) => WEEKDAYS[weekday(day)] ?? '';

/** "2026-11-02" -> "2 Nov". */
const dayName = (day: string) =>
    new Date(`${day}T12:00:00Z`).toLocaleDateString('en-GB', {
        day: 'numeric',
        month: 'short',
        timeZone: 'UTC',
    });

/** "2026-11-02" -> 2. */
const dayOfMonth = (day: string) => Number(day.slice(8, 10));

/** "2026-11-02" -> "Nov". */
const monthName = (day: string) =>
    new Date(`${day}T12:00:00Z`).toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC' });
