import { useSyncExternalStore } from 'react';
import { pinnedPlayersStore } from '@/features/pinned-players/store/pinned-players-store';

export function usePinnedPlayers() {
  return useSyncExternalStore(pinnedPlayersStore.subscribe, pinnedPlayersStore.getAll);
}

export function useIsPinned(username: string) {
  return useSyncExternalStore(pinnedPlayersStore.subscribe, () => pinnedPlayersStore.has(username));
}
