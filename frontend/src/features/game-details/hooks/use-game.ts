import { useQuery } from '@tanstack/react-query';
import { getApiMode } from '@/config/api';
import { getGame, getGameAnalysis } from '@/features/game-details/api/get-game';
import type { GameArchive } from '@/features/game-details/api/get-game';

/** Game for the game page (CMG4-63); see `getGame` for the parameters. */
export function useGame(username: string, gameId: string, archive?: GameArchive) {
  return useQuery({
    queryKey: ['game', username, gameId, archive?.year ?? null, archive?.month ?? null],
    queryFn: () => getGame(username, gameId, archive),
  });
}

/**
 * Engine analysis of the game for the move review (CMG4-18); see `getGameAnalysis`. Loaded
 * alongside the game, never in mock mode (the engine runs on the server). A game's analysis
 * does not change, so it is kept for as long as the page is open.
 */
export function useGameAnalysis(username: string, gameId: string, archive?: GameArchive) {
  return useQuery({
    queryKey: ['game-analysis', username, gameId, archive?.year ?? null, archive?.month ?? null],
    queryFn: () => getGameAnalysis(username, gameId, archive),
    enabled: getApiMode() !== 'mock',
    staleTime: Infinity,
  });
}
