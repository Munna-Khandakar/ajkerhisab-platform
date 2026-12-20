import { defineConfig } from 'vitest/config';

// Integration tests boot the real Nest app against PostgreSQL (TEST_DATABASE_URL).
export default defineConfig({
  test: {
    globals: true,
    root: './',
    include: ['test/**/*.e2e-spec.ts'],
    fileParallelism: false,
  },
});
