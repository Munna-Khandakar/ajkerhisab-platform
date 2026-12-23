import { z } from 'zod';
import { taxCalculatorSchema } from './calculators.js';
import { isoDateSchema, moneyMinorSchema, uuidSchema } from './common.js';

/**
 * The workspace-linked tax estimate (P5-07, FR-CALC-005/007/008/012): your income per category
 * for an income year, and saved scenarios. The tax itself is worked out by the pure
 * `@ajkerhisab/calculators` package from the inputs; the API never stores a tax figure.
 */

export const taxIncomeYearSchema = taxCalculatorSchema.shape.incomeYear;
export type TaxIncomeYear = z.infer<typeof taxIncomeYearSchema>;
export const taxpayerCategorySchema = taxCalculatorSchema.shape.category;
export type TaxpayerCategory = z.infer<typeof taxpayerCategorySchema>;

/** A non-negative amount in minor units (an integer string). */
const amountSchema = moneyMinorSchema.refine((v) => BigInt(v) >= 0n, 'Must not be negative');

export const taxIncomeQuerySchema = z.object({ incomeYear: taxIncomeYearSchema });
export type TaxIncomeQuery = z.infer<typeof taxIncomeQuerySchema>;

export const taxIncomeCategorySchema = z.object({
  categoryId: uuidSchema,
  name: z.string(),
  /** The seeded category it came from (`salary`, `freelance`…), or null. */
  defaultKey: z.string().nullable(),
  /** For a subcategory, its main category's seeded key (Salary › Bonus → `salary`), or null. */
  parentDefaultKey: z.string().nullable(),
  archived: z.boolean(),
  /** Posted income dated in the income year up to today, net of reversals. */
  actual: moneyMinorSchema,
  /**
   * Recurring income dated in the year up to today but not recorded yet (nothing posts by
   * itself). Counted with the forecast, shown apart.
   */
  due: moneyMinorSchema,
  /** Future occurrences of active recurring income, after today and up to the year's end. */
  projected: moneyMinorSchema,
});
export type TaxIncomeCategory = z.infer<typeof taxIncomeCategorySchema>;

export const taxIncomeSchema = z.object({
  incomeYear: taxIncomeYearSchema,
  /** The income year runs 1 July – 30 June (Asia/Dhaka). */
  from: isoDateSchema,
  to: isoDateSchema,
  /** Actual income counts up to this day; projected income after it. */
  asOf: isoDateSchema,
  /** Every income category that has income in the year, or isn't archived. */
  categories: z.array(taxIncomeCategorySchema),
});
export type TaxIncome = z.infer<typeof taxIncomeSchema>;

/** What a scenario remembers: the inputs, never a computed tax. */
export const taxScenarioInputsSchema = z.strictObject({
  source: z.enum(['records', 'typed']),
  /** With `records`: the income categories counted. */
  categoryIds: z.array(uuidSchema).max(200),
  includeForecast: z.boolean(),
  /** With `records`: more income expected this year, typed. */
  expected: amountSchema,
  /** With `typed`: the gross income for the year. */
  typedIncome: amountSchema,
  /** Exemptions and deductions, verified separately; subtracted from gross income. */
  exemptions: amountSchema,
  category: taxpayerCategorySchema,
  eligibleDependants: z.number().int().min(0).max(20),
  firstTime: z.boolean(),
  rebate: amountSchema,
  surcharge: amountSchema,
  paid: amountSchema,
});
export type TaxScenarioInputs = z.infer<typeof taxScenarioInputsSchema>;

export const taxScenarioNameSchema = z.string().trim().min(1).max(80);
/** Saved scenarios per workspace. */
export const MAX_TAX_SCENARIOS = 50;

export const saveTaxScenarioSchema = z.strictObject({
  name: taxScenarioNameSchema,
  incomeYear: taxIncomeYearSchema,
  /** The calculator's rule version when saved (`BANGLADESH_TAX_RULE.version`). */
  ruleVersion: z.string().trim().min(1).max(80),
  inputs: taxScenarioInputsSchema,
});
export type SaveTaxScenario = z.infer<typeof saveTaxScenarioSchema>;

export const taxScenarioSchema = z.object({
  id: uuidSchema,
  name: z.string(),
  incomeYear: taxIncomeYearSchema,
  /** The rule version the scenario was saved with; reopening under a newer one says so. */
  ruleVersion: z.string(),
  inputs: taxScenarioInputsSchema,
  createdAt: z.iso.datetime({ offset: true }),
  updatedAt: z.iso.datetime({ offset: true }),
});
export type TaxScenario = z.infer<typeof taxScenarioSchema>;

export const taxScenarioListSchema = z.object({ scenarios: z.array(taxScenarioSchema) });
export type TaxScenarioList = z.infer<typeof taxScenarioListSchema>;
