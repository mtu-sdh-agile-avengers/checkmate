import { useId, useRef, useState, type CSSProperties } from 'react';
import { ArrowUpDown, ChevronLeft, ChevronRight, Search, X } from 'lucide-react';
import { useDebouncedValue } from '@/hooks/use-debounced-value';
import {PageEmpty, PageError, PageLoading} from '@/components/ui/page-status';
import { TimeClassSelect } from '@/components/ui/time-class-select';
import { useGameHistory } from '@/features/game-history/hooks/use-game-history';
import {
  CHESS_COM_FIRST_MONTH,
  clampMonth,
  compareMonths,
  monthsOfYear,
  nextMonth,
  previousMonth,
  sameMonth,
  yearsBetween,
} from '@/features/game-history/utils/months';
import type {
    GameArchive,
    GameListItem,
    GamePageSize,
    GameResult,
    GameSortBy,
    SortOrder,
    TimeClass,
} from '@/types/chess';
import { formatMonth, formatTimeClass } from '@/utils/format';
import { scrollBackToStart } from '@/utils/scroll';
import './game-history-page.css';

/** Games per page the list offers: sizes the API accepts (5, 10, 15, 30, 50, 100). */
const PAGE_SIZES: readonly GamePageSize[] = [10, 30, 50, 100];
const DEFAULT_PAGE_SIZE: GamePageSize = 30;

/** Orders of the list: by when the game ended or by the average rating of both players. */
type SortOption = { value: string; label: string; sortBy: GameSortBy; sortOrder: SortOrder };
const DEFAULT_SORT: SortOption = {
    value: 'date-desc',
    label: 'Newest first',
    sortBy: 'matchDateTime',
    sortOrder: 'desc',
};
const SORT_OPTIONS: readonly SortOption[] = [
    DEFAULT_SORT,
    { value: 'date-asc', label: 'Oldest first', sortBy: 'matchDateTime', sortOrder: 'asc' },
    { value: 'rating-desc', label: 'Highest rated', sortBy: 'avgRating', sortOrder: 'desc' },
    { value: 'rating-asc', label: 'Lowest rated', sortBy: 'avgRating', sortOrder: 'asc' },
];

const RESULTS: Record<GameResult, string> = { win: 'Win', loss: 'Loss', draw: 'Draw' };
/** "January" … "December", for the month picker. */
const MONTH_NAMES = Array.from({ length: 12 }, (_, index) =>
    new Date(Date.UTC(2000, index, 1)).toLocaleDateString('en-US', {
      month: 'long',
      timeZone: 'UTC',
    }),
);

/**
 * Games channel of the single player view (CMG4-54): the player's games of one month on
 * Chess.com, newest first, 30 to a page by default (10, 50 or 100 on request). It opens on the
 * latest month with games; the arrows step a month back and forward, and the month and year
 * pickers jump straight to any month from `since` (the month the player joined, when known) to
 * the latest one. Choosing a game calls `onOpen`, and the player view shows that game
 * (game-details) in place of the list.
 */
export function GameHistoryPage({
                                  username,
                                  onOpen,
                                  since,
                                }: {
  username: string;
  onOpen: (game: GameListItem) => void;
  since?: GameArchive | null;
}) {
  const [timeClass, setTimeClass] = useState<TimeClass | 'all'>('all');
  // The month on screen; undefined is the latest month with games (the API's default).
  const [month, setMonth] = useState<GameArchive>();
  const [page, setPage] = useState(1);
    const [pageSize, setPageSize] = useState<GamePageSize>(DEFAULT_PAGE_SIZE);
    const [sort, setSort] = useState<SortOption>(DEFAULT_SORT);
    const [opponentInput, setOpponentInput] = useState('');
    const opponent = useDebouncedValue(opponentInput.trim(), 300);
    // A new search starts from page 1 (state adjusted during render, like `latest` below).
    const [searched, setSearched] = useState(opponent);
    if (searched !== opponent) {
        setSearched(opponent);
        setPage(1);
    }
    const { data, isPending, isPlaceholderData, error, refetch } = useGameHistory(username, {
        archive: month,
        timeClass: timeClass === 'all' ? undefined : timeClass,
        opponent: opponent || undefined,
        sortBy: sort.sortBy,
        sortOrder: sort.sortOrder,
        pageSize,
        page,
    });

  // Which month is the latest is only known from an answer without a month: remember it, as
  // the month the pickers and "Later month" stop at.
  const [latest, setLatest] = useState<GameArchive | null>(null);
  if (
      month === undefined &&
      !isPlaceholderData &&
      data?.archive &&
      !sameMonth(data.archive, latest)
  )
    setLatest(data.archive);
  const shownMonth = month ?? latest;

    // Paging is only needed with more than one page. When it is not, the controls switch off:
    // with a flicker when they were on screen a moment ago ("flicker"), at once when they have
    // not been on screen yet ("still": a month that fits one page from the start).
    const paging = Boolean(data && data.totalPages > 1);

    // While a page loads, the one before stays on screen and its page count still holds (a page
    // turn keeps the month, filters and size). Should the answer have fewer pages after all (a
    // filter changed while Older was pressed), go to its last page instead of an empty one.
    if (data && !isPlaceholderData && data.totalPages > 0 && page > data.totalPages)
        setPage(data.totalPages);

    const [pagingShown, setPagingShown] = useState(false);
    if (paging && !pagingShown) setPagingShown(true);
    const pagerOff = paging ? undefined : pagingShown ? 'flicker' : 'still';
  // The earliest month on offer: the month the player joined, or Chess.com's first archive month.
  const first =
      since && latest && compareMonths(since, latest) <= 0 ? since : CHESS_COM_FIRST_MONTH;

  const showMonth = (next: GameArchive | undefined) => {
    setMonth(next);
    setPage(1);
  };
  // Any month the arrows or the pickers ask for, kept inside first..latest. The latest month
  // is asked for without a month (undefined), as on opening, so its answer is the same.
  const goTo = (target: GameArchive) => {
    if (!latest) return;
    const inside = clampMonth(target, first, latest);
    showMonth(compareMonths(inside, latest) >= 0 ? undefined : inside);
  };
  const earlier =
      shownMonth && compareMonths(shownMonth, first) > 0
          ? () => goTo(previousMonth(shownMonth))
          : undefined;
  const later = month ? () => goTo(nextMonth(month)) : undefined;
  // Back to the latest month in one step, from any month (it is the month the page opens on).
  const toLatest = month ? () => showMonth(undefined) : undefined;

    // Another page of the same month (Newer, Older, another page size): those controls sit at
    // the foot of the list, so the list goes back to its first row, where the new page starts
    // (narrow screens, where the page scrolls instead: back up to the title, if out of view).
    // At once, not smoothly: the rows change anyway, there is nothing to follow on the way.
    const top = useRef<HTMLDivElement>(null);
    const list = useRef<HTMLOListElement>(null);
    const turnPage = (next: number) => {
        setPage(next);
        if (list.current) scrollBackToStart(list.current, top.current ?? undefined);
    };


  return (
      <div className="statistics-page game-history-page" ref={top}>
        <div className="page-title-row">
          <div>
            <span className="eyebrow">GAMES / MATCH HISTORY</span>
            <h2 tabIndex={-1}>Recent games</h2>
              <p title={opponent || undefined}>{subtitle(data?.archive, data?.totalGames, timeClass, opponent)}</p>
          </div>
          <div className="summary-filters" aria-label="Game history filters">
            <MonthPicker
                shown={shownMonth}
                first={first}
                last={latest}
                onPick={goTo}
                onEarlier={earlier}
                onLater={later}
                onLatest={toLatest}
            />
            <TimeClassSelect
                value={timeClass}
                onChange={(value) => {
                  setTimeClass(value);
                  setPage(1);
                }}
                allLabel="All"
            />
              <OpponentSearch value={opponentInput} onChange={setOpponentInput} />
              <SortSelect
                  value={sort}
                  onChange={(next) => {
                      setSort(next);
                      turnPage(1);
                  }}
              />
          </div>
        </div>
        {isPending ? (
            <PageLoading label="Loading games…" />
        ) : error ? (
            <PageError error={error} subject={{ kind: 'data' }} onRetry={() => void refetch()} />
        ) : data && data.items.length === 0 ? (
            <PageEmpty
                line={
                    opponent && data.archive
                        ? `No games against “${opponent}” in ${formatMonth(data.archive)}.`
                        : emptyMessage(data.archive, timeClass)
                }
                hint={opponent ? 'Check the spelling or clear the search.' : 'Try another month or time class.'}
                actions={[
                    ...(opponent ? [{ label: 'Clear search', onClick: () => setOpponentInput('') }] : []),
                    ...(earlier ? [{ label: '‹ Earlier month', onClick: earlier }] : []),
                    ...(timeClass !== 'all'
                        ? [{ label: 'All time classes', onClick: () => { setTimeClass('all'); setPage(1); } }]
                        : []),
                ]}
            />
        ) : data ? (
            <div className="panel game-list-panel" aria-busy={isPlaceholderData}>
              <div className="game-list-head" aria-hidden="true">
                <span>Result</span>
                <span>Opponent</span>
                <span>Played as</span>
                <span>Time control</span>
                <span>Ended</span>
              </div>
              <ol
                  ref={list}
                  className="game-list"
                  aria-label={
                      data.archive
                          ? `Games of ${formatMonth(data.archive)}, ${sort.label.toLowerCase()}`
                          : 'Games'
                  }
              >
                {data.items.map((game, index) => (
                    // --i staggers the rows tuning in.
                    <li key={game.id} style={{ '--i': index } as CSSProperties}>
                      <GameRow game={game} onOpen={() => onOpen(game)} />
                    </li>
                ))}
              </ol>
              {/* Paging when there is more than one page; the page size is always on offer. */}
                {/* The paging controls stay in place and switch on and off like the rest of the
              set (game-history-page.css) instead of popping in and out with the page size;
              switched off, they are hidden from assistive technology and cannot be used. */}
                <div className="game-pager">
                    <button
                        type="button"
                        className="tv-button"
                        aria-label="Newer games"
                        onClick={() => turnPage(page - 1)}
                        disabled={page <= 1}
                        data-off={pagerOff}
                        aria-hidden={pagerOff && true}
                        inert={pagerOff !== undefined}
                    >
                        <ChevronLeft size={16} aria-hidden="true" /> Newer
                    </button>
                    {/* Keyed by its text: a new page or page count tunes in afresh. */}
                    <span
                        key={`${page}/${data.totalPages}`}
                        className="game-pager__page"
                        data-off={pagerOff}
                        aria-hidden={pagerOff && true}
                    >
              Page {page} of {data.totalPages}
            </span>
                    <PageSizeSelect
                        value={pageSize}
                        onChange={(size) => {
                            setPageSize(size);
                            turnPage(1);
                        }}
                    />
                    <button
                        type="button"
                        className="tv-button"
                        aria-label="Older games"
                        onClick={() => turnPage(page + 1)}
                        disabled={page >= data.totalPages}
                        data-off={pagerOff}
                        aria-hidden={pagerOff && true}
                        inert={pagerOff !== undefined}
                    >
                        Older <ChevronRight size={16} aria-hidden="true" />
                    </button>
                </div>
            </div>
        ) : null}
      </div>
  );
}

/** One game: result, opponent, the side the player had, time control and when it ended. */
function GameRow({ game, onOpen }: { game: GameListItem; onOpen: () => void }) {
  const result = RESULTS[game.result];
  const side = game.player.color === 'white' ? 'White' : 'Black';
  const format = `${formatTimeClass(game.timeClass)} · ${game.timeControl}`;
  return (
      <button
          type="button"
          className="game-row"
          data-game-id={game.id}
          onClick={onOpen}
          aria-label={`${result} against ${game.opponent.username} (${game.opponent.rating}) as ${side}, ${format}, ${game.dateTime}`}
      >
      <span className="game-result" data-result={game.result}>
        {result}
      </span>
        <span className="game-row__opponent">
        <b>{game.opponent.username}</b>
        <span>{game.opponent.rating}</span>
      </span>
        <span className="game-row__side">
        <i className="side-chip" data-color={game.player.color} />
          {side}
      </span>
        <span className="game-row__format">{format}</span>
        <span className="game-row__date">{game.dateTime}</span>
        <ChevronRight className="game-row__go" size={18} aria-hidden="true" />
      </button>
  );
}

/**
 * The month on screen: arrows step a month back and forward (a missing handler disables its
 * arrow), and the month and year pickers jump to any month from `first` to `last`. Until the
 * latest month is known (`last`), it only says "Latest".
 */
function MonthPicker({shown, first, last, onPick, onEarlier, onLater, onLatest}: {
  shown: GameArchive | null;
  first: GameArchive;
  last: GameArchive | null;
  onPick: (month: GameArchive) => void;
  onEarlier?: () => void;
  onLater?: () => void;
  onLatest?: () => void;
}) {
  const id = useId();
  return (
      <div className="filter-unit">
      <span className="filter-label" id={id}>
        Month
      </span>
        <div className="month-stepper" role="group" aria-labelledby={id}>
          <button type="button" onClick={onEarlier} disabled={!onEarlier} aria-label="Earlier month">
            <ChevronLeft size={17} aria-hidden="true" />
          </button>
          {shown && last ? (
              <span className="month-stepper__picks">
            <select
                aria-label="Month"
                value={shown.month}
                onChange={(event) => onPick({ year: shown.year, month: Number(event.target.value) })}
            >
              {monthsOfYear(shown.year, first, last).map((month) => (
                  <option key={month} value={month}>
                    {MONTH_NAMES[month - 1]}
                  </option>
              ))}
            </select>
                {/* A year where the shown month is out of range lands on its nearest month. */}
                <select
                    aria-label="Year"
                    value={shown.year}
                    onChange={(event) => onPick({ year: Number(event.target.value), month: shown.month })}
                >
              {yearsBetween(first, last).map((year) => (
                  <option key={year} value={year}>
                    {year}
                  </option>
              ))}
            </select>
          </span>
          ) : (
              <span aria-live="polite">Latest</span>
          )}
          <button type="button" onClick={onLater} disabled={!onLater} aria-label="Later month">
            <ChevronRight size={17} aria-hidden="true" />
          </button>
            <button
                type="button"
                className="month-stepper__latest"
                onClick={onLatest}
                disabled={!onLatest}
                aria-label="Latest month"
            >
                Latest
            </button>
        </div>
      </div>
  );
}

/** How many games a page holds. "Show … per page" is for the eye; the select is named for
 *  assistive technology. */
function PageSizeSelect({value, onChange}: {value: GamePageSize; onChange: (size: GamePageSize) => void; }) {
  return (
      <span className="game-pager__size">
      <span aria-hidden="true">Show</span>
      <select
          aria-label="Games per page"
          value={value}
          onChange={(event) => onChange(Number(event.target.value) as GamePageSize)}
      >
        {PAGE_SIZES.map((size) => (
            <option key={size} value={size}>
              {size}
            </option>
        ))}
      </select>
      <span aria-hidden="true">per page</span>
    </span>
  );
}

/** Narrows the list to opponents whose username contains the text; Escape or × clears it. */
function OpponentSearch({ value, onChange }: { value: string; onChange: (value: string) => void }) {
    const id = useId();
    return (
        <div className="filter-unit opponent-filter">
            <label className="filter-label" htmlFor={id}>
                Search Opponent
            </label>
            <div className="select-wrap opponent-search">
                <Search size={18} aria-hidden="true" />
                <input
                    id={id}
                    type="search"
                    value={value}
                    placeholder="Username"
                    maxLength={50}
                    autoComplete="off"
                    spellCheck={false}
                    onChange={(event) => onChange(event.target.value)}
                    onKeyDown={(event) => {
                        if (event.key === 'Escape') onChange('');
                    }}
                />
                {/* Always in the layout, so the field never changes size; hidden while empty. */}
                <button
                    type="button"
                    className="opponent-search__clear"
                    onClick={() => onChange('')}
                    disabled={!value}
                    aria-label="Clear opponent search"
                >
                    <X size={14} aria-hidden="true" />
                </button>
            </div>
        </div>
    );
}

/** Order of the list: by date or by the average rating of both players. */
function SortSelect({value, onChange,}: {
    value: SortOption;
    onChange: (value: SortOption) => void;
}) {
    const id = useId();
    return (
        <div className="filter-unit sort-filter">
            <label className="filter-label" htmlFor={id}>
                Sort
            </label>
            <div className="select-wrap">
                <ArrowUpDown size={18} aria-hidden="true" />
                <select
                    id={id}
                    value={value.value}
                    onChange={(event) =>
                        onChange(
                            SORT_OPTIONS.find((option) => option.value === event.target.value) ?? DEFAULT_SORT,
                        )
                    }
                >
                    {SORT_OPTIONS.map((option) => (
                        <option key={option.value} value={option.value}>
                            {option.label}
                        </option>
                    ))}
                </select>
            </div>
        </div>
    );
}

/** Longest opponent name shown in the subtitle; longer ones end in "…" so the title row never wraps. */
const SUBTITLE_NAME_MAX = 8;

function shortName(name: string): string {
    return name.length > SUBTITLE_NAME_MAX ? `${name.slice(0, SUBTITLE_NAME_MAX).trimEnd()}…` : name;
}

function subtitle(
    archive: GameArchive | null | undefined,
    total: number | undefined,
    timeClass: TimeClass | 'all',
    opponent = '',
): string {
    if (archive === undefined || total === undefined) return 'The latest month on Chess.com';
    if (archive === null) return 'No games on Chess.com yet';
    const count = `${total} ${timeClass === 'all' ? '' : `${timeClass} `}${total === 1 ? 'game' : 'games'}`;
    const vs = opponent ? ` vs “${shortName(opponent)}”` : '';
    return `${formatMonth(archive)} · ${count}${vs}`;
}

function emptyMessage(archive: GameArchive | null, timeClass: TimeClass | 'all'): string {
  if (archive === null) return 'No games on Chess.com yet.';
  return `No ${timeClass === 'all' ? '' : `${timeClass} `}games in ${formatMonth(archive)}.`;
}