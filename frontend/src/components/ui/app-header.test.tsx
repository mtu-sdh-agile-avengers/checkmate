import { render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { AppHeader } from '@/components/ui/app-header';

/** Renders the header on a route and returns its navigation links as "label href". */
function navLinks(route: string): string[] {
  render(
    <MemoryRouter initialEntries={[route]}>
      <Routes>
        <Route path="*" element={<AppHeader />} />
      </Routes>
    </MemoryRouter>,
  );
  const nav = screen.getByRole('navigation', { name: 'Main navigation' });
  return within(nav)
    .getAllByRole('link')
    .map((link) => `${link.textContent} ${link.getAttribute('href')}`);
}

/** The link of the current page, by its name, if any. */
function current() {
  return screen
    .getAllByRole('link')
    .filter((link) => link.getAttribute('aria-current') === 'page')
    .map((link) => link.getAttribute('aria-label'));
}

const MODES = ['Player lookup /', 'In-Game Chess /play', 'Deliberation /deliberation'];

describe('app-header', () => {
  it('holds the three modes, the search marked as the current page', () => {
    expect(navLinks('/')).toEqual(MODES);
    expect(current()).toEqual(['Player lookup']);
  });

  it('is the same in live mode', () => {
    vi.stubEnv('VITE_API_MODE', 'live');

    expect(navLinks('/')).toEqual(MODES);
    expect(screen.queryByText('DEMO')).not.toBeInTheDocument();
  });

  it('marks In-Game Chess on its table, the review of a game included', () => {
    navLinks('/play/review');
    expect(current()).toEqual(['In-Game Chess']);
  });

  it('marks Deliberation on its own view', () => {
    navLinks('/deliberation');
    expect(current()).toEqual(['Deliberation']);
  });

  it('marks no mode on a player (Player lookup leads back to the search)', () => {
    expect(navLinks('/players/magnuscarlsen')).toEqual(MODES);
    expect(current()).toEqual([]);
  });

  it('names every button by its label, so the icons alone on narrow screens keep their names', () => {
    navLinks('/');
    for (const name of ['Player lookup', 'In-Game Chess', 'Deliberation']) {
      const link = screen.getByRole('link', { name });
      expect(link).toHaveAttribute('aria-label', name);
      // The icon is decoration: the label carries the name.
      expect(link.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
    }
  });
});
