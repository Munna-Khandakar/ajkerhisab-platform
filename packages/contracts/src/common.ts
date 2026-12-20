import { locales } from '@ajkerhisab/i18n';
import { z } from 'zod';

/**
 * Money on the wire: an integer string of minor units (poisha), e.g. "125050" = ৳1,250.50.
 * Strings avoid JSON number precision loss; convert with `fromMinorString` from @ajkerhisab/money.
 */
export const moneyMinorSchema = z
  .string()
  .regex(/^-?(0|[1-9]\d*)$/, 'Expected an integer amount in minor units')
  .max(20);

export const currencyCodeSchema = z.enum(['BDT']);

export const localeSchema = z.enum(locales);

/** Calendar date (YYYY-MM-DD) interpreted in Asia/Dhaka. */
export const isoDateSchema = z.iso.date();

export const uuidSchema = z.uuid();

/** Uniform error body returned by every REST endpoint. */
export const apiErrorSchema = z.object({
  statusCode: z.number().int(),
  error: z.string(),
  message: z.string(),
  /** Field-level validation issues, when the request body or query was invalid. */
  issues: z.array(z.object({ path: z.string(), message: z.string() })).optional(),
  /** Stable machine-readable reason for business-rule violations (e.g. "unbalanced"). */
  code: z.string().optional(),
  requestId: z.string().optional(),
});
export type ApiError = z.infer<typeof apiErrorSchema>;

/**
 * `Idempotency-Key` header for financial writes: a client-generated unique value (a UUID is
 * ideal). Retrying with the same key returns the original result instead of writing twice.
 */
export const IDEMPOTENCY_KEY_HEADER = 'idempotency-key';
export const idempotencyKeySchema = z
  .string()
  .regex(/^[A-Za-z0-9._:-]{8,128}$/, 'Expected 8–128 letters, digits or . _ : -');
