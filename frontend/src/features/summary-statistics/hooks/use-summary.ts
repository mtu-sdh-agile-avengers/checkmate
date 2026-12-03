import { useQuery } from '@tanstack/react-query';
import { sameUsername } from '@/lib/query-client';
import { getSummary } from '@/features/summary-statistics/api/get-summary';
import type { TimeClass, TimeFrame } from '@/types/chess';

export function useSummary(username: string, frame: TimeFrame, timeClass: TimeClass) {
  return useQuery({
    queryKey: ['summary', username, frame, timeClass],
    queryFn: () => getSummary(username, frame, timeClass),
    // Another period or time class: the numbers on screen stay (dimmed) until the new ones
    // arrive, instead of the whole panel blinking to a spinner. Only for the same player.
    placeholderData: (previous, previousQuery) =>
      sameUsername(previousQuery?.queryKey, username) ? previous : undefined,
  });
}
