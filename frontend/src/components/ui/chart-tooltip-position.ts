import type { TooltipData } from '@/components/ui/chart-tooltip';

/** Targets this close to the left or right edge of the frame (a share of its width) get a card
 *  that grows inwards from them: centred, it would stick out of the panel and be cut off. */
const EDGE = 0.2;

/**
 * A card above `target`'s top edge, in the coordinates of `frame` (its positioned box): centred
 * on the target, or, near an edge of the frame, starting from its left or ending at its right side.
 */
export function tooltipAbove(
    target: Element,
    frame: Element | null,
): Pick<TooltipData, 'left' | 'top' | 'place'> {
    const box = target.getBoundingClientRect();
    const origin = frame?.getBoundingClientRect() ?? box;
    const left = box.left - origin.left;
    const top = box.top - origin.top;
    const across = origin.width > 0 ? (left + box.width / 2) / origin.width : 0.5;
    if (across < EDGE) return { left, top, place: 'above-start' };
    if (across > 1 - EDGE) return { left: left + box.width, top, place: 'above-end' };
    return { left: left + box.width / 2, top, place: 'above' };
}
