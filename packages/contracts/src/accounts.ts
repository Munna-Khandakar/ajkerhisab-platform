import { z } from 'zod';
import { currencyCodeSchema, isoDateSchema, moneyMinorSchema, uuidSchema } from './common.js';

/**
 * Accounts the user tracks manually (FR-ACC-001). Credit cards and other liabilities hold what
 * is owed. Loan accounts are created by the Debt & lending feature (Phase 4), not here.
 */
export const accountTypes = [
  'cash',
  'bank',
  'bkash',
  'nagad',
  'rocket',
  'mobile_wallet',
  'savings',
  'other_asset',
  'credit_card',
  'other_liability',
] as const;
export const accountTypeSchema = z.enum(accountTypes);
export type AccountType = z.infer<typeof accountTypeSchema>;

/**
 * Types a user can create. `other_liability` is no longer offered (decided 2026-12-23): an
 * account can't be paid down by transfer, so it could only change through income or expense,
 * which counts loan principal as income or spending. Money owed or lent belongs in Debt &
 * lending. Existing other-liability accounts keep working (listed, renamed, archived).
 */
export const creatableAccountTypes = [
  'cash',
  'bank',
  'bkash',
  'nagad',
  'rocket',
  'mobile_wallet',
  'savings',
  'other_asset',
  'credit_card',
] as const satisfies readonly AccountType[];

export const liabilityAccountTypes: readonly AccountType[] = ['credit_card', 'other_liability'];
/** Counted in "Liquid balance": cash, bank, mobile wallets and savings accounts. */
export const liquidAccountTypes: readonly AccountType[] = [
  'cash',
  'bank',
  'bkash',
  'nagad',
  'rocket',
  'mobile_wallet',
  'savings',
];
export const isLiabilityType = (type: AccountType) => liabilityAccountTypes.includes(type);

/** Upper bound for a single amount: ৳10 trillion (10^15 poisha). Guards against typos. */
export const MAX_AMOUNT_MINOR = 10n ** 15n;

/** A non-negative amount in minor units, e.g. an opening balance or the amount owed. */
export const nonNegativeAmountSchema = moneyMinorSchema.refine(
  // The regex check above may already have failed: only convert well-formed digits.
  (v) => /^\d{1,20}$/.test(v) && BigInt(v) <= MAX_AMOUNT_MINOR,
  'Enter an amount between 0 and 10,000,000,000,000',
);

export const accountNameSchema = z.string().trim().min(1, 'Enter a name').max(80);
const institutionLabelSchema = z.string().trim().max(80);

export const createAccountSchema = z.strictObject({
  name: accountNameSchema,
  type: z.enum(creatableAccountTypes, {
    error: 'Choose an account type. Record money you owe or lent in Debt & lending.',
  }),
  /** Opening balance; for liabilities, the amount owed. Posted against opening equity. */
  openingBalance: nonNegativeAmountSchema.default('0'),
  /** Date of the opening balance (Asia/Dhaka). Defaults to today; never in the future. */
  openingDate: isoDateSchema.optional(),
  /** Omit to use the default group for the type; null for no group. */
  groupId: uuidSchema.nullable().optional(),
  institutionLabel: institutionLabelSchema.optional(),
});
export type CreateAccount = z.input<typeof createAccountSchema>;

export const updateAccountSchema = z
  .strictObject({
    name: accountNameSchema.optional(),
    groupId: uuidSchema.nullable().optional(),
    institutionLabel: institutionLabelSchema.nullable().optional(),
    archived: z.boolean().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update');
export type UpdateAccount = z.infer<typeof updateAccountSchema>;

export const accountSchema = z.object({
  id: uuidSchema,
  name: z.string(),
  type: accountTypeSchema,
  class: z.enum(['asset', 'liability']),
  currency: currencyCodeSchema,
  groupId: uuidSchema.nullable(),
  institutionLabel: z.string().nullable(),
  archived: z.boolean(),
  /** Asset: what the account holds. Liability: what is owed (positive = owed). */
  balance: moneyMinorSchema,
  createdAt: z.iso.datetime({ offset: true }),
});
export type Account = z.infer<typeof accountSchema>;

export const accountSummarySchema = z.object({
  /** Cash, bank and mobile wallets. */
  liquid: moneyMinorSchema,
  assets: moneyMinorSchema,
  liabilities: moneyMinorSchema,
  netWorth: moneyMinorSchema,
});
export type AccountSummary = z.infer<typeof accountSummarySchema>;

export const accountListSchema = z.object({
  accounts: z.array(accountSchema),
  summary: accountSummarySchema,
});
export type AccountList = z.infer<typeof accountListSchema>;

export const accountListQuerySchema = z.object({
  includeArchived: z
    .enum(['true', 'false'])
    .default('true')
    .transform((v) => v === 'true'),
});

export const journalEntryKindSchema = z.enum([
  'income',
  'expense',
  'transfer',
  'card_payment',
  'refund',
  'reversal',
  'opening_balance',
  'debt_open',
  'debt_repayment',
  'adjustment',
]);
export type JournalEntryKind = z.infer<typeof journalEntryKindSchema>;

/** One posting in an account's history, with the balance right after it. */
export const accountEntrySchema = z.object({
  entryId: uuidSchema,
  date: isoDateSchema,
  kind: journalEntryKindSchema,
  description: z.string().nullable(),
  /** Change to this account's balance (same sign convention as `Account.balance`). */
  amount: moneyMinorSchema,
  balanceAfter: moneyMinorSchema,
  /** True when this entry replaced an earlier version (shown as "Edited"). */
  edited: z.boolean(),
});
export type AccountEntry = z.infer<typeof accountEntrySchema>;

export const accountEntriesQuerySchema = z.object({
  cursor: z.string().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(30),
});
export type AccountEntriesQuery = z.infer<typeof accountEntriesQuerySchema>;

export const accountEntryPageSchema = z.object({
  entries: z.array(accountEntrySchema),
  nextCursor: z.string().nullable(),
});
export type AccountEntryPage = z.infer<typeof accountEntryPageSchema>;

/** Default groups (FR-ACC-003). Users can rename or delete them. */
export const defaultGroupKeys = ['cash', 'bank', 'debt'] as const;
export type DefaultGroupKey = (typeof defaultGroupKeys)[number];
export const defaultGroupFor: Record<AccountType, DefaultGroupKey> = {
  cash: 'cash',
  bkash: 'cash',
  nagad: 'cash',
  rocket: 'cash',
  mobile_wallet: 'cash',
  bank: 'bank',
  savings: 'bank',
  other_asset: 'bank',
  credit_card: 'debt',
  other_liability: 'debt',
};

export const groupNameSchema = z.string().trim().min(1, 'Enter a name').max(60);

export const accountGroupSchema = z.object({
  id: uuidSchema,
  name: z.string(),
  sortOrder: z.number().int(),
});
export type AccountGroup = z.infer<typeof accountGroupSchema>;

export const createAccountGroupSchema = z.strictObject({ name: groupNameSchema });
export type CreateAccountGroup = z.infer<typeof createAccountGroupSchema>;

export const updateAccountGroupSchema = z
  .strictObject({
    name: groupNameSchema.optional(),
    sortOrder: z.number().int().min(0).max(10_000).optional(),
  })
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update');
export type UpdateAccountGroup = z.infer<typeof updateAccountGroupSchema>;

/** Account types offered during onboarding (the prototype's six choices). */
export const onboardingAccountTypes = [
  'cash',
  'bank',
  'bkash',
  'nagad',
  'rocket',
  'credit_card',
] as const satisfies readonly AccountType[];

export const onboardingAccountSchema = z.strictObject({
  type: z.enum(onboardingAccountTypes),
  openingBalance: nonNegativeAmountSchema.default('0'),
});
export type OnboardingAccount = z.input<typeof onboardingAccountSchema>;

/**
 * A statement balance in minor units, in the account's sign (held for assets, owed for
 * liabilities; negative for an overdraft or an overpaid card). At most 15 digits.
 */
export const statementBalanceSchema = z
  .string()
  .regex(/^-?(0|[1-9]\d{0,14})$/, 'Expected an integer amount in minor units');

/** Compare with, or record, a statement (FR-ACC-006). */
export const reconcileAccountSchema = z.strictObject({
  /** The statement's closing date; today or earlier (Asia/Dhaka). */
  statementDate: isoDateSchema,
  statementBalance: statementBalanceSchema,
});
export type ReconcileAccount = z.infer<typeof reconcileAccountSchema>;

/** A recorded checkpoint: on `statementDate` the statement matched the recorded balance. */
export const reconciliationSchema = z.object({
  id: uuidSchema,
  statementDate: isoDateSchema,
  statementBalance: moneyMinorSchema,
  createdAt: z.iso.datetime({ offset: true }),
  /** False when transactions dated on or before `statementDate` changed afterwards. */
  stillMatches: z.boolean(),
});
export type Reconciliation = z.infer<typeof reconciliationSchema>;

export const reconciliationListSchema = z.object({
  reconciliations: z.array(reconciliationSchema),
});
export type ReconciliationList = z.infer<typeof reconciliationListSchema>;

export const reconciliationComparisonSchema = z.object({
  statementDate: isoDateSchema,
  statementBalance: moneyMinorSchema,
  /** The account's balance at the end of `statementDate`, from the journal. */
  recordedBalance: moneyMinorSchema,
  /** Statement minus recorded: positive when the statement shows more than recorded. */
  difference: moneyMinorSchema,
  matches: z.boolean(),
  /** The latest checkpoint, if any. */
  last: reconciliationSchema.nullable(),
  /** Postings to the account after the latest checkpoint, up to `statementDate`. */
  entriesSinceLast: z.number().int().nullable(),
});
export type ReconciliationComparison = z.infer<typeof reconciliationComparisonSchema>;
