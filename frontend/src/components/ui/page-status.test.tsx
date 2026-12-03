import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PageEmpty, PageError, PageLoading, type ErrorSubject } from '@/components/ui/page-status';
import { ApiError } from '@/lib/api-client';

/** PageError links back to the search, so it needs a router. */
function renderError(error: unknown, props: { onRetry?: () => void; subject?: ErrorSubject } = {}) {
    const view = render(
        <MemoryRouter>
            <PageError error={error} {...props} />
        </MemoryRouter>,
    );
    const scene = view.container.querySelector('.page-error')!;
    return {
        kind: scene.getAttribute('data-kind'),
        speaker: scene.querySelector('.page-error__speaker')?.textContent,
        retryButton: () => screen.queryByRole('button', { name: /^Try (again|now)$/ }),
    };
}

describe('page error', () => {
    afterEach(() => {
        vi.useRealTimers();
    });

    // What the status of a failed request means, and who speaks for it: the pawn for Chess.com,
    // the knight for our own server.
    it.each([
        [404, 'not-found', 'CHESS.COM'],
        [429, 'busy', 'CHESS.COM'],
        [502, 'upstream', 'CHESS.COM'],
        [503, 'upstream', 'CHESS.COM'],
        [504, 'upstream', 'CHESS.COM'],
        [0, 'offline', 'CHECKMATE'],
        [422, 'invalid', 'CHECKMATE'],
        [500, 'unknown', 'CHECKMATE'],
    ])('a %i is "%s", told by %s', (status, kind, speaker) => {
        const scene = renderError(new ApiError('failed', status));

        expect(scene.kind).toBe(kind);
        expect(scene.speaker).toBe(speaker);
    });

    it('treats anything that is not an ApiError as unknown, and shows no message for it', () => {
        const scene = renderError('just a string');

        expect(scene.kind).toBe('unknown');
        expect(screen.queryByText('just a string')).not.toBeInTheDocument();
    });

    it("shows the server's own message with its status", () => {
        renderError(new ApiError('Player ghost data is unavailable', 404));

        expect(screen.getByText('Player ghost data is unavailable')).toBeInTheDocument();
        expect(screen.getByText(/^404 ·/)).toBeInTheDocument();
    });

    it('names the player who was not found', () => {
        renderError(new ApiError('failed', 404), { subject: { kind: 'player', name: 'ghost' } });
        expect(screen.getByRole('alert')).toHaveTextContent('ghost');
    });

    // Retrying cannot help a request that is wrong, or a player or game that does not exist;
    // it can help when the player exists but their data did not come.
    it.each<[number, ErrorSubject | undefined, boolean]>([
        [500, undefined, true],
        [0, undefined, true],
        [503, undefined, true],
        [404, { kind: 'data' }, true],
        [404, { kind: 'player', name: 'ghost' }, false],
        [404, { kind: 'game' }, false],
        [422, undefined, false],
    ])('a %i (subject %o) offers a retry: %s', (status, subject, offered) => {
        const onRetry = vi.fn();
        const scene = renderError(new ApiError('failed', status), { onRetry, subject });

        const button = scene.retryButton();
        if (!offered) {
            expect(button).not.toBeInTheDocument();
            return;
        }
        fireEvent.click(button!);
        expect(onRetry).toHaveBeenCalledOnce();
    });

    it('offers no retry without a way to retry', () => {
        const scene = renderError(new ApiError('failed', 500));
        expect(scene.retryButton()).not.toBeInTheDocument();
    });

    it('goes back to the search by default, or the way the page asks for', () => {
        const { unmount } = render(
            <MemoryRouter>
                <PageError error={new ApiError('gone', 404)} />
            </MemoryRouter>,
        );
        expect(screen.getByRole('link', { name: 'Back to search' })).toHaveAttribute('href', '/');
        unmount();

        const back = vi.fn();
        render(
            <MemoryRouter>
                <PageError
                    error={new ApiError('gone', 404)}
                    subject={{ kind: 'game' }}
                    back={{ label: 'Back to the games', onClick: back }}
                />
            </MemoryRouter>,
        );
        fireEvent.click(screen.getByRole('button', { name: 'Back to the games' }));
        expect(back).toHaveBeenCalledOnce();
        expect(screen.queryByRole('link', { name: 'Back to search' })).not.toBeInTheDocument();
    });

    it('too many requests: retries by itself once, 5 seconds later', () => {
        vi.useFakeTimers();
        const onRetry = vi.fn();
        renderError(new ApiError('slow down', 429), { onRetry });
        const tick = () =>
            act(() => {
                vi.advanceTimersByTime(1000);
            });

        for (let second = 1; second < 5; second += 1) tick();
        expect(onRetry).not.toHaveBeenCalled();
        tick();
        expect(onRetry).toHaveBeenCalledOnce();
        // The countdown is over: nothing more happens on its own.
        for (let second = 0; second < 10; second += 1) tick();
        expect(onRetry).toHaveBeenCalledOnce();
    });

    it('too many requests: "Try now" does not wait for the countdown', () => {
        vi.useFakeTimers();
        const onRetry = vi.fn();
        renderError(new ApiError('slow down', 429), { onRetry });

        fireEvent.click(screen.getByRole('button', { name: 'Try now' }));
        expect(onRetry).toHaveBeenCalledOnce();
    });
});

describe('page empty', () => {
    it('tells what is empty, as a status (not an error), with its ways out', () => {
        const earlier = vi.fn();
        render(
            <PageEmpty
                line="No games in November 2026."
                hint="Try another month."
                actions={[{ label: 'Earlier month', onClick: earlier }]}
            />,
        );

        expect(screen.queryByRole('alert')).not.toBeInTheDocument();
        expect(screen.getByRole('status')).toHaveTextContent('No games in November 2026.');
        fireEvent.click(screen.getByRole('button', { name: 'Earlier month' }));
        expect(earlier).toHaveBeenCalledOnce();
    });

    it('offers no buttons without actions', () => {
        render(<PageEmpty line="No games yet." />);
        expect(screen.queryByRole('button')).not.toBeInTheDocument();
    });
});

describe('page loading', () => {
    it('announces what is loading', () => {
        render(<PageLoading label="Loading games…" />);
        expect(screen.getByRole('status')).toHaveTextContent('Loading games…');
    });
});
