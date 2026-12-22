import { defineConfig, globalIgnores } from 'eslint/config';
import nextVitals from 'eslint-config-next/core-web-vitals';
import nextTs from 'eslint-config-next/typescript';

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    // FR-L10N-001: every user-visible string comes from @ajkerhisab/i18n, in both languages.
    files: ['src/**/*.tsx'],
    ignores: ['src/**/*.test.tsx'],
    rules: {
      'react/jsx-no-literals': [
        'error',
        {
          noStrings: false,
          ignoreProps: true,
          // Punctuation and symbols, plus values that are the same in both languages:
          // the currency, the time zone and each language's own name.
          allowedStrings: [
            '·',
            '—',
            '–',
            '/',
            '%',
            ':',
            '›',
            '↳',
            '+',
            '⌘ K',
            'BDT · ৳',
            'Asia/Dhaka',
            'বাংলা',
            'English',
          ],
        },
      ],
      'no-restricted-syntax': [
        'error',
        {
          selector:
            'JSXAttribute[name.name=/^(aria-label|aria-description|aria-placeholder|placeholder|title|alt)$/] > Literal[value=/[A-Za-z\\u0980-\\u09FF]/]',
          message: 'User-visible text must come from tr() (FR-L10N-001).',
        },
        {
          // Wrapping a phrase in braces doesn't make it translated.
          selector:
            'JSXElement > JSXExpressionContainer > Literal[value=/[A-Za-z\\u0980-\\u09FF]{2,}/]',
          message: 'User-visible text must come from tr() (FR-L10N-001).',
        },
      ],
    },
  },
  globalIgnores([
    '.next/**',
    'out/**',
    'build/**',
    'next-env.d.ts',
    'playwright-report/**',
    'test-results/**',
  ]),
]);
