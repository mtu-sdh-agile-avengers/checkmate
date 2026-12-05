import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ExternalLink } from 'lucide-react';
import { TopDownBoard } from '@/components/chess/top-down-board';
import { PageError, PageLoading } from '@/components/ui/page-status';
import { Panel } from '@/components/ui/panel';
import { getApiMode } from '@/config/api';
import {
  ANALYSIS_NEEDS_BACKEND_MESSAGE,
  type GameMoveEvaluation,
  type MoveCategory,
} from '@/features/game-details/api/get-game';
import { useGame, useGameAnalysis } from '@/features/game-details/hooks/use-game';
import { readOpening, readPgn, toFullMoves } from '@/features/game-details/utils/read-pgn';
import { EvalBar } from '@/features/play-computer/components/eval-bar';
import type { GameArchive, GameDetails, GamePlayer, GameResult, PlayerColor } from '@/types/chess';
import { formatNumber, formatTimeClass, formatUtc } from '@/utils/format';
import './game-details-page.css';

const RESULTS: Record<GameResult, string> = { win: 'Win', loss: 'Loss', draw: 'Draw' };

const CATEGORIES: Record<MoveCategory, string> = {
  best: 'Best move',
  good: 'Good move',
  inaccuracy: 'Inaccuracy',
  miss: 'Miss',
  blunder: 'Blunder',
};

type GameAnalysisState = ReturnType<typeof useGameAnalysis>;

/**
 * One game on the Games channel of the single player view (CMG4-17): who played whom, how it
 * ended, the final position and the moves, from the game details endpoint. `archive` is the
 * month the game is in (every row of the game history list has it), so the backend looks in
 * the right monthly archive. `onBack` returns to the list.
 *
 * Move review (CMG4-18): the game analysis endpoint is loaded alongside the game. Once it has
 * arrived, every move in the list is a button that sets the board to the position after it,
 * with the evaluation bar beside the board and the engine's rating of the move under it.
 */
export function GameDetailsPage({
  username,
  gameId,
  archive,
  onBack,
}: {
  username: string;
  gameId: string;
  archive?: GameArchive;
  onBack: () => void;
}) {
  const { data, isPending, error, refetch } = useGame(username, gameId, archive);
  const analysis = useGameAnalysis(username, gameId, archive);
  // Keyboard and screen reader users land on the game when the picture changes to it.
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
  }, []);
  const [white, black] = data ? sides(data) : [null, null];

  return (
    <div className="statistics-page game-details-page">
      <div className="page-title-row">
        <div>
          <span className="eyebrow">{data ? `GAME / ${data.date.toUpperCase()}` : 'GAME'}</span>
          <h2 ref={heading} tabIndex={-1}>
            {white && black ? `${white.username} vs ${black.username}` : 'Game details'}
          </h2>
          <p>
            {data
              ? `${formatTimeClass(data.timeClass)} · ${data.timeControl} · ${data.rated ? 'Rated' : 'Casual'}`
              : 'From the Chess.com archive'}
          </p>
        </div>
        <div className="game-details__actions">
          <button type="button" className="tv-button" onClick={onBack}>
            <ArrowLeft size={16} aria-hidden="true" /> All games
          </button>
          {data && (
            <a className="tv-button" href={data.url} target="_blank" rel="noreferrer">
              View on Chess.com <ExternalLink size={15} aria-hidden="true" />
              <span className="sr-only"> (opens in a new tab)</span>
            </a>
          )}
        </div>
      </div>
      {isPending ? (
        <PageLoading label="Loading game…" />
      ) : error ? (
        <PageError
          error={error}
          subject={{ kind: 'game' }}
          back={{ label: 'Back to the games', onClick: onBack }}
          onRetry={() => void refetch()}
        />
      ) : data ? (
        <GameBody game={data} analysis={analysis} />
      ) : null}
    </div>
  );
}

function GameBody({ game, analysis }: { game: GameDetails; analysis: GameAnalysisState }) {
  const pgn = useMemo(() => readPgn(game.pgn), [game.pgn]);
  const moves = toFullMoves(pgn);
  const opening = readOpening(pgn.tags);
  const [white, black] = sides(game);
  const variant =
    game.rules === 'chess' ? null : game.rules === 'chess960' ? 'Chess960' : game.rules;

  // The analysis has a position for every half-move of the PGN; the review needs both to agree.
  const evaluated =
    analysis.data && pgn.moves.length > 0 && analysis.data.moves.length === pgn.moves.length
      ? analysis.data.moves
      : null;
  // The half-move picked in the move list (0 = the first); none picked: the final position.
  const [picked, setPicked] = useState<number | null>(null);
  const last = evaluated ? evaluated.length - 1 : null;
  const shown = last === null ? null : Math.min(picked ?? last, last);
  const current = evaluated && shown !== null ? (evaluated[shown] ?? null) : null;
  // A move before the last one is shown (otherwise the board shows the final position).
  const earlier = current !== null && shown !== null && shown !== last ? current : null;
  // A half-move's place in pgn.moves from its row in the list (a game can start with Black).
  const offset = pgn.firstMove.black ? 1 : 0;
  const indexOf = (row: number, side: PlayerColor) => 2 * row - offset + (side === 'black' ? 1 : 0);
  const position = earlier ? `Position after ${moveName(earlier)}` : 'Final position';
  // The bar waits (dimmed) while the analysis loads; without a backend or engine it is left out.
  const showEvalBar = getApiMode() !== 'mock' && !analysis.isError;

  return (
    <div className="game-details__body">
      {/* data-stepping: a move was picked, the board switches positions without the set-out */}
      <figure className="game-details__board" data-stepping={picked !== null || undefined}>
        <div className="review-board">
          {showEvalBar && <EvalBar evaluation={current} ready={evaluated !== null} />}
          {/* Seen from the player's side of the board. */}
          <TopDownBoard
            placement={current?.fen ?? game.finalFen}
            lastMove={current && { from: current.uci.slice(0, 2), to: current.uci.slice(2, 4) }}
            orientation={game.player.color}
            label={`${position}, ${game.player.username} playing ${game.player.color}`}
          />
        </div>
        <figcaption>
          {earlier
            ? `After ${moveName(earlier)}`
            : `Final position · ${moves.length} ${moves.length === 1 ? 'move' : 'moves'}`}
        </figcaption>
        <MoveRating analysis={analysis} move={current} />
      </figure>
      <div className="game-details__info">
        <Panel className="game-players">
          <PlayerLine color="white" side={white} outcome={outcomeOf(game, 'white')} />
          <PlayerLine color="black" side={black} outcome={outcomeOf(game, 'black')} />
        </Panel>
        <dl className="game-facts">
          <div className="game-facts__wide">
            <dt>Outcome</dt>
            <dd>{pgn.tags.Termination ?? `${RESULTS[game.result]} for ${game.player.username}`}</dd>
          </div>
          <div>
            <dt>Ended</dt>
            <dd>{formatUtc(game.endTime)}</dd>
          </div>
          <div>
            <dt>Average rating</dt>
            <dd>{formatNumber(Math.round(game.averageRating))}</dd>
          </div>
          {opening && (
            <div className="game-facts__wide">
              <dt>Opening</dt>
              <dd>{opening}</dd>
            </div>
          )}
          {variant && (
            <div>
              <dt>Variant</dt>
              <dd>{variant}</dd>
            </div>
          )}
        </dl>
        <Panel className="move-panel">
          <h3>Moves</h3>
          {moves.length === 0 ? (
            <p className="move-panel__none">No moves were played.</p>
          ) : (
            <ol className="move-list">
              {moves.map(({ number, white: whiteMove, black: blackMove }, row) => (
                <li key={number}>
                  <span className="move-list__number">{number}.</span>
                  {(
                    [
                      ['white', whiteMove],
                      ['black', blackMove],
                    ] as const
                  ).map(([side, san]) => {
                    const index = indexOf(row, side);
                    if (!san || !evaluated) {
                      return <span key={side}>{san ?? (side === 'white' ? '…' : '')}</span>;
                    }
                    return (
                      <button
                        key={side}
                        type="button"
                        className="move-list__move"
                        aria-current={index === shown ? 'step' : undefined}
                        aria-label={`${number}${side === 'white' ? '.' : '...'} ${san}`}
                        data-category={evaluated[index]?.category}
                        onClick={() => setPicked(index)}
                      >
                        {san}
                      </button>
                    );
                  })}
                </li>
              ))}
            </ol>
          )}
        </Panel>
      </div>
    </div>
  );
}

/**
 * Under the board: the engine's rating of the move shown ("Best move", "Inaccuracy · best was
 * Nc6"), or why there is none yet (analysing, no backend, the engine failed: with Try again).
 */
function MoveRating({
  analysis,
  move,
}: {
  analysis: GameAnalysisState;
  move: GameMoveEvaluation | null;
}) {
  if (getApiMode() === 'mock') {
    return <p className="move-rating move-rating--note">{ANALYSIS_NEEDS_BACKEND_MESSAGE}</p>;
  }
  if (analysis.isError) {
    return (
      <div className="move-rating move-rating--note" role="alert">
        <span>{analysis.error.message}</span>
        <button type="button" className="tv-button" onClick={() => void analysis.refetch()}>
          Try again
        </button>
      </div>
    );
  }
  if (analysis.isPending) {
    return (
      <p className="move-rating move-rating--note" role="status">
        Analysing the moves…
      </p>
    );
  }
  if (!move) {
    return <p className="move-rating move-rating--note">No moves to review.</p>;
  }
  const better = move.category !== 'best' && move.bestMoveSan && move.bestMoveSan !== move.san;
  return (
    <p className="move-rating" data-category={move.category} role="status">
      <span>{moveName(move)}</span>
      <b>{CATEGORIES[move.category]}</b>
      {better && <span>best was {move.bestMoveSan}</span>}
    </p>
  );
}

/** "12. Nf3" for White's move, "12... Nc6" for Black's. */
function moveName(move: GameMoveEvaluation): string {
  return `${move.moveNumber}${move.color === 'white' ? '.' : '...'} ${move.san}`;
}

const SCORES: Record<GameResult, { score: string; words: string }> = {
  win: { score: '1', words: 'won' },
  loss: { score: '0', words: 'lost' },
  draw: { score: '½', words: 'drew' },
};

/** One side of the board: colour, name, rating and score (1, 0 or ½). */
function PlayerLine({
  color,
  side,
  outcome,
}: {
  color: PlayerColor;
  side: GamePlayer;
  outcome: GameResult;
}) {
  const { score, words } = SCORES[outcome];
  return (
    <div className="game-player">
      <i className="side-chip" data-color={color} aria-hidden="true" />
      <span className="game-player__name">
        <span className="sr-only">{color === 'white' ? 'White' : 'Black'}: </span>
        {side.username}
      </span>
      <span className="game-player__rating">{side.rating}</span>
      <span className="game-player__score">
        <span aria-hidden="true">{score}</span>
        <span className="sr-only">, {words}</span>
      </span>
    </div>
  );
}

/** White first, then Black. */
function sides(game: GameDetails): [GamePlayer, GamePlayer] {
  return game.player.color === 'white'
    ? [game.player, game.opponent]
    : [game.opponent, game.player];
}

/** The game's result for the side playing `color` (`result` is the player's). */
function outcomeOf(game: GameDetails, color: PlayerColor): GameResult {
  if (game.player.color === color || game.result === 'draw') return game.result;
  return game.result === 'win' ? 'loss' : 'win';
}
