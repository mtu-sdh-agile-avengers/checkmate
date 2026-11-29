import { useEffect, useState } from 'react';

/** `value`, once it has stayed the same for `delay` ms (e.g. a search box being typed into). */
export function useDebouncedValue<T>(value: T, delay = 300): T {
    const [debounced, setDebounced] = useState(value);
    useEffect(() => {
        const timer = setTimeout(() => setDebounced(value), delay);
        return () => clearTimeout(timer);
    }, [value, delay]);
    return debounced;
}
