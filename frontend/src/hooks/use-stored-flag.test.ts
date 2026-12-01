import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useStoredFlag } from '@/hooks/use-stored-flag';

describe('useStoredFlag', () => {
    beforeEach(() => window.localStorage.clear());
    afterEach(() => vi.restoreAllMocks());

    it('starts from the fallback and remembers a change in localStorage', () => {
        const { result } = renderHook(() => useStoredFlag('test.flag', true));
        expect(result.current[0]).toBe(true);

        act(() => result.current[1](false));
        expect(result.current[0]).toBe(false);
        expect(window.localStorage.getItem('test.flag')).toBe('false');

        // A later visit reads it back.
        const { result: later } = renderHook(() => useStoredFlag('test.flag', true));
        expect(later.current[0]).toBe(false);
    });

    it('keeps every reader of the same key in step', () => {
        const first = renderHook(() => useStoredFlag('test.shared', true));
        const second = renderHook(() => useStoredFlag('test.shared', true));

        act(() => first.result.current[1](false));
        expect(second.result.current[0]).toBe(false);
    });

    it('still works when the browser refuses storage', () => {
        vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
            throw new Error('blocked');
        });
        vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
            throw new Error('blocked');
        });
        const { result } = renderHook(() => useStoredFlag('test.blocked', true));

        act(() => result.current[1](false));
        expect(result.current[0]).toBe(false);
    });
});
