import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { render, screen } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { BootScreen } from '@/components/ui/boot-screen';

/** Markup without the whitespace between tags, so formatting does not count. */
const compact = (html: string) => html.replace(/>\s+</g, '><').trim();

describe('boot screen', () => {
    it('tells assistive technology that the app is loading', () => {
        render(<BootScreen />);
        expect(screen.getByRole('status')).toHaveTextContent('Loading…');
    });

    it('is the same as the one in index.html, so nothing jumps when React takes over', () => {
        const page = readFileSync(resolve(process.cwd(), 'index.html'), 'utf8');
        const inPage = /<div class="boot-screen"[\s\S]*?<\/p>\s*<\/div>/.exec(page)?.[0] ?? '';
        expect(compact(inPage)).toBe(compact(renderToStaticMarkup(<BootScreen />)));
    });

    it("walks a real knight's tour: every square once, every hop an L", () => {
        // The turn of each square, row by row, as the markup carries it (--i) …
        const turnOf = [...renderToStaticMarkup(<BootScreen />).matchAll(/--i:(\d+)/g)].map((match) =>
            Number(match[1]),
        );
        // … turned around: the square of each turn.
        const squareAt = turnOf.map((_, turn) => turnOf.indexOf(turn));
        expect(squareAt).toHaveLength(25);
        expect(new Set(squareAt).size).toBe(25);
        for (let turn = 1; turn < squareAt.length; turn += 1) {
            const from = squareAt[turn - 1] ?? 0;
            const to = squareAt[turn] ?? 0;
            const rows = Math.abs(Math.floor(from / 5) - Math.floor(to / 5));
            const columns = Math.abs((from % 5) - (to % 5));
            expect([rows, columns].sort()).toEqual([1, 2]);
        }
    });
});