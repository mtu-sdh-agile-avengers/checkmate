import { getApiMode } from '@/config/api';
import { apiGet } from '@/lib/api-client';
import { mockGetCareer, mockGetMonthlyRatings } from '@/lib/mock-api';
import type {
  MonthlyRatingPage,
  PlayerCareer,
  ResultCounts,
  TimeClass,
  TimeClassCareer,
} from '@/types/chess';
import { formatDay } from '@/utils/format';

/** Months asked for at a time: a year, so the first page is one request per month of it. */
export const HISTORY_PAGE_MONTHS = 12;

type ResultCountsDto = ResultCounts & { games: number };

/** Response of GET /api/v1/players/{username}/overall (backend: PlayerOverallResponse). */
export type PlayerOverallDto = {
  username: string;
  timeClasses: {
    timeClass: TimeClass;
    current: number | null;
    highest: number | null;
    highestDate: string | null; // ISO date-time
    highestGameUrl: string | null;
    record: ResultCountsDto;
    timePerMove: number | null;
    timeoutPercent: number | null;
    winRate: number; // 0..1
  }[];
  fideRating: number | null;
  puzzles: {
    tacticsHighest: number | null;
    tacticsHighestDate: string | null;
    puzzleRushBest: number | null;
  } | null;
};

/** Response of GET /api/v1/players/{username}/history (backend: PlayerRatingHistoryResponse). */
export type RatingHistoryDto = {
  username: string;
  timeClass: TimeClass;
  months: { month: string; rating: number | null; results: ResultCountsDto }[];
  earlier: string | null;
};

/** The player's whole career, from one request: every time class, FIDE and puzzles. */
export async function getCareer(username: string): Promise<PlayerCareer> {
  if (getApiMode() === 'mock') return mockGetCareer(username);
  const dto = await apiGet<PlayerOverallDto>(`/players/${encodeURIComponent(username)}/overall`);
  return toCareer(dto);
}

/**
 * The rating month by month in one time class: the latest `HISTORY_PAGE_MONTHS` months, or
 * the ones before `before` (the `earlier` of the page shown).
 */
export async function getMonthlyRatings(
    username: string,
    timeClass: TimeClass,
    before?: string,
): Promise<MonthlyRatingPage> {
  if (getApiMode() === 'mock') return mockGetMonthlyRatings(username, timeClass, before);
  const dto = await apiGet<RatingHistoryDto>(`/players/${encodeURIComponent(username)}/history`, {
    timeClass,
    months: String(HISTORY_PAGE_MONTHS),
    ...(before ? { before } : {}),
  });
  return toMonthlyRatingPage(dto);
}

const day = (iso: string | null) => (iso ? formatDay(new Date(iso)) : null);
const counts = ({ wins, draws, losses }: ResultCountsDto): ResultCounts => ({
  wins,
  draws,
  losses,
});

/** Maps the API response to the shape the overall page uses. */
export function toCareer(dto: PlayerOverallDto): PlayerCareer {
  return {
    timeClasses: dto.timeClasses.map((item): TimeClassCareer => ({
      timeClass: item.timeClass,
      currentRating: item.current,
      peakRating: item.highest,
      peakDate: day(item.highestDate),
      peakGameUrl: item.highestGameUrl,
      games: item.record.games,
      ...counts(item.record),
      winRate: Math.round(item.winRate * 100), // API: 0..1, page: whole percent
      timePerMove: item.timePerMove,
      timeoutPercent: item.timeoutPercent,
    })),
    fide: dto.fideRating,
    tacticsPeak: dto.puzzles?.tacticsHighest ?? null,
    tacticsPeakDate: day(dto.puzzles?.tacticsHighestDate ?? null),
    puzzleRushBest: dto.puzzles?.puzzleRushBest ?? null,
  };
}

export function toMonthlyRatingPage(dto: RatingHistoryDto): MonthlyRatingPage {
  return {
    months: dto.months.map(({ month, rating, results }) => ({
      month,
      rating,
      results: counts(results),
    })),
    earlier: dto.earlier,
  };
}
