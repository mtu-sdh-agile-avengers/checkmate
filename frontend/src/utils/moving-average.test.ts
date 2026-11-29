import { describe, expect, it } from 'vitest';
import { movingAverage } from '@/utils/moving-average';

describe('moving average', () => {
    it('averages each value with its neighbours, with fewer at the ends', () => {
        expect(movingAverage([10, 20, 30, 40, 50], 3)).toEqual([15, 20, 30, 40, 45]);
    });

    it('takes `window` values around each point: two before and two after for a window of 5', () => {
        expect(movingAverage([1, 2, 3, 4, 5, 6, 7], 5)).toEqual([2, 2.5, 3, 4, 5, 5.5, 6]);
    });

    it('keeps an empty list empty', () => {
        expect(movingAverage([], 5)).toEqual([]);
    });
});
