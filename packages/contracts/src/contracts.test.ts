import { describe, expect, it } from 'vitest';
import {
  apiErrorSchema,
  featureKeySchema,
  moneyMinorSchema,
  readinessResponseSchema,
} from './index.js';

describe('moneyMinorSchema', () => {
  it.each(['0', '125050', '-99', '9007199254740993'])('accepts %s', (v) => {
    expect(moneyMinorSchema.safeParse(v).success).toBe(true);
  });
  it.each(['1.5', '007', '', '1e3', ' 1'])('rejects %s', (v) => {
    expect(moneyMinorSchema.safeParse(v).success).toBe(false);
  });
});

describe('schemas', () => {
  it('validates readiness responses', () => {
    expect(
      readinessResponseSchema.parse({ status: 'ok', checks: { database: 'ok' } }),
    ).toBeTruthy();
    expect(readinessResponseSchema.safeParse({ status: 'maybe', checks: {} }).success).toBe(false);
  });
  it('validates error bodies and feature keys', () => {
    expect(
      apiErrorSchema.safeParse({ statusCode: 404, error: 'Not Found', message: 'x' }).success,
    ).toBe(true);
    expect(featureKeySchema.safeParse('personal-finance').success).toBe(true);
    expect(featureKeySchema.safeParse('Personal Finance').success).toBe(false);
  });
});
