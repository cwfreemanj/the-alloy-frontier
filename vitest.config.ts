import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['packages/*/test/**/*.test.ts', 'apps/server/test/**/*.test.ts', 'apps/web/test/**/*.test.ts', 'tools/test/**/*.test.ts'],
    environment: 'node',
    testTimeout: 20000,
    // Rare enemies are rolled at random (enemyRarity.ts): off in tests, so every enemy is the plain one (a test turns them on).
    env: { ALLOY_RARE_ENEMIES: '0' },
  },
});
