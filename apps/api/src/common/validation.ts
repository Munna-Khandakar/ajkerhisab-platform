import { BadRequestException, StandardSchemaValidationPipe } from '@nestjs/common';

/**
 * Global validation for `@Body({ schema })`, `@Param(name, { schema })`, `@Query({ schema })`.
 * Returns the parsed (coerced, stripped) value and a uniform 400 with field issues.
 */
export function createValidationPipe(): StandardSchemaValidationPipe {
  return new StandardSchemaValidationPipe({
    transform: true,
    exceptionFactory: (issues) =>
      new BadRequestException({
        error: 'Bad Request',
        message: 'The request is invalid.',
        issues: issues.map((i) => ({
          path: (i.path ?? [])
            .map((p) => (typeof p === 'object' ? String(p.key) : String(p)))
            .join('.'),
          message: i.message,
        })),
      }),
  });
}
