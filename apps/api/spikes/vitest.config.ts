import { defineConfig } from 'vitest/config';

// P6-01 spike only: `pnpm exec vitest run -c spikes/vitest.config.ts` (no database needed).
export default defineConfig({
  test: {
    globals: true,
    root: './',
    include: ['spikes/**/*.spike.ts'],
    testTimeout: 30_000,
  },
});
