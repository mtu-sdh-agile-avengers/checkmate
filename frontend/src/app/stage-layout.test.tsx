import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { AppRouter } from '@/app/router';
import { createQueryClient } from '@/lib/query-client';
import { stubMotion } from '@/testing/motion';

afterEach(() => vi.useRealTimers());

function renderStage(route = '/') {
  return render(
    <QueryClientProvider client={createQueryClient()}>
      <MemoryRouter initialEntries={[route]}>
        <AppRouter />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

/** Opens In-Game Chess and goes back to the menu with the panel's Back button. */
async function leaveInGameChess() {
  const user = userEvent.setup();
  const { container } = renderStage('/play');
  // Wait with a plain selector, not a Testing Library query: with motion allowed the stage
  // behind keeps changing (its televisions flicker), every change re-runs the wait, and a query
  // reading the whole scene each time can starve the test long enough for the view never to
  // arrive (more so since Vitest 5 runs more test files at once). The panel's buttons only.
  const back = await waitFor(
    () => {
      const buttons = container.querySelectorAll<HTMLButtonElement>('.topdown-view .panel-actions button');
      const button = Array.from(buttons).find((candidate) => candidate.textContent?.trim() === 'Back');
      if (!button) throw new Error('The In-Game Chess panel has not arrived yet.');
      return button;
    },
    { timeout: 40_000 },
  );
  await user.click(back);
  const stage = container.querySelector('.stage-screen');
  if (!stage) throw new Error('no stage');
  return { container, stage };
}

describe('the way back to the menu', () => {
  // The app loads these views while the browser is idle (stage-layout.tsx; not in tests). Load
  // them first here as well, so opening /play never waits on their first, cold load, which
  // under coverage, with the stage flickering behind, now and then took past the time limit.
  beforeAll(async () => {
    await Promise.all([
      import('@/components/chess/chess-stage'),
      import('@/features/play-computer/components/play-computer-view'),
    ]);
  }, 60_000);

  it('keeps the stage returning while the table view leaves, then until it has settled', async () => {
    stubMotion(false);
    const { container, stage } = await leaveInGameChess();

    // The view is still there, on its way out, and the menu waits for it to go.
    expect(stage).toHaveAttribute('data-return', 'leaving');
    expect(container.querySelector('.topdown-view')).toHaveAttribute('data-leaving', 'true');
    expect(container.querySelector('.search-page')).toHaveAttribute('inert');

    // Gone (0.8s): the stage settles back, and the top bar's button for the view has focus.
    await waitFor(() => expect(stage).toHaveAttribute('data-return', 'settling'), {
      timeout: 10_000,
    });
    expect(container.querySelector('.topdown-view')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'In-Game Chess' })).toHaveFocus();

    // Settled (2s): nothing left running.
    await waitFor(() => expect(stage).not.toHaveAttribute('data-return'), { timeout: 10_000 });
  }, 60_000);

  it('opens the review of the last game on the same table as In-Game Chess', async () => {
    stubMotion(false);
    const { container } = renderStage('/play/review');

    expect(await screen.findByText('Game review', { selector: 'h1' }, { timeout: 40_000 })).toBeInTheDocument();
    await waitFor(() => expect(container.querySelector('.stage-screen')).toHaveAttribute('data-view', 'computer'));
    expect(container.querySelector('.topdown-view')).toBeInTheDocument();
  }, 60_000);

  it('goes straight from a player to In-Game Chess from the top bar, and stays there', async () => {
    stubMotion(false);
    // Open In-Game Chess once first, so its view has loaded, as it has in the browser (loaded
    // while idle): the table arrives at once, while the player view is still on its way out.
    const first = renderStage('/play');
    await waitFor(
      () => {
        if (!first.container.querySelector('.topdown-view')) throw new Error('No table yet.');
      },
      { timeout: 40_000 },
    );
    first.unmount();

    const user = userEvent.setup();
    const { container } = renderStage('/players/hikaru');
    const stage = container.querySelector('.stage-screen');
    if (!stage) throw new Error('no stage');
    await waitFor(() => expect(stage).toHaveAttribute('data-view', 'player'), { timeout: 40_000 });

    await user.click(container.querySelector<HTMLElement>('.primary-nav [data-mode="computer"]')!);
    await waitFor(() => expect(stage).toHaveAttribute('data-view', 'computer'), {
      timeout: 40_000,
    });
    // The player view leaves after the table has arrived (0.7s); its going must not take the
    // camera back to the search.
    expect(container.querySelector('.player-view')).toHaveAttribute('data-leaving', 'true');
    await waitFor(() => expect(container.querySelector('.player-view')).not.toBeInTheDocument(), {
      timeout: 10_000,
    });
    expect(stage).toHaveAttribute('data-view', 'computer');
  }, 60_000);

  it('is a short fade with reduced motion', async () => {
    stubMotion(true);
    const setTimer = vi.spyOn(window, 'setTimeout');
    const { container, stage } = await leaveInGameChess();

    expect(stage).toHaveAttribute('data-return', 'leaving');
    // The view stays for its fade (0.3s), the stage until the menu has faded in after it,
    // instead of the camera move (0.8s and 2s).
    expect(setTimer).toHaveBeenCalledWith(expect.any(Function), 300);
    expect(setTimer).toHaveBeenCalledWith(expect.any(Function), 900);
    expect(setTimer).not.toHaveBeenCalledWith(expect.any(Function), 2000);
    await waitFor(() => expect(stage).not.toHaveAttribute('data-return'), { timeout: 10_000 });
    expect(container.querySelector('.topdown-view')).not.toBeInTheDocument();
  }, 60_000);
});

describe('stage layout outside tests', () => {
  // The views these tests have the stage load in the background must have arrived before the
  // file ends: an import still on its way at teardown is an error since Vitest 5.
  afterAll(async () => {
    await Promise.all([
      import('@/app/player-view'),
      import('@/features/play-computer/components/play-computer-view'),
      import('@/app/deliberation-screen'),
    ]);
  }, 60_000);

  it('loads the other views while the browser is idle', async () => {
    vi.stubEnv('MODE', 'production');
    const idle = vi.fn((warm: () => void) => {
      warm();
      return 7;
    });
    const cancel = vi.fn();
    vi.stubGlobal('requestIdleCallback', idle);
    vi.stubGlobal('cancelIdleCallback', cancel);

    const { unmount } = renderStage();
    await screen.findByRole('combobox', undefined, { timeout: 15_000 });
    unmount();

    expect(idle).toHaveBeenCalledWith(expect.any(Function), { timeout: 4000 });
    expect(cancel).toHaveBeenCalledWith(7);
  }, 60_000);

  it('falls back to a timer where there is no idle callback', async () => {
    vi.stubEnv('MODE', 'production');
    vi.stubGlobal('requestIdleCallback', undefined);
    const setTimer = vi.spyOn(window, 'setTimeout');
    const clearTimer = vi.spyOn(window, 'clearTimeout');

    const { unmount } = renderStage();
    await screen.findByRole('combobox', undefined, { timeout: 15_000 });
    unmount();

    expect(setTimer).toHaveBeenCalledWith(expect.any(Function), 1500);
    expect(clearTimer).toHaveBeenCalled();
  }, 60_000);
});
