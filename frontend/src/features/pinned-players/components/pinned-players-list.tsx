import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type FocusEvent,
  type KeyboardEvent,
  type MouseEvent,
} from 'react';
import { ChevronDown, Pin, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import { TIME_CLASSES } from '@/config/constants';
import { ROUTES } from '@/config/routes';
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
const PANEL_ID = 'pinned-players-panel';

/** The keys that move between the players in the open list. */
const MOVE_KEYS = ['ArrowDown', 'ArrowUp', 'Home', 'End'];

/** The players' links in the list, top to bottom. */
const playerLinks = (root: HTMLElement | null) =>
  Array.from(root?.querySelectorAll<HTMLElement>('.pinned-player') ?? []);

/** How long an unpinned row takes to tip back and close the gap (pin-row-out, pinned-players-list.css). */
const UNPIN_MS = 420;

/**
 * The pinned players: a button in the stage's top-left corner, made like the top bar's
 * (.nav-link), that drops the list down under it, over the stage, so the list takes no room
 * of its own. On the search view only. The count of players is on the button.
 *
 * The list is a disclosure, not an ARIA menu: each row holds a link and an unpin button.
 * Tab walks through it after the button; ArrowDown on the button opens it at the first
 * player, the arrow keys (and Home, End) move from player to player; Escape closes it and
 * puts focus back on the button. It also closes when focus or a click goes elsewhere, and
 * when a player is opened.
 *
 * `away`: another view is on screen (player, In-Game Chess, Deliberation); the button fades
 * out and cannot be focused or clicked meanwhile, and the list is closed.
 */
export function PinnedPlayersList({ away = false }: { away?: boolean }) {
  const pinned = usePinnedPlayers();
  const [open, setOpen] = useState(false);
  // Leaving for another view closes the list: it is not left hanging for the way back.
  const [wasAway, setWasAway] = useState(away);
  if (away !== wasAway) {
    setWasAway(away);
    if (away) setOpen(false);
  }
  const root = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  // Opened from the keyboard (ArrowDown on the button): focus goes to the first player.
  const focusFirst = useRef(false);

  useEffect(() => {
    if (!open) return;
    if (focusFirst.current) {
      focusFirst.current = false;
      playerLinks(root.current)[0]?.focus();
    }
    // A click or a touch anywhere else closes it.
    const onPointerDown = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [open]);

  function closeToButton() {
    setOpen(false);
    toggle.current?.focus();
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape') {
      if (!open) return;
      event.preventDefault();
      closeToButton();
      return;
    }
    if (!MOVE_KEYS.includes(event.key)) return;
    if (!open) {
      if (event.key !== 'ArrowDown' || event.target !== toggle.current) return;
      event.preventDefault();
      focusFirst.current = true;
      setOpen(true);
      return;
    }
    const items = playerLinks(root.current);
    if (items.length === 0) return;
    event.preventDefault();
    const last = items.length - 1;
    // The player whose row has focus (on its link or on its unpin button), if any.
    const at = items.findIndex((link) => link.parentElement?.contains(document.activeElement));
    const down = event.key === 'ArrowDown';
    const next =
      event.key === 'Home'
        ? 0
        : event.key === 'End'
          ? last
          : at === -1
            ? down
              ? 0
              : last
            : Math.min(last, Math.max(0, at + (down ? 1 : -1)));
    items[next]?.focus();
  }

  function onBlur(event: FocusEvent<HTMLDivElement>) {
    // Focus went on to something else on the page (Tab past the last row, Shift+Tab before the
    // button): close. No next element means focus went nowhere (a row removed under it, the
    // window left): leave it open.
    const next = event.relatedTarget;
    if (open && next instanceof Node && !event.currentTarget.contains(next)) setOpen(false);
  }

  const count = pinned.length;
  return (
    <div
      ref={root}
      className="pinned-players"
      inert={away}
      data-away={away || undefined}
      onKeyDown={onKeyDown}
      onBlur={onBlur}
    >
      <button
        ref={toggle}
        type="button"
        className={`nav-link pinned-players__toggle${open ? ' nav-link-active' : ''}`}
        aria-expanded={open}
        aria-controls={PANEL_ID}
        aria-label={count > 0 ? `Pinned players (${count})` : 'Pinned players'}
        onClick={() => setOpen(!open)}
      >
        <Pin size={18} aria-hidden="true" />
        <span className="nav-link__label">Pinned players</span>
        {count > 0 && (
          <span className="pinned-players__count" aria-hidden="true">
            {count}
          </span>
        )}
        <ChevronDown className="pinned-players__chevron" size={16} aria-hidden="true" />
      </button>
      <section
        id={PANEL_ID}
        className="pinned-players__panel"
        aria-labelledby={TITLE_ID}
        hidden={!open}
      >
        {/* tabIndex -1: not in the Tab order, but focus can be put here from code (after an unpin). */}
        <h2 id={TITLE_ID} tabIndex={-1}>
          Pinned players
        </h2>
        {count === 0 ? (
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
                alone={count === 1}
                onOpen={() => setOpen(false)}
              />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function PinnedPlayerRow({
  player,
  position,
  alone,
  onOpen,
}: {
  player: PinnedPlayer;
  position: number;
  /** The only pinned player: unpinned, its row folds without closing its room (the empty note takes it). */
  alone: boolean;
  /** The player's profile is being opened (the list closes behind it). */
  onOpen: () => void;
}) {
  const results = usePinnedRatings(player);
  const notFound = results.some((r) => r.error instanceof ApiError && r.error.status === 404);
  // Unpinned, the row tips back and the gap closes before it leaves the list. Its height is
  // measured then, so the gap closes from exactly that height (--h in pin-row-out).
  const [leaving, setLeaving] = useState(false);
  const [height, setHeight] = useState<number>();

  function remove() {
    pinnedPlayersStore.remove(player.username);
    // The row (and the button that had focus) is gone: keep keyboard users in the list.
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
      <Link className="pinned-player" to={ROUTES.profile(player.username)} onClick={onOpen}>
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
