/**
 * Centred moving average: every value is replaced by the mean of the `window` values around it
 * (half before, half after; fewer at the two ends, where there is less around). It smooths out
 * the ups and downs of single games and leaves the trend.
 *
 * movingAverage([10, 20, 30, 40, 50], 3) -> [15, 20, 30, 40, 45]
 */
export function movingAverage(values: readonly number[], window: number): number[] {
    const half = Math.floor(window / 2);
    return values.map((_, index) => {
        const from = Math.max(0, index - half);
        const to = Math.min(values.length, index + half + 1);
        let sum = 0;
        for (let k = from; k < to; k += 1) sum += values[k] ?? 0;
        return sum / (to - from);
    });
}
