import type { TimeClass } from '@/types/chess';

export const PINNED_PLAYERS_KEY = 'pinnedPlayers';
export const MAX_PINNED_PLAYERS = 10; // 4 rating requests each, 1 request / second

/** Last known rating of one time class: shown at once, refreshed in the background. */
export type CachedRating = { value: number | null; at: string }; // value null: never played; at: ISO date

export type PinnedPlayer = {
  username: string;
  pinnedAt: string; // ISO date (UTC)
  avatar?: string | null; // picture URL from the profile; null: the player has none
  ratings?: Partial<Record<TimeClass, CachedRating>>;
};

type Listener = () => void;
const listeners = new Set<Listener>();

// getAll() must return the SAME array while nothing changed,
// otherwise useSyncExternalStore re-renders forever.
let cachedRaw: string | null | undefined;
let cachedList: readonly PinnedPlayer[] = [];

const sameName = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

function isPinnedPlayer(value: unknown): value is PinnedPlayer {
  if (typeof value !== 'object' || value === null) return false;
  const item = value as Record<string, unknown>;
  return typeof item.username === 'string' && typeof item.pinnedAt === 'string';
}

function readRaw(): string | null {
  try {
    return window.localStorage.getItem(PINNED_PLAYERS_KEY);
  } catch {
    return null;
  } // storage disabled (private mode, browser policy)
}

function parse(raw: string | null): PinnedPlayer[] {
  if (!raw) return [];
  try {
    const data: unknown = JSON.parse(raw);
    return Array.isArray(data) ? data.filter(isPinnedPlayer) : [];
  } catch {
    return []; // broken JSON: treat as empty instead of crashing the page
  }
}

function write(list: readonly PinnedPlayer[]): void {
  try {
    window.localStorage.setItem(PINNED_PLAYERS_KEY, JSON.stringify(list));
  } catch {
    /* quota exceeded / storage disabled: the change is just not saved */
  }
  listeners.forEach((listener) => listener());
}

export function getAll(): readonly PinnedPlayer[] {
  const raw = readRaw();
  if (raw !== cachedRaw) {
    cachedRaw = raw;
    cachedList = parse(raw);
  }
  return cachedList;
}

export function has(username: string): boolean {
  return getAll().some((p) => sameName(p.username, username));
}

/** Pins a player (newest first). Returns false if already pinned or the list is full. */
export function add(
    username: string,
    avatar: string | null = null,
    now: Date = new Date(),
): boolean {
  const list = getAll();
  if (has(username) || list.length >= MAX_PINNED_PLAYERS) return false;
  write([{ username, pinnedAt: now.toISOString(), avatar }, ...list]);
  return true;
}

export function remove(username: string): void {
  const list = getAll();
  const next = list.filter((p) => !sameName(p.username, username));
  if (next.length !== list.length) write(next);
}

/** Remembers a freshly loaded rating, so the next visit shows it at once. */
export function saveRating(
  username: string,
  timeClass: TimeClass,
  value: number | null,
  now: Date = new Date(),
): void {
  if (!has(username)) return; // unpinned while the request was running
  write(
    getAll().map((p) =>
      sameName(p.username, username)
        ? { ...p, ratings: { ...p.ratings, [timeClass]: { value, at: now.toISOString() } } }
        : p,
    ),
  );
}

/**
 * Keeps a pinned player's picture up to date: players pinned before pictures were remembered
 * get theirs, and a changed picture replaces the old one. Writes nothing when it is the same
 * (every write re-renders the list).
 */
export function saveAvatar(username: string, avatar: string | null): void {
  const player = getAll().find((p) => sameName(p.username, username));
  if (!player || player.avatar === avatar) return;
  write(getAll().map((p) => (p === player ? { ...p, avatar } : p)));
}

/** The remembered picture, if it looks like one (storage can hold anything). */
export function avatarOf(player: PinnedPlayer): string | null {
  return typeof player.avatar === 'string' && player.avatar !== '' ? player.avatar : null;
}

/** The remembered rating of a time class, if it looks valid (storage can hold anything). */
export function cachedRating(player: PinnedPlayer, timeClass: TimeClass): CachedRating | undefined {
  const cached = player.ratings?.[timeClass];
  if (!cached || typeof cached !== 'object' || typeof cached.at !== 'string') return undefined;
  return typeof cached.value === 'number' || cached.value === null ? cached : undefined;
}

/** Calls `listener` after every change: in this tab and in other tabs ('storage' event). */
export function subscribe(listener: Listener): () => void {
  listeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key === PINNED_PLAYERS_KEY || event.key === null) listener();
  };
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', onStorage);
  };
}

export const pinnedPlayersStore = { getAll, has, add, remove, saveRating, saveAvatar, subscribe };
