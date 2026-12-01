import { describe, expect, it } from 'vitest';
import { niceTicks, pickLabelIndices } from '@/utils/chart-axis';

describe('chart axis', () => {
  it('puts round ticks with an even step around the values', () => {
    expect(niceTicks(1398, 1512)).toEqual([1350, 1400, 1450, 1500, 1550]);
    expect(niceTicks(3443, 3467)).toEqual([3440, 3450, 3460, 3470]);
    expect(niceTicks(1200, 1600)).toEqual([1200, 1300, 1400, 1500, 1600]);
  });

  it('still gives a scale when every value is the same', () => {
    const ticks = niceTicks(1500, 1500);
    expect(ticks[0]).toBeLessThanOrEqual(1500);
    expect(ticks[ticks.length - 1]).toBeGreaterThanOrEqual(1500);
  });

  it('spreads up to five date labels, always with the first and the last point', () => {
    expect(pickLabelIndices(30)).toEqual([0, 7, 15, 22, 29]);
    expect(pickLabelIndices(3)).toEqual([0, 1, 2]);
    expect(pickLabelIndices(1)).toEqual([0]);
    expect(pickLabelIndices(0)).toEqual([]);
  });
});
