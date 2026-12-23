import { sql } from 'drizzle-orm';
import {
  bigint,
  check,
  date,
  foreignKey,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { users } from './auth.js';
import { payees } from './organize.js';
import { workspaces } from './workspaces.js';

/**
 * Double-entry ledger (docs/architecture/DATABASE.md §4, approved 2026-12-20).
 *
 * Every money event is one `journal_entries` row with ≥ 2 `journal_lines` whose signed amounts
 * (+ debit, − credit, integer minor units) sum to zero in a single currency. Migration 0004 adds
 * the database-level guarantees: a deferred balance/currency check at commit, and immutability
 * of posted history (only `posted → reversed` and descriptive fields may change).
 */

export const ledgerAccountClass = pgEnum('ledger_account_class', [
  'asset',
  'liability',
  'equity',
  'income',
  'expense',
]);

export const ledgerAccountSubtype = pgEnum('ledger_account_subtype', [
  // asset
  'cash',
  'bank',
  'bkash',
  'nagad',
  'rocket',
  'mobile_wallet',
  'savings',
  'loan_receivable',
  'other_asset',
  // liability
  'credit_card',
  'loan_payable',
  'other_liability',
  // equity (internal, hidden)
  'opening_equity',
  // income / expense (one per category)
  'income_category',
  'expense_category',
]);

export const journalEntryKind = pgEnum('journal_entry_kind', [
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

export const journalEntryStatus = pgEnum('journal_entry_status', ['posted', 'reversed']);

export const journalEntrySource = pgEnum('journal_entry_source', [
  'manual',
  'import',
  'recurring',
  'ai_draft',
  'bill',
  'system',
  // Recorded directly by an AI application through MCP (P6-04). `ai_draft` is unused.
  'ai',
]);

const currencyCheck = (column: string) => sql.raw(`${column} ~ '^[A-Z]{3}$'`);

export const accountGroups = pgTable(
  'account_groups',
  {
    id: uuid().primaryKey().defaultRandom(),
    workspaceId: uuid()
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    name: text().notNull(),
    sortOrder: integer().notNull().default(0),
    /** Marks the default groups (cash, bank, debt) so new accounts find them after a rename. */
    defaultKey: text(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique('account_groups_workspace_id_id').on(t.workspaceId, t.id),
    uniqueIndex('account_groups_name_unique').on(t.workspaceId, sql`lower(${t.name})`),
    uniqueIndex('account_groups_default_key_unique')
      .on(t.workspaceId, t.defaultKey)
      .where(sql`${t.defaultKey} IS NOT NULL`),
  ],
);

export const ledgerAccounts = pgTable(
  'ledger_accounts',
  {
    id: uuid().primaryKey().defaultRandom(),
    workspaceId: uuid()
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    class: ledgerAccountClass().notNull(),
    subtype: ledgerAccountSubtype().notNull(),
    name: text().notNull(),
    currency: text().notNull().default('BDT'),
    groupId: uuid(),
    /** Free-text bank or provider label (e.g. "City Bank"). Not a credential or number. */
    institutionLabel: text(),
    archivedAt: timestamp({ withTimezone: true }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    unique('ledger_accounts_workspace_id_id').on(t.workspaceId, t.id),
    foreignKey({
      name: 'ledger_accounts_group_fk',
      columns: [t.workspaceId, t.groupId],
      foreignColumns: [accountGroups.workspaceId, accountGroups.id],
    }),
    // One internal Opening Balance Equity account per workspace and currency.
    uniqueIndex('ledger_accounts_one_opening_equity')
      .on(t.workspaceId, t.currency)
      .where(sql`${t.subtype} = 'opening_equity'`),
    index('ledger_accounts_workspace_idx').on(t.workspaceId, t.class),
    check('ledger_accounts_currency_format', currencyCheck('currency')),
    check(
      'ledger_accounts_subtype_matches_class',
      sql`(${t.class} = 'asset' AND ${t.subtype} IN ('cash','bank','bkash','nagad','rocket','mobile_wallet','savings','loan_receivable','other_asset'))
       OR (${t.class} = 'liability' AND ${t.subtype} IN ('credit_card','loan_payable','other_liability'))
       OR (${t.class} = 'equity' AND ${t.subtype} = 'opening_equity')
       OR (${t.class} = 'income' AND ${t.subtype} = 'income_category')
       OR (${t.class} = 'expense' AND ${t.subtype} = 'expense_category')`,
    ),
  ],
);

export const journalEntries = pgTable(
  'journal_entries',
  {
    id: uuid().primaryKey().defaultRandom(),
    workspaceId: uuid()
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    /** Calendar date in the workspace time zone (Asia/Dhaka). */
    entryDate: date({ mode: 'string' }).notNull(),
    kind: journalEntryKind().notNull(),
    status: journalEntryStatus().notNull().default('posted'),
    currency: text().notNull().default('BDT'),
    description: text(),
    note: text(),
    /** Who was paid or who paid (FR-TX-007). Descriptive: may change in place after posting. */
    payeeId: uuid(),
    source: journalEntrySource().notNull().default('manual'),
    /** Set on a reversal entry: the entry it cancels. At most one reversal per entry. */
    reversesEntryId: uuid(),
    /** Set on a refund entry: the original income/expense it partially or fully refunds. */
    refundOfEntryId: uuid(),
    /** Set on a correction: the (now reversed) entry this one replaces. */
    replacesEntryId: uuid(),
    createdByUserId: uuid().references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    unique('journal_entries_workspace_id_id').on(t.workspaceId, t.id),
    foreignKey({
      name: 'journal_entries_reverses_fk',
      columns: [t.workspaceId, t.reversesEntryId],
      foreignColumns: [t.workspaceId, t.id],
    }),
    foreignKey({
      name: 'journal_entries_refund_of_fk',
      columns: [t.workspaceId, t.refundOfEntryId],
      foreignColumns: [t.workspaceId, t.id],
    }),
    foreignKey({
      name: 'journal_entries_replaces_fk',
      columns: [t.workspaceId, t.replacesEntryId],
      foreignColumns: [t.workspaceId, t.id],
    }),
    foreignKey({
      name: 'journal_entries_payee_fk',
      columns: [t.workspaceId, t.payeeId],
      foreignColumns: [payees.workspaceId, payees.id],
    }),
    uniqueIndex('journal_entries_one_reversal').on(t.reversesEntryId),
    uniqueIndex('journal_entries_one_replacement').on(t.replacesEntryId),
    index('journal_entries_workspace_date_idx').on(t.workspaceId, t.entryDate, t.id),
    index('journal_entries_refund_of_idx').on(t.refundOfEntryId),
    index('journal_entries_payee_idx').on(t.workspaceId, t.payeeId),
    check('journal_entries_currency_format', currencyCheck('currency')),
    check(
      'journal_entries_reversal_link',
      sql`(${t.kind} = 'reversal') = (${t.reversesEntryId} IS NOT NULL)`,
    ),
    check(
      'journal_entries_refund_link',
      sql`(${t.kind} = 'refund') = (${t.refundOfEntryId} IS NOT NULL)`,
    ),
  ],
);

export const journalLines = pgTable(
  'journal_lines',
  {
    id: uuid().primaryKey().defaultRandom(),
    workspaceId: uuid()
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    entryId: uuid().notNull(),
    lineNo: smallint().notNull(),
    ledgerAccountId: uuid().notNull(),
    /** Signed minor units: positive = debit, negative = credit. Never zero. */
    amount: bigint({ mode: 'bigint' }).notNull(),
    currency: text().notNull(),
    memo: text(),
  },
  (t) => [
    foreignKey({
      name: 'journal_lines_entry_fk',
      columns: [t.workspaceId, t.entryId],
      foreignColumns: [journalEntries.workspaceId, journalEntries.id],
    }).onDelete('cascade'),
    foreignKey({
      name: 'journal_lines_account_fk',
      columns: [t.workspaceId, t.ledgerAccountId],
      foreignColumns: [ledgerAccounts.workspaceId, ledgerAccounts.id],
    }),
    unique('journal_lines_entry_line_no').on(t.entryId, t.lineNo),
    index('journal_lines_account_idx').on(t.workspaceId, t.ledgerAccountId),
    check('journal_lines_amount_nonzero', sql`${t.amount} <> 0`),
    check('journal_lines_currency_format', currencyCheck('currency')),
  ],
);

/**
 * Idempotency for financial writes. The key row is inserted in the same transaction as the
 * write it protects, so a retry either replays the stored response or waits for the first
 * attempt to finish. Same key with a different request body is rejected.
 */
export const idempotencyKeys = pgTable(
  'idempotency_keys',
  {
    workspaceId: uuid()
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    actorUserId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    key: text().notNull(),
    /** SHA-256 of the operation name and canonical request body. */
    requestHash: text().notNull(),
    response: jsonb(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.workspaceId, t.actorUserId, t.key] }),
    index('idempotency_keys_expires_idx').on(t.expiresAt),
  ],
);

export type LedgerAccountRow = typeof ledgerAccounts.$inferSelect;
export type JournalEntryRow = typeof journalEntries.$inferSelect;
export type JournalLineRow = typeof journalLines.$inferSelect;
export type LedgerAccountClass = (typeof ledgerAccountClass.enumValues)[number];
export type LedgerAccountSubtype = (typeof ledgerAccountSubtype.enumValues)[number];
export type JournalEntryKind = (typeof journalEntryKind.enumValues)[number];
export type JournalEntrySource = (typeof journalEntrySource.enumValues)[number];
