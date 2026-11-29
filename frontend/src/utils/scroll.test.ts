import { afterEach, describe, expect, it, vi } from 'vitest';
import { scrollBackToStart } from './scroll';

describe('scrollBackToStart', () => {
    afterEach(() => {
        document.body.innerHTML = '';
        vi.restoreAllMocks();
    });

    it('takes a list that scrolls in itself back to the top, and leaves the page alone', () => {
        document.body.innerHTML = '<ol id="list" style="overflow-y: auto"></ol>';
        const list = document.getElementById('list')!;
        const scrollBy = vi.spyOn(window, 'scrollBy').mockImplementation(() => {});
        list.scrollTop = 900;

        scrollBackToStart(list);
        expect(list.scrollTop).toBe(0);
        expect(scrollBy).not.toHaveBeenCalled();
    });

    it('scrolls the page up to the start when the reader has gone past it', () => {
        document.body.innerHTML = '<section id="page"><ol id="list"></ol></section>';
        const page = document.getElementById('page')!;
        const scrollBy = vi.spyOn(window, 'scrollBy').mockImplementation(() => {});

        page.getBoundingClientRect = () => ({ top: -700 }) as DOMRect;
        scrollBackToStart(document.getElementById('list')!, page);
        expect(scrollBy).toHaveBeenCalledWith({ top: -700 });

        // The start already in view: the page stays where it is.
        scrollBy.mockClear();
        page.getBoundingClientRect = () => ({ top: 120 }) as DOMRect;
        scrollBackToStart(document.getElementById('list')!, page);
        expect(scrollBy).not.toHaveBeenCalled();
    });
});
