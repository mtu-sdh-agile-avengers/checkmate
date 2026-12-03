import { describe, expect, it } from 'vitest';
import { lttb } from './downsample';

const line = (ys: number[]) => ys.map((y, x) => ({ x, y }));

describe('lttb', () => {
    it('returns the data as it is when it already fits, or the threshold is too small', () => {
        const data = line([1, 2, 3, 4]);
        expect(lttb(data, 4)).toBe(data);
        expect(lttb(data, 10)).toBe(data);
        expect(lttb(data, 2)).toBe(data);
    });

    it('keeps the first and the last point and exactly `threshold` points', () => {
        const data = line(Array.from({ length: 100 }, (_, x) => Math.sin(x / 5)));
        const sampled = lttb(data, 20);
        expect(sampled).toHaveLength(20);
        expect(sampled[0]).toBe(data[0]);
        expect(sampled.at(-1)).toBe(data.at(-1));
        // Points stay in order.
        const xs = sampled.map((point) => point.x);
        expect(xs).toEqual([...xs].sort((a, b) => a - b));
    });

    it('keeps a spike that a plain every-nth sample would miss', () => {
        const ys = Array.from({ length: 50 }, () => 10);
        ys[23] = 90;
        const sampled = lttb(line(ys), 5);
        expect(sampled.map((point) => point.y)).toContain(90);
    });
});
