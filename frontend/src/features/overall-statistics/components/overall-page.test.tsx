import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import {
  HIKARU_BLITZ_EARLIER,
  HIKARU_BLITZ_HISTORY,
  HIKARU_OVERALL,
} from '@/features/overall-statistics/api/get-overall.fixtures';
import { OverallPage } from '@/features/overall-statistics/components/overall-page';
import { renderWithProviders } from '@/testing/render-with-providers';

const PAGE = { route: '/players/hikaru/overall', path: '/players/:username/overall' };
const SLOW = { timeout: 5000 };

/** Live mode: answers the overall endpoint, and the history endpoint page by page. */
function stubApi() {
  vi.stubEnv('VITE_API_MODE', 'live');
  const fetchMock = vi.fn(async (url: string) => {
    const body = url.includes('/overall')
        ? HIKARU_OVERALL
        : url.includes('before=')
            ? HIKARU_BLITZ_EARLIER
            : HIKARU_BLITZ_HISTORY;
    return new Response(JSON.stringify(body), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

describe('overall-statistics', () => {
  it('lists every time class played with its rating, peak and record', async () => {
    stubApi();
    renderWithProviders(<OverallPage />, PAGE);

    const table = await screen.findByRole('table', { name: /every time class/i }, SLOW);
    const blitz = within(table).getByRole('row', { name: /blitz/i });
    expect(within(blitz).getByText('3,467')).toBeInTheDocument();
    expect(within(blitz).getByText('3,503')).toBeInTheDocument();
    expect(within(blitz).getByRole('link', { name: /oct 6, 2026/i })).toHaveAttribute(
        'href',
        'https://www.chess.com/game/live/184580310677',
    );
    expect(within(blitz).getByText('31,010')).toBeInTheDocument();
    expect(within(blitz).getByText('79%')).toBeInTheDocument();
    expect(screen.getByText('Whole career · 51,967 rated games')).toBeInTheDocument();
    // Records from the same answer.
    expect(screen.getByText('FIDE')).toBeInTheDocument();
    expect(screen.getByText('Puzzle Rush best')).toBeInTheDocument();
    expect(screen.queryByText('Daily move time')).not.toBeInTheDocument(); // no daily games
  });

  it('charts the most played time class over the whole career, month by month', async () => {
    const fetchMock = stubApi();
    renderWithProviders(<OverallPage />, PAGE);

    // Blitz has the most games: it is charted first, and every earlier year is fetched by itself
    // (all time). The calendar runs from the first month with a rating to the latest one; October
    // had no blitz games and stays in the axis as a gap.
    expect(
        await screen.findByRole(
            'img',
            {
              name: 'Rating at the end of each month, Aug 2026 to Nov 2026: from 3,388 to 3,467, highest 3,467; all-time peak 3,503 in Oct 2026',
            },
            SLOW,
        ),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Blitz' })).toHaveAttribute('aria-pressed', 'true');
    expect(fetchMock).toHaveBeenCalledWith(
        '/api/v1/players/hikaru/history?timeClass=blitz&months=12&before=2026-09',
        expect.anything(),
    );
  });

  it('charts another time class from its row, and says when one was never played', async () => {
    const user = userEvent.setup();
    const fetchMock = stubApi();
    renderWithProviders(<OverallPage />, PAGE);
    await screen.findByRole('img', { name: /rating at the end of each month/i }, SLOW);

    await user.click(screen.getByRole('button', { name: 'Bullet' }));
    expect(fetchMock).toHaveBeenCalledWith(
        '/api/v1/players/hikaru/history?timeClass=bullet&months=12',
        expect.anything(),
    );

    await user.selectOptions(screen.getByLabelText('Time class'), 'daily');
    expect(screen.getByText('No daily games played yet.')).toBeInTheDocument();
  });

  it('shows demo data in mock mode', async () => {
    renderWithProviders(<OverallPage />, PAGE);
    expect(await screen.findByRole('table', undefined, SLOW)).toBeInTheDocument();
    expect(
        await screen.findByRole('img', { name: /rating at the end of each month/i }, SLOW),
    ).toBeInTheDocument();
    expect(screen.getByText(/Daily move time/)).toBeInTheDocument();
  });
});
