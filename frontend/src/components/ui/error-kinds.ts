import { Ban, CloudOff, Hourglass, Lock, TriangleAlert, X, Zap } from 'lucide-react';
import type { TvBadge } from '@/components/ui/tv-icon';
import { ApiError } from '@/lib/api-client';

/** What went wrong with a request, read from its HTTP status (page-status.tsx tells each its own way). */
export type ErrorKind =
  'not-found' | 'offline' | 'forbidden' | 'busy' | 'upstream' | 'invalid' | 'unknown';

/** The kind of failure, from the HTTP status of an ApiError (0: the server was not reached). */
export function errorKindOf(error: unknown): ErrorKind {
  const status = error instanceof ApiError ? error.status : -1;
  if (status === 404) return 'not-found';
  if (status === 0) return 'offline';
  if (status === 401 || status === 403) return 'forbidden';
  if (status === 429) return 'busy';
  if (status === 502 || status === 503 || status === 504) return 'upstream';
  if (status === 422) return 'invalid';
  return 'unknown';
}

/**
 * The symbol stuck on the corner of the error television, one per kind of failure. A kind
 * that is not listed (`unknown`, or one added later) gets DEFAULT_ERROR_SYMBOL, so the
 * television always carries a symbol. `name` is for the stylesheet and the tests.
 */
export const ERROR_SYMBOLS: Partial<Record<ErrorKind, TvBadge>> = {
  'not-found': { name: 'x', icon: X }, // no such player, game or data
  offline: { name: 'warning', icon: TriangleAlert }, // network: the server was not reached
  forbidden: { name: 'lock', icon: Lock }, // permissions: not allowed to see it
  busy: { name: 'hourglass', icon: Hourglass }, // too many requests: wait a moment
  upstream: { name: 'cloud-off', icon: CloudOff }, // Chess.com is down or too slow
  invalid: { name: 'ban', icon: Ban }, // a request that cannot be made
};

/** Anything else, a fault: a server error, or a failure that is not an ApiError at all. A bolt,
 *  not an exclamation mark in a circle, which in the round badge reads as a clock face. */
export const DEFAULT_ERROR_SYMBOL: TvBadge = { name: 'zap', icon: Zap };

export function errorSymbolOf(kind: ErrorKind): TvBadge {
  return ERROR_SYMBOLS[kind] ?? DEFAULT_ERROR_SYMBOL;
}
