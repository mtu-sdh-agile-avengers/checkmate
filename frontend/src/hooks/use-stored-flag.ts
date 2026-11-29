import { useCallback, useSyncExternalStore } from 'react';

/** Values kept here when the browser refuses localStorage (private mode, blocked storage). */
const memory = new Map<string, boolean>();
const listeners = new Set<() => void>();

function read(key: string, fallback: boolean): boolean {
    try {
        const stored = window.localStorage.getItem(key);
        if (stored !== null) return stored === 'true';
    } catch {
        // storage unavailable: use the value kept in memory, if any
    }
    return memory.get(key) ?? fallback;
}

function write(key: string, value: boolean): void {
    try {
        window.localStorage.setItem(key, String(value));
    } catch {
        memory.set(key, value); // not saved for the next visit, but still works for this one
    }
    listeners.forEach((listener) => listener());
}

/**
 * An on/off setting remembered between visits (localStorage, under `key`), and the same
 * everywhere at once: every component reading `key` re-renders when any of them changes it,
 * and so do other tabs (the 'storage' event).
 *
 * const [showTrend, setShowTrend] = useStoredFlag('rating-chart.trend', true);
 */
export function useStoredFlag(key: string, fallback: boolean): [boolean, (value: boolean) => void] {
    const subscribe = useCallback((listener: () => void) => {
        listeners.add(listener);
        window.addEventListener('storage', listener);
        return () => {
            listeners.delete(listener);
            window.removeEventListener('storage', listener);
        };
    }, []);
    const value = useSyncExternalStore(
        subscribe,
        () => read(key, fallback),
        () => fallback,
    );
    const setValue = useCallback((next: boolean) => write(key, next), [key]);
    return [value, setValue];
}
