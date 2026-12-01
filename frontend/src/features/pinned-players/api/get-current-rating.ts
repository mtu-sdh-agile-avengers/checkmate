import { getApiMode } from '@/config/api';
import { apiGet } from '@/lib/api-client';
import { mockGetSummary } from '@/lib/mock-api';
import type { TimeClass } from '@/types/chess';
import { oneAtATime } from '@/utils/one-at-a-time';

/** The part of GET /players/{username}/summary this feature needs. */
type SummaryRatingDto = { rating: { current: number | null } };

// The API allows one /summary request a second per visitor: the list asks one at a time.
const SUMMARY_GAP_MS = 1100;

const queuedSummary = oneAtATime(
  async (username: string, timeClass: TimeClass, signal?: AbortSignal) => {
    // The list may be gone by the time our turn comes (unpinned, page left): skip the request.
    if (signal?.aborted) throw new DOMException('Request cancelled', 'AbortError');
    return apiGet<SummaryRatingDto>(`/players/${encodeURIComponent(username)}/summary`, {
      period: 'all',
      timeClass,
    });
  },
  SUMMARY_GAP_MS,
);

/** Current rating of `username` in `timeClass`; null if they never played it. */
export async function getCurrentRating(
  username: string,
  timeClass: TimeClass,
  signal?: AbortSignal,
): Promise<number | null> {
  if (getApiMode() === 'mock')
    return (await mockGetSummary(username, 'all', timeClass)).actualRating;
  const dto = await queuedSummary(username, timeClass, signal);
  return dto.rating.current;
}
