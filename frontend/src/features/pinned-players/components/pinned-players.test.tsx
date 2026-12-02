import { useState } from 'react';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { PinButton } from '@/features/pinned-players/components/pin-button';
import { PinnedPlayersList } from '@/features/pinned-players/components/pinned-players-list';
import {
  MAX_PINNED_PLAYERS,
  PINNED_PLAYERS_KEY,
  pinnedPlayersStore,
} from '@/features/pinned-players/store/pinned-players-store';
import { renderWithProviders } from '@/testing/render-with-providers';
import { stubMotion } from '@/testing/motion';

/** The button that opens the list (named "Pinned players", with the count when there are any). */
const toggle = () => screen.getByRole('button', { name: /^Pinned players/ });

/** Opens the list with a click on its button. */
function openList() {
  fireEvent.click(toggle());
}

describe('pinned-players', () => {
  beforeEach(() => window.localStorage.clear());

  it('shows a hint while nothing is pinned', () => {
    renderWithProviders(<PinnedPlayersList />);
    expect(toggle()).toHaveAccessibleName('Pinned players');
    openList();
    expect(screen.getByRole('heading', { name: 'Pinned players' })).toBeInTheDocument();
    expect(screen.getByText(/no pinned players yet/i)).toBeInTheDocument();
  });

  it('lists a pinned player with a rating per time class and a link to the profile', async () => {
    pinnedPlayersStore.add('hikaru');
    renderWithProviders(<PinnedPlayersList />);
    openList();

    const link = screen.getByRole('link', { name: /hikaru/i });
    expect(link).toHaveAttribute('href', '/players/hikaru');
    // Demo data (mock mode): blitz current rating is 1486.
    expect(await within(link).findByText('1,486')).toBeInTheDocument();
    expect(link).toHaveTextContent(/bullet.*blitz.*rapid.*daily/i);
  });

  it('pins and unpins a player and remembers it in localStorage', async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <>
        <PinButton username="hikaru" />
        <PinnedPlayersList />
      </>,
    );

    await user.click(screen.getByRole('button', { name: 'Pin player' }));
    expect(toggle()).toHaveAccessibleName('Pinned players (1)');
    await user.click(toggle());
    expect(screen.getByRole('link', { name: /hikaru/i })).toBeInTheDocument();
    expect(window.localStorage.getItem(PINNED_PLAYERS_KEY)).toContain('hikaru');

    await user.click(screen.getByRole('button', { name: 'Unpin player' }));
    expect(screen.queryByRole('link', { name: /hikaru/i })).not.toBeInTheDocument();
    expect(toggle()).toHaveAccessibleName('Pinned players');
  });

  it('cannot pin more than the limit', () => {
    for (let i = 0; i < MAX_PINNED_PLAYERS; i += 1) pinnedPlayersStore.add(`player${i}`);
    renderWithProviders(<PinButton username="hikaru" />);
    expect(screen.getByRole('button', { name: 'Pin player' })).toBeDisabled();
  });

  it('is inert while another view is on screen', () => {
    const { container } = renderWithProviders(<PinnedPlayersList away />);
    expect(container.querySelector('.pinned-players')).toHaveAttribute('inert');
  });

  it('unpins a player from the list without opening the profile', async () => {
    const user = userEvent.setup();
    pinnedPlayersStore.add('hikaru');
    pinnedPlayersStore.add('magnuscarlsen');
    renderWithProviders(<PinnedPlayersList />);
    await user.click(toggle());

    await user.click(screen.getByRole('button', { name: 'Unpin hikaru' }));

    expect(screen.queryByRole('link', { name: /hikaru/i })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /magnuscarlsen/i })).toBeInTheDocument();
    expect(pinnedPlayersStore.has('hikaru')).toBe(false);
    // Focus stays in the list, on its heading, and the list stays open.
    expect(screen.getByRole('heading', { name: 'Pinned players' })).toHaveFocus();
    expect(toggle()).toHaveAttribute('aria-expanded', 'true');
  });

  it('lets an unpinned row slide out before it leaves the list', async () => {
    stubMotion(false); // motion allowed, as in a browser without "reduce motion"
    const user = userEvent.setup();
    pinnedPlayersStore.add('hikaru');
    renderWithProviders(<PinnedPlayersList />);
    await user.click(toggle());

    await user.click(screen.getByRole('button', { name: 'Unpin hikaru' }));
    // Still there, on its way out …
    expect(screen.getByRole('link', { name: /hikaru/i }).closest('li')).toHaveAttribute(
      'data-leaving',
    );
    // … and gone once it has slid out (0.42 s).
    await waitFor(() =>
      expect(screen.queryByRole('link', { name: /hikaru/i })).not.toBeInTheDocument(),
    );
    expect(pinnedPlayersStore.has('hikaru')).toBe(false);
  });

  it('folds the last player away in place, and the empty note takes its room', async () => {
    stubMotion(false); // motion allowed
    const user = userEvent.setup();
    pinnedPlayersStore.add('hikaru');
    renderWithProviders(<PinnedPlayersList />);
    await user.click(toggle());

    await user.click(screen.getByRole('button', { name: 'Unpin hikaru' }));
    // The only row: it folds without closing its room (data-alone picks pin-row-fold).
    const row = screen.getByRole('link', { name: /hikaru/i }).closest('li');
    expect(row).toHaveAttribute('data-leaving');
    expect(row).toHaveAttribute('data-alone');

    expect(await screen.findByText(/no pinned players yet/i)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /hikaru/i })).not.toBeInTheDocument();
  });

  it('marks no row as the last one while there are others', () => {
    pinnedPlayersStore.add('hikaru');
    pinnedPlayersStore.add('magnuscarlsen');
    const { container } = renderWithProviders(<PinnedPlayersList />);
    expect(container.querySelectorAll('[data-alone]')).toHaveLength(0);
  });

  describe('as a dropdown', () => {
    // Listed newest first: hikaru, then magnuscarlsen.
    beforeEach(() => {
      pinnedPlayersStore.add('magnuscarlsen');
      pinnedPlayersStore.add('hikaru');
    });

    it('starts closed, the count on its button, and drops the list down on a click', async () => {
      const user = userEvent.setup();
      renderWithProviders(<PinnedPlayersList />);

      // Closed: only the button, which says how many players are behind it.
      expect(toggle()).toHaveAccessibleName('Pinned players (2)');
      expect(toggle()).toHaveAttribute('aria-expanded', 'false');
      expect(screen.queryByRole('link', { name: /hikaru/i })).not.toBeInTheDocument();

      await user.click(toggle());
      const panel = document.getElementById(toggle().getAttribute('aria-controls')!);
      expect(toggle()).toHaveAttribute('aria-expanded', 'true');
      expect(panel).toBeVisible();
      expect(
        within(panel!)
          .getAllByRole('link')
          .map((link) => link.getAttribute('href')),
      ).toEqual(['/players/hikaru', '/players/magnuscarlsen']);

      // A second click puts it away again.
      await user.click(toggle());
      expect(toggle()).toHaveAttribute('aria-expanded', 'false');
      expect(panel).not.toBeVisible();
    });

    it('opens from the keyboard at the first player, moves with the arrows, closes with Escape', async () => {
      const user = userEvent.setup();
      renderWithProviders(<PinnedPlayersList />);
      await user.tab();
      expect(toggle()).toHaveFocus();

      // ArrowDown on the button opens the list on its first player.
      await user.keyboard('{ArrowDown}');
      const hikaru = screen.getByRole('link', { name: /hikaru/i });
      const magnus = screen.getByRole('link', { name: /magnuscarlsen/i });
      expect(hikaru).toHaveFocus();
      await user.keyboard('{ArrowDown}');
      expect(magnus).toHaveFocus();
      await user.keyboard('{ArrowDown}'); // the last stays
      expect(magnus).toHaveFocus();
      await user.keyboard('{Home}');
      expect(hikaru).toHaveFocus();
      await user.keyboard('{End}');
      expect(magnus).toHaveFocus();
      // From the unpin button, up goes to the player above.
      await user.tab();
      expect(screen.getByRole('button', { name: 'Unpin magnuscarlsen' })).toHaveFocus();
      await user.keyboard('{ArrowUp}');
      expect(hikaru).toHaveFocus();

      // Escape: closed, and the keyboard is back on the button.
      await user.keyboard('{Escape}');
      expect(toggle()).toHaveAttribute('aria-expanded', 'false');
      expect(toggle()).toHaveFocus();
      // On the closed button, only ArrowDown opens it.
      await user.keyboard('{ArrowUp}{Escape}');
      expect(toggle()).toHaveAttribute('aria-expanded', 'false');
    });

    it('moves to the first or last player when focus is on neither', async () => {
      const user = userEvent.setup();
      renderWithProviders(<PinnedPlayersList />);
      await user.click(toggle()); // focus stays on the button

      await user.keyboard('{ArrowUp}');
      expect(screen.getByRole('link', { name: /magnuscarlsen/i })).toHaveFocus();
      toggle().focus();
      await user.keyboard('{ArrowDown}');
      expect(screen.getByRole('link', { name: /hikaru/i })).toHaveFocus();
    });

    it('closes when a click lands elsewhere, or focus moves on', async () => {
      const user = userEvent.setup();
      renderWithProviders(
        <>
          <PinnedPlayersList />
          <button type="button">Elsewhere</button>
        </>,
      );

      await user.click(toggle());
      // A click inside the list keeps it open.
      await user.click(screen.getByRole('heading', { name: 'Pinned players' }));
      expect(toggle()).toHaveAttribute('aria-expanded', 'true');
      await user.click(screen.getByRole('button', { name: 'Elsewhere' }));
      expect(toggle()).toHaveAttribute('aria-expanded', 'false');

      // Tab past the last row: the list closes behind it.
      await user.click(toggle());
      screen.getByRole('button', { name: 'Unpin magnuscarlsen' }).focus();
      await user.tab();
      expect(screen.getByRole('button', { name: 'Elsewhere' })).toHaveFocus();
      expect(toggle()).toHaveAttribute('aria-expanded', 'false');
    });

    it('closes when a player is opened from it, and when another view comes on screen', async () => {
      const user = userEvent.setup();
      // The stage, as far as the list knows it: whether another view is on screen.
      let setAway: (away: boolean) => void = () => {};
      function Stage() {
        const [away, set] = useState(false);
        setAway = set;
        return <PinnedPlayersList away={away} />;
      }
      // On every route: opening a player must not take the list off the page here.
      renderWithProviders(<Stage />, { path: '*' });

      await user.click(toggle());
      await user.click(screen.getByRole('link', { name: /hikaru/i }));
      expect(toggle()).toHaveAttribute('aria-expanded', 'false');

      await user.click(toggle());
      act(() => setAway(true));
      expect(toggle()).toHaveAttribute('aria-expanded', 'false');
      // Back on the search, it stays closed until it is asked for.
      act(() => setAway(false));
      expect(toggle()).toHaveAttribute('aria-expanded', 'false');
    });
  });

  describe('avatars', () => {
    const PICTURE = 'https://images.chesscomfiles.com/hikaru.png';

    it('shows the picture remembered with the pin, and the silhouette without one', () => {
      pinnedPlayersStore.add('hikaru', PICTURE);
      pinnedPlayersStore.add('magnuscarlsen');
      const { container } = renderWithProviders(<PinnedPlayersList />);
      openList();

      const hikaru = screen.getByRole('link', { name: /hikaru/i });
      expect(hikaru.querySelector('img')).toHaveAttribute('src', PICTURE);
      const magnus = screen.getByRole('link', { name: /magnuscarlsen/i });
      expect(magnus.querySelector('img')).toBeNull();
      expect(magnus.querySelector('.pinned-player__silhouette')).not.toBeNull();
      // Decorative: the link is still named by the player, not by a picture.
      expect(container.querySelectorAll('img[alt=""]')).toHaveLength(1);
    });

    it('falls back to the silhouette when the picture fails to load', () => {
      pinnedPlayersStore.add('hikaru', PICTURE);
      renderWithProviders(<PinnedPlayersList />);
      openList();
      const link = screen.getByRole('link', { name: /hikaru/i });

      fireEvent.error(link.querySelector('img')!);
      expect(link.querySelector('img')).toBeNull();
      expect(link.querySelector('.pinned-player__silhouette')).not.toBeNull();
    });

    it('remembers the picture when pinned from the profile', async () => {
      const user = userEvent.setup();
      renderWithProviders(<PinButton username="hikaru" avatar={PICTURE} />);

      await user.click(screen.getByRole('button', { name: 'Pin player' }));
      expect(pinnedPlayersStore.getAll()[0]?.avatar).toBe(PICTURE);
    });

    it('gives a player pinned without a picture theirs when their profile is opened', () => {
      pinnedPlayersStore.add('hikaru'); // pinned before pictures were remembered
      renderWithProviders(<PinButton username="hikaru" avatar={PICTURE} />);
      expect(pinnedPlayersStore.getAll()[0]?.avatar).toBe(PICTURE);
    });

    it('ignores a picture that is not a string (storage can hold anything)', () => {
      window.localStorage.setItem(
        PINNED_PLAYERS_KEY,
        JSON.stringify([{ username: 'hikaru', pinnedAt: '2026-11-01T00:00:00Z', avatar: 42 }]),
      );
      renderWithProviders(<PinnedPlayersList />);
      openList();
      const link = screen.getByRole('link', { name: /hikaru/i });
      expect(link.querySelector('img')).toBeNull();
      expect(link.querySelector('.pinned-player__silhouette')).not.toBeNull();
    });
  });
});
