import {useEffect, useState} from 'react';
import { CareerChart } from '@/features/overall-statistics/components/career-chart';
import { calendarMonths } from '@/features/overall-statistics/utils/calendar-months';
import { useParams } from 'react-router-dom';
import {PageEmpty, PageError, PageLoading} from '@/components/ui/page-status';
import { Panel } from '@/components/ui/panel';
import { Puzzle } from 'lucide-react';
import { TimeClassSelect } from '@/components/ui/time-class-select';
import { useCareer, useMonthlyRatings } from '@/features/overall-statistics/hooks/use-overall';
import { usePlayer } from '@/features/player-profile/hooks/use-player';
import { ChartTooltip, type TooltipData } from '@/components/ui/chart-tooltip';
import { tooltipAbove } from '@/components/ui/chart-tooltip-position';
import type {
    MonthlyRating,
    PlayerCareer,
    TimeClass,
    TimeClassCareer,
} from '@/types/chess';
import { formatNumber, formatRating, formatTimeClass, signedNumber } from '@/utils/format';
import './overall-page.css';

/** A time class with fewer games than this says little about the player: left out of the verdict. */
const VERDICT_MIN_GAMES = 20;
/** Time classes within this many points of the strongest one count as just as strong. */
const SAME_LEVEL = 100;

/**
 * All-time panel of the single player view: the player's whole career. From the top: a verdict
 * on the time classes, the career in four figures, a table of every time class played (rating
 * against its peak on one scale, share of games, record), the puzzle records, and the rating month
 * by month in the chosen time class, a year at a time. The player is `username`, or the one in
 * the URL.
 */
export function OverallPage({ username: player }: { username?: string }) {
    const params = useParams<{ username: string }>();
    const username = player ?? params.username ?? '';
    // The time class charted; until the visitor picks one, the most played.
    const [picked, setPicked] = useState<TimeClass>();
    const career = useCareer(username);
    // The same query as the profile panel (no extra request): when the player joined.
    const { data: profile } = usePlayer(username);
    const timeClass = picked ?? (career.data ? mostPlayed(career.data) : 'blitz');
    const played = career.data?.timeClasses.find((item) => item.timeClass === timeClass);
    const history = useMonthlyRatings(username, timeClass, Boolean(played));
    const joined = profile?.joined ? new Date(profile.joined * 1000) : null;

    return (
        <div className="statistics-page overall-page">
            <div className="page-title-row">
                <div>
                    <span className="eyebrow">OVERALL / WHOLE CAREER</span>
                    <h2>Overall statistics</h2>
                    <p>{career.data ? careerLine(career.data, joined) : 'Full account history'}</p>
                </div>
                <div className="summary-filters" aria-label="Overall statistics filters">
                    <TimeClassSelect value={timeClass} onChange={setPicked} />
                </div>
            </div>
            {career.isPending ? (
                <PageLoading />
            ) : career.error ? (
                <PageError error={career.error} subject={{ kind: 'data' }} onRetry={() => void career.refetch()} />
            ) : career.data.timeClasses.length === 0 ? (
                <div className="status-screen" role="status">
                    <p>No rated games on Chess.com yet.</p>
                </div>
            ) : (
                <div className="analytics-column">
                    <CareerVerdict career={career.data} />
                    <CareerFigures career={career.data} joined={joined} />
                    <Panel className="career-panel">
                        <CareerTable career={career.data} selected={timeClass} onSelect={setPicked} />
                        <Puzzles career={career.data} />
                    </Panel>
                    {played ? (
                        <Panel className="chart-panel overall-chart">
                            {history.isPending ? (
                                <PageLoading label="Loading the rating history…" />
                            ) : history.error && !history.data ? (
                                <PageError error={history.error} subject={{ kind: 'data' }} onRetry={() => void history.refetch()} />
                            ) : (
                                // Keyed by the time class: another one starts again at its latest year.
                                <MonthlyChart
                                    key={timeClass}
                                    years={history.data.pages.map((page) => page.months)}
                                    timeClass={timeClass}
                                    peak={played.peakRating}
                                    peakDate={played.peakDate}
                                    updating={history.isFetching}
                                    // An earlier year that failed stops the loading there (no retry loop);
                                    // the years already loaded stay on the chart.
                                    hasEarlier={history.hasNextPage && !history.isFetchNextPageError}
                                    loadEarlier={history.fetchNextPage}
                                />
                            )}
                        </Panel>
                    ) : (
                        <Panel className="chart-panel overall-chart overall-chart--empty">
                            <PageEmpty line={`No ${timeClass} games played yet.`} hint="Pick another time class above." />
                        </Panel>
                    )}
                </div>
            )}
        </div>
    );
}

// --- Verdict ---------------------------------------------------------------------------------

/**
 * One sentence on the time classes on an ink chip (as on the Recent channel), and under it how
 * far the main time class is from its peak. Only time classes with enough games take part.
 */
function CareerVerdict({ career }: { career: PlayerCareer }) {
    const rated = career.timeClasses.filter(
        (item): item is TimeClassCareer & { currentRating: number } =>
            item.currentRating !== null && item.games >= VERDICT_MIN_GAMES,
    );
    if (rated.length === 0) return null;
    const byRating = [...rated].sort((a, b) => b.currentRating - a.currentRating);
    const strongest = byRating[0]!;
    const weakest = byRating[byRating.length - 1]!;
    const top = byRating.filter((item) => strongest.currentRating - item.currentRating <= SAME_LEVEL);
    const names = listOf(top.map((item) => item.timeClass));
    const gap = strongest.currentRating - weakest.currentRating;

    const verdict =
        rated.length === 1
            ? `Plays almost only ${strongest.timeClass}.`
            : top.length === rated.length
                ? 'Plays at about the same level in every time class.'
                : `Strongest at ${names}; ${weakest.timeClass} trails by ${formatNumber(gap)} points.`;

    const main = [...rated].sort((a, b) => b.games - a.games)[0]!;
    return (
        <div className="career-verdict">
            <p className="career-verdict__chip">
                <mark className="ink-chip">{verdict}</mark>
            </p>
            {main.peakRating !== null && <p className="career-verdict__note">{peakNote(main)}</p>}
        </div>
    );
}

/** "Blitz is within 41 points of its peak", "Bullet is 170 below its 2020 best". */
function peakNote(item: TimeClassCareer): string {
    const name = formatTimeClass(item.timeClass);
    const behind = (item.peakRating ?? 0) - (item.currentRating ?? 0);
    if (behind <= 0) return `${name} is at its peak.`;
    if (behind <= 50) return `${name} is within ${behind} points of its peak.`;
    const year = item.peakDate ? new Date(item.peakDate).getFullYear() : null;
    return `${name} is ${formatNumber(behind)} below its ${year ?? 'all-time'} best.`;
}

// --- Career in four figures --------------------------------------------------------------------

function CareerFigures({ career, joined }: { career: PlayerCareer; joined: Date | null }) {
    const formatMoveTime = (seconds: number): string => {
        const minutes = Math.round(seconds / 60);
        const hours = Math.floor(minutes / 60);
        if (hours === 0) return `${Math.max(1, minutes)} min`;
        return minutes % 60 === 0 ? `${hours} h` : `${hours} h ${minutes % 60} min`;
    };

    const total = career.timeClasses.reduce((sum, item) => sum + item.games, 0);
    const best = career.timeClasses
        .filter((item) => item.peakRating !== null)
        .sort((a, b) => (b.peakRating ?? 0) - (a.peakRating ?? 0))[0];
    const main = [...career.timeClasses].sort((a, b) => b.games - a.games)[0];
    const years = joined ? Math.max(1, new Date().getUTCFullYear() - joined.getUTCFullYear()) : null;
    const daily = career.timeClasses.find((item) => item.timeClass === 'daily');

    return (
        <dl className="career-figures">
            <div>
                <dt>Rated games</dt>
                <dd>
                    <b>{formatNumber(total)}</b>
                    {years !== null && <small>in {years} {years === 1 ? 'year' : 'years'}</small>}
                </dd>
            </div>
            {best && (
                <div>
                    <dt>Best rating ever</dt>
                    <dd>
                        <b>{formatNumber(best.peakRating ?? 0)}</b>
                        <small>
                            {formatTimeClass(best.timeClass)}
                            {best.peakDate && ` · ${timeAgo(best.peakDate)}`}
                        </small>
                    </dd>
                </div>
            )}
            {main && total > 0 && (
                <div>
                    <dt>Main game</dt>
                    <dd>
                        <b>{formatTimeClass(main.timeClass)}</b>
                        <small>{Math.round((main.games / total) * 100)}% of all games</small>
                    </dd>
                </div>
            )}
            {career.fide !== null && (
                <div>
                    <dt>FIDE</dt>
                    <dd>
                        <b>{formatNumber(career.fide)}</b>
                        <small>over the board</small>
                    </dd>
                </div>
            )}
            {daily?.timePerMove != null && daily.games > 0 && (
                <div>
                    <dt>Daily move time</dt>
                    <dd>
                        <b>{formatMoveTime(daily.timePerMove)}</b>
                        <small>on average</small>
                    </dd>
                </div>
            )}
        </dl>
    );
}

// --- Table of time classes ---------------------------------------------------------------------

/**
 * Every time class played, one row each; a row's name charts that time class. The rating carries
 * a bar on a scale shared by all rows, with a tick at the peak: the classes compare at a glance,
 * and so does each one with its own best.
 */
function CareerTable({career, selected, onSelect}: {
    career: PlayerCareer;
    selected: TimeClass;
    onSelect: (timeClass: TimeClass) => void;
}) {
    const total = career.timeClasses.reduce((sum, item) => sum + item.games, 0);
    const most = Math.max(...career.timeClasses.map((item) => item.games), 1);
    const scale = ratingScale(career.timeClasses);

    return (
        <table className="career-table">
            <caption className="sr-only">Rating and record in every time class played</caption>
            <thead>
            <tr>
                <th scope="col">Time class</th>
                <th scope="col">
                    Rating
                </th>
                <th scope="col">Peak</th>
                <th scope="col">Games</th>
                <th scope="col">Results</th>
            </tr>
            </thead>
            <tbody>
            {career.timeClasses.map((item) => (
                <tr key={item.timeClass} data-selected={item.timeClass === selected || undefined}>
                    <th scope="row">
                        {/* Charts this time class under the table. */}
                        <button
                            type="button"
                            aria-pressed={item.timeClass === selected}
                            onClick={() => onSelect(item.timeClass)}
                        >
                            {formatTimeClass(item.timeClass)}
                        </button>
                    </th>
                    <td>
                        <RatingCell item={item} scale={scale} />
                    </td>
                    <td>
                        <PeakCell item={item} />
                    </td>
                    <td>
                <span className="career-table__share">
                  <i style={{ width: `${(item.games / most) * 100}%` }} aria-hidden="true" />
                </span>
                        <small className="career-table__note">
                            <b>{formatNumber(item.games)}</b>
                            {total > 0 && ` · ${Math.round((item.games / total) * 100)}% of all`}
                        </small>
                    </td>
                    <td>
                        <ResultsCell item={item} />
                    </td>
                </tr>
            ))}
            </tbody>
        </table>
    );
}

type Scale = { low: number; high: number };

/** The ratings and peaks of every row, widened to whole hundreds: one scale for all bars. */
function ratingScale(items: TimeClassCareer[]): Scale {
    const values = items.flatMap((item) => [item.currentRating, item.peakRating]).filter(
        (value): value is number => value !== null,
    );
    if (values.length === 0) return { low: 0, high: 1 };
    const low = Math.floor(Math.min(...values) / 100) * 100 - 100;
    const high = Math.ceil(Math.max(...values) / 100) * 100;
    return { low, high: Math.max(high, low + 100) };
}

function RatingCell({ item, scale }: { item: TimeClassCareer; scale: Scale }) {
    if (item.currentRating === null) return <>{formatRating(null)}</>;
    const at = (rating: number) => `${((rating - scale.low) / (scale.high - scale.low)) * 100}%`;
    const behind = item.peakRating === null ? 0 : item.peakRating - item.currentRating;
    return (
        <span className="career-table__rating">
        <b>{formatNumber(item.currentRating)}</b>
        <span className="rating-ladder" aria-hidden="true">
          <i className="rating-ladder__now" style={{ width: at(item.currentRating) }} />
            {item.peakRating !== null && (
                <i className="rating-ladder__peak" style={{ left: at(item.peakRating) }} />
            )}
        </span>
        <small className="career-table__note">
          {behind <= 0 ? 'at peak' : `${signedNumber(-behind)} from peak`}
        </small>
      </span>
    );
}

function PeakCell({ item }: { item: TimeClassCareer }) {
    if (item.peakRating === null) return <>{formatRating(null)}</>;
    const when = item.peakDate ? timeAgo(item.peakDate) : null;
    return (
        <span className="career-table__peak">
            <b>{formatNumber(item.peakRating)}</b>
            {item.peakDate && (
                // The day of the peak on the same ink card as the charts, on hover or focus.
                <span className="career-table__when">
                    {item.peakGameUrl ? (
                        <a
                            href={item.peakGameUrl}
                            target="_blank"
                            rel="noreferrer"
                            aria-label={`${item.peakDate}: the ${formatTimeClass(item.timeClass)} game that reached it, on Chess.com`}
                        >
                            {when}
                        </a>
                    ) : (
                        <small>{when}</small>
                    )}
                    <ChartTooltip
                        place="above"
                        left="50%"
                        top={0}
                        label={`${formatTimeClass(item.timeClass)} peak`}
                        value={item.peakDate}
                        details={item.peakGameUrl ? ['Opens the game on Chess.com'] : []}
                    />
                </span>
            )}
        </span>
    );
}

function ResultsCell({ item }: { item: TimeClassCareer }) {
    const [tip, setTip] = useState<TooltipData | null>(null);
    const share = (count: number) => (item.games ? Math.round((count / item.games) * 100) : 0);
    const counts = `${formatNumber(item.wins)} wins, ${formatNumber(item.draws)} draws, ${formatNumber(item.losses)} losses`;
    const parts = [
        ['Won', item.wins],
        ['Drawn', item.draws],
        ['Lost', item.losses],
    ] as const;
    return (
        <span className="career-table__results" onMouseLeave={() => setTip(null)}>
            {/* A part of the bar under the pointer: its games, on the charts' ink card. */}
            <span className="outcome-bar" role="img" aria-label={counts}>
                {parts.map(([part, count]) => (
                    <span
                        key={part}
                        style={{ width: `${share(count)}%` }}
                        onMouseEnter={(event) =>
                            setTip({
                                ...tooltipAbove(
                                    event.currentTarget,
                                    event.currentTarget.closest('.career-table__results'),
                                ),
                                label: `${formatTimeClass(item.timeClass)} · ${part}`,
                                value: `${formatNumber(count)} ${count === 1 ? 'game' : 'games'}`,
                                details: [`${share(count)}% of ${formatNumber(item.games)}`],
                            })
                        }
                    />
                ))}
            </span>
            <small className="career-table__note">
                <b>{item.winRate}%</b> won · {share(item.draws)}% drawn · {share(item.losses)}% lost
            </small>
            {tip && <ChartTooltip {...tip} />}
        </span>
    );
}

/** Puzzles are not rated games: one line under the table, whatever the player has. */
function Puzzles({ career }: { career: PlayerCareer }) {
    if (career.tacticsPeak === null && career.puzzleRushBest === null) return null;
    return (
        <p className="career-puzzles">
        <span className="career-puzzles__label">
          <Puzzle size={14} aria-hidden="true" /> Puzzles
        </span>
            {career.tacticsPeak !== null && (
                <span>
              Puzzle peak <b>{formatNumber(career.tacticsPeak)}</b>
                    {career.tacticsPeakDate && ` · ${timeAgo(career.tacticsPeakDate)}`}
            </span>
            )}
            {career.puzzleRushBest !== null && (
                <span>
              Puzzle Rush best <b>{formatNumber(career.puzzleRushBest)}</b>
            </span>
            )}
        </p>
    );
}

// --- Rating by month -----------------------------------------------------------------------------

/**
 * The rating at the end of every month: the whole career by default (the earlier years are
 * loaded one after another), or the last twelve months. The all-time peak runs across as a
 * dashed rule, and under the chart the range in a few figures.
 */
function MonthlyChart({years, timeClass, peak, peakDate, updating, hasEarlier, loadEarlier}: {
    years: MonthlyRating[][]; // the latest year first
    timeClass: TimeClass;
    peak: number | null;
    peakDate: string | null; // the day of the all-time peak, "Jun 1, 2025"
    updating: boolean;
    hasEarlier: boolean;
    loadEarlier: () => Promise<unknown>;
}) {
    // Whole career: keep asking for the year before until there is none.
    useEffect(() => {
        if (hasEarlier && !updating) void loadEarlier();
    }, [hasEarlier, updating, loadEarlier]);

    // Every calendar month (months without games of this time class included), oldest first.
    const months = calendarMonths([...years].reverse().flat());
    const games = months.reduce((sum, month) => sum + monthGames(month), 0);
    const latest = [...months].reverse().find((month) => month.rating !== null);
    const first = months[0];
    const last = months[months.length - 1];
    const span = first && last ? `${monthName(first.month)} - ${monthName(last.month)}` : 'No months';
    const loading = hasEarlier ? ' · Loading earlier months...' : '';

    return (
        <div className="monthly-chart" aria-busy={updating}>
            <div className="monthly-chart__head">
                <div>
                    <h3>Rating by month</h3>
                    <p>{`${formatTimeClass(timeClass)} · ${formatNumber(games)} games · ${span}${loading}`}</p>
                </div>
                {latest && (
                    <strong className="monthly-chart__now">{formatNumber(latest.rating ?? 0)} Elo</strong>
                )}
            </div>
            <CareerChart months={months} peak={peak} peakDate={peakDate} />
            <YearFigures months={months} />
        </div>
    );
}

/** The shown year in four figures: its change, best and worst month, and the busiest one. */
function YearFigures({ months }: { months: MonthlyRating[] }) {
    const rated = months.filter((month): month is MonthlyRating & { rating: number } => month.rating !== null);
    if (rated.length < 2) return null;
    const steps = rated.slice(1).map((month, index) => ({
        month: month.month,
        change: month.rating - rated[index]!.rating,
    }));
    const best = steps.reduce((a, b) => (b.change > a.change ? b : a));
    const worst = steps.reduce((a, b) => (b.change < a.change ? b : a));
    const busiest = months.reduce((a, b) => (monthGames(b) > monthGames(a) ? b : a));

    return (
        <dl className="year-figures">
            <div>
                <dt>Over these months</dt>
                <dd>
                    <b>{signedNumber(rated[rated.length - 1]!.rating - rated[0]!.rating)}</b> <small>Elo</small>
                </dd>
            </div>
            <div>
                <dt>Best month</dt>
                <dd>
                    <b>{signedNumber(best.change)}</b> <small>{monthName(best.month)}</small>
                </dd>
            </div>
            <div>
                <dt>Worst month</dt>
                <dd>
                    <b>{signedNumber(worst.change)}</b> <small>{monthName(worst.month)}</small>
                </dd>
            </div>
            <div>
                <dt>Busiest month</dt>
                <dd>
                    <b>{formatNumber(monthGames(busiest))}</b> <small>games · {monthName(busiest.month)}</small>
                </dd>
            </div>
        </dl>
    );
}

// --- Helpers -------------------------------------------------------------------------------------

const monthGames = ({ results }: MonthlyRating) => results.wins + results.draws + results.losses;

/** "2026-10" -> "Oct 2026". */
const monthName = (month: string) =>
    new Date(`${month}-01T00:00:00Z`).toLocaleDateString('en-US', {
        month: 'short',
        year: 'numeric',
        timeZone: 'UTC',
    });

/** "Nov 11, 2020" -> "6 years ago"; "3 weeks ago", "today". */
function timeAgo(date: string): string {
    const then = new Date(date).getTime();
    if (Number.isNaN(then)) return date;
    const days = Math.floor((Date.now() - then) / 86_400_000);
    const ago = (count: number, unit: string) => `${count} ${unit}${count === 1 ? '' : 's'} ago`;
    if (days >= 365) return ago(Math.floor(days / 365), 'year');
    if (days >= 60) return ago(Math.floor(days / 30), 'month');
    if (days >= 14) return ago(Math.floor(days / 7), 'week');
    if (days >= 1) return ago(days, 'day');
    return 'today';
}

/** ["bullet", "blitz", "rapid"] -> "bullet, blitz and rapid". */
function listOf(names: string[]): string {
    if (names.length <= 1) return names.join('');
    return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

/** The time class with the most games: what the chart shows first. */
function mostPlayed(career: PlayerCareer): TimeClass {
    const [top] = [...career.timeClasses].sort((a, b) => b.games - a.games);
    return top?.timeClass ?? 'blitz';
}

function careerLine(career: PlayerCareer, joined: Date | null): string {
    const games = career.timeClasses.reduce((sum, item) => sum + item.games, 0);
    const since = joined
        ? ` · on Chess.com since ${joined.toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' })}`
        : '';
    return `Whole career · ${formatNumber(games)} rated games${since}`;
}