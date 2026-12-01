import {
  useId,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
} from 'react';
import type { RatingPoint } from '@/types/chess.ts';
import { useStoredFlag } from '@/hooks/use-stored-flag.ts';
import { niceTicks, pickLabelIndices } from '@/utils/chart-axis.ts';
import { formatNumber, signedNumber } from '@/utils/format.ts';
import { movingAverage } from '@/utils/moving-average.ts';
import './rating-chart.css';
import { lttb } from '@/utils/downsample.ts';
import { ChartTooltip } from '@/components/ui/chart-tooltip';

/** More points than this are thinned for drawing (about one per 1.5 px of a wide panel). */
const MAX_DRAWN_POINTS = 600;

/** The plot's own space: drawn stretched to whatever size the panel gives it. */
const WIDTH = 1000;
const HEIGHT = 260;
/** A history shorter than this is shown with times of day ("14:05") instead of dates. */
const HOURLY_SPAN_MS = 36 * 60 * 60 * 1000;
/** A history longer than this is shown with months and years ("Jan 2024") instead of days. */
const YEARLY_SPAN_MS = 300 * 24 * 60 * 60 * 1000;
/** The trend line is drawn from this many points: with fewer, there is nothing to smooth. */
const TREND_MIN_POINTS = 10;

/** A stretch of the history picked by dragging across the plot (indices into `points`). */
type Range = { of: string; from: number; to: number };

/** A point's moment: a full ISO date-time, or a calendar day ("2026-10-31", read as midday UTC). */
const timeOf = (date: string) => Date.parse(date.length <= 10 ? `${date}T12:00:00Z` : date);
const hasTime = (date: string) => date.length > 10;

/** Full date for the tooltip: "12 Jan 2026", plus the time when the point has one. */
function fullDate(date: string): string {
  const moment = new Date(timeOf(date));
  const day = moment.toLocaleDateString('en-IE', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
  return hasTime(date) ? `${day}, ${clockTime(moment)} UTC` : day;
}
const clockTime = (moment: Date) =>
    moment.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'UTC' });

/**
 * A rating line over time. The plot (grid, shading, line) is an SVG stretched to its panel; the
 * text (rating scale, dates, peak / low labels) and the dots are HTML laid over it by percentage,
 * so they stay crisp, upright and readable at any size the panel has.
 *
 * - The value axis has round ticks with an even step; the time axis up to five labels (times
 *   of day when the whole history fits in a day and a half).
 * - A dashed line marks the rating the period started from; the stretch above it is hatched
 *   densely (gained), the stretch below sparsely (lost). `change` is the period's change from
 *   the API: it places that line and shows as a badge; without it the first point is the start.
 * - The highest and lowest points are marked with a dot and a label.
 * - From ten points on, a dotted trend line (a moving average) runs through the noise.
 * - Hovering the plot (or focusing it and using the arrow keys) reads the nearest point.
 * - Dragging across the plot (or Shift + arrows) selects a stretch and sums it up: dates, games
 *   and the rating change over it. A click (or Escape) clears it.
 */
export function RatingChart({
                              points,
                              title = 'Rating progression',
                              subtitle,
                              change = null,
                              unit = 'game',
                              reference = null,
                            }: {
  points: RatingPoint[];
  title?: string;
  subtitle?: string;
  change?: number | null;
  /** What one point is: a game (Recent) or a month (Overall). Names the trend and stretches. */
  unit?: 'game' | 'month';
  /** A rating marked across the plot by its own dashed rule (Overall: the all-time peak). */
  reference?: { rating: number; label: string } | null;
}) {
  const id = useId().replace(/:/g, '-');
  // "1 game", "10 months": the legend and the stretch sticker count in the chart's own points.
  const unitCount = (count: number) => `${count} ${unit}${count === 1 ? '' : 's'}`;
  // Index of the point under the pointer (or chosen with the keyboard); null = none.
  const [active, setActive] = useState<number | null>(null);
  // The selected stretch, and where a drag started (a ref: it changes no picture by itself).
  const [range, setRange] = useState<Range | null>(null);
  const dragFrom = useRef<number | null>(null);
  // Whether the trend line is drawn: the viewer's choice, remembered between visits and shared
  // by every chart (the Recent and Overall channels together).
  const [showTrend, setShowTrend] = useStoredFlag('rating-chart.trend', true);
  const first = points[0];
  const latest = points[points.length - 1];
  if (!first || !latest) return <p className="empty-copy">No rating history available.</p>;

  // --- Scale: round ticks around every rating and the start line ----------------------------
  const ratings = points.map((point) => point.rating);

  // --- Forecast: the recent direction carried ~10% of the history further --------------------
  const dense = points.length > MAX_DRAWN_POINTS;
  const trendWindow = Math.min(dense ? 150 : 15, Math.max(5, Math.round(points.length / (dense ? 40 : 6))));
  const hasTrend = points.length >= TREND_MIN_POINTS;

  // What the latest stretch did, as a fact: the change over the last games (twice the trend's window).
  const recentGames = Math.min(points.length - 1, trendWindow * 2);
  const recentChange = latest.rating - (points[points.length - 1 - recentGames]?.rating ?? latest.rating);

  const start = change === null ? first.rating : latest.rating - change;
  const referenceRating = reference ? [reference.rating] : [];
  const lowest = Math.min(...ratings, start, ...referenceRating);
  const highest = Math.max(...ratings, start, ...referenceRating);
  const pad = Math.max(3, (highest - lowest) * 0.14); // room for the peak and low labels
  const ticks = niceTicks(lowest - pad, highest + pad);

  // The longest tick label: an invisible copy of it gives the scale's column its width.
  const widestTick = ticks
      .map((tick) => formatNumber(tick))
      .reduce((a, b) => (b.length > a.length ? b : a), '');

  const minimum = ticks[0] ?? lowest;
  const maximum = ticks[ticks.length - 1] ?? highest;
  const span = Math.max(1, maximum - minimum);
  const yOf = (rating: number) => HEIGHT - ((rating - minimum) / span) * HEIGHT;
  const plot = points.map((point, index) => ({
    x: (index / Math.max(1, points.length - 1)) * WIDTH,
    y: yOf(point.rating),
  }));
  const drawn = lttb(plot, MAX_DRAWN_POINTS);
  const line = drawn.map(({ x, y }) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const startY = yOf(start);
  // The band between the line and the start line: clipped into a gained (above) and lost (below) part.
  const band = `${line} ${WIDTH},${startY.toFixed(1)} 0,${startY.toFixed(1)}`;
  const last = plot[plot.length - 1];
  // The "Start" caption goes to the end of the start line where the rating line is furthest
  // from it, on the other side of the dashed rule, so the line never runs through it.
  const gapAt = (y: number | undefined) => startY - (y ?? startY); // > 0: the line is above the start line
  const leftGap = gapAt(plot[0]?.y);
  const rightGap = gapAt(last?.y);
  const startEnd = Math.abs(rightGap) > Math.abs(leftGap) ? 'end' : 'start';
  const startSide = (startEnd === 'end' ? rightGap : leftGap) > 0 ? 'below' : 'above';

  // --- Trend: a moving average over about a sixth of the history (5 to 15 points) -------------
  const trendLine =
      hasTrend && showTrend
          ? movingAverage(ratings, trendWindow)
              .map((rating, index) => `${(plot[index]?.x ?? 0).toFixed(1)},${yOf(rating).toFixed(1)}`)
              .join(' ')
          : null;

  // --- Time axis -------------------------------------------------------------------------------
  // The unit follows how long the history is, not how many points it has: times of day for a
  // day and a half, months and years for most of a year or more, days in between.
  const historySpan = timeOf(latest.date) - timeOf(first.date);
  const hourly = points.every((point) => hasTime(point.date)) && historySpan < HOURLY_SPAN_MS;
  const yearly = historySpan > YEARLY_SPAN_MS;
  const axisLabel = (date: string) => {
    const moment = new Date(timeOf(date));
    if (hourly) return clockTime(moment);
    if (yearly)
      return moment.toLocaleDateString('en-IE', {
        month: 'short',
        year: 'numeric',
        timeZone: 'UTC',
      });
    return moment.toLocaleDateString('en-IE', { month: 'short', day: 'numeric', timeZone: 'UTC' });
  };

  // Up to five labels; a label that repeats the one before it (same day) is left out.
  const dateLabels = pickLabelIndices(points.length)
      .map((index) => ({ index, text: axisLabel(points[index]?.date ?? '') }))
      .filter((label, k, all) => k === 0 || label.text !== all[k - 1]?.text);

  // --- Peak and low ----------------------------------------------------------------------------
  const peakIndex = ratings.indexOf(Math.max(...ratings));
  const lowIndex = ratings.indexOf(Math.min(...ratings));
  const marks =
      peakIndex === lowIndex
          ? []
          : [
            {
              kind: 'peak' as const,
              index: peakIndex,
              text: `Peak ${formatNumber(ratings[peakIndex] ?? 0)}`,
            },
            {
              kind: 'low' as const,
              index: lowIndex,
              text: `Low ${formatNumber(ratings[lowIndex] ?? 0)}`,
            },
          ];

  // --- Selected stretch -------------------------------------------------------------------------
  // A selection belongs to the data it was made on: new data (another period) drops it.
  const rangeKey = `${points.length}:${first.date}:${latest.date}`;
  const selection = range?.of === rangeKey ? range : null;
  const select = (a: number, b: number) =>
      setRange(a === b ? null : { of: rangeKey, from: Math.min(a, b), to: Math.max(a, b) });

  // The point nearest to the pointer, from where it is across the plot (0 = left edge, 1 = right).
  function indexAt(event: PointerEvent<HTMLDivElement>): number | null {
    const box = event.currentTarget.getBoundingClientRect();
    const across = Math.min(1, Math.max(0, (event.clientX - box.left) / box.width));
    return Number.isFinite(across) ? Math.round(across * (points.length - 1)) : null;
  }

  // Pressing starts a drag (and drops the old selection); moving reads the point under the
  // pointer and, while dragging, stretches the selection to it; releasing ends the drag.
  function pointerDown(event: PointerEvent<HTMLDivElement>) {
    const index = indexAt(event);
    if (index === null) return;
    setActive(index);
    setRange(null);
    dragFrom.current = index;
    try {
      // Keep getting the moves when the pointer leaves the plot mid-drag.
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // not available (tests): the drag then ends at the plot's edge
    }
  }
  function pointerMove(event: PointerEvent<HTMLDivElement>) {
    const index = indexAt(event);
    if (index === null) return;
    setActive(index);
    if (dragFrom.current !== null) select(dragFrom.current, index);
  }
  function pointerUp() {
    dragFrom.current = null;
  }

  // Keyboard: arrows step through the points, Home / End jump to the first / latest one;
  // with Shift the arrows stretch the selection, Escape clears it.
  function step(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape') {
      setRange(null);
      return;
    }
    const lastIndex = points.length - 1;
    const now = active ?? lastIndex;
    const next =
        event.key === 'ArrowLeft'
            ? Math.max(0, now - 1)
            : event.key === 'ArrowRight'
                ? Math.min(lastIndex, now + 1)
                : event.key === 'Home'
                    ? 0
                    : event.key === 'End'
                        ? lastIndex
                        : null;
    if (next === null) return;
    event.preventDefault(); // the arrows would otherwise scroll the page
    if (event.shiftKey) {
      // The end of the selection that is not moving stays put; without one, it is where we are.
      const anchor = selection ? (now === selection.from ? selection.to : selection.from) : now;
      select(anchor, next);
    }
    setActive(next);
  }

  // The point being read and where it is drawn (undefined while nothing is picked).
  const shownPoint = active === null ? undefined : points[active];
  const shownAt = active === null ? undefined : plot[active];
  const leftOf = (x: number) => `${(x / WIDTH) * 100}%`;
  const topOf = (y: number) => `${(y / HEIGHT) * 100}%`;
  // Labels near an edge are aligned to it, so they never stick out of the plot.
  const alignOf = (x: number) => (x < WIDTH * 0.12 ? 'start' : x > WIDTH * 0.88 ? 'end' : 'center');

  // What the selection sums up: its two ends, how many games it spans and the change over it.
  const rangeFrom = selection ? points[selection.from] : undefined;
  const rangeTo = selection ? points[selection.to] : undefined;
  const rangeLeft = selection ? (plot[selection.from]?.x ?? 0) : 0;
  const rangeRight = selection ? (plot[selection.to]?.x ?? 0) : 0;
  const rangeGames = selection ? selection.to - selection.from : 0;

  // The sticker grows away from the nearer edge of the plot: from the stretch's left end when
  // the stretch starts in the left half, from its right end otherwise. Centred on the stretch,
  // it stuck out past the plot's right edge for a stretch near it.
  const rangeAlign = rangeLeft < WIDTH / 2 ? 'start' : 'end';

  return (
      <div className="chart-wrap">
        <div className="chart-heading">
          <div>
            <h2>{title}</h2>
            {subtitle && <span>{subtitle}</span>}
          </div>
          <div className="chart-totals">
            <strong className="chart-current">{formatNumber(latest.rating)}</strong>
            {change !== null && change !== 0 && (
                <b className="chart-change" data-sign={change > 0 ? 'up' : 'down'}>
                  {signedNumber(change)} Elo
                </b>
            )}
          </div>
        </div>
        <div className="chart-plot">
          <div className="chart-scale" aria-hidden="true">
            {/* Invisible: sizes the column to the widest label, so the scale starts flush with the heading. */}
            <i className="chart-scale__sizer">{widestTick}</i>
            {ticks.map((tick) => (
                <span key={tick} style={{ top: topOf(yOf(tick)) }}>
              {formatNumber(tick)}
            </span>
            ))}
          </div>
          <div
              className="chart-area"
              role="group"
              tabIndex={0}
              aria-label={`${title}. Arrow keys read each rating; Shift and the arrows select a stretch, Escape clears it.`}
              onPointerDown={pointerDown}
              onPointerMove={pointerMove}
              onPointerUp={pointerUp}
              onPointerCancel={pointerUp}
              onPointerLeave={() => {
                if (dragFrom.current === null) setActive(null);
              }}
              onKeyDown={step}
              onFocus={() => setActive((now) => now ?? points.length - 1)}
              onBlur={() => setActive(null)}
          >
            <svg
                viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
                preserveAspectRatio="none"
                className="rating-svg"
                role="img"
                aria-label={`${title}: from ${formatNumber(first.rating)} to ${formatNumber(latest.rating)}`}
            >
              <defs>
                {/* Gained: dense ink hatching. Lost: sparse, lighter hatching. */}
                <pattern
                    id={`${id}-gain`}
                    width="9"
                    height="9"
                    patternUnits="userSpaceOnUse"
                    patternTransform="rotate(45)"
                >
                  <line
                      x1="0"
                      y1="0"
                      x2="0"
                      y2="9"
                      stroke="#202020"
                      strokeWidth="2.2"
                      strokeOpacity="0.32"
                  />
                </pattern>
                <pattern
                    id={`${id}-loss`}
                    width="18"
                    height="18"
                    patternUnits="userSpaceOnUse"
                    patternTransform="rotate(-45)"
                >
                  <line
                      x1="0"
                      y1="0"
                      x2="0"
                      y2="18"
                      stroke="#202020"
                      strokeWidth="1.6"
                      strokeOpacity="0.18"
                  />
                </pattern>
                <clipPath id={`${id}-above`}>
                  <rect x="0" y="0" width={WIDTH} height={startY} />
                </clipPath>
                <clipPath id={`${id}-below`}>
                  <rect x="0" y={startY} width={WIDTH} height={HEIGHT - startY} />
                </clipPath>
              </defs>
              {ticks.map((tick) => (
                  <line
                      key={tick}
                      x1="0"
                      y1={yOf(tick)}
                      x2={WIDTH}
                      y2={yOf(tick)}
                      stroke="#d3cfc7"
                      strokeWidth="1"
                      vectorEffect="non-scaling-stroke"
                  />
              ))}
              {/* Keyed by the data, so a stylesheet that animates the line (the television does) redraws it for new data. */}
              <g key={line}>
                <g className="rating-area">
                  <polygon points={band} fill={`url(#${id}-gain)`} clipPath={`url(#${id}-above)`} />
                  <polygon points={band} fill={`url(#${id}-loss)`} clipPath={`url(#${id}-below)`} />
                </g>
                <line
                    className="rating-start"
                    x1="0"
                    y1={startY}
                    x2={WIDTH}
                    y2={startY}
                    vectorEffect="non-scaling-stroke"
                />
                {reference && (
                    <line
                        className="rating-reference"
                        x1="0"
                        y1={yOf(reference.rating)}
                        x2={WIDTH}
                        y2={yOf(reference.rating)}
                        vectorEffect="non-scaling-stroke"
                    />
                )}
                <polyline
                    className="rating-line"
                    pathLength={1}
                    points={line}
                    fill="none"
                    stroke="#202020"
                    strokeWidth={dense ? 1.5 : 2.5}
                    strokeLinejoin="round"
                    strokeLinecap="round"
                    vectorEffect="non-scaling-stroke"
                />
                {/* The trend runs over the line: dotted and grey, so the line itself stays the subject. */}
                {trendLine && (
                    <polyline
                        className="rating-trend"
                        points={trendLine}
                        fill="none"
                        vectorEffect="non-scaling-stroke"
                    />
                )}
              </g>
            </svg>
            {selection && (
                <i
                    className="rating-range"
                    style={{ left: leftOf(rangeLeft), width: leftOf(rangeRight - rangeLeft) }}
                    aria-hidden="true"
                />
            )}
            <span
                className="rating-start-label"
                data-end={startEnd}
                data-side={startSide}
                style={{ top: topOf(startY) }}
                aria-hidden="true"
            >
            Start {formatNumber(start)}
          </span>
            {reference && (
                <span
                    className="rating-reference-label"
                    style={{ top: topOf(yOf(reference.rating)) }}
                    aria-hidden="true"
                >
                  {reference.label} {formatNumber(reference.rating)}
                </span>
            )}
            {marks.map(({ kind, index, text }) => {
              const at = plot[index];
              if (!at) return null;
              // --at: how far along the line the point is (0..1), so the television can bring the
              // dot and its label in as the line draws past it (stats-tv.css).
              const where = {
                left: leftOf(at.x),
                top: topOf(at.y),
                '--at': (at.x / WIDTH).toFixed(3),
              } as CSSProperties;
              return (
                  // Keyed by the data too, so the entrance replays for a new period.
                  <span key={`${kind}:${line}`}>
                {/* The latest point has its own, bigger dot already. */}
                    {index !== points.length - 1 && (
                        <i
                            className="rating-extreme-dot"
                            data-kind={kind}
                            style={where}
                            aria-hidden="true"
                        />
                    )}
                    <span
                        className="rating-mark"
                        data-kind={kind}
                        data-align={alignOf(at.x)}
                        style={where}
                        aria-hidden="true"
                    >
                  {text}
                </span>
              </span>
              );
            })}
            {last && (
                <i
                    key={line}
                    className="rating-dot"
                    style={{ left: leftOf(last.x), top: topOf(last.y) }}
                    aria-hidden="true"
                />
            )}
            {shownPoint && shownAt && (
                <>
                  <i className="rating-guide" style={{ left: leftOf(shownAt.x) }} aria-hidden="true" />
                  <i
                      className="rating-hover-dot"
                      style={{ left: leftOf(shownAt.x), top: topOf(shownAt.y) }}
                      aria-hidden="true"
                  />
                  {/* Flips to the left of the point in the right part of the plot, so it never leaves the panel. */}
                  <ChartTooltip
                      announce
                      place={shownAt.x > WIDTH * 0.6 ? 'left' : 'right'}
                      left={leftOf(shownAt.x)}
                      top={topOf(shownAt.y)}
                      label={fullDate(shownPoint.date)}
                      value={formatNumber(shownPoint.rating)}
                  />
                </>
            )}
            {/* The selected stretch, summed up on a sticker at the foot of the plot. */}
            {rangeFrom && rangeTo && (
                <div
                    className="rating-range-summary"
                    role="status"
                    data-align={rangeAlign}
                    style={{ left: leftOf(rangeAlign === 'start' ? rangeLeft : rangeRight) }}
                >
              <span>
                {axisLabel(rangeFrom.date)} – {axisLabel(rangeTo.date)}
              </span>
                  {/* The two ratings the change is measured between: after the first point's game
                  and after the last one's, so the first point's own game is not in the count. */}
                  <span className="rating-range-summary__ratings">
                {formatNumber(rangeFrom.rating)} → {formatNumber(rangeTo.rating)}
              </span>
                  <strong>{signedNumber(rangeTo.rating - rangeFrom.rating)} Elo</strong>
                  <span>
                {unitCount(rangeGames)}
              </span>
                </div>
            )}
          </div>
          <div className="chart-dates" aria-hidden="true">
            {dateLabels.map(({ index, text }) => {
              const x = plot[index]?.x ?? 0;
              return (
                  <span key={index} data-align={alignOf(x)} style={{ left: leftOf(x) }}>
                {text}
              </span>
              );
            })}
          </div>
        </div>
        {/* What the dotted line is, and that the plot can be measured by dragging. */}
        {/* What the dotted line is (a click hides or shows it), and that the plot can be
          measured by dragging. */}
        <p className="chart-legend">
          {hasTrend && (

              <button
                  type="button"
                  className="chart-legend__trend"
                  aria-pressed={showTrend}
                  title={showTrend ? 'Hide the trend line' : 'Show the trend line'}
                  onClick={() => setShowTrend(!showTrend)}
              >
                Trend: {trendWindow}-{unit} average
              </button>
          )}
          {hasTrend && (
              <span className="chart-legend__recent">
                Last {unitCount(recentGames)}: <b>{signedNumber(recentChange)} Elo</b>
              </span>
          )}
          <span aria-hidden="true">Drag across the chart to measure a stretch</span>
        </p>
      </div>
  );
}
