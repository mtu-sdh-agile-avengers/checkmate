import type { CSSProperties } from 'react';

/**
 * When the knight lands on each square of the 5 × 5 board, row by row: a full knight's tour
 * from the top-left corner (Warnsdorff's rule). The square marked 0 is visited first, then 1…
 */
const KNIGHT_TOUR = [
    0, 11, 24, 17, 2, 21, 16, 1, 12, 23, 10, 7, 22, 3, 18, 15, 20, 5, 8, 13, 6, 9, 14, 19, 4,
];

/**
 * The boot screen: a knight's tour on a small board on the dark stage, while the app's code
 * loads. Each square lights up as the knight lands on it and fades back, leaving a short trail.
 * There is no script behind it: every square plays the same CSS animation, started after its
 * turn in the tour (--i).
 *
 * The same markup is written into index.html, so it is on screen from the first paint (before
 * any JavaScript runs), and React shows it again, unchanged, if part of the app is still
 * loading. Its styles live in index.html too, as they must work before the app's stylesheets
 * have arrived.
 */
export function BootScreen() {
    return (
        <div className="boot-screen" role="status">
            <span className="boot-screen__sr">Loading…</span>
            <div className="boot-screen__board" aria-hidden="true">
                {KNIGHT_TOUR.map((turn, square) => (
                    <i
                        key={square}
                        data-dark={(Math.floor(square / 5) + (square % 5)) % 2 === 1 || undefined}
                        data-first={turn === 0 || undefined}
                        style={{ '--i': turn } as CSSProperties}
                    />
                ))}
            </div>
            <p className="boot-screen__label" aria-hidden="true">
                CHECKMATE&trade;
            </p>
        </div>
    );
}