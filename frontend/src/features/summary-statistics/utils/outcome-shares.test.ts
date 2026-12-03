import { describe, expect, it } from 'vitest';
import { outcomeShares } from '@/features/summary-statistics/utils/outcome-shares';

describe('outcome shares', () => {
    it('splits a period into whole percents that add up to 100', () => {
        expect(outcomeShares(21, 33, 82)).toEqual({ wins: 82, draws: 7, losses: 11 });
        const thirds = outcomeShares(1, 1, 33);
        expect(thirds.wins + thirds.draws + thirds.losses).toBe(100);
    });

    it('copes with a side that never happened', () => {
        expect(outcomeShares(0, 0, 100)).toEqual({ wins: 100, draws: 0, losses: 0 });
        expect(outcomeShares(0, 3, 0)).toEqual({ wins: 0, draws: 0, losses: 100 });
    });
});
