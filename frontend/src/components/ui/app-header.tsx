import { ChessKnight, Scale, Search, type LucideIcon } from 'lucide-react';
import { NavLink } from 'react-router-dom';
import { ROUTES } from '@/config/routes';

/** The app's three modes, named as the stage's views are (app/stage-layout.tsx). */
type Mode = 'search' | 'computer' | 'deliberation';
type Item = { mode: Mode; label: string; to: string; icon: LucideIcon; end: boolean };

const ITEMS: readonly Item[] = [
  { mode: 'search', label: 'Player lookup', to: ROUTES.search, icon: Search, end: true },
  // Not `end`: the review of a finished game (/play/review) is In-Game Chess too.
  { mode: 'computer', label: 'In-Game Chess', to: ROUTES.play, icon: ChessKnight, end: false },
  { mode: 'deliberation', label: 'Deliberation', to: ROUTES.deliberation, icon: Scale, end: true },
];

/**
 * The top bar: not a bar, the three modes as buttons floating over the stage's top-right
 * corner (they were the main menu on the table's front; Player lookup took over the old
 * Search button, which led to the same place). The current mode is the paper button. On
 * narrow screens they are icons alone, still named by their labels. `data-mode` lets the
 * search put focus back on the mode the visitor has just left (search-page.tsx).
 */
export function AppHeader() {
  return (
    <header className="app-header">
      <nav className="primary-nav" aria-label="Main navigation">
        {ITEMS.map(({ mode, label, to, icon: Icon, end }) => (
          <NavLink
            key={mode}
            to={to}
            end={end}
            data-mode={mode}
            aria-label={label}
            className={({ isActive }) => `nav-link${isActive ? ' nav-link-active' : ''}`}
          >
            <Icon size={18} aria-hidden="true" />
            <span className="nav-link__label">{label}</span>
          </NavLink>
        ))}
      </nav>
    </header>
  );
}
