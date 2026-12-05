import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import {
  ANALYSIS_NEEDS_BACKEND_MESSAGE,
  type GameAnalysis,
} from '@/features/game-details/api/get-game';
import { HIKARU_GAME, HIKARU_GAME_ANALYSIS } from '@/features/game-details/api/get-game.fixtures';
import { renderWithProviders } from '@/testing/render-with-providers';
import { GameDetailsPage } from './game-details-page';

const SLOW = { timeout: 5000 };

/** Live mode: the game endpoint answers HIKARU_GAME, the analysis endpoint `analysis`. */
function mockLiveGame(
  analysis: { status: number; body: unknown } = { status: 200, body: HIKARU_GAME_ANALYSIS },
) {
  vi.stubEnv('VITE_API_MODE', 'live');
  const json = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
  const fetchMock = vi.fn(async (url: string) =>
    url.includes('/games/analyze') ? json(analysis.status, analysis.body) : json(200, HIKARU_GAME),
  );
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function renderHikaruGame() {
  renderWithProviders(
    <GameDetailsPage
      username="hikaru"
      gameId="186299800014"
      archive={{ year: 2026, month: 10 }}
      onBack={vi.fn()}
    />,
  );
}

const ANALYSIS: GameAnalysis = HIKARU_GAME_ANALYSIS;

describe('game details page', () => {
  it('shows a game of the demo list: players, outcome, final position and moves', async () => {
    const user = userEvent.setup();
    const onBack = vi.fn();
    // The newest demo game of November 2026: a draw, hikaru with Black against mock_opponent_5.
    renderWithProviders(
      <GameDetailsPage
        username="hikaru"
        gameId="202611060"
        archive={{ year: 2026, month: 11 }}
        onBack={onBack}
      />,
    );

    const heading = await screen.findByRole('heading', { name: 'mock_opponent_5 vs hikaru' }, SLOW);
    expect(heading).toHaveFocus();
    expect(screen.getByText('Bullet · 1 min · Rated')).toBeInTheDocument();
    expect(
      screen.getByRole('img', { name: 'Final position, hikaru playing black' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Draw for hikaru')).toBeInTheDocument();
    expect(screen.getByText('Final position · 17 moves')).toBeInTheDocument();
    expect(screen.getByText('Rd8#')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /view on chess\.com/i })).toHaveAttribute(
      'href',
      'https://www.chess.com/game/live/202611060',
    );

    await user.click(screen.getByRole('button', { name: 'All games' }));
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it('reads the outcome and the moves from the PGN of a live game', async () => {
    const fetchMock = mockLiveGame();
    renderHikaruGame();

    expect(
      await screen.findByRole('heading', { name: 'Hikaru vs Sina-Movahed' }, SLOW),
    ).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/v1/players/hikaru/games/?search=186299800014&year=2026&month=10',
      expect.anything(),
    );
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/v1/players/hikaru/games/analyze?search=186299800014&year=2026&month=10',
      expect.anything(),
    );
    expect(screen.getByText('Hikaru won on time')).toBeInTheDocument();
    expect(screen.getByText('Final position · 2 moves')).toBeInTheDocument();
    const moves = screen.getByRole('list');
    expect(
      within(moves)
        .getAllByRole('listitem')
        .map((move) => move.textContent),
    ).toEqual(['1.e4c5', '2.Nf3d6']);
  });

  it('steps through the moves: the board, the evaluation bar and the rating follow the move', async () => {
    const user = userEvent.setup();
    mockLiveGame();
    renderHikaruGame();

    // Once the analysis is in: the final position, with the rating of the last move.
    const rating = await screen.findByText('Inaccuracy', undefined, SLOW);
    expect(rating.closest('p')).toHaveTextContent('2... d6Inaccuracybest was Nc6');
    expect(screen.getByText('Final position · 2 moves')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '2... d6' })).toHaveAttribute('aria-current', 'step');
    expect(screen.getByRole('meter', { name: 'Evaluation' })).toHaveAttribute(
      'aria-valuetext',
      expect.stringMatching(/^\+1\.0/),
    );

    await user.click(screen.getByRole('button', { name: '1. e4' }));

    const board = screen.getByRole('img', { name: 'Position after 1. e4, Hikaru playing white' });
    expect(board).toHaveAttribute('data-placement', ANALYSIS.moves[0]?.fen);
    // e2-e4: the square the pawn left and the one it went to are shaded
    const shaded = board.querySelectorAll('[data-moved]');
    expect(shaded).toHaveLength(2);
    expect(board.querySelector('[data-square="e4"]')?.parentElement).toHaveAttribute('data-moved');
    expect(screen.getByText('After 1. e4')).toBeInTheDocument();
    expect(screen.getByText('Best move')).toBeInTheDocument();
    expect(screen.queryByText(/best was/)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '1. e4' })).toHaveAttribute('aria-current', 'step');
    expect(screen.getByRole('button', { name: '2... d6' })).not.toHaveAttribute('aria-current');
    expect(screen.getByRole('meter', { name: 'Evaluation' })).toHaveAttribute(
      'aria-valuetext',
      expect.stringMatching(/^\+0\.3/),
    );

    await user.click(screen.getByRole('button', { name: '1... c5' }));

    expect(screen.getByText('Good move').closest('p')).toHaveTextContent('best was e5');

    // Back to the last move: the final position again.
    await user.click(screen.getByRole('button', { name: '2... d6' }));
    expect(screen.getByText('Final position · 2 moves')).toBeInTheDocument();
  });

  it('marks a blunder: underlined in the list, an inked tag, the better move and the mate', async () => {
    const user = userEvent.setup();
    // As if 2... d6 had allowed White a forced mate in 2 (the engine wanted Nc6).
    const blunder: GameAnalysis = {
      ...ANALYSIS,
      moves: ANALYSIS.moves.map((move) =>
        move.ply === 4 ? { ...move, evalCp: 9998, mateIn: 2, category: 'blunder' } : move,
      ),
    };
    mockLiveGame({ status: 200, body: blunder });
    renderHikaruGame();

    const tag = await screen.findByText('Blunder', undefined, SLOW);
    const rating = tag.closest('p');
    expect(rating).toHaveAttribute('data-category', 'blunder');
    expect(rating).toHaveTextContent('2... d6Blunderbest was Nc6');
    expect(screen.getByRole('button', { name: '2... d6' })).toHaveAttribute(
      'data-category',
      'blunder',
    );
    // White mates: the bar is all White's, and says so
    const bar = screen.getByRole('meter', { name: 'Evaluation' });
    expect(bar).toHaveAttribute('aria-valuenow', '100');
    expect(bar).toHaveAttribute('aria-valuetext', expect.stringMatching(/^M2/));

    // The other moves are not marked as blunders.
    await user.click(screen.getByRole('button', { name: '2. Nf3' }));
    expect(screen.getByText('Best move').closest('p')).toHaveAttribute('data-category', 'best');
    expect(screen.getByRole('button', { name: '2. Nf3' })).toHaveAttribute('data-category', 'best');
    expect(screen.queryByText('Blunder')).not.toBeInTheDocument();
  });

  it('says the moves are being analysed, and they are not buttons yet', async () => {
    vi.stubEnv('VITE_API_MODE', 'live');
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) =>
        url.includes('/games/analyze')
          ? new Promise<Response>(() => {}) // the engine is still thinking
          : Promise.resolve(
              new Response(JSON.stringify(HIKARU_GAME), {
                headers: { 'Content-Type': 'application/json' },
              }),
            ),
      ),
    );
    renderHikaruGame();

    expect(await screen.findByText('Analysing the moves…', undefined, SLOW)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '1. e4' })).not.toBeInTheDocument();
    expect(screen.getByRole('meter', { name: 'Evaluation' })).toHaveAttribute(
      'aria-valuetext',
      'Not analysed yet',
    );
  });

  it('shows the engine error with Try again, and keeps the final position', async () => {
    const user = userEvent.setup();
    const fetchMock = mockLiveGame({
      status: 503,
      body: { detail: 'Error during loading a game. Please try again' },
    });
    renderHikaruGame();

    const alert = await screen.findByRole('alert', undefined, { timeout: 8000 });
    expect(alert).toHaveTextContent('Error during loading a game. Please try again');
    expect(screen.getByText('Final position · 2 moves')).toBeInTheDocument();
    expect(screen.queryByRole('meter', { name: 'Evaluation' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '1. e4' })).not.toBeInTheDocument();

    const analysisCalls = () =>
      fetchMock.mock.calls.filter(([url]) => url.includes('/games/analyze')).length;
    const before = analysisCalls();
    await user.click(within(alert).getByRole('button', { name: 'Try again' }));
    expect(analysisCalls()).toBe(before + 1);
  }, 15000);

  it('says the move review needs the backend in mock mode', async () => {
    renderWithProviders(
      <GameDetailsPage
        username="hikaru"
        gameId="202611060"
        archive={{ year: 2026, month: 11 }}
        onBack={vi.fn()}
      />,
    );

    expect(
      await screen.findByText(ANALYSIS_NEEDS_BACKEND_MESSAGE, undefined, SLOW),
    ).toBeInTheDocument();
    expect(screen.queryByRole('meter', { name: 'Evaluation' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '1. e4' })).not.toBeInTheDocument();
  });

  it('shows the error of a game that cannot be found, and still goes back', async () => {
    const user = userEvent.setup();
    const onBack = vi.fn();
    renderWithProviders(<GameDetailsPage username="hikaru" gameId="0" onBack={onBack} />);

    expect(await screen.findByRole('alert', undefined, SLOW)).toBeInTheDocument();
    expect(screen.getByText(/This game is not in the demo data/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'All games' }));
    expect(onBack).toHaveBeenCalledTimes(1);
  });
});
