import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { KnightCharacter, type KnightMood } from '@/components/ui/error-characters/knight-character';
import { PawnCharacter, type PawnMood } from '@/components/ui/error-characters/pawn-character';
import { ROUTES } from '@/config/routes';
import { ApiError } from '@/lib/api-client';
import './page-status.css';

// --- Loading -------------------------------------------------------------------------------------

type LoadingScene = 'hop' | 'scroll';
const LOADING_SCENES: readonly LoadingScene[] = ['hop', 'scroll'];

/**
 * Loading, with the pawn: she hops (squash and stretch, a shadow and dust), or reads a scroll of
 * game records. One of the two is picked when the loading starts and kept until it ends. The
 * label's trailing dots are drawn as three bouncing dots.
 */
export function PageLoading({ label = 'Loading statistics…' }: { label?: string }) {
    const [scene] = useState<LoadingScene>(
        () => LOADING_SCENES[Math.floor(Math.random() * LOADING_SCENES.length)]!,
    );
    const text = label.replace(/(…|\.\.\.)$/, '');
    return (
        <div className="page-loading" role="status" aria-live="polite" data-scene={scene}>
            <span className="sr-only">{label}</span>
            <div className="page-loading__stage" aria-hidden="true">
                {scene === 'hop' && (
                    <>
                        <i className="page-loading__shadow" />
                        <i className="page-loading__dust" data-side="left" />
                        <i className="page-loading__dust" data-side="right" />
                    </>
                )}
                <div className="page-loading__pawn">
                    <PawnCharacter mood={scene === 'hop' ? 'cheerful' : 'reading'} />
                    {scene === 'scroll' && <LoadingScroll />}
                </div>
            </div>
            <span className="page-loading__label" aria-hidden="true">
                <span>
                    {text}
                    <span className="page-loading__dots">
                        <i>.</i>
                        <i>.</i>
                        <i>.</i>
                    </span>
                </span>
            </span>
        </div>
    );
}

/** The scroll the pawn reads: paper between two rollers, lines of games crawling up. */
function LoadingScroll() {
    const widths = [22, 16, 24, 12, 20, 18, 23, 14];
    return (
        <svg className="page-loading__scroll" viewBox="25 61 50 32" aria-hidden="true">
            <defs>
                <clipPath id="page-loading-paper">
                    <rect x={30} y={66} width={40} height={22} />
                </clipPath>
            </defs>
            <rect x={28} y={64} width={44} height={26} rx={2} fill="#fffefa" stroke="#1b1c1d" strokeWidth={2} />
            <g clipPath="url(#page-loading-paper)">
                <g className="page-loading__lines">
                    {widths.map((w, i) => (
                        <g key={i}>
                            <rect x={34} y={70 + i * 6} width={w} height={2} rx={1} fill="#8f8b83" />
                            <rect x={34 + w + 2} y={70 + i * 6} width={30 - w - 4} height={2} rx={1} fill="#1b1c1d" opacity={0.7} />
                        </g>
                    ))}
                </g>
            </g>
            <rect x={25} y={61} width={50} height={5} rx={2.5} fill="#fffefa" stroke="#1b1c1d" strokeWidth={2} />
            <rect x={25} y={88} width={50} height={5} rx={2.5} fill="#fffefa" stroke="#1b1c1d" strokeWidth={2} />
        </svg>
    );
}

// --- Errors --------------------------------------------------------------------------------------

/** What could not be loaded: names the thing in the "not found" line. `data`: a channel of a
 *  player who exists (the profile loaded), so a 404 means no data, not no player. */
export type ErrorSubject = { kind: 'player'; name: string } | { kind: 'game' } | { kind: 'data' };

type Kind = 'not-found' | 'offline' | 'busy' | 'upstream' | 'invalid' | 'unknown';

/** Seconds before a "too many requests" screen tries again by itself. */
const BUSY_RETRY_SECONDS = 5;

/** The kind of failure, from the HTTP status of an ApiError (0: the server was not reached). */
function kindOf(error: unknown): Kind {
    const status = error instanceof ApiError ? error.status : -1;
    if (status === 404) return 'not-found';
    if (status === 0) return 'offline';
    if (status === 429) return 'busy';
    if (status === 502 || status === 503 || status === 504) return 'upstream';
    if (status === 422) return 'invalid';
    return 'unknown';
}

/** Who says it and how: the pawn speaks for Chess.com, the knight for our own server. */
type Scene = (
    | { speaker: 'chess.com'; mood: PawnMood }
    | { speaker: 'checkmate'; mood: KnightMood }
    ) & { line: string; hint: string };

function sceneOf(kind: Kind, subject: ErrorSubject | undefined, counting: boolean): Scene {
    switch (kind) {
        case 'not-found':
            if (subject?.kind === 'data')
                return {
                    speaker: 'chess.com',
                    mood: 'sorry',
                    line: "They're here, but I've got nothing for that period. Sorry!",
                    hint: 'Try another time frame or time class.',
                };
            if (subject?.kind === 'game')
                return {
                    speaker: 'chess.com',
                    mood: 'shrug',
                    line: "That game? It's not in the archive any more.",
                    hint: 'It may have been removed, or the link points to a different game.',
                };
            return {
                speaker: 'chess.com',
                mood: 'confused',
                line:
                    subject?.kind === 'player'
                        ? `Eh? There's no one here called ${subject.name}...`
                        : "Eh? I can't find that on Chess.com...",
                hint: 'Check the spelling: Chess.com usernames have no spaces.',
            };
        case 'busy':
            return {
                speaker: 'chess.com',
                mood: 'flustered',
                line: counting
                    ? 'W-wait, one at a time! Next try in'
                    : 'W-wait, one at a time! Give it a moment.',
                hint: 'Chess.com limits how fast its data can be read.',
            };
        case 'upstream':
            return {
                speaker: 'chess.com',
                mood: 'asleep',
                line: 'Zzz... (no answer)',
                hint: 'Its public API is slow right now. This usually passes within a few minutes.',
            };
        case 'offline':
            return {
                speaker: 'checkmate',
                mood: 'worried',
                line: "Tch... it's not like I'm worried! The server just isn't answering.",
                hint: 'Your connection may be down, or the server is restarting.',
            };
        case 'invalid':
            return {
                speaker: 'checkmate',
                mood: 'doubt',
                line: "Hmm~? That's not a username I can search, you know.",
                hint: 'Check the username and the filters, then search again.',
            };
        default:
            return {
                speaker: 'checkmate',
                mood: 'dizzy',
                line: 'Ugh... something broke. Give it another go!',
                hint: 'If it keeps happening, the details below help us find it.',
            };
    }
}

const SPEAKER = { 'chess.com': 'CHESS.COM', checkmate: 'CHECKMATE' } as const;

/**
 * A failed load as a scene in a game: a black slash wipes across, a portrait cuts in, the
 * character's line slams in word by word in a slanted box, then the hint slides in, the buttons
 * rise and the server's own message appears at the foot. The pawn speaks for Chess.com, the
 * knight for our own server. Screen readers get the whole line at once.
 */
export function PageError({
                              error,
                              onRetry,
                              subject,
                              back,
                          }: {
    error: unknown;
    onRetry?: () => void;
    subject?: ErrorSubject;
    /** Instead of "Back to search" (e.g. "Back to the games" on a game that is gone). */
    back?: { label: string; onClick: () => void };
}) {
    const kind = kindOf(error);
    const left = useCountdown(kind === 'busy' && onRetry ? BUSY_RETRY_SECONDS : null, onRetry);
    const counting = kind === 'busy' && left !== null && left > 0;
    const status = error instanceof ApiError ? error.status : null;
    const message = error instanceof Error ? error.message : null;
    const scene = sceneOf(kind, subject, counting);
    const tag = status ? String(status) : kind === 'offline' ? 'NO CONNECTION' : 'ERROR';

    const retry =
        Boolean(onRetry) && kind !== 'invalid' && (kind !== 'not-found' || subject?.kind === 'data');
    const secondary = retry ? 'page-error__secondary' : 'page-error__primary';
    const backAction = back ? (
        <button type="button" className={secondary} onClick={back.onClick}>
            <span>{back.label}</span>
        </button>
    ) : (
        <Link className={secondary} to={ROUTES.search}>
            <span>Back to search</span>
        </Link>
    );
    const tail = counting ? (
        // The countdown's number, re-keyed each second so it jumps.
        <b key={left} className="page-error__tick">
            {left}
        </b>
    ) : undefined;

    return (
        <div className="page-error" data-kind={kind} style={wordCount(scene.line, tail)}>
            <i className="page-error__slash" aria-hidden="true" />
            <div className="page-error__talk">
                <div className="page-error__portrait" aria-hidden="true">
                    <div className="page-error__frame">
                        {scene.speaker === 'chess.com' ? (
                            <PawnCharacter mood={scene.mood} />
                        ) : (
                            <KnightCharacter mood={scene.mood} />
                        )}
                    </div>
                </div>
                <div className="page-error__line" role="alert">
                    <span className="page-error__speaker">{SPEAKER[scene.speaker]}</span>
                    <p className="sr-only">
                        {counting ? `${scene.line} a few seconds.` : scene.line} {scene.hint}
                    </p>
                    <SlamLine text={scene.line} tail={tail} />
                    <span className="page-error__tag" aria-hidden="true">
                        {tag}
                    </span>
                </div>
            </div>
            <p className="page-error__hint" aria-hidden="true">
                {scene.hint}
            </p>
            <div className="page-error__actions">
                {retry && (
                    <button type="button" className="page-error__primary" onClick={onRetry}>
                        <span>{kind === 'busy' ? 'Try now' : 'Try again'}</span>
                    </button>
                )}
                {backAction}
            </div>
            {message && (
                <p className="page-error__detail">
                    {status ? `${status} · ` : ''}
                    {/* Its own element: the server's text can be found (and tested) as it is. */}
                    <span>{message}</span>
                </p>
            )}
        </div>
    );
}

// --- Empty ---------------------------------------------------------------------------------------

/**
 * An empty result (no games in a month, none in a period): the pawn, calm, says so, with up to
 * two buttons that lead somewhere with games. No slash: nothing went wrong.
 */
export function PageEmpty({
                              line,
                              hint,
                              actions = [],
                          }: {
    line: string;
    hint?: string;
    actions?: { label: string; onClick: () => void }[];
}) {
    return (
        <div className="page-error" data-calm="" style={wordCount(line)}>
            <div className="page-error__talk">
                <div className="page-error__portrait" aria-hidden="true">
                    <div className="page-error__frame">
                        <PawnCharacter mood="shrug" />
                    </div>
                </div>
                <div className="page-error__line" role="status">
                    <span className="page-error__speaker">CHESS.COM</span>
                    {/* The line in its own element: it can be found (and tested) as it is. */}
                    <p className="sr-only">
                        <span>{line}</span> {hint}
                    </p>
                    <SlamLine text={line} />
                </div>
            </div>
            {hint && (
                <p className="page-error__hint" aria-hidden="true">
                    {hint}
                </p>
            )}
            {actions.length > 0 && (
                <div className="page-error__actions">
                    {actions.map((action, index) => (
                        <button
                            key={action.label}
                            type="button"
                            className={index === 0 ? 'page-error__primary' : 'page-error__secondary'}
                            onClick={action.onClick}
                        >
                            <span>{action.label}</span>
                        </button>
                    ))}
                </div>
            )}
        </div>
    );
}

// --- Parts ---------------------------------------------------------------------------------------

/** How many words the line has (and the tail, if any): the CSS times everything after it by this. */
const wordCount = (text: string, tail?: ReactNode) =>
    ({ '--count': text.split(' ').length + (tail ? 1 : 0) }) as CSSProperties;

/** The line, word by word, each slamming in after the one before; `tail` comes in last. */
function SlamLine({ text, tail }: { text: string; tail?: ReactNode }) {
    const words = text.split(' ');
    return (
        <p className="page-error__say" aria-hidden="true">
            {words.map((word, index) => (
                <span
                    key={`${index}:${word}`}
                    className="page-error__word"
                    style={{ '--i': index } as CSSProperties}
                >
                    {index < words.length - 1 ? `${word} ` : word}
                </span>
            ))}
            {tail && (
                <span className="page-error__word" style={{ '--i': words.length } as CSSProperties}>
                    {' '}
                    {tail}
                </span>
            )}
        </p>
    );
}

/**
 * Counts `seconds` down once a second and calls `onDone` at zero, once. Null: no countdown.
 * `onDone` is read through a ref, so a new function on every render does not restart it.
 */
function useCountdown(seconds: number | null, onDone?: () => void): number | null {
    const [left, setLeft] = useState(seconds);
    const done = useRef(onDone);
    done.current = onDone;
    useEffect(() => {
        if (left === null) return;
        if (left <= 0) {
            done.current?.();
            return;
        }
        const timer = setTimeout(() => setLeft(left - 1), 1000);
        return () => clearTimeout(timer);
    }, [left]);
    return left;
}
