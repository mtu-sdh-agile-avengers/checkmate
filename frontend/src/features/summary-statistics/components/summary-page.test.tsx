import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import {
  HIKARU_BLITZ_INSIGHTS,
  HIKARU_BLITZ_SUMMARY,
  NO_GAMES_SUMMARY,
} from '@/features/summary-statistics/api/get-summary.fixtures';
import { SummaryPage } from '@/features/summary-statistics/components/summary-page';
import { mockFetchJson } from '@/testing/mock-fetch';
import { renderWithProviders } from '@/testing/render-with-providers';

const PAGE = { route: '/players/hikaru/summary', path: '/players/:username/summary' };

describe('summary-statistics', () => {
  it('loads demo statistics and supports changing the time frame', async () => {
    const user = userEvent.setup();
    renderWithProviders(<SummaryPage />, {
      route: '/players/hikaru/summary',
      path: '/players/:username/summary',
    });
    expect(await screen.findByText('Summary statistics')).toBeInTheDocument();
    expect((await screen.findByText('Win rate')).parentElement).toHaveTextContent('55%');
    await user.selectOptions(screen.getByLabelText('Time frame'), '7');
    expect(screen.getByLabelText('Time frame')).toHaveValue('7');
  });

  it('shows real statistics from the API in live mode (CMG4-51)', async () => {
    vi.stubEnv('VITE_API_MODE', 'live');
    mockFetchJson(HIKARU_BLITZ_SUMMARY);
    renderWithProviders(<SummaryPage />, PAGE);

    expect((await screen.findByText('Win rate')).parentElement).toHaveTextContent('71%');
    expect(screen.getByText('3,467')).toBeInTheDocument();
    expect(screen.getByText('Change in period -30 Elo')).toBeInTheDocument();
    expect(screen.getAllByText('N/A')).toHaveLength(2); // expected rating + difference (no ML model yet)
  });

  it('shows "No games in the last X days" when the period has no games (CMG4-13)', async () => {
    vi.stubEnv('VITE_API_MODE', 'live');
    mockFetchJson(NO_GAMES_SUMMARY);
    renderWithProviders(<SummaryPage />, PAGE);

    expect(await screen.findByText('No blitz games in the last 30 days.')).toBeInTheDocument();
    expect(screen.queryByText('Win rate')).not.toBeInTheDocument();
  });

  it('names the share of wins, draws and losses under the results bar', async () => {
    vi.stubEnv('VITE_API_MODE', 'live');
    mockFetchJson(HIKARU_BLITZ_SUMMARY); // 5 wins, 0 draws, 2 losses
    const { container } = renderWithProviders(<SummaryPage />, PAGE);

    // The bar's label says it all in words; the key under it shows each share.
    expect(
        await screen.findByLabelText('5 wins (71%), 0 draws (0%), 2 losses (29%)'),
    ).toBeInTheDocument();
    const legend = container.querySelectorAll('.outcome-legend li');
    expect([...legend].map((item) => item.textContent)).toEqual([
      'Wins 71%',
      'Draws 0%',
      'Losses 29%',
    ]);
  });

  it('keeps the numbers on screen, dimmed, while another period loads', async () => {
    // The 7-day answer is held until the test has looked at the page while it loads: with a
    // timer instead (the demo data's delay), a busy machine could deliver it first.
    vi.stubEnv('VITE_API_MODE', 'live');
    let release = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url.includes('period=7&')) await held;
        return new Response(JSON.stringify(HIKARU_BLITZ_SUMMARY), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }),
    );
    const user = userEvent.setup();
    renderWithProviders(<SummaryPage />, PAGE);
    await screen.findByText('Last 30 days · blitz');

    await user.selectOptions(screen.getByLabelText('Time frame'), '7');
    // No spinner in place of the panel: the old figures stay, marked busy, until the new ones.
    expect(screen.queryByText('Loading statistics…')).not.toBeInTheDocument();
    expect(await screen.findByText('Last 7 days · blitz · Updating…')).toBeInTheDocument();
    expect(screen.getByText('Games played').closest('.analytics-column')).toHaveAttribute(
        'aria-busy',
        'true',
    );
    release();
    expect(await screen.findByText('Last 7 days · blitz')).toBeInTheDocument();
  });

  it('takes the period apart in the breakdown under the overview', async () => {
    vi.stubEnv('VITE_API_MODE', 'live');
    mockFetchJson(HIKARU_BLITZ_INSIGHTS);
    renderWithProviders(<SummaryPage />, PAGE);
    await screen.findByText('Win rate');
    // The breakdown's code arrives after the overview is on screen.
    const colours = await screen.findByRole('region', { name: 'White and black' });

    // Both on the page at once: the overview, and the breakdown under it (no switch).
    expect(screen.getByRole('region', { name: 'Breakdown' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Breakdown' })).not.toBeInTheDocument();

    expect(colours).toHaveTextContent('8 points better with white.');
    // White: 3 wins, 1 loss -> 75% won, 75% score.
    const white = within(colours).getByRole('region', { name: 'White' });
    expect(white).toHaveTextContent('White · 4 games75% won');
    expect(white).toHaveTextContent('Won3Drawn0Lost1Score75%');
    const endings = screen.getByRole('region', { name: 'How games ended' });
    expect(endings).toHaveTextContent('100% of losses on time.');
    expect(
        within(endings).getByRole('img', { name: 'Resignation 60%, On time 40%' }),
    ).toBeInTheDocument();
    const opponents = screen.getByRole('region', { name: 'Against weaker and stronger' });
    expect(opponents).toHaveTextContent('Scored 0.7 points less than the ratings predicted.');
    expect(opponents).toHaveTextContent('Played like3,321Average opponent3,150');
    // Below -200: 4 of 4 points where 3.6 were expected.
    expect(
        within(opponents).getByRole('img', { name: 'scored 100%, expected 90%' }),
    ).toBeInTheDocument();
    // Wins in a row: games 3-4 and 6-7; it ended on two wins.
    expect(screen.getByRole('region', { name: 'Streaks and tilt' })).toHaveTextContent(
        'Longest winning streak2 wins',
    );
    expect(screen.getByRole('region', { name: 'When games are played' })).toBeInTheDocument();
    // One day of games: no day-by-day bars.
    expect(screen.queryByRole('region', { name: 'Rating change by day' })).not.toBeInTheDocument();
  });

  it('shows the breakdown of the demo data in mock mode', async () => {
    renderWithProviders(<SummaryPage />, PAGE);
    await screen.findByText('Win rate');
    await screen.findByRole('region', { name: 'White and black' });

    for (const name of [
      'White and black',
      'How games ended',
      'Against weaker and stronger',
      'Streaks and tilt',
      'When games are played',
      'Rating change by day',
    ])
      expect(screen.getByRole('region', { name })).toBeInTheDocument();
  });

  it('names the games of an hour, and of a day, under the pointer', async () => {
    const user = userEvent.setup();
    const { container } = renderWithProviders(<SummaryPage />, PAGE);
    await screen.findByText('Win rate');
    await screen.findByRole('region', { name: 'When games are played' });

    const busiest = container.querySelector<HTMLElement>('.heatmap tbody td[data-level="4"]')!;
    await user.hover(busiest);
    expect(container.querySelector('.chart-tooltip')).toHaveTextContent(
        /^\w{3} \d\d:00–\d\d:00\d+ games?\d+% won · \d+ W/,
    );

    const day = container.querySelector<HTMLElement>('.daily-changes li[data-side="up"]')!;
    await user.hover(day);
    expect(container.querySelector('.chart-tooltip')).toHaveTextContent(/Elo\d+ games? · .*Closed at/);
  });

  it('puts the overview on screen first, and the breakdown after it', async () => {
    renderWithProviders(<SummaryPage />, PAGE);
    await screen.findByText('Win rate');
    // Under the overview, the breakdown's place is held while its code arrives…
    expect(await screen.findByRole('region', { name: 'Breakdown' })).toBeInTheDocument();
    // …and its panels follow.
    expect(await screen.findByRole('region', { name: 'Rating change by day' })).toBeInTheDocument();
  });
});
