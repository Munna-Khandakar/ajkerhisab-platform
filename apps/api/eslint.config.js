import base from '@ajkerhisab/config/eslint/base';

export default [
  ...base,
  {
    // Nest resolves constructor injection from decorator metadata: the type-import rule must
    // know that classes used as parameter types of decorated classes are runtime values.
    files: ['**/*.ts'],
    languageOptions: {
      parserOptions: { emitDecoratorMetadata: true, experimentalDecorators: true },
    },
  },
];
