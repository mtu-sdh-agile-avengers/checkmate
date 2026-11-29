import { KingIcon } from '@/components/ui/king-icon';
import type {RatingPoint, ResultCounts, SummaryInsights, TimeFrame} from '@/types/chess';
import { useId, useState, type CSSProperties, type MouseEvent, type ReactNode } from 'react';
import {
    activity,
    bucketDays,
    bucketLabel,
    byTimeOfDay,
    calendarWindow,
    dailyChanges,
    endingShares,
    everyDay,
    granularityFor,
    heatLevel,
    niceLimit,
    streaks,
    WEEKDAYS,
    weekday,
    winRate,
    type ActivityCell,
    type ChangeBucket,
    type DailyChange, opponentVerdict,
} from '@/features/summary-statistics/utils/breakdown';
import { formatNumber, signedNumber } from '@/utils/format';
import './summary-breakdown.css';
import { ChartTooltip, type TooltipData } from '@/components/ui/chart-tooltip';
import { tooltipAbove } from '@/components/ui/chart-tooltip-position';

/**
 * The Breakdown view of the Recent channel: the period's games taken apart. From the API's
 * insights: results with each colour, how games ended, results against weaker and stronger
 * opponents. From the games themselves (the rating history, each with its result): when they
 * were played, streaks and tilt, and the rating change day by day.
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
            {insights && <OpponentsPanel insights={insights} />}
            <ActivityPanel history={history} />
            <DailyChangePanel history={history} change={change} timeFrame={timeFrame} />
        </div>
    );
}

/** A panel of the breakdown: a small heading, a one-line finding, the picture. */
function BreakdownPanel({title, finding, note, className = '', children}: {
    title: string;
    finding?: ReactNode;
    /** A second, smaller line under the finding. */
    note?: ReactNode;
    className?: string;
    children: ReactNode;
}) {
    const id = useId();
    return (
        <section className={`panel breakdown-panel ${className}`.trim()} aria-labelledby={id}>
            <h3 id={id}>{title}</h3>
            {finding && <p className="breakdown-finding">{finding}</p>}
            {note && <p className="breakdown-note">{note}</p>}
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

// --- Against weaker and stronger opponents -------------------------------------------------

/**
 * How the player scores against each band of opponent strength, next to what the ratings
 * predicted: a bar of the points scored (in percent of the games) with a mark where the
 * prediction was. A band with few games is drawn faint: too few to say much. Under the finding,
 * a line names the pattern when weaker and stronger opponents go different ways.
 */
function OpponentsPanel({ insights }: { insights: SummaryInsights }) {
    const buckets = insights.opponentBuckets.filter((bucket) => bucket.games > 0);
    const score = buckets.reduce((sum, bucket) => sum + bucket.score, 0);
    const expected = buckets.reduce((sum, bucket) => sum + bucket.expected, 0);
    const over = Math.round((score - expected) * 10) / 10;

    const verdict = opponentVerdict(buckets);

    return (
        <BreakdownPanel
            title="Against weaker and stronger"
            className="opponents-panel"
            finding={
                over >= 0
                    ? `Scored ${over} points more than the ratings predicted.`
                    : `Scored ${-over} points less than the ratings predicted.`
            }
        >
            {/* The pattern beside the three figures, in one row over the table. */}
            <div className="opponents__top">
                {/* The verdict on an ink chip (like the period's change on the chart), and under it,
                    in small soft type, the band that stands out. One cell of the row, so the three
                    figures keep their place beside it. */}
                <div className="opponents__verdict">
                    <p className="opponents__pattern">
                        <mark className="ink-chip">{verdict.pattern}</mark>
                    </p>
                    {verdict.standout && <p className="opponents__standout">{verdict.standout}</p>}
                </div>
                <dl className="opponents__kpis">
                    <div>
                        <dt>Played like</dt>
                        <dd>{formatNumber(insights.performanceRating)}</dd>
                    </div>
                    <div>
                        <dt>Average opponent</dt>
                        <dd>{formatNumber(insights.averageOpponent)}</dd>
                    </div>
                    <div>
                        <dt>Above expected</dt>
                        <dd>
                            {signedNumber(over)} <small>pts</small>
                        </dd>
                    </div>
                </dl>
            </div>
            <table className="opponents">
                <caption className="sr-only">
                    Points scored against each band of opponent rating, beside what the ratings predicted
                </caption>
                <thead>
                <tr>
                    <th scope="col">Opponent</th>
                    <th scope="col">Scored</th>
                    <th scope="col" className="opponents__num">
                        vs expected
                    </th>
                    <th scope="col" className="opponents__num">
                        Games
                    </th>
                </tr>
                </thead>
                <tbody>
                {buckets.map((bucket) => {
                    const scored = Math.round((bucket.score / bucket.games) * 100);
                    const predicted = Math.round((bucket.expected / bucket.games) * 100);
                    return (
                        <tr key={`${bucket.low}:${bucket.high}`} data-few={bucket.games < 5 || undefined}>
                            <th scope="row">{bucketLabel(bucket)}</th>
                            <td>
                                <span className="opponents__score">
                                    {/* A dumbbell: ○ where the ratings predicted, ● where the player
                                        scored, and the gap between them (ink above the prediction,
                                        grey below). */}
                                    <span
                                        className="opponents__bar"
                                        role="img"
                                        aria-label={`scored ${scored}%, expected ${predicted}%`}
                                        data-side={scored >= predicted ? 'over' : 'under'}
                                        style={
                                            {
                                                '--scored': `${scored}%`,
                                                '--predicted': `${predicted}%`,
                                                '--from': `${Math.min(scored, predicted)}%`,
                                                '--gap': `${Math.abs(scored - predicted)}%`,
                                            } as CSSProperties
                                        }
                                    >
                                        <i className="opponents__gap" />
                                        <i className="opponents__dot" data-kind="expected" />
                                        <i className="opponents__dot" data-kind="scored" />
                                    </span>
                                    <b>{scored}%</b>
                                    <small data-side={scored >= predicted ? 'over' : 'under'}>
                                        {signedNumber(scored - predicted)}
                                    </small>
                                </span>
                            </td>
                            <td className="opponents__num">{predicted}%</td>
                            <td className="opponents__num">
                                {bucket.games}
                                {bucket.games < 5 && <small> few</small>}
                            </td>
                        </tr>
                    );
                })}
                </tbody>
            </table>
            <div className="opponents__key">
                <p>
                    <strong>How to read a row.</strong> <i className="opponents__dot" data-kind="scored" aria-hidden="true" /> is the share of points the player
                    scored against that group (a win counts 1, a draw ½), <i className="opponents__dot" data-kind="expected" aria-hidden="true" /> is the share the
                    ratings predicted. A dark line between them means better than predicted, a grey
                    one worse; the small number after the score is the difference.
                </p>
                <p>
                    <strong>Where the prediction comes from.</strong> The Elo formula, where{' '}
                    <var>D</var> is the opponent's rating minus the player's: <span className="opponents__formula">
                        <var>E</var> = 1 / (1 + 10<sup><var>D</var>/400</sup>)
                    </span>. An equal opponent gives 50%, one 100 points stronger 36%, one 200 points
                    stronger 24%.
                </p>
                <p>
                    <strong>Played like.</strong> The rating these results are worth; draws count
                    for neither side: <span className="opponents__formula">
                        average opponent + 400&nbsp;&times;&nbsp;(wins &minus; losses)&nbsp;/&nbsp;games
                    </span>.
                </p>
                <a
                    href="https://en.wikipedia.org/wiki/Elo_rating_system#Mathematical_details"
                    target="_blank"
                    rel="noreferrer"
                >
                    Elo rating system
                </a>
            </div>
        </BreakdownPanel>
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


// --- When games are played -----------------------------------------------------------------

/** Hours in a block of the day: the columns grouped under one label, and added up below. */
const BLOCK_HOURS = 3;
const clock = (hour: number) => `${String(hour).padStart(2, '0')}:00`; // 24 -> "24:00"

/**
 * A heatmap of the week: a row per weekday, a cell per hour, the darker the more games, with
 * the count in the cell. Each row ends with the day's total and win rate; under the grid, the
 * hours added up into blocks of three, with their games and win rate. Pointing at a cell
 * shows its results.
 */
function ActivityPanel({ history }: { history: RatingPoint[] }) {
    const [tip, setTip] = useState<TooltipData | null>(null);
    const [active, setActive] = useState<{ day: number; hour: number } | null>(null);
    const grid = activity(history);
    const busiest = Math.max(...grid.flat().map((cell) => cell.games));
    if (busiest === 0) return null;
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const blocks = byTimeOfDay(grid, BLOCK_HOURS);
    const best = bestBlock(blocks);
    const busy = busiestBlock(blocks);
    const days = grid.map((row) => sumCells(row));

    function point(event: MouseEvent<HTMLTableCellElement>, day: number, hour: number) {
        const cell = grid[day]?.[hour];
        if (!cell) return;
        setActive({ day, hour });
        setTip({
            ...tooltipAbove(event.currentTarget, event.currentTarget.closest('.heatmap-frame')),
            label: `${WEEKDAYS[day]} ${clock(hour)}–${clock(hour + 1)}`,
            // The value is what the cell's shade shows: how many games.
            value: cell.games === 0 ? 'No games' : gamesText(cell.games),
            details: cell.games === 0 ? [] : [`${winRate(cell)}% won · ${record(cell)}`],
        });
    }

    return (
        <BreakdownPanel
            title="When games are played"
            className="activity-panel"
            finding={best ?? undefined}
            note={busy ?? undefined}
        >
            <div
                className="heatmap-frame"
                onMouseLeave={() => {
                    setTip(null);
                    setActive(null);
                }}
            >
                <table className="heatmap">
                    <caption className="sr-only">
                        Games by weekday and hour ({zone}); the darker the cell, the more games.
                    </caption>
                    <thead>
                    {/* The day in blocks of three hours: each label spans the three hour columns under
                it, and the same blocks are added up in the last row. */}
                    <tr>
                        <td />
                        {blocks.map((_, index) => (
                            <th
                                scope="colgroup"
                                key={index}
                                colSpan={BLOCK_HOURS}
                                data-active={
                                    (active && Math.floor(active.hour / BLOCK_HOURS) === index) || undefined
                                }
                            >
                                {clock(index * BLOCK_HOURS)}–{clock((index + 1) * BLOCK_HOURS)}
                            </th>
                        ))}
                        <th scope="col" className="heatmap__total">
                            Whole day
                        </th>
                    </tr>
                    </thead>
                    <tbody>
                    {grid.map((row, day) => (
                        <tr key={WEEKDAYS[day]}>
                            <th scope="row" data-active={active?.day === day || undefined}>
                                {WEEKDAYS[day]}
                            </th>
                            {row.map((cell, hour) => (
                                <td
                                    key={hour}
                                    data-level={heatLevel(cell.games, busiest)}
                                    data-block-start={(hour > 0 && hour % BLOCK_HOURS === 0) || undefined}
                                    onMouseEnter={(event) => point(event, day, hour)}
                                >
                                    {cell.games > 0 && <span aria-hidden="true">{cell.games}</span>}
                                    <span className="sr-only">
                      {`${WEEKDAYS[day]} ${clock(hour)}: ${
                          cell.games === 0
                              ? 'no games'
                              : `${gamesText(cell.games)}, ${winRate(cell)}% won`
                      }`}
                    </span>
                                </td>
                            ))}
                            <td className="heatmap__total">
                                <Totals cell={days[day]!} />
                            </td>
                        </tr>
                    ))}
                    </tbody>
                    <tfoot>
                    {/* Every day of the week added up, block by block, under the hours of each block. */}
                    <tr>
                        <th scope="row">Week</th>
                        {blocks.map((block, index) => (
                            <td key={index} colSpan={BLOCK_HOURS}>
                                <Totals cell={block} />
                            </td>
                        ))}
                        <td className="heatmap__total">
                            <Totals cell={sumCells(days)} />
                        </td>
                    </tr>
                    </tfoot>
                </table>
                {tip && <ChartTooltip {...tip} />}
            </div>
            <div className="heatmap__key">
                <span>Times in {zone}</span>
                <span className="heatmap__scale" aria-hidden="true">
          Fewer
                    {[0, 1, 2, 3, 4].map((level) => (
                        <i key={level} data-level={level} />
                    ))}
                    More games
        </span>
            </div>
        </BreakdownPanel>
    );
}

/** A total in words: its games in ink, the share won beside them ("25 games 44% won"). */
function Totals({ cell }: { cell: ActivityCell }) {
    if (cell.games === 0) return <span className="heatmap__none">no games</span>;
    return (
        <>
            <b>{gamesText(cell.games)}</b> <small>{winRate(cell)}% won</small>
        </>
    );
}

/** Cells added up: a day's or a block's games and results. */
function sumCells(cells: ActivityCell[]): ActivityCell {
    return cells.reduce(
        (sum, cell) => ({
            games: sum.games + cell.games,
            wins: sum.wins + cell.wins,
            draws: sum.draws + cell.draws,
            losses: sum.losses + cell.losses,
        }),
        { games: 0, wins: 0, draws: 0, losses: 0 },
    );
}

/** The block of three hours with the best win rate, among those with five games or more. */
function bestBlock(blocks: ActivityCell[]): string | null {
    const [best] = blocks
        .map((cell, block) => ({ cell, block, rate: winRate(cell) }))
        .filter(({ cell }) => cell.games >= 5)
        .sort((a, b) => b.rate - a.rate);
    if (!best) return null;
    return `Best between ${clock(best.block * 3)} and ${clock(best.block * 3 + 3)}: ${best.rate}% won in ${gamesText(best.cell.games)}.`;
}

/** The block of three hours with the most games (the earliest one on a tie), in words. */
function busiestBlock(blocks: ActivityCell[]): string | null {
    const total = blocks.reduce((sum, cell) => sum + cell.games, 0);
    const busiest = blocks.reduce(
        (top, cell, block) => (cell.games > (blocks[top]?.games ?? 0) ? block : top),
        0,
    );
    const games = blocks[busiest]?.games ?? 0;
    if (games === 0) return null;
    const share = Math.round((games / total) * 100);
    return `Most active between ${clock(busiest * BLOCK_HOURS)} and ${clock((busiest + 1) * BLOCK_HOURS)}: ${gamesText(games)}, ${share}% of all.`;
}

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
