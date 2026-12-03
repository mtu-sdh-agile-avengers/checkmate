import { useState, type CSSProperties, type MouseEvent } from 'react';
import { Minus, Plus, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import { TIME_CLASSES } from '@/config/constants';
import { ROUTES } from '@/config/routes';
import { useStoredFlag } from '@/hooks/use-stored-flag';
import { usePinnedPlayers } from '@/features/pinned-players/hooks/use-pinned-players';
import { usePinnedRatings } from '@/features/pinned-players/hooks/use-pinned-ratings';
import {
  avatarOf,
  pinnedPlayersStore,
  type PinnedPlayer,
} from '@/features/pinned-players/store/pinned-players-store';
import { ApiError } from '@/lib/api-client';
import { formatNumber } from '@/utils/format';
import { afterMotion } from '@/utils/motion';
import './pinned-players-list.css';

const TITLE_ID = 'pinned-players-title';
const BODY_ID = 'pinned-players-body';

/** Whether the card is open (localStorage, remembered between visits). */
const OPEN_KEY = 'pinned-players.open';

/** How long an unpinned row takes to tip back and close the gap (pin-row-out, pinned-players-list.css). */
const UNPIN_MS = 420;
/**
 * The pinboard: a paper card in the top-left corner of the stage, on the search view only.
 * `away`: another view is on screen (player, In-Game Chess, Deliberation); the card fades
 * out and cannot be focused or clicked meanwhile.
 */
export function PinnedPlayersList({ away = false }: { away?: boolean }) {
  const pinned = usePinnedPlayers();
  // Collapsed, the card is only its title bar: the corner of the stage stays free.
  const [open, setOpen] = useStoredFlag(OPEN_KEY, true);

  return (
      <section
          className="pinned-players"
          aria-labelledby={TITLE_ID}
          inert={away}
          data-away={away || undefined}
          data-collapsed={!open || undefined}
      >
        <div className="pinned-players__head">
          {/* tabIndex -1: not in the Tab order, but focus can be put here from code (after an unpin). */}
          <h2 id={TITLE_ID} tabIndex={-1}>
            Pinned players
          </h2>
          {!open && pinned.length > 0 && (
              <span className="ink-chip pinned-players__count" aria-hidden="true">
            {pinned.length}
          </span>
          )}
          <button
              type="button"
              className="pinned-players__toggle"
              aria-expanded={open}
              aria-controls={BODY_ID}
              aria-label={open ? 'Collapse pinned players' : `Expand pinned players (${pinned.length})`}
              title={open ? 'Collapse' : 'Expand'}
              onClick={() => setOpen(!open)}
          >
            {open ? <Minus size={14} aria-hidden="true" /> : <Plus size={14} aria-hidden="true" />}
          </button>
        </div>
        <div id={BODY_ID} className="pinned-players__body" hidden={!open}>
          {pinned.length === 0 ? (
              <p className="pinned-players__empty">
                No pinned players yet. Open a player and press “Pin player”.
              </p>
          ) : (
              <ul>
                {pinned.map((player, position) => (
                    <PinnedPlayerRow
                        key={player.username.toLowerCase()}
                        player={player}
                        position={position}
                        alone={pinned.length === 1}
                    />
                ))}
              </ul>
          )}
        </div>
      </section>
  );
}

function PinnedPlayerRow({player, position, alone}: {
  player: PinnedPlayer;
  position: number;
  /** The only pinned player: unpinned, its row folds without closing its room (the empty note takes it). */
  alone: boolean;
}) {
  const results = usePinnedRatings(player);
  const notFound = results.some((r) => r.error instanceof ApiError && r.error.status === 404);
  // Unpinned, the row tips back and the gap closes before it leaves the list. Its height is
  // measured then, so the gap closes from exactly that height (--h in pin-row-out).
  const [leaving, setLeaving] = useState(false);
  const [height, setHeight] = useState<number>();

  function remove() {
    pinnedPlayersStore.remove(player.username);
    // The row (and the button that had focus) is gone: keep keyboard users in the card.
    document.getElementById(TITLE_ID)?.focus();
  }

  function unpin(event: MouseEvent<HTMLButtonElement>) {
    if (leaving) return; // a second click while it goes
    const wait = afterMotion(UNPIN_MS); // 0 with reduced motion (and in tests): at once
    if (wait === 0) return remove();
    setHeight(event.currentTarget.closest('li')?.offsetHeight);
    setLeaving(true);
    window.setTimeout(remove, wait);
  }

  return (
    // The link and the button are siblings: a button inside a link is invalid HTML, and a
    // click on it would also open the profile.
      // --i staggers the rows coming in; data-leaving plays the way out.
      <li
          className="pinned-players__row"
          data-leaving={leaving || undefined}
          data-alone={alone || undefined}
          style={{ '--i': position, '--h': height && `${height}px` } as CSSProperties}
      >
      <Link className="pinned-player" to={ROUTES.profile(player.username)}>
        <PinnedAvatar src={avatarOf(player)} />
        <b className="pinned-player__name">{player.username}</b>
        {notFound ? (
          <span className="pinned-player__note">Not found on Chess.com</span>
        ) : (
          <span className="pinned-player__ratings">
            {TIME_CLASSES.map(({ value, label }, index) => (
              <span key={value} className="pinned-player__rating">
                {/* Keyed by its text, so a rating fades in when it arrives (..., -> 3,460). */}
                {label} <b key={ratingText(results[index])}>{ratingText(results[index])}</b>
              </span>
            ))}
          </span>
        )}
      </Link>
      <button
        type="button"
        className="pinned-player__unpin"
        onClick={unpin}
        aria-label={`Unpin ${player.username}`}
        title="Unpin"
      >
        <X size={14} aria-hidden="true" />
      </button>
    </li>
  );
}

/**
 * The player's picture, small, left of the name; the silhouette when there is none (or it
 * fails to load). Decorative (alt=""): the name next to it already says who it is.
 */
function PinnedAvatar({ src }: { src: string | null }) {
  const [broken, setBroken] = useState<string | null>(null);
  const shown = src !== null && src !== broken ? src : null;

  return (
      <span className="pinned-player__avatar">
      {shown ? (
          <img src={shown} alt="" loading="lazy" onError={() => setBroken(shown)} />
      ) : (
          <span className="pinned-player__silhouette" />
      )}
    </span>
  );
}

function ratingText(result?: { data: number | null | undefined; isError: boolean }): string {
  if (result?.data !== undefined) return result.data === null ? '—' : formatNumber(result.data);
  return result?.isError ? 'n/a' : '…'; // '…' = waiting in the queue
}
