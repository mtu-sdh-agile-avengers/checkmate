import { Blush, Drop, EyeA, Flat, Happy, INK, LashTips, PAPER, Shut, XEye } from './parts';
import './error-characters.css';

export type PawnMood = 'confused' | 'sorry' | 'shrug' | 'flustered' | 'asleep' | 'cheerful' | 'reading';

/** How the whole pawn moves in each mood ('still': the scene around her moves her). */
const MOTION: Record<PawnMood, string> = {
    confused: 'tilt',
    sorry: 'bow',
    shrug: 'bob',
    flustered: 'shake',
    asleep: 'sleep',
    cheerful: 'still',
    reading: 'nod',
};

/** The ruffled collar: a top arc and eight scallops along its lower edge. */
const RUFFLE = (() => {
    let d = 'M33 69Q50 62 67 69';
    for (let x = 67; x > 33; x -= 4.25) d += 'q-2.1 4.2-4.25 0';
    return `${d}Z`;
})();

const S = 0.95;
const EYES = [
    { x: 41, y: 46, dir: -1 as const },
    { x: 59, y: 46, dir: 1 as const },
];

/**
 * The Chess.com character: a pawn with an anime face, long lashes, a bow and a ruffled collar.
 * She speaks when the trouble is on Chess.com's side. Decorative: the line beside her says it.
 */
export function PawnCharacter({ mood }: { mood: PawnMood }) {
    return (
        <svg className="error-character" viewBox="4 4 92 102" preserveAspectRatio="xMidYMax slice" aria-hidden="true" focusable="false">
            <g className="ec-body" data-motion={MOTION[mood]}>
                <rect x={26} y={91} width={48} height={9} rx={3} fill={PAPER} stroke={INK} strokeWidth={2.4} />
                <path d="M39 72Q37 83 31 91H69Q63 83 61 72Z" fill={PAPER} stroke={INK} strokeWidth={2.4} />
                <path d="M41 80Q50 82 59 80" stroke={INK} strokeWidth={1.2} fill="none" opacity={0.5} />
                <path d={RUFFLE} fill={PAPER} stroke={INK} strokeWidth={2.2} />
                <circle cx={50} cy={43} r={23} fill={PAPER} stroke={INK} strokeWidth={2.4} />
                <path className="ec-ahoge" d="M49 20.5q-8-11-1-16q-3 7 4 16" fill={INK} />
                <g className="ec-bow">
                    <path d="M66 24L56 16Q53 23 56 30Z" fill={INK} />
                    <path d="M66 24L76 16Q79 23 76 30Z" fill={INK} />
                    <path d="M57 20l3 2M75 20l-3 2" stroke={PAPER} strokeWidth={1} opacity={0.8} />
                    <circle cx={66} cy={24} r={3.2} fill={INK} stroke={PAPER} strokeWidth={1} />
                </g>
                <PawnFace mood={mood} />
            </g>
        </svg>
    );
}

function PawnFace({ mood }: { mood: PawnMood }) {
    const cheeks = (
        <>
            <Blush x={35} y={54} />
            <Blush x={65} y={54} />
        </>
    );
    const lashes = EYES.map((eye) => <LashTips key={eye.dir} {...eye} s={S} />);

    switch (mood) {
        case 'confused':
            return (
                <>
                    {EYES.map(({ x, y, dir }) => (
                        <path key={dir} d={`M${x - dir * 5} ${y - 9}L${x + dir * 4} ${y - 10.6}`} stroke={INK} strokeWidth={1.6} />
                    ))}
                    {EYES.map((eye) => <EyeA key={eye.dir} {...eye} s={S} look={1} lashes />)}
                    {cheeks}
                    <path d="M48.2 57h3.6l-1.8 2.6z" fill={INK} />
                    <Drop x={73} y={28} s={1.2} />
                    <text className="ec-pop" x={9} y={30} fontSize={20} fontWeight={700} fill={INK}>?</text>
                </>
            );
        case 'sorry':
            return (
                <>
                    {EYES.map(({ x, y, dir }) => <Happy key={dir} x={x} y={y} s={S} />)}
                    {lashes}
                    {cheeks}
                    <path d="M47.4 57l2.6 1.6 2.6-1.6" stroke={INK} strokeWidth={1.6} fill="none" />
                    <Drop x={73} y={30} />
                </>
            );
        case 'shrug':
            return (
                <>
                    {EYES.map(({ x, y, dir }) => <Flat key={dir} x={x} y={y + 1} />)}
                    {lashes}
                    <path d="M47.8 57.5l4.4-1" stroke={INK} strokeWidth={1.6} />
                </>
            );
        case 'flustered':
            return (
                <>
                    {EYES.map((eye) => <XEye key={eye.dir} {...eye} />)}
                    {cheeks}
                    <Blush x={31} y={52} />
                    <Blush x={69} y={52} />
                    <path d="M46 57l1.6-1.4 1.6 1.4 1.6-1.4 1.6 1.4 1.6-1.4" stroke={INK} strokeWidth={1.4} fill="none" />
                    <Drop x={75} y={26} />
                    <Drop x={15} y={42} s={0.8} />
                </>
            );
        case 'cheerful':
            return (
                <>
                    {EYES.map(({ x, y, dir }) => <Happy key={dir} x={x} y={y} s={S} />)}
                    {lashes}
                    {cheeks}
                    <path d="M47 56.6q3 3.6 6 0z" fill={INK} />
                </>
            );
        case 'reading':
            return (
                <>
                    {EYES.map((eye) => <EyeA key={eye.dir} {...eye} s={0.9} lookY={2} lashes />)}
                    {cheeks}
                    <path d="M47.4 57.6l2.6 1.4 2.6-1.4" stroke={INK} strokeWidth={1.5} fill="none" />
                </>
            );
        case 'asleep':
            return (
                <>
                    {EYES.map(({ x, y, dir }) => <Shut key={dir} x={x} y={y + 1} s={S} />)}
                    {lashes}
                    <path d="M49 57h2" stroke={INK} strokeWidth={1.6} />
                    {/* The snot bubble swells and shrinks from the nose. */}
                    <circle className="ec-bubble" style={{ transformOrigin: '53px 53px' }} cx={56} cy={53} r={6} fill="rgb(27 28 29 / 0.06)" stroke={INK} strokeWidth={1.3} />
                    <text className="ec-zz" x={74} y={20} fontSize={11} fontWeight={700} fill={INK}>z</text>
                    <text className="ec-zz" style={{ animationDelay: '1.2s' }} x={80} y={14} fontSize={8} fontWeight={700} fill={INK}>z</text>
                </>
            );
    }
}
