import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { errorKindOf, errorSymbolOf, type ErrorKind } from '@/components/ui/error-kinds';
import { TvIcon } from '@/components/ui/tv-icon';
import { ROUTES } from '@/config/routes';
import { ApiError } from '@/lib/api-client';
import './page-status.css';

// --- Loading -------------------------------------------------------------------------------------

/**
 * Loading: a television with a spinner on its screen, the label under it with its trailing
 * dots drawn as three bouncing dots.
 */
export function PageLoading({ label = 'Loading statistics…' }: { label?: string }) {
    const text = label.replace(/(…|\.\.\.)$/, '');
    return (
        <div className="page-loading" role="status" aria-live="polite">
            <span className="sr-only">{label}</span>
            <TvIcon className="page-loading__tv" screen="spinner" />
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

// --- Errors --------------------------------------------------------------------------------------

/** What could not be loaded: names the thing in the "not found" line. `data`: a channel of a
 *  player who exists (the profile loaded), so a 404 means no data, not no player. */
export type ErrorSubject = { kind: 'player'; name: string } | { kind: 'game' } | { kind: 'data' };

/** Seconds before a "too many requests" screen tries again by itself. */
const BUSY_RETRY_SECONDS = 5;

/** Who it is about (Chess.com, or our own server), and what is said. */
type Scene = { speaker: 'chess.com' | 'checkmate'; line: string; hint: string };

function sceneOf(kind: ErrorKind, subject: ErrorSubject | undefined, counting: boolean): Scene {
    switch (kind) {
        case 'not-found':
            if (subject?.kind === 'data')
                return {
                    speaker: 'chess.com',
                    line: "They're here, but I've got nothing for that period. Sorry!",
                    hint: 'Try another time frame or time class.',
                };
            if (subject?.kind === 'game')
                return {
                    speaker: 'chess.com',
                    line: "That game? It's not in the archive any more.",
                    hint: 'It may have been removed, or the link points to a different game.',
                };
            return {
                speaker: 'chess.com',
                line:
                    subject?.kind === 'player'
                        ? `Eh? There's no one here called ${subject.name}...`
                        : "Eh? I can't find that on Chess.com...",
                hint: 'Check the spelling: Chess.com usernames have no spaces.',
            };
        case 'forbidden':
            return {
                speaker: 'chess.com',
                line: "Sorry, that one's private. I'm not allowed to show it.",
                hint: 'Chess.com keeps some accounts and records closed to the public.',
            };
        case 'busy':
            return {
                speaker: 'chess.com',
                line: counting
                    ? 'W-wait, one at a time! Next try in'
                    : 'W-wait, one at a time! Give it a moment.',
                hint: 'Chess.com limits how fast its data can be read.',
            };
        case 'upstream':
            return {
                speaker: 'chess.com',
                line: 'Zzz... (no answer)',
                hint: 'Its public API is slow right now. This usually passes within a few minutes.',
            };
        case 'offline':
            return {
                speaker: 'checkmate',
                line: "Tch... it's not like I'm worried! The server just isn't answering.",
                hint: 'Your connection may be down, or the server is restarting.',
            };
        case 'invalid':
            return {
                speaker: 'checkmate',
                line: "Hmm~? That's not a username I can search, you know.",
                hint: 'Check the username and the filters, then search again.',
            };
        default:
            return {
                speaker: 'checkmate',
                line: 'Ugh... something broke. Give it another go!',
                hint: 'If it keeps happening, the details below help us find it.',
            };
    }
}

const SPEAKER = { 'chess.com': 'CHESS.COM', checkmate: 'CHECKMATE' } as const;

/**
 * A failed load as a scene in a game: a black slash wipes across, a television with a question
 * mark on its screen cuts in, a badge on its corner for the kind of error (error-kinds.ts), the
 * line slams in word by word in a slanted box tagged with whose side failed (Chess.com or our
 * own server), then the hint slides in, the buttons rise and the server's own message appears
 * at the foot. Screen readers get the whole line at once.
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
    const kind = errorKindOf(error);
    const left = useCountdown(kind === 'busy' && onRetry ? BUSY_RETRY_SECONDS : null, onRetry);
    const counting = kind === 'busy' && left !== null && left > 0;
    const status = error instanceof ApiError ? error.status : null;
    const message = error instanceof Error ? error.message : null;
    const scene = sceneOf(kind, subject, counting);
    const tag = status ? String(status) : kind === 'offline' ? 'NO CONNECTION' : 'ERROR';

    // Retrying cannot help a request that is wrong or not allowed, or a player or game that
    // does not exist; it can when the player exists but their data did not come.
    const retry =
        Boolean(onRetry) &&
        kind !== 'invalid' &&
        kind !== 'forbidden' &&
        (kind !== 'not-found' || subject?.kind === 'data');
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
                <TvIcon className="page-error__tv" screen="question" badge={errorSymbolOf(kind)} />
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
 * An empty result (no games in a month, none in a period): the television, calm, with nothing
 * on (a flat line), says so, with up to two buttons that lead somewhere with games. No slash
 * and no badge: nothing went wrong.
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
                <TvIcon className="page-error__tv" screen="blank" />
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
