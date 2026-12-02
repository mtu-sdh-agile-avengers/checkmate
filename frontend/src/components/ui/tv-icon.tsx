import { useId } from 'react';
import type { LucideIcon } from 'lucide-react';
import './tv-icon.css';

/** What the television shows: a question mark (something went wrong), a spinner (loading),
 *  or the flat line of a set with nothing on (an empty result). */
export type TvScreen = 'question' | 'spinner' | 'blank';

/** A round sticker on the television's corner: an icon, and a name for it (styles, tests). */
export type TvBadge = { name: string; icon: LucideIcon };

/** Scan lines across the glass, 4 units apart, from above it to below it with room to crawl. */
const SCAN_LINES = Array.from({ length: 18 }, (_, index) => 30 + index * 4);

/**
 * A small television in ink on paper, like the sets on the stage, for a channel that has
 * nothing to show yet: the page states (page-status.tsx) put it where the pawn mascot stood.
 * `badge` says more on the corner (the kind of error, error-kinds.ts). Decorative: the words
 * beside it say it all. Its width comes from the place that uses it (the height follows).
 */
export function TvIcon({
  screen,
  badge,
  className,
}: {
  screen: TvScreen;
  badge?: TvBadge;
  className?: string;
}) {
  // The glass's clip path needs an id of its own on a page with several televisions.
  const clip = `tv-icon-glass-${useId().replace(/[^\w-]/g, '')}`;
  const Badge = badge?.icon;
  return (
    <span
      className={className ? `tv-icon ${className}` : 'tv-icon'}
      data-screen={screen}
      aria-hidden="true"
    >
      <svg viewBox="0 0 120 112" focusable="false">
        <defs>
          <clipPath id={clip}>
            <rect x={15} y={34} width={70} height={52} rx={10} />
          </clipPath>
        </defs>
        {/* Rabbit ears on a dome, the feet, the stone shadow and the cabinet. */}
        <path
          className="tv-icon__line"
          d="M56 25 L34 6 M64 25 L87 8 M27 94 L22 106 M89 94 L94 106"
        />
        <circle className="tv-icon__ink" cx={34} cy={6} r={3.6} />
        <circle className="tv-icon__ink" cx={87} cy={8} r={3.6} />
        <path className="tv-icon__ink" d="M47 26 a13 10 0 0 1 26 0 Z" />
        <rect className="tv-icon__shadow" x={11} y={30} width={104} height={70} rx={11} />
        <rect className="tv-icon__cabinet" x={6} y={25} width={104} height={70} rx={11} />
        {/* The dark glass, its scan lines and a glint. */}
        <rect className="tv-icon__glass" x={15} y={34} width={70} height={52} rx={10} />
        <g clipPath={`url(#${clip})`}>
          <g className="tv-icon__scan">
            {SCAN_LINES.map((y) => (
              <path key={y} d={`M15 ${y} H85`} />
            ))}
          </g>
        </g>
        <path className="tv-icon__glint" d="M22 47 Q23.5 41 30 39.5" />
        {/* The picture, centred on the glass (50, 60). */}
        {screen === 'question' && (
          <g className="tv-icon__question">
            <path d="M42.5 53.5 A7.5 7.5 0 1 1 53.2 60.3 C51 61.4 50 62.6 50 65.5" />
            <circle cx={50} cy={72.5} r={3.1} />
          </g>
        )}
        {screen === 'spinner' && (
          <g className="tv-icon__spinner">
            <circle className="tv-icon__track" cx={50} cy={60} r={13} />
            <circle className="tv-icon__arc" cx={50} cy={60} r={13} pathLength={100} />
          </g>
        )}
        {screen === 'blank' && <path className="tv-icon__flat" d="M36 60 H64" />}
        {/* Two dials and the speaker grille beside the glass. */}
        <circle className="tv-icon__dial" cx={97.5} cy={44} r={5.5} />
        <circle className="tv-icon__dial" cx={97.5} cy={61} r={5.5} />
        <path
          className="tv-icon__line tv-icon__line--fine"
          d="M97.5 44 V39.5 M97.5 61 L100.6 57.6 M92 74 H103 M92 79 H103 M92 84 H103"
        />
      </svg>
      {badge && Badge && (
        <span className="tv-icon__badge" data-symbol={badge.name}>
          <Badge strokeWidth={3} aria-hidden="true" />
        </span>
      )}
    </span>
  );
}
