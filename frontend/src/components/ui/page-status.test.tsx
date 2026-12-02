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
        type: scene.querySelector('.page-error__type')?.textContent,
        tag: scene.querySelector('.page-error__tag')?.textContent ?? null,
        // The television's screen, and the symbol on its corner (error-kinds.ts).
        screen: scene.querySelector('.tv-icon')?.getAttribute('data-screen'),
        symbol: scene.querySelector('.tv-icon__badge')?.getAttribute('data-symbol'),
        retryButton: () => screen.queryByRole('button', { name: /^Try (again|now)$/ }),
    };
}

describe('page error', () => {
    afterEach(() => {
        vi.useRealTimers();
    });

    // What the status of a failed request means, the type of error on the box's tab, the status
    // in its corner (none without one: no connection), and the symbol on the television's corner.
    it.each([
        [404, 'not-found', 'Not found', '404', 'x'],
        [401, 'forbidden', 'Private', '401', 'lock'],
        [403, 'forbidden', 'Private', '403', 'lock'],
        [429, 'busy', 'Too many requests', '429', 'hourglass'],
        [502, 'upstream', 'Unavailable', '502', 'cloud-off'],
        [503, 'upstream', 'Unavailable', '503', 'cloud-off'],
        [504, 'upstream', 'Unavailable', '504', 'cloud-off'],
        [0, 'offline', 'No connection', null, 'warning'],
        [422, 'invalid', 'Invalid request', '422', 'ban'],
        [500, 'unknown', 'Unexpected error', '500', 'zap'],
    ])('a %i is "%s", typed "%s", marked %s, with the %s symbol', (status, kind, type, tag, symbol) => {
        const scene = renderError(new ApiError('failed', status));

        expect(scene.kind).toBe(kind);
        expect(scene.type).toBe(type);
        expect(scene.tag).toBe(tag);
        expect(scene.screen).toBe('question');
        expect(scene.symbol).toBe(symbol);
    });

    it('says the type of error, what went wrong and what to do about it', () => {
        const { container } = render(
            <MemoryRouter>
                <PageError error={new ApiError('failed', 404)} subject={{ kind: 'player', name: 'ghost' }} />
            </MemoryRouter>,
        );

        const alert = screen.getByRole('alert');
        expect(alert).toHaveTextContent('Not found');
        expect(alert).toHaveTextContent("There's no Chess.com player called ghost.");
        expect(alert).toHaveTextContent('Check the spelling: Chess.com usernames have no spaces.');
        // On screen, the fix under the box.
        expect(container.querySelector('.page-error__hint')).toHaveTextContent('Check the spelling');
    });

    it('shows a television with a question mark in place of the mascot, hidden from screen readers', () => {
        const { container } = render(
            <MemoryRouter>
                <PageError error={new ApiError('gone', 404)} />
            </MemoryRouter>,
        );
        const tv = container.querySelector('.page-error .tv-icon');
        expect(tv).toHaveAttribute('data-screen', 'question');
        expect(tv).toHaveAttribute('aria-hidden', 'true');
        // The alert says it in words.
        expect(screen.getByRole('alert')).toHaveTextContent('Not found on Chess.com.');
    });

    it('treats anything that is not an ApiError as unknown, and shows no message or status for it', () => {
        const scene = renderError('just a string');

        expect(scene.kind).toBe('unknown');
        expect(scene.type).toBe('Unexpected error');
        expect(scene.tag).toBeNull();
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
        [403, undefined, false],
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
        expect(document.querySelector('.page-error__type')).toHaveTextContent('No results');
        // The television with nothing on: a flat line, no symbol.
        const tv = document.querySelector('.page-error .tv-icon');
        expect(tv).toHaveAttribute('data-screen', 'blank');
        expect(tv?.querySelector('.tv-icon__badge')).toBeNull();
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

    it('shows a television with a spinner, the label under it with its dots drawn apart', () => {
        const { container } = render(<PageLoading label="Loading profile..." />);
        const tv = container.querySelector('.page-loading .tv-icon');
        expect(tv).toHaveAttribute('data-screen', 'spinner');
        expect(tv?.querySelector('.tv-icon__arc')).not.toBeNull();
        // The label's own dots ("..." or "…") are replaced by the three bouncing ones.
        expect(container.querySelector('.page-loading__label')).toHaveTextContent(
            /^Loading profile\.\.\.$/,
        );
        expect(container.querySelectorAll('.page-loading__dots i')).toHaveLength(3);
    });
});
