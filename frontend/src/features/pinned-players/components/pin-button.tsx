import { useEffect } from 'react';
import { Pin, PinOff } from 'lucide-react';
import { useIsPinned, usePinnedPlayers } from '@/features/pinned-players/hooks/use-pinned-players';
import {
  MAX_PINNED_PLAYERS,
  pinnedPlayersStore,
} from '@/features/pinned-players/store/pinned-players-store';

/**
 * Pins / unpins `username` (shown in the player profile, next to "Copy profile URL").
 * `avatar`: the profile picture (null: none), remembered with the pin for the pinboard.
 */
export function PinButton({
                            username,
                            avatar = null,
                          }: {
  username: string;
  avatar?: string | null;
}) {
  // Hooks are always called, in the same order, on every render (Rules of Hooks).
  const pinned = useIsPinned(username);
  const pinnedCount = usePinnedPlayers().length;
  const full = !pinned && pinnedCount >= MAX_PINNED_PLAYERS;

  // A pinned player's profile is open: refresh the remembered picture (pinned before pictures
  // were kept, or changed on Chess.com since). The store writes only when it differs.
  useEffect(() => {
    if (pinned) pinnedPlayersStore.saveAvatar(username, avatar);
  }, [pinned, username, avatar]);

  function toggle() {
    if (pinned) pinnedPlayersStore.remove(username);
    else pinnedPlayersStore.add(username, avatar);
  }

  return (
      <button
          type="button"
          className="icon-button pin-player"
          onClick={toggle}
          disabled={full}
          aria-pressed={pinned}
          title={full ? `You can pin up to ${MAX_PINNED_PLAYERS} players` : undefined}
      >
        {pinned ? <PinOff size={15} aria-hidden="true" /> : <Pin size={15} aria-hidden="true" />}
        {pinned ? 'Unpin player' : 'Pin player'}
      </button>
  );
}
