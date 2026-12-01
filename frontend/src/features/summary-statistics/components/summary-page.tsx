import { TIME_FRAMES } from '@/config/constants';
import { lazy, Suspense, useDeferredValue, useState } from 'react';
import { BarChart3, Crown, Equal, X } from 'lucide-react';
import { useParams } from 'react-router-dom';
import { AnimatedNumber } from '@/components/ui/animated-number';
import {PageEmpty, PageError, PageLoading} from '@/components/ui/page-status';
import { Panel } from '@/components/ui/panel';
import { RatingChart } from '@/features/summary-statistics/components/rating-chart.tsx';
import { StatCard } from '@/components/ui/stat-card';
import { SummaryFilters } from '@/features/summary-statistics/components/summary-filters';
import { useSummary } from '@/features/summary-statistics/hooks/use-summary';
import { outcomeShares } from '@/features/summary-statistics/utils/outcome-shares';
import type { TimeClass, TimeFrame } from '@/types/chess';
import { formatEloChange, formatRating, signedNumber } from '@/utils/format';
import './summary-page.css';

// The breakdown comes second: its code (and its stylesheet) is a separate download, fetched
// once the overview is on screen, so the overview never waits for it.
const SummaryBreakdown = lazy(() =>
    import('@/features/summary-statistics/components/summary-breakdown').then((module) => ({
      default: module.SummaryBreakdown,
    })),
);

const percent = (value: number) => `${value}%`;

/** A rating that counts up, or "N/A" when there is none. */
const rating = (value: number | null) =>
    value === null ? formatRating(null) : <AnimatedNumber value={value} />;

/** Recent-form panel of the single player view: filters, results and rating for a period.
 *  The player is `username`, or the one in the URL. */
export function SummaryPage({ username: player }: { username?: string }) {
  const params = useParams<{ username: string }>();
  const username = player ?? params.username ?? '';
  const [frame, setFrame] = useState<TimeFrame>('30');
  const [timeClass, setTimeClass] = useState<TimeClass>('blitz');
  const { data, isPending, isFetching, error, refetch } = useSummary(username, frame, timeClass);
  const shares = data ? outcomeShares(data.draws, data.losses, data.winRate) : null;
  // The breakdown follows the overview: on a new period React draws the overview first and
  // the breakdown (six charts, a heatmap of 168 cells) right after, never holding it up.
  const breakdown = useDeferredValue(data);

  return (
      <div className="statistics-page summary-page">
        {/* The period at a glance: one screen of the set. The breakdown follows under it. */}
        <div className="summary-overview">
          <div className="page-title-row">
            <div>
              <span className="eyebrow">RECENT / SHORT-TERM PERFORMANCE</span>
              <h2>Summary statistics</h2>
              <p>{data ? `${data.from} - ${data.to}` : 'Select a period to analyse'}</p>
            </div>
            <SummaryFilters
                frame={frame}
                timeClass={timeClass}
                onFrameChange={setFrame}
                onClassChange={setTimeClass}
            />
          </div>
          {isPending ? (
              <PageLoading />
          ) : error ? (
              <PageError error={error} subject={{ kind: 'data' }} onRetry={() => void refetch()} />
          ) : data && data.games === 0 ? (
                  <PageEmpty
                      line={noGamesMessage(frame, timeClass)}
                      hint="Try a longer time frame or another time class."
                      actions={(() => {
                        const longer = TIME_FRAMES[TIME_FRAMES.findIndex((f) => f.value === frame) + 1];
                        return longer ? [{ label: `Show ${longer.label}`, onClick: () => setFrame(longer.value) }] : [];
                      })()}
                  />
          ) : data ? (
              <div className="analytics-column" aria-busy={isFetching}>
                <div className="metric-grid metric-grid-four">
                  <StatCard
                      icon={BarChart3}
                      label="Games played"
                      value={<AnimatedNumber value={data.games} />}
                  />
                  <StatCard icon={Crown} label="Wins" value={<AnimatedNumber value={data.wins} />} />
                  <StatCard icon={Equal} label="Draws" value={<AnimatedNumber value={data.draws} />} />
                  <StatCard icon={X} label="Losses" value={<AnimatedNumber value={data.losses} />} />
                </div>
                <Panel className="summary-rate-panel">
                  <div className="result-rate">
                    <strong>Win rate</strong>
                    <strong>
                      <AnimatedNumber value={data.winRate} format={percent} />
                    </strong>
                  </div>
                  <div
                      className="outcome-bar"
                      aria-label={`${data.wins} wins (${shares?.wins}%), ${data.draws} draws (${shares?.draws}%), ${data.losses} losses (${shares?.losses}%)`}
                  >
                    <span style={{ width: `${(data.wins / data.games) * 100}%` }} />
                    <span style={{ width: `${(data.draws / data.games) * 100}%` }} />
                    <span style={{ width: `${(data.losses / data.games) * 100}%` }} />
                  </div>
                  {/* The key names each shade of the bar and its share (the counts are on the cards
                above); the bar's own label already says it all in words. */}
                  <ul className="outcome-legend" aria-hidden="true">
                    <li>
                      <i />
                      Wins <b>{shares?.wins}%</b>
                    </li>
                    <li>
                      <i />
                      Draws <b>{shares?.draws}%</b>
                    </li>
                    <li>
                      <i />
                      Losses <b>{shares?.losses}%</b>
                    </li>
                  </ul>
                </Panel>
                <div className="metric-grid metric-grid-three rating-summary-grid">
                  <StatCard
                      label="Expected rating"
                      value={rating(data.expectedRating)}
                      note={data.expectedRating === null ? 'Not available yet' : undefined}
                  />
                  <StatCard
                      label="Actual rating"
                      value={rating(data.actualRating)}
                      note={
                        data.lastChange === null
                            ? undefined
                            : `Change in period ${signedNumber(data.lastChange)} Elo`
                      }
                  />
                  {/* Expected minus actual, as the API computes it: a plus means room to climb. */}
                  <StatCard
                      label="Rating difference"
                      value={
                        data.difference === null ? (
                            formatEloChange(null)
                        ) : (
                            <AnimatedNumber value={data.difference} format={formatEloChange} />
                        )
                      }
                      note={data.difference === null ? undefined : 'Expected − actual'}
                  />
                </div>
                <Panel className="chart-panel">
                  <RatingChart
                      points={data.ratingHistory}
                      change={data.lastChange}
                      subtitle={`${periodText(frame)} · ${timeClass}${isFetching ? ' · Updating…' : ''}`}
                  />
                </Panel>
              </div>
          ) : null}
        </div>
        {breakdown && breakdown.games > 0 && (
            // Under the overview: scroll down to it. Dimmed while it catches up with the overview.
            <section
                className="summary-breakdown-section"
                aria-labelledby="summary-breakdown-title"
                aria-busy={isFetching || breakdown !== data}
            >
              <span className="eyebrow">BREAKDOWN / THE PERIOD TAKEN APART</span>
              <h3 id="summary-breakdown-title">Breakdown</h3>
              <Suspense fallback={<PageLoading label="Loading the breakdown…" />}>
                <SummaryBreakdown
                    insights={breakdown.insights}
                    history={breakdown.ratingHistory}
                    change={breakdown.lastChange}
                    timeFrame={breakdown.timeFrame}
                />
              </Suspense>
            </section>
        )}
      </div>
  );
}

/** The period in words: "Last 24 hours", "Last 7 days", "Last 6 months", "Last year (12 months)". */
function periodText(frame: TimeFrame): string {
  if (frame === 'all') return 'All available';
  if (frame === '1') return 'Last 24 hours';
  if (frame === '180') return 'Last 6 months';
  if (frame === '365') return 'Last year';
  return `Last ${frame} days`;
}
// CMG4-13: a period without games shows a message instead of empty statistics
function noGamesMessage(frame: TimeFrame, timeClass: TimeClass): string {
  return frame === 'all'
      ? `No ${timeClass} games played yet.`
      : `No ${timeClass} games in the ${periodText(frame).toLowerCase()}.`;
}