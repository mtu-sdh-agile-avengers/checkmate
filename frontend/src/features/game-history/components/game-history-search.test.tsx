import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { renderWithProviders } from '@/testing/render-with-providers';
import { GameHistoryPage } from './game-history-page';

const SLOW = { timeout: 5000 };

// Demo data (lib/mock-api): 60 games in every month, against mock_opponent_1 ... _5 in turn.
async function findGames(order = 'newest first', month = 'November 2026') {
    const list = await screen.findByRole('list', { name: `Games of ${month}, ${order}` }, SLOW);
    return within(list).getAllByRole('button');
}

describe('game history search and sort', () => {
    it('finds the games against one opponent and clears the search with the button', async () => {
        const user = userEvent.setup();
        renderWithProviders(<GameHistoryPage username="hikaru" onOpen={vi.fn()} />);
        await findGames();
        const search = screen.getByLabelText('Search Opponent');
        const clear = screen.getByRole('button', { name: 'Clear opponent search' });
        expect(clear).toBeDisabled();

        await user.type(search, 'opponent_3');
        // A long name is cut in the subtitle, so the title row never wraps.
        expect(
            await screen.findByText('November 2026 · 12 games vs “opponent…”', undefined, SLOW),
        ).toBeInTheDocument();
        const games = await findGames();
        expect(games).toHaveLength(12);
        for (const game of games) expect(game).toHaveAccessibleName(/mock_opponent_3/);

        await user.click(clear);
        expect(search).toHaveValue('');
        expect(
            await screen.findByText('November 2026 · 60 games', undefined, SLOW),
        ).toBeInTheDocument();
    });

    it('clears the search with Escape', async () => {
        const user = userEvent.setup();
        renderWithProviders(<GameHistoryPage username="hikaru" onOpen={vi.fn()} />);
        await findGames();
        const search = screen.getByLabelText('Search Opponent');

        await user.type(search, 'opp');
        expect(search).toHaveValue('opp');
        await user.keyboard('{Escape}');
        expect(search).toHaveValue('');
    });

    it('says when no game is against the opponent searched, and clears it from there', async () => {
        const user = userEvent.setup();
        renderWithProviders(<GameHistoryPage username="hikaru" onOpen={vi.fn()} />);
        await findGames();

        await user.type(screen.getByLabelText('Search Opponent'), 'nobody');
        expect(
            await screen.findByText('No games against “nobody” in November 2026.', undefined, SLOW),
        ).toBeInTheDocument();
        expect(screen.getAllByText('Check the spelling or clear the search.')).not.toHaveLength(0);

        await user.click(screen.getByRole('button', { name: 'Clear search' }));
        expect(await findGames()).toHaveLength(30);
    });

    it('sorts by date and by the average rating of both players', async () => {
        const user = userEvent.setup();
        renderWithProviders(<GameHistoryPage username="hikaru" onOpen={vi.fn()} />);
        await findGames();
        const sort = screen.getByLabelText('Sort');
        /** The first game on screen once the list in `order` has come (not the one before it). */
        const firstGame = async (order: string) => {
            await waitFor(
                async () => expect((await findGames(order))[0]).not.toHaveAccessibleName(before),
                SLOW,
            );
            return (await findGames(order))[0]!;
        };
        let before = (await findGames())[0]!.getAttribute('aria-label') ?? '';

        await user.selectOptions(sort, 'date-asc');
        const oldest = await firstGame('oldest first');
        expect(oldest).toHaveAccessibleName(/, 01 Nov 2026, 09:00 UTC$/);

        before = oldest.getAttribute('aria-label') ?? '';
        await user.selectOptions(sort, 'rating-desc');
        const highest = await firstGame('highest rated');

        before = highest.getAttribute('aria-label') ?? '';
        await user.selectOptions(sort, 'rating-asc');
        const lowest = await firstGame('lowest rated');
        expect(lowest).not.toHaveAccessibleName(highest.getAttribute('aria-label') ?? '');
    });
});
