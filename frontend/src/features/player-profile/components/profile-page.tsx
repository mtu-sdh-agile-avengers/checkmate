import { useState, type ReactNode } from 'react';
import {
  CalendarDays,
  Check,
  Clock3,
  Copy,
  ExternalLink,
  Flag,
  Hash,
  MapPin,
  Radio,
  ShieldCheck,
  Twitch,
  UsersRound,
} from 'lucide-react';
import { useParams } from 'react-router-dom';
import { PageError, PageLoading } from '@/components/ui/page-status';
import { ProfileField } from '@/features/player-profile/components/profile-field';
import { usePlayer } from '@/features/player-profile/hooks/use-player';
import type { Player } from '@/types/chess';
import { formatNumber, formatUtc } from '@/utils/format';

/** Profile panel of the single player view: identity and account details. The player is
 *  `username`, or the one in the URL. */
export function ProfilePage({
  username: name,
  actions,
}: {
  username?: string;
  actions?: (player: Player) => ReactNode;
}) {
  const params = useParams<{ username: string }>();
  const username = name ?? params.username ?? '';
  const [copied, setCopied] = useState(false);
  // A picture that fails to load (gone from Chess.com, out of reach) gives way to the
  // silhouette, as having no picture does; a new picture gets its own try.
  const [brokenAvatar, setBrokenAvatar] = useState<string | null>(null);
  const { data: player, isPending, error, refetch } = usePlayer(username);
  const avatar = player?.avatar && player.avatar !== brokenAvatar ? player.avatar : null;
  async function copyProfile(url: string) {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }
  return (
    <div className="profile-page">
      {isPending ? (
        <PageLoading label="Loading profile…" />
      ) : error ? (
          <PageError error={error} subject={{ kind: 'player', name: username }} onRetry={() => void refetch()} />
      ) : player ? (
        <>
          <div className="profile-identity">
            <div
              className="profile-avatar"
              aria-label={avatar ? 'Player avatar' : 'No player avatar available'}
            >
              {avatar ? (
                <img
                  src={avatar}
                  alt={`${player.username} avatar`}
                  onError={() => setBrokenAvatar(avatar)}
                />
              ) : (
                <span className="avatar-silhouette" aria-hidden="true" />
              )}
            </div>
            <div className="identity-copy">
              <span className="eyebrow">PLAYER PROFILE</span>
              <h2>{player.username}</h2>
              <a href={player.url} target="_blank" rel="noopener noreferrer">
                {player.url.replace(/^https?:\/\/(www\.)?/, '')}{' '}
                <ExternalLink size={14} aria-hidden="true" />
              </a>
            </div>
          </div>
          <div className="title-tag">
            <ShieldCheck size={16} aria-hidden="true" /> {player.title ?? 'No title listed'}
          </div>
          {/* Buttons under the identity: copy the link, plus whatever the page that shows the
              profile adds (`actions`, e.g. the pin button of the pinned-players feature). */}
          <div className="profile-actions">
            <button
              type="button"
              className="icon-button copy-profile"
              onClick={() => void copyProfile(player.url)}
            >
              {copied ? (
                <Check size={15} aria-hidden="true" />
              ) : (
                <Copy size={15} aria-hidden="true" />
              )}{' '}
              {copied ? 'Profile URL copied' : 'Copy profile URL'}
            </button>
            {actions?.(player)}
          </div>
          <div className="profile-fields">
            <ProfileField icon={Hash} label="Player ID">
              {player.id}
            </ProfileField>
            <ProfileField icon={MapPin} label="Location">
              {player.location ?? 'Not provided'}
            </ProfileField>
            <ProfileField icon={Flag} label="Country">
              {player.country ?? 'Not provided'}
            </ProfileField>
            <ProfileField icon={CalendarDays} label="Joined (UTC)">
              {formatUtc(player.joined)}
            </ProfileField>
            <ProfileField icon={Clock3} label="Last online (UTC)">
              {formatUtc(player.lastOnline)}
            </ProfileField>
            <ProfileField icon={UsersRound} label="Followers">
              {formatNumber(player.followers)}
            </ProfileField>
            <ProfileField icon={Radio} label="Streamer status">
              {player.isStreamer ? 'Yes' : 'No'}
            </ProfileField>
            <ProfileField icon={Twitch} label="Twitch URL">
              {player.twitchUrl ? (
                <a href={player.twitchUrl} target="_blank" rel="noopener noreferrer">
                  {player.twitchUrl}
                </a>
              ) : (
                'Not provided'
              )}
            </ProfileField>
            <ProfileField icon={ShieldCheck} label="FIDE rating">
              {player.fide === null ? 'Not provided' : formatNumber(player.fide)}
            </ProfileField>
          </div>
        </>
      ) : null}
    </div>
  );
}
