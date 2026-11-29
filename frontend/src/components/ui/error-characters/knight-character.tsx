import { EyeA, Fang, INK, PAPER, RoundBlush, SOFT, Star, Swirl, TEAR, Vein } from './parts';
import './error-characters.css';

export type KnightMood = 'worried' | 'doubt' | 'dizzy';

const MOTION: Record<KnightMood, string> = { worried: 'shake', doubt: 'tilt', dizzy: 'sway' };

const S = 1.12;
const LEFT = { x: 38, y: 57, dir: -1 as const };
const RIGHT = { x: 62, y: 57, dir: 1 as const };

/** A thick brow: "angry" slopes down to the nose, "up" is raised. */
const Brow = ({ x, y, dir, kind }: { x: number; y: number; dir: -1 | 1; kind: 'angry' | 'up' }) => (
    <path
        d={kind === 'angry'
            ? `M${x - dir * 5.4} ${y - 8}L${x + dir * 4.6} ${y - 11.6}`
            : `M${x - dir * 5} ${y - 11.6}L${x + dir * 4.6} ${y - 12.8}`}
        stroke={INK}
        strokeWidth={2.8}
    />
);

/**
 * The Checkmate character: a cute but cocky knight with one perky ear and one floppy, a
 * headband with tails, a plaster on the cheek and a fang. He speaks when the trouble is on our
 * side, and would rather sulk than admit he is worried. Decorative: the line beside him says it.
 */
export function KnightCharacter({ mood }: { mood: KnightMood }) {
    return (
        <svg className="error-character" viewBox="4 2 92 102" preserveAspectRatio="xMidYMax slice" aria-hidden="true" focusable="false">
            <g className="ec-body" data-motion={MOTION[mood]}>
                <rect x={27} y={94} width={46} height={7} rx={3} fill={PAPER} stroke={INK} strokeWidth={2.4} />
                <path d="M41 94L43 86H57L59 94Z" fill={PAPER} stroke={INK} strokeWidth={2.4} />
                <path d="M38 84Q50 89 62 84" stroke={INK} strokeWidth={3} fill="none" />
                <g className="ec-perk">
                    <path d="M33 36Q24 20 30 10Q40 16 43 30Z" fill={PAPER} stroke={INK} strokeWidth={2.4} />
                    <path d="M33 28Q29 20 31 16Q36 20 38 27Z" fill={SOFT} />
                </g>
                <g className="ec-flop">
                    <path d="M70 38Q84 32 83 21Q71 21 61 31Z" fill={PAPER} stroke={INK} strokeWidth={2.4} />
                    <path d="M72 32Q78 28 78 25Q72 26 68 30Z" fill={SOFT} />
                </g>
                <circle cx={50} cy={56} r={28} fill={PAPER} stroke={INK} strokeWidth={2.4} />
                <path d="M34 37Q31 28 40 27L42 19L47 25L52 16L56 24L62 19L63 27Q71 29 66 37Q62 33 57 36Q52 31 46 36Q40 32 34 37Z" fill={INK} />
                <path d="M23.2 42Q50 34 76.8 42L76 46.6Q50 39.4 24 46.6Z" fill={PAPER} stroke={INK} strokeWidth={1.8} />
                <g className="ec-tails">
                    <path d="M76 43Q84 39 92 41L89 44.4Q83 43.4 77 45.4Z M76 45Q83 47 88 52L84 53Q80 49 76 47Z" fill={PAPER} stroke={INK} strokeWidth={1.5} />
                </g>
                <ellipse cx={50} cy={73} rx={8} ry={5.4} fill={PAPER} stroke={INK} strokeWidth={1.6} />
                <circle cx={47.2} cy={72} r={0.9} fill={INK} />
                <circle cx={52.8} cy={72} r={0.9} fill={INK} />
                <g transform="rotate(-22 70 66)">
                    <rect x={64} y={63.6} width={12} height={5} rx={2.3} fill={PAPER} stroke={INK} strokeWidth={1.3} />
                    <path d="M68.6 66.1h2.8M70 64.8v2.6" stroke={INK} strokeWidth={0.9} />
                </g>
                <KnightFace mood={mood} />
            </g>
        </svg>
    );
}

function KnightFace({ mood }: { mood: KnightMood }) {
    switch (mood) {
        case 'worried':
            return (
                <>
                    <Brow {...LEFT} kind="angry" />
                    <Brow {...RIGHT} kind="angry" />
                    <EyeA {...LEFT} s={S * 0.95} />
                    <EyeA {...RIGHT} s={S * 0.95} />
                    {/* Tears he will not admit to, trembling on the lower lids. */}
                    <path className="ec-wobble" d="M30 64q7 3 14 0M56 64q7 3 14 0" stroke={TEAR} strokeWidth={2.4} fill="none" />
                    <RoundBlush x={29} y={68} />
                    <Vein x={80} y={22} />
                    <path d="M46.4 77.6q3.6-2.4 7.2 0" stroke={INK} strokeWidth={1.7} fill="none" />
                    <Fang x={51.4} y={76.6} />
                </>
            );
        case 'doubt':
            return (
                <>
                    <path d="M33 47L43 44.6" stroke={INK} strokeWidth={2.8} />
                    <path d="M32.5 56h11" stroke={INK} strokeWidth={2.8} />
                    <path d="M35 56a3.2 2.8 0 0 0 6.4 0z" fill={INK} />
                    <Brow {...RIGHT} kind="up" />
                    <EyeA {...RIGHT} s={S * 0.95} look={-1} />
                    {/* The puffed-out cheek. */}
                    <ellipse className="ec-puff" cx={71} cy={69} rx={7} ry={6} fill={PAPER} stroke={INK} strokeWidth={1.6} />
                    <RoundBlush x={71} y={69} />
                    <path d="M46.6 77.4h6.8" stroke={INK} strokeWidth={1.7} />
                </>
            );
        case 'dizzy':
            return (
                <>
                    <Swirl x={LEFT.x} y={LEFT.y} />
                    <Swirl x={RIGHT.x} y={RIGHT.y} />
                    <RoundBlush x={29} y={67} />
                    <path d="M46.4 74.8h7.2l-3.6 4.6z" fill={INK} />
                    <Fang x={51.2} y={74.8} />
                    <Star x={86} y={30} r={5.5} />
                    <Star x={13} y={42} r={4.5} delay={0.6} />
                </>
            );
    }
}