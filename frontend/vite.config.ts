import { fileURLToPath, URL } from 'node:url';
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

const BACKEND_URL = 'http://localhost:8000';

export default defineConfig({
  plugins: [react()],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  // Requests to /api go to the backend (cd backend/app && uv run fastapi dev)
  server: { proxy: { '/api': BACKEND_URL } },
  preview: { proxy: { '/api': BACKEND_URL } },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/testing/setup.ts'],
    css: false,
    clearMocks: true,
    // Two levels, run and reported separately in CI (`vitest run --project unit`):
    // unit = logic, hooks and API clients (*.test.ts); integration = components and pages
    // rendered with the router, React Query and the API client (*.test.tsx).
    // Acceptance tests run the built app in a browser: e2e/ (Playwright).
    projects: [
      { extends: true, test: { name: 'unit', include: ['src/**/*.test.ts'] } },
      { extends: true, test: { name: 'integration', include: ['src/**/*.test.tsx'] } },
    ],
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{ts,tsx}'],
      exclude: [
        'src/**/*.test.{ts,tsx}',
        'src/**/*.fixtures.ts',
        'src/testing/**',
        'src/**/types/**', // type declarations only, no code to run
        'src/types/**',
        'src/**/*.d.ts',

        // not used by the app yet (reference for a live board)
        'src/components/chess/chess-artwork.tsx',
        'src/components/chess/live-chessboard.tsx',

        'src/components/ui/error-characters/**', // drawings: no logic to test
      ],
      reporter: ['text-summary', 'html', 'lcov', 'json-summary', 'cobertura'],
      reportsDirectory: './coverage',
      // CI fails below these, set just under what the suite measures. Vitest 5 counts v8
      // coverage from the syntax tree (since Vitest 4): it measured 96.3% statements, 97.7%
      // lines, 89.2% branches, 96.4% functions, where Vitest 3's count of the same tests gave
      // about 99.6% lines and 93% branches (the thresholds were 98/98/90/94 then).
      // They are for the whole suite: CI runs each project alone with PARTIAL_COVERAGE=1,
      // then checks them on the merged coverage (vitest run --merge-reports --coverage).
      thresholds: process.env.PARTIAL_COVERAGE
        ? undefined
        : { lines: 97, statements: 96, branches: 88, functions: 94 },
    },
  },
});
