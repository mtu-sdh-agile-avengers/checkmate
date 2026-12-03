import {
  clampMonth,
  compareMonths,
  monthOf,
  monthsOfYear,
  nextMonth,
  previousMonth,
  sameMonth,
  yearsBetween,
} from './months';

describe('months', () => {
  it('steps over the turn of the year', () => {
    expect(previousMonth({ year: 2026, month: 1 })).toEqual({ year: 2025, month: 12 });
    expect(previousMonth({ year: 2026, month: 5 })).toEqual({ year: 2026, month: 4 });
    expect(nextMonth({ year: 2026, month: 12 })).toEqual({ year: 2027, month: 1 });
    expect(nextMonth({ year: 2026, month: 5 })).toEqual({ year: 2026, month: 6 });
  });

  it('compares months', () => {
    expect(compareMonths({ year: 2026, month: 1 }, { year: 2025, month: 11 })).toBe(2);
    expect(sameMonth({ year: 2026, month: 1 }, { year: 2026, month: 1 })).toBe(true);
    expect(sameMonth(null, { year: 2026, month: 1 })).toBe(false);
  });

  it('finds the month of a moment, in UTC', () => {
    expect(monthOf(Date.UTC(2014, 0, 6, 21, 20) / 1000)).toEqual({ year: 2014, month: 1 });
    // 31 Dec, 23:30 UTC is still December, wherever the browser is.
    expect(monthOf(Date.UTC(2025, 11, 31, 23, 30) / 1000)).toEqual({ year: 2025, month: 12 });
  });

  it('offers only the years and months between the first and the last month', () => {
    const first = { year: 2024, month: 3 };
    const last = { year: 2026, month: 11 };
    expect(yearsBetween(first, last)).toEqual([2026, 2025, 2024]);
    expect(monthsOfYear(2024, first, last)).toEqual([3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    expect(monthsOfYear(2025, first, last)).toHaveLength(12);
    expect(monthsOfYear(2026, first, last)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
  });

  it('moves a month inside the range', () => {
    const first = { year: 2024, month: 3 };
    const last = { year: 2026, month: 11 };
    expect(clampMonth({ year: 2024, month: 1 }, first, last)).toEqual(first);
    expect(clampMonth({ year: 2026, month: 12 }, first, last)).toEqual(last);
    expect(clampMonth({ year: 2025, month: 6 }, first, last)).toEqual({ year: 2025, month: 6 });
  });
});
