import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { getCareer, getMonthlyRatings } from '@/features/overall-statistics/api/get-overall';
import { sameUsername } from '@/lib/query-client';
import type { TimeClass } from '@/types/chess';

/** The player's whole career (every time class at once): one request. */
export function useCareer(username: string) {
  return useQuery({
    queryKey: ['career', username],
    queryFn: () => getCareer(username),
    enabled: Boolean(username),
  });
}

/**
 * The rating month by month, a year at a time: the latest year first, then `fetchNextPage`
 * adds the year before it (pages[0] is the latest year, the last page the earliest).
 */
export function useMonthlyRatings(username: string, timeClass: TimeClass, enabled = true) {
  return useInfiniteQuery({
    queryKey: ['monthly-ratings', username, timeClass],
    queryFn: ({ pageParam }) => getMonthlyRatings(username, timeClass, pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.earlier ?? undefined,
    enabled: Boolean(username) && enabled,
    // Another time class: the chart on screen stays (dimmed) until the new one arrives.
    placeholderData: (previous, previousQuery) =>
        sameUsername(previousQuery?.queryKey, username) ? previous : undefined,
  });
}
