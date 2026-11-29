import { fireEvent, screen, waitFor, within } from '@testing-library/react';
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

describe('pinned-players', () => {
  beforeEach(() => window.localStorage.clear());

  it('shows a hint while nothing is pinned', () => {
    renderWithProviders(<PinnedPlayersList />);
    expect(screen.getByRole('heading', { name: 'Pinned players' })).toBeInTheDocument();
    expect(screen.getByText(/no pinned players yet/i)).toBeInTheDocument();
  });

  it('lists a pinned player with a rating per time class and a link to the profile', async () => {
    pinnedPlayersStore.add('hikaru');
    renderWithProviders(<PinnedPlayersList />);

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
    expect(screen.getByRole('link', { name: /hikaru/i })).toBeInTheDocument();
    expect(window.localStorage.getItem(PINNED_PLAYERS_KEY)).toContain('hikaru');

    await user.click(screen.getByRole('button', { name: 'Unpin player' }));
    expect(screen.queryByRole('link', { name: /hikaru/i })).not.toBeInTheDocument();
  });

  it('cannot pin more than the limit', () => {
    for (let i = 0; i < MAX_PINNED_PLAYERS; i += 1) pinnedPlayersStore.add(`player${i}`);
    renderWithProviders(<PinButton username="hikaru" />);
    expect(screen.getByRole('button', { name: 'Pin player' })).toBeDisabled();
  });

  it('is inert while another view is on screen', () => {
    renderWithProviders(<PinnedPlayersList away />);
    expect(
      screen.getByRole('heading', { name: 'Pinned players' }).closest('section'),
    ).toHaveAttribute('inert');
  });

  it('unpins a player from the list without opening the profile', async () => {
    const user = userEvent.setup();
    pinnedPlayersStore.add('hikaru');
    pinnedPlayersStore.add('magnuscarlsen');
    renderWithProviders(<PinnedPlayersList />);

    await user.click(screen.getByRole('button', { name: 'Unpin hikaru' }));

    expect(screen.queryByRole('link', { name: /hikaru/i })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /magnuscarlsen/i })).toBeInTheDocument();
    expect(pinnedPlayersStore.has('hikaru')).toBe(false);
    // Focus stays in the card, on its heading.
    expect(screen.getByRole('heading', { name: 'Pinned players' })).toHaveFocus();
  });

  it('lets an unpinned row slide out before it leaves the list', async () => {
    stubMotion(false); // motion allowed, as in a browser without "reduce motion"
    const user = userEvent.setup();
    pinnedPlayersStore.add('hikaru');
    renderWithProviders(<PinnedPlayersList />);

    await user.click(screen.getByRole('button', { name: 'Unpin hikaru' }));
    // Still there, on its way out …
    expect(screen.getByRole('link', { name: /hikaru/i }).closest('li')).toHaveAttribute(
        'data-leaving',
    );
    // … and gone once it has slid out (0.26 s).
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

  it('collapses to its title bar and opens again, and remembers it', async () => {
    const user = userEvent.setup();
    pinnedPlayersStore.add('hikaru');
    pinnedPlayersStore.add('magnuscarlsen');
    const { unmount } = renderWithProviders(<PinnedPlayersList />);
    const collapse = screen.getByRole('button', { name: 'Collapse pinned players' });
    expect(collapse).toHaveAttribute('aria-expanded', 'true');

    await user.click(collapse);
    // Only the title bar is left; the button says how many players are behind it.
    expect(screen.queryByRole('link', { name: /hikaru/i })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Pinned players' })).toBeInTheDocument();
    const expand = screen.getByRole('button', { name: 'Expand pinned players (2)' });
    expect(expand).toHaveAttribute('aria-expanded', 'false');

    // Still collapsed on the next visit.
    unmount();
    renderWithProviders(<PinnedPlayersList />);
    expect(screen.queryByRole('link', { name: /hikaru/i })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Expand pinned players (2)' }));
    expect(screen.getByRole('link', { name: /hikaru/i })).toBeInTheDocument();
  });

  describe('avatars', () => {
    const PICTURE = 'https://images.chesscomfiles.com/hikaru.png';

    it('shows the picture remembered with the pin, and the silhouette without one', () => {
      pinnedPlayersStore.add('hikaru', PICTURE);
      pinnedPlayersStore.add('magnuscarlsen');
      const { container } = renderWithProviders(<PinnedPlayersList />);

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
      const link = screen.getByRole('link', { name: /hikaru/i });
      expect(link.querySelector('img')).toBeNull();
      expect(link.querySelector('.pinned-player__silhouette')).not.toBeNull();
    });
  });
});
