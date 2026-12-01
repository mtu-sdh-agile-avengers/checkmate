import { useQueries } from '@tanstack/react-query';
import { TIME_CLASSES } from '@/config/constants';
import { getCurrentRating } from '@/features/pinned-players/api/get-current-rating';
import {
  cachedRating,
  pinnedPlayersStore,
  type PinnedPlayer,
} from '@/features/pinned-players/store/pinned-players-store';

const RATING_STALE_MS = 60 * 60 * 1000; // ratings older than an hour are refreshed in the background

/** One query per time class, in TIME_CLASSES order. Remembered ratings show at once. */
export function usePinnedRatings(player: PinnedPlayer) {
  return useQueries({
    queries: TIME_CLASSES.map(({ value: timeClass }) => {
      const cached = cachedRating(player, timeClass);
      return {
        queryKey: ['pinned-rating', player.username.toLowerCase(), timeClass],
        queryFn: async ({ signal }: { signal: AbortSignal }) => {
          const rating = await getCurrentRating(player.username, timeClass, signal);
          pinnedPlayersStore.saveRating(player.username, timeClass, rating);
          return rating;
        },
        initialData: cached?.value,
        initialDataUpdatedAt: cached ? Date.parse(cached.at) : undefined,
        staleTime: RATING_STALE_MS,
      };
    }),
  });
}
