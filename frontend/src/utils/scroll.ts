/**
 * Takes a list back to its first item, at once: after it turns its page at its foot, the new
 * page is read from the top.
 *
 * - `list` scrolls in itself (its overflow-y is auto or scroll): it goes back to the top.
 * - Otherwise the page scrolls, and it moves up to `start` (the list, or what heads it) if
 *   the reader has scrolled past it; when `start` is already in view, nothing moves.
 *
 * Unlike scrollIntoView, it never moves the boxes around the list (a 3D set, say).
 */
export function scrollBackToStart(list: HTMLElement, start: HTMLElement = list): void {
    const { overflowY } = window.getComputedStyle(list);
    if (overflowY === 'auto' || overflowY === 'scroll') {
        list.scrollTop = 0;
        return;
    }
    const top = start.getBoundingClientRect().top;
    if (top < 0) window.scrollBy({ top });
}
