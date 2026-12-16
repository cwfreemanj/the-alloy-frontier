import { defineConfig } from '@playwright/test';

const isCI = !!process.env.CI;

/**
 * Browser tests run against the PRODUCTION build (vite preview).
 * Locally: the installed Chrome (no Playwright browser download). Set PW_CHANNEL=msedge to use Edge.
 * In CI (process.env.CI): Playwright's bundled full Chromium, unless PW_CHANNEL is set.
 */
// 'chromium' = full Chromium in new headless mode; the default headless shell throttles animation frames.
const channel = process.env.PW_CHANNEL ?? (isCI ? 'chromium' : 'chrome');

// GPU flags tuned for Windows. ANGLE's d3d11 backend doesn't exist on Linux/macOS,
// so there we let Chromium render WebGL with SwiftShader instead.
const gpuArgs =
  process.platform === 'win32'
    ? ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=d3d11', '--enable-unsafe-swiftshader']
    : ['--ignore-gpu-blocklist', '--enable-unsafe-swiftshader'];

// Another checkout's tests can run at the same time on other ports: PW_WEB_PORT=4188 PW_WORLD_PORT=2579. On the usual
// ones, a build already being served is reused, so make sure it's this checkout's.
const WEB = Number(process.env.PW_WEB_PORT ?? 4178);
const WORLD = Number(process.env.PW_WORLD_PORT ?? 2569);

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 120_000,
  // How long a check waits before it fails (Playwright's own is 5 s). When something else on the computer is using the
  // graphics chip, the game's page can freeze for longer than that, and a check that was about to pass fails (13 Dec 2026).
  expect: { timeout: 15_000 },
  workers: 1,
  forbidOnly: isCI,
  reporter: isCI ? [['list'], ['html', { open: 'never' }]] : [['list']],
  use: {
    baseURL: `http://localhost:${WEB}`,
    channel,
    viewport: { width: 1920, height: 1080 },
    // CI has no GPU: SwiftShader at full resolution drops below the game's 20 fps
    // time-step floor, so game time falls behind the tests' real-time waits.
    // Half device scale makes the game render a quarter of the pixels (CSS layout unchanged).
    deviceScaleFactor: isCI ? 0.5 : undefined,
    headless: process.env.PW_HEADED ? false : true,
    // Silent (Neal, 7 Dec 2026): the game's music and sounds still play (the music tests check they do), but nothing
    // comes out of the speakers.
    launchOptions: { args: [...gpuArgs, '--mute-audio'] },
    trace: isCI ? 'retain-on-failure' : 'off',
  },
  webServer: [
    {
      command: `npm run build -w @alloy/web && npm run preview -w @alloy/web -- --port ${WEB}`,
      url: `http://localhost:${WEB}`,
      reuseExistingServer: true,
      timeout: 120_000,
    },
    {
      // Shared-world server (serves the same production build) for the multiplayer test.
      // Starts from an empty data file each run: no accounts or saved world state (AF-013) carried over.
      command: `node -e "require('fs').rmSync('.tmp/e2e-accounts.json', { force: true })" && npx tsx apps/server/src/worldMain.ts`,
      url: `http://localhost:${WORLD}/world-info`,
      // Accounts for tests live in a throwaway file, never the dev data.
      // Empty DATABASE_URL wins over .env.local, so tests never touch the real database.
      // ALLOW_TELEPORT: the tests use the ?debug teleport hook, which the speed check would refuse.
      // TRUST_PROXY: each test browser says its own address (x-forwarded-for, see freshBrowser in accounts.spec.ts), as
      // players on different computers would. Every test runs from this one machine, and the sign-in limit (20 attempts
      // in 10 minutes from one address) would otherwise stop the later account tests.
      env: { PORT: String(WORLD), DATA_FILE: '.tmp/e2e-accounts.json', DATABASE_URL: '', DATABASE_URL_UNPOOLED: '', ALLOW_TELEPORT: '1', TRUST_PROXY: '1', ALLOY_RARE_ENEMIES: '0' },
      reuseExistingServer: false,
      timeout: 120_000,
    },
  ],
});
