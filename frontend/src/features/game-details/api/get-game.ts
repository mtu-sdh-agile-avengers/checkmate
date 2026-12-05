import { getApiMode } from '@/config/api';
import { apiGet } from '@/lib/api-client';
import { mockGetGame } from '@/lib/mock-api';
import type { GameArchive, GameDetails, PlayerColor } from '@/types/chess';
import { toGameSummary, type GameDto } from '@/utils/games';

/** Response of GET /api/v1/players/{username}/games/ (backend: GameBoardDetailsResponse). */
export type GameDetailsDto = GameDto & {
  pgn: string;
  initialSetup: string; // FEN
  fen: string; // FEN of the final position
};

/** Chess.com monthly archive of a game: the month the game ended (UTC). */
export type { GameArchive };

/**
 * Loads one game of the player for the game page.
 *
 * @param gameId Chess.com game id (or game URL)
 * @param archive archive month of the game; without it the backend looks in the latest month.
 *   The game history list (CMG4-14) gives it for every game, so pass it when you have it.
 * @throws ApiError e.g. 404 "Game 123 was not found in hikaru's games from 2026-10"
 */
export async function getGame(
  username: string,
  gameId: string,
  archive?: GameArchive,
): Promise<GameDetails> {
  if (getApiMode() === 'mock') return mockGetGame(username, gameId, archive);

  const dto = await apiGet<GameDetailsDto>(
    `/players/${encodeURIComponent(username)}/games/`,
    gameSearchParams(gameId, archive),
  );
  return toGameDetails(dto);
}

/** The engine's verdict on a move, from the mover's side (backend: MoveCategory). */
export type MoveCategory = 'best' | 'good' | 'inaccuracy' | 'miss' | 'blunder';

/** One half-move of the game analysis (backend: MoveEvaluationResponse). */
export type GameMoveEvaluation = {
  ply: number; // 1, 2, 3, ... (half-moves)
  moveNumber: number; // as in the PGN: 1, 1, 2, ...
  color: PlayerColor; // who made the move
  san: string;
  uci: string;
  fen: string; // the position after the move
  evalCp: number; // after the move, White's view, in centipawns; a forced mate is ±(10000 - moves)
  mateIn: number | null; // forced mate after the move: > 0 White mates, < 0 Black mates, 0 checkmate
  bestMoveSan: string | null; // the engine's best move in the position before this one
  category: MoveCategory;
};

/** Response of GET /api/v1/players/{username}/games/analyze (backend: GameAnalysisResponse). */
export type GameAnalysis = {
  gameId: string;
  gameUrl: string;
  engine: string; // e.g. "Stockfish 17"
  depth: number;
  initialFen: string; // the position before the first move
  moves: GameMoveEvaluation[];
};

/** The server runs the engine, so mock mode cannot analyse a game. */
export const ANALYSIS_NEEDS_BACKEND_MESSAGE =
  'The move review needs the backend: start it and set VITE_API_MODE=live in frontend/.env.';

/**
 * Every move of the game evaluated by the backend's engine (Stockfish): the position after it,
 * the evaluation and how good the move was. Takes a few seconds (~10-15 s for a long game).
 *
 * @param gameId Chess.com game id (or game URL), as for `getGame`
 * @param archive archive month of the game, as for `getGame`
 * @throws ApiError e.g. 503 "Error during loading a game. Please try again" (the engine is down)
 */
export async function getGameAnalysis(
  username: string,
  gameId: string,
  archive?: GameArchive,
): Promise<GameAnalysis> {
  if (getApiMode() === 'mock') throw new Error(ANALYSIS_NEEDS_BACKEND_MESSAGE);

  return apiGet<GameAnalysis>(
    `/players/${encodeURIComponent(username)}/games/analyze`,
    gameSearchParams(gameId, archive),
  );
}

function gameSearchParams(gameId: string, archive?: GameArchive): Record<string, string> {
  const params: Record<string, string> = { search: gameId };
  if (archive) {
    params.year = String(archive.year);
    params.month = String(archive.month);
  }
  return params;
}

/** Maps the API response to the shape the game page uses. */
export function toGameDetails(dto: GameDetailsDto): GameDetails {
  return {
    ...toGameSummary(dto),
    pgn: dto.pgn,
    initialFen: dto.initialSetup,
    finalFen: dto.fen,
  };
}
