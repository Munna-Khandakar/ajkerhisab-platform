import react from '@ajkerhisab/config/eslint/react';

// .astro files are type-checked by `astro check` (pnpm typecheck).
export default [
  { ignores: ['.astro/**', 'dist/**', 'playwright-report/**', 'test-results/**'] },
  ...react,
];
