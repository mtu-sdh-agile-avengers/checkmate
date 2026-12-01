import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useDebouncedValue } from '@/hooks/use-debounced-value';

describe('useDebouncedValue', () => {
  afterEach(() => vi.useRealTimers());

  it('gives the value once it has stopped changing for the delay', () => {
    vi.useFakeTimers();
    const { result, rerender } = renderHook(({ value }) => useDebouncedValue(value, 500), { initialProps: { value: 'h' } });

    rerender({ value: 'hi' });
    act(() => vi.advanceTimersByTime(400));
    rerender({ value: 'hik' }); // typing on: the wait starts again
    act(() => vi.advanceTimersByTime(400));
    expect(result.current).toBe('h');

    act(() => vi.advanceTimersByTime(100));
    expect(result.current).toBe('hik');
  });

  it('waits 300 ms when no delay is given', () => {
    vi.useFakeTimers();
    const { result, rerender } = renderHook(({ value }) => useDebouncedValue(value), { initialProps: { value: 'a' } });

    rerender({ value: 'ab' });
    act(() => vi.advanceTimersByTime(299));
    expect(result.current).toBe('a');
    act(() => vi.advanceTimersByTime(1));
    expect(result.current).toBe('ab');
  });
});
