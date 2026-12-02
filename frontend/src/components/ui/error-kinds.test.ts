import { describe, expect, it } from 'vitest';
import {
  DEFAULT_ERROR_SYMBOL,
  ERROR_SYMBOLS,
  errorKindOf,
  errorSymbolOf,
  type ErrorKind,
} from '@/components/ui/error-kinds';
import { ApiError } from '@/lib/api-client';

describe('error kinds', () => {
  it.each<[number, ErrorKind]>([
    [404, 'not-found'],
    [0, 'offline'],
    [401, 'forbidden'],
    [403, 'forbidden'],
    [429, 'busy'],
    [502, 'upstream'],
    [503, 'upstream'],
    [504, 'upstream'],
    [422, 'invalid'],
    [500, 'unknown'],
    [418, 'unknown'],
  ])('reads a %i as "%s"', (status, kind) => {
    expect(errorKindOf(new ApiError('failed', status))).toBe(kind);
  });

  it('reads anything that is not an ApiError as unknown', () => {
    expect(errorKindOf(new Error('boom'))).toBe('unknown');
    expect(errorKindOf('a string')).toBe('unknown');
    expect(errorKindOf(undefined)).toBe('unknown');
  });

  it('gives every listed kind a symbol of its own', () => {
    const names = Object.values(ERROR_SYMBOLS).map((symbol) => symbol.name);
    expect(names).toEqual(['x', 'warning', 'lock', 'hourglass', 'cloud-off', 'ban']);
    expect(new Set([...names, DEFAULT_ERROR_SYMBOL.name]).size).toBe(names.length + 1);
  });

  it('falls back to the default symbol for an unknown kind, or one with none listed', () => {
    expect(errorSymbolOf('unknown')).toBe(DEFAULT_ERROR_SYMBOL);
    expect(errorSymbolOf('added-later' as ErrorKind)).toBe(DEFAULT_ERROR_SYMBOL);
    expect(errorSymbolOf('forbidden').name).toBe('lock');
  });
});
