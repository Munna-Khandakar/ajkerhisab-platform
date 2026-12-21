import { z } from 'zod';
import { moneyMinorSchema } from './common.js';

const nonnegativeMinor = moneyMinorSchema.pipe(z.string().refine((value) => BigInt(value) >= 0n));
export const loanCalculatorSchema = z.object({
  principal: nonnegativeMinor.pipe(z.string().refine((value) => BigInt(value) > 0n)),
  annualRateBps: z.number().int().min(0).max(10_000),
  months: z.number().int().min(1).max(360),
});
/** Decimal rate normalized from localized digits before parsing. */
export const annualRateTextSchema = z.string().regex(/^(?:0|[1-9]\d{0,2})(?:\.\d{1,2})?$/);
export const monthTextSchema = z.string().regex(/^[1-9]\d{0,2}$/);
export const savingsCalculatorSchema = z.object({
  target: nonnegativeMinor.pipe(z.string().refine((value) => BigInt(value) > 0n)),
  saved: nonnegativeMinor,
  months: z.number().int().min(1).max(600),
});
export const taxCalculatorSchema = z.object({
  incomeYear: z.enum(['2025-26', '2026-27']),
  category: z.enum(['general', 'womenSenior', 'disabilityThirdGender', 'gazetted']),
  income: nonnegativeMinor,
  eligibleDependants: z.number().int().min(0).max(20),
  firstTime: z.boolean(),
  rebate: nonnegativeMinor,
  surcharge: nonnegativeMinor,
  paid: nonnegativeMinor,
  ordinaryIncomeConfirmed: z.literal(true),
});
export const dependantTextSchema = z.string().regex(/^(?:0|[1-9]\d?)$/);
