import { Suspense } from 'react';
import { Navigate, Outlet, Route, Routes, useParams } from 'react-router-dom';
import { ScrollMemory } from '@/app/scroll-memory';
import { AppHeader } from '@/components/ui/app-header';
import { getApiMode } from '@/config/api';
import { ROUTES } from '@/config/routes';
import { StageLayout } from '@/app/stage-layout';
import { BootScreen } from '@/components/ui/boot-screen';

function AppLayout() {
  return (
    <div className="site-frame">
      <ScrollMemory />
      <a className="skip-link" href="#main-content">
        Skip to main content
      </a>
      <AppHeader />
      <main id="main-content" className="main-content">
        <Outlet />
      </main>
      <footer className="app-footer">
        <span>CHECKMATE · SCHOLAR EDITION</span>
        <span>
          {getApiMode() === 'live'
            ? 'Profile and statistics from the Chess.com Public API'
            : 'Illustrative demo data — not live Chess.com records'}
        </span>
      </footer>
    </div>
  );
}

/** The statistics pages were merged into the player view; old links land on its television. */
function ToPlayerView({ stats }: { stats?: 'overall' }) {
  const { username = '' } = useParams<{ username: string }>();
  return <Navigate to={`${ROUTES.profile(username)}${stats ? `?stats=${stats}` : ''}`} replace />;
}

export function AppRouter() {
  return (
    // The stage is the first screen of every route, so it comes with the app's own code: no
    // wait for another file. The stage loads its heavier parts (3D set, other views) itself;
    // anything that still suspends up here shows the boot screen, the same as index.html.
    <Suspense fallback={<BootScreen />}>
      <Routes>
        <Route element={<AppLayout />}>
          {/* One layout for every view on the stage (search, player, In-Game Chess, Deliberation),
              so the stage stays mounted and the camera can move between them. */}
          <Route element={<StageLayout />}>
            <Route index element={null} />
            <Route path="players/:username" element={null} />
            <Route path="play" element={null} />
            <Route path="play/review" element={null} />
            <Route path="deliberation" element={null} />
          </Route>
          <Route path="players/:username/summary" element={<ToPlayerView />} />
          <Route path="players/:username/overall" element={<ToPlayerView stats="overall" />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </Suspense>
  );
}
