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

/** The error in plain words: its type (on the box's tab), what went wrong (in the box), and
 *  what to do about it (under the box). */
type Scene = { type: string; line: string; hint: string };

function sceneOf(kind: ErrorKind, subject: ErrorSubject | undefined, counting: boolean): Scene {
    switch (kind) {
        case 'not-found':
            if (subject?.kind === 'data')
                return {
                    type: 'No data',
                    line: 'Chess.com has no data for this period.',
                    hint: 'Try another time frame or time class.',
                };
            if (subject?.kind === 'game')
                return {
                    type: 'Not found',
                    line: "This game isn't in the Chess.com archive.",
                    hint: 'Check the link, or open another game from the list.',
                };
            return {
                type: 'Not found',
                line:
                    subject?.kind === 'player'
                        ? `There's no Chess.com player called ${subject.name}.`
                        : 'Not found on Chess.com.',
                hint: 'Check the spelling: Chess.com usernames have no spaces.',
            };
        case 'forbidden':
            return {
                type: 'Private',
                line: 'This account or record is private on Chess.com.',
                hint: 'Only public data can be shown: try another player.',
            };
        case 'busy':
            return {
                type: 'Too many requests',
                line: counting
                    ? 'Chess.com is limiting requests. Retrying in'
                    : 'Chess.com is limiting requests.',
                hint: counting ? 'Wait a moment, or press Try now.' : 'Wait a few seconds, then try again.',
            };
        case 'upstream':
            return {
                type: 'Unavailable',
                line: "Chess.com isn't responding.",
                hint: 'Its public API is often slow for a few minutes: try again shortly.',
            };
        case 'offline':
            return {
                type: 'No connection',
                line: "Can't reach the Checkmate server.",
                hint: 'Check your internet connection, then try again.',
            };
        case 'invalid':
            return {
                type: 'Invalid request',
                line: "That isn't a valid username or filter.",
                hint: 'Check the username and the filters, then search again.',
            };
        default:
            return {
                type: 'Unexpected error',
                line: 'Something went wrong.',
                hint: 'Try again in a moment.',
            };
    }
}

/**
 * A failed load as a scene in a game: a black slash wipes across, a television with a question
 * mark on its screen cuts in, a badge on its corner for the kind of error (error-kinds.ts), the
 * error slams in word by word in a slanted box tabbed with its type and marked with its status,
 * then the suggested fix slides in, the buttons rise and the server's own message appears at
 * the foot. Screen readers get it all at once.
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
    // The status in the box's corner; none without one (no connection: the tab says so).
    const tag = status ? String(status) : null;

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
        // The countdown's seconds, re-keyed each second so the number jumps.
        <b key={left} className="page-error__tick">
            {left}s
        </b>
    ) : undefined;

    return (
        <div className="page-error" data-kind={kind} style={wordCount(scene.line, tail)}>
            <i className="page-error__slash" aria-hidden="true" />
            <div className="page-error__talk">
                <TvIcon className="page-error__tv" screen="question" badge={errorSymbolOf(kind)} />
                <div className="page-error__line" role="alert">
                    <span className="page-error__type">{scene.type}</span>
                    <p className="sr-only">
                        {counting ? `${scene.line} a few seconds.` : scene.line} {scene.hint}
                    </p>
                    <SlamLine text={scene.line} tail={tail} />
                    {tag && (
                        <span className="page-error__tag" aria-hidden="true">
                            {tag}
                        </span>
                    )}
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
                    <span className="page-error__type">No results</span>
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
