/** Whole-percent shares of a period's results, for the key under the results bar. */
export type OutcomeShares = { wins: number; draws: number; losses: number };

/**
 * The share of wins, draws and losses in whole percent, adding up to exactly 100. Rounding each
 * on its own can give 99 or 101 (33.4 + 33.3 + 33.3); here wins take the win rate shown in big
 * type above the bar, so the two always agree, and draws and losses split the rest.
 *
 * outcomeShares(21, 33, 82) -> { wins: 82, draws: 7, losses: 11 }   (244 wins, 21 draws, 33 losses)
 */
export function outcomeShares(draws: number, losses: number, winRate: number): OutcomeShares {
    const rest = 100 - winRate;
    const others = draws + losses;
    const drawShare = others === 0 ? 0 : Math.round((rest * draws) / others);
    return { wins: winRate, draws: drawShare, losses: rest - drawShare };
}
