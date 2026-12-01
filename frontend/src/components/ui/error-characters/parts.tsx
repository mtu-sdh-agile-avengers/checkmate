/**
 * Shared parts of the error characters (the pawn and the knight): anime eyes, blush, sweat
 * drops and the other manga marks. Coordinates are in the characters' own 100-unit drawing.
 */
export const INK = '#1b1c1d';
export const PAPER = '#fffefa';
export const SOFT = '#8f8b83';
export const CHEEK = '#d9d5cc';
export const TEAR = '#9ab3c4';

/** Which way the outer corner of an eye points: -1 the left eye on screen, 1 the right one. */
export type Dir = -1 | 1;

/** An open eye, style A: a tall iris tucked under a heavy lid with a wing; lashes for the pawn. */
export function EyeA({
     x,
     y,
     dir,
     s = 1,
     look = 0,
     lookY = 0,
     lashes = false,
 }:
 { x: number; y: number; dir: Dir; s?: number; look?: number; lookY?: number; lashes?: boolean }) {
    return (
        <g className="ec-blink">
            <ellipse cx={x + look} cy={y + 1.2 * s + lookY} rx={3.9 * s} ry={5.6 * s} fill={INK} />
            <path
                d={`M${x - dir * 6.6 * s} ${y - 0.4}Q${x} ${y - 6.4 * s} ${x + dir * 7 * s} ${y - 2.8 * s}L${x + dir * 10 * s} ${y - 5.4 * s}L${x + dir * 7.6 * s} ${y - 0.6 * s}Q${x} ${y - 3.2 * s} ${x - dir * 6.6 * s} ${y - 0.4}Z`}
                fill={INK}
            />
            <path d={`M${x + dir * 5 * s} ${y + 5 * s}l${dir * 1.8} -1.4`} stroke={INK} strokeWidth={1.5} />
            {lashes && (
                <path
                    d={`M${x + dir * 8.6 * s} ${y - 4.2 * s}l${dir * 2.6} -3.2M${x + dir * 9.6 * s} ${y - 2 * s}l${dir * 3} -1.4M${x + dir * 6.6 * s} ${y - 5.6 * s}l${dir * 1.4} -3`}
                    stroke={INK}
                    strokeWidth={1.5}
                />
            )}
        </g>
    );
}

/** Two lash strokes at the outer corner, for the pawn's closed and half-closed eyes. */
export const LashTips = ({ x, y, dir, s = 1 }: { x: number; y: number; dir: Dir; s?: number }) => (
    <path d={`M${x + dir * 5 * s} ${y - 1}l${dir * 2.4} -2.4M${x + dir * 5.4 * s} ${y + 1}l${dir * 2.8} -0.8`} stroke={INK} strokeWidth={1.4} />
);

/** Closed and smiling: "^". */
export const Happy = ({ x, y, s = 1 }: { x: number; y: number; s?: number }) => (
    <path d={`M${x - 5 * s} ${y + 2}q${5 * s} -7 ${10 * s} 0`} stroke={INK} strokeWidth={2.8} fill="none" />
);

/** Closed and asleep: a soft downward arc. */
export const Shut = ({ x, y, s = 1 }: { x: number; y: number; s?: number }) => (
    <path d={`M${x - 5 * s} ${y}q${5 * s} 4 ${10 * s} 0`} stroke={INK} strokeWidth={2.6} fill="none" />
);

/** Half-closed and unimpressed: a flat lid over half an iris. */
export const Flat = ({ x, y }: { x: number; y: number }) => (
    <>
        <path d={`M${x - 5} ${y - 2}h10`} stroke={INK} strokeWidth={2.8} />
        <path d={`M${x - 3} ${y - 2}a3 2.8 0 0 0 6 0z`} fill={INK} />
    </>
);

/** Squeezed shut in a panic: ">" and "<". */
export const XEye = ({ x, y, dir }: { x: number; y: number; dir: Dir }) => (
    <path
        d={dir < 0 ? `M${x - 4} ${y - 4}l7 4-7 4` : `M${x + 4} ${y - 4}l-7 4 7 4`}
        stroke={INK}
        strokeWidth={2.6}
        fill="none"
    />
);

/** A spinning spiral: dizzy. */
export const Swirl = ({ x, y }: { x: number; y: number }) => (
    <g className="ec-spin" style={{ transformOrigin: `${x}px ${y}px` }}>
        <path d={`M${x} ${y}m0-.5a1 1 0 1 1 1 1a2.4 2.4 0 1 1-3-1.8a4 4 0 1 1 5.8 3.3`} stroke={INK} strokeWidth={1.8} fill="none" />
    </g>
);

/** Blush as hatching: "///". */
export const Blush = ({ x, y }: { x: number; y: number }) => (
    <path
        d={`M${x - 3.5} ${y + 1.6}l1.6-3.2M${x - 0.6} ${y + 1.6}l1.6-3.2M${x + 2.3} ${y + 1.6}l1.6-3.2`}
        stroke={SOFT}
        strokeWidth={1.3}
    />
);

/** A round, filled cheek with hatching over it (the knight's). */
export const RoundBlush = ({ x, y }: { x: number; y: number }) => (
    <>
        <ellipse cx={x} cy={y} rx={5.4} ry={3} fill={CHEEK} />
        <Blush x={x} y={y} />
    </>
);

/** A sweat drop that slides down and fades. */
export const Drop = ({ x, y, s = 1 }: { x: number; y: number; s?: number }) => (
    <path
        className="ec-sweat"
        d={`M${x} ${y}q${3.6 * s} ${5.4 * s} ${2.2 * s} ${8 * s}q-${2.6 * s} ${2.2 * s} -${4.4 * s} 0q-${1.2 * s} -${2.6 * s} ${2.2 * s} -${8 * s}z`}
        fill={PAPER}
        stroke={INK}
        strokeWidth={1.4}
    />
);

/** A four-pointed star that twinkles. */
export const Star = ({ x, y, r, delay = 0 }: { x: number; y: number; r: number; delay?: number }) => (
    <path
        className="ec-twinkle"
        style={{ animationDelay: `${delay}s` }}
        d={`M${x} ${y - r}l${r * 0.3} ${r * 0.7} ${r * 0.7} ${r * 0.3}-${r * 0.7} ${r * 0.3}-${r * 0.3} ${r * 0.7}-${r * 0.3}-${r * 0.7}-${r * 0.7}-${r * 0.3} ${r * 0.7}-${r * 0.3}z`}
        fill={INK}
    />
);

/** The manga anger mark, pulsing. */
export const Vein = ({ x, y }: { x: number; y: number }) => (
    <path
        className="ec-vein"
        d={`M${x - 1.3} ${y - 5.4}q0 4.1-4.1 4.1M${x + 1.3} ${y - 5.4}q0 4.1 4.1 4.1M${x - 1.3} ${y + 5.4}q0-4.1-4.1-4.1M${x + 1.3} ${y + 5.4}q0-4.1 4.1-4.1`}
        stroke={INK}
        strokeWidth={2.1}
        fill="none"
    />
);

/** A small fang at the corner of the mouth. */
export const Fang = ({ x, y }: { x: number; y: number }) => (
    <path d={`M${x} ${y}l1 2.4 1.1-2.4z`} fill={PAPER} stroke={INK} strokeWidth={0.9} />
);
