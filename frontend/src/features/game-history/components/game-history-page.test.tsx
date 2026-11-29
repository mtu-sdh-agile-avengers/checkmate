import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { renderWithProviders } from '@/testing/render-with-providers';
import { GameHistoryPage } from './game-history-page';

const SLOW = { timeout: 5000 };

// Demo data (lib/mock-api): 60 games in every month, one every 5 hours, cycling through the
// time classes (20 of them bullet) and results. The latest month is November 2026.
async function findGames(month = 'November 2026') {
  const list = await screen.findByRole('list', { name: `Games of ${month}, newest first` }, SLOW);
  return within(list).getAllByRole('button');
}

/** The texts of a select's options, in order. */
const optionsOf = (name: string) =>
    within(screen.getByRole('combobox', { name }))
        .getAllByRole('option')
        .map((option) => option.textContent);

describe('game history page', () => {
  it('lists the latest month of games, newest first, thirty to a page', async () => {
    const user = userEvent.setup();
    renderWithProviders(<GameHistoryPage username="hikaru" onOpen={vi.fn()} />);

    const games = await findGames();
    expect(games).toHaveLength(30);
    // The newest game of the month: a draw with Black, in bullet.
    expect(games[0]).toHaveAccessibleName(
        /^Draw against mock_opponent_5 \(\d+\) as Black, Bullet · 1 min, 13 Nov 2026/,
    );
    expect(screen.getByText('November 2026 · 60 games')).toBeInTheDocument();
    expect(screen.getByText('Page 1 of 2')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Newer games' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Later month' })).toBeDisabled();

    await user.click(screen.getByRole('button', { name: 'Older games' }));
    expect(await screen.findByText('Page 2 of 2', undefined, SLOW)).toBeInTheDocument();
  });

  it('keeps Newer and Older working while the next page loads', async () => {
    const user = userEvent.setup();
    renderWithProviders(<GameHistoryPage username="hikaru" onOpen={vi.fn()} />);
    await findGames();
    await user.selectOptions(screen.getByLabelText('Games per page'), '10');
    expect(await screen.findByText('Page 1 of 6', undefined, SLOW)).toBeInTheDocument();

    // Pressed twice before the first page has come: the page number moves at once, and
    // neither button switches off on the middle pages while the list is loading.
    await user.click(screen.getByRole('button', { name: 'Older games' }));
    expect(screen.getByText('Page 2 of 6')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Newer games' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Older games' })).toBeEnabled();
    await user.click(screen.getByRole('button', { name: 'Older games' }));
    expect(screen.getByText('Page 3 of 6')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Newer games' })).toBeEnabled();

    await screen.findByRole('list', { name: 'Games of November 2026, newest first' }, SLOW);
    expect(await screen.findByText('Page 3 of 6', undefined, SLOW)).toBeInTheDocument();
  });

  it('filters by time class and steps through the months', async () => {
    const user = userEvent.setup();
    renderWithProviders(<GameHistoryPage username="hikaru" onOpen={vi.fn()} />);
    await findGames();

    await user.selectOptions(screen.getByLabelText('Time class'), 'bullet');
    expect(
        await screen.findByText('November 2026 · 20 bullet games', undefined, SLOW),
    ).toBeInTheDocument();
    // All 20 fit on one page of 30: no paging.
    expect(screen.queryByRole('button', { name: 'Older games' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Earlier month' }));
    expect(
        await screen.findByText('October 2026 · 20 bullet games', undefined, SLOW),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Later month' }));
    expect(
        await screen.findByText('November 2026 · 20 bullet games', undefined, SLOW),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Later month' })).toBeDisabled();
  });

  it('jumps to any month with the month and year pickers, never past the latest one', async () => {
    const user = userEvent.setup();
    renderWithProviders(<GameHistoryPage username="hikaru" onOpen={vi.fn()} />);
    await findGames();
    // November 2026 is the latest month: December is not on offer.
    expect(optionsOf('Month').at(-1)).toBe('November');

    await user.selectOptions(screen.getByRole('combobox', { name: 'Year' }), '2025');
    expect(
        await screen.findByText('November 2025 · 60 games', undefined, SLOW),
    ).toBeInTheDocument();
    expect(optionsOf('Month')).toHaveLength(12);

    await user.selectOptions(screen.getByRole('combobox', { name: 'Month' }), 'March');
    expect(await screen.findByText('March 2025 · 60 games', undefined, SLOW)).toBeInTheDocument();
  });

  it('keeps the pickers between the month the player joined and the latest one', async () => {
    const user = userEvent.setup();
    renderWithProviders(
        <GameHistoryPage username="hikaru" onOpen={vi.fn()} since={{ year: 2024, month: 3 }} />,
    );
    await findGames();
    expect(optionsOf('Year')).toEqual(['2026', '2025', '2024']);

    await user.selectOptions(screen.getByRole('combobox', { name: 'Year' }), '2024');
    expect(
        await screen.findByText('November 2024 · 60 games', undefined, SLOW),
    ).toBeInTheDocument();
    // 2024 starts with March, the month the player joined.
    expect(optionsOf('Month')[0]).toBe('March');

    await user.selectOptions(screen.getByRole('combobox', { name: 'Month' }), 'March');
    expect(await screen.findByText('March 2024 · 60 games', undefined, SLOW)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Earlier month' })).toBeDisabled();
  });

  it('shows as many games a page as asked', async () => {
    const user = userEvent.setup();
    renderWithProviders(<GameHistoryPage username="hikaru" onOpen={vi.fn()} />);
    await findGames();
    expect(optionsOf('Games per page')).toEqual(['10', '30', '50', '100']);

    await user.selectOptions(screen.getByRole('combobox', { name: 'Games per page' }), '10');
    expect(await screen.findByText('Page 1 of 6', undefined, SLOW)).toBeInTheDocument();
    expect(await findGames()).toHaveLength(10);

    await user.selectOptions(screen.getByRole('combobox', { name: 'Games per page' }), '100');
    await screen.findByText('November 2026 · 60 games', undefined, SLOW);
    await vi.waitFor(
        () => expect(screen.queryByRole('button', { name: 'Older games' })).not.toBeInTheDocument(),
        SLOW,
    );
    expect(await findGames()).toHaveLength(60);
  });

  it('opens a game with its archive month', async () => {
    const user = userEvent.setup();
    const onOpen = vi.fn();
    renderWithProviders(<GameHistoryPage username="hikaru" onOpen={onOpen} />);

    const [newest] = await findGames();
    if (!newest) throw new Error('no games listed');
    await user.click(newest);
    expect(onOpen).toHaveBeenCalledWith(
        expect.objectContaining({ id: '202611060', archive: { year: 2026, month: 11 } }),
    );
  });

  it('says so when a player has no games', async () => {
    renderWithProviders(<GameHistoryPage username="nogames" onOpen={vi.fn()} />);
    expect(
        await screen.findByText('No games on Chess.com yet.', undefined, SLOW),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Earlier month' })).toBeDisabled();
  });

  it('shows the error of a failed lookup', async () => {
    renderWithProviders(<GameHistoryPage username="notfound" onOpen={vi.fn()} />);
    expect(await screen.findByRole('alert', undefined, SLOW)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /try again/i })).toBeInTheDocument();
  });

  it('goes back to the latest month in one step, from any month', async () => {
    const user = userEvent.setup();
    renderWithProviders(<GameHistoryPage username="hikaru" onOpen={vi.fn()} />);
    await findGames();
    // Already on the latest month: nothing to go back to.
    expect(screen.getByRole('button', { name: 'Latest month' })).toBeDisabled();

    await user.selectOptions(screen.getByRole('combobox', { name: 'Year' }), '2024');
    await screen.findByText('November 2024 · 60 games', undefined, SLOW);
    await user.click(screen.getByRole('button', { name: 'Latest month' }));

    expect(
        await screen.findByText('November 2026 · 60 games', undefined, SLOW),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Latest month' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Later month' })).toBeDisabled();
  });

  it('takes the list back to its first row when the page turns', async () => {
    const user = userEvent.setup();
    renderWithProviders(<GameHistoryPage username="hikaru" onOpen={vi.fn()} />);
    const list = await screen.findByRole('list', { name: /^Games of November 2026/ }, SLOW);
    // On wide screens the list scrolls in itself (game-history-page.css; jsdom loads no CSS).
    list.style.overflowY = 'auto';

    list.scrollTop = 1200; // read down to the pager at the foot of the list
    await user.click(screen.getByRole('button', { name: 'Older games' }));
    expect(list.scrollTop).toBe(0);
    expect(await screen.findByText('Page 2 of 2', undefined, SLOW)).toBeInTheDocument();
  });
});