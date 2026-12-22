import { sql } from 'drizzle-orm';
import {
  bigint,
  check,
  date,
  foreignKey,
  index,
  pgEnum,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';
import { users } from './auth.js';
import { journalEntries, ledgerAccounts } from './ledger.js';
import { workspaces } from './workspaces.js';

/**
 * Money borrowed and lent (FR-DEBT-*). Each debt owns a ledger account: a loan payable
 * (liability) for money borrowed, a loan receivable (asset) for money lent. Recording the debt
 * posts a `debt_open` entry against a cash or bank account (money moved now) or Opening Balance
 * Equity (already owed); repayments post `debt_repayment` entries, with any interest as a
 * separate expense or income line. The outstanding amount is that account's ledger balance,
 * never a stored number, so principal is never income or expense and reports reconcile.
 */
export const debtDirection = pgEnum('debt_direction', ['borrowed', 'lent']);

export const debts = pgTable(
  'debts',
  {
    id: uuid().primaryKey().defaultRandom(),
    workspaceId: uuid()
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    direction: debtDirection().notNull(),
    name: text().notNull(),
    counterparty: text().notNull(),
    /** The debt's own loan payable or loan receivable account. */
    ledgerAccountId: uuid().notNull(),
    /** What was owed when recorded (minor units, more than zero). */
    principal: bigint({ mode: 'bigint' }).notNull(),
    currency: text().notNull().default('BDT'),
    /** Date of the opening entry. */
    startDate: date({ mode: 'string' }).notNull(),
    dueDate: date({ mode: 'string' }),
    /** Cancelled: recorded by mistake, its opening entry reversed. */
    cancelledAt: timestamp({ withTimezone: true }),
    createdByUserId: uuid().references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    unique('debts_workspace_id_id').on(t.workspaceId, t.id),
    unique('debts_ledger_account_unique').on(t.ledgerAccountId),
    foreignKey({
      name: 'debts_ledger_account_fk',
      columns: [t.workspaceId, t.ledgerAccountId],
      foreignColumns: [ledgerAccounts.workspaceId, ledgerAccounts.id],
    }),
    check('debts_principal_positive', sql`${t.principal} > 0`),
    check('debts_due_after_start', sql`${t.dueDate} IS NULL OR ${t.dueDate} >= ${t.startDate}`),
    index('debts_workspace_idx').on(t.workspaceId, t.direction),
  ],
);

/**
 * The journal entries of a debt: its opening and every repayment (an interest-only payment
 * never touches the debt's own account, so the link is explicit). Reversals aren't listed;
 * they mark the original `reversed`.
 */
export const debtEntries = pgTable(
  'debt_entries',
  {
    id: uuid().primaryKey().defaultRandom(),
    workspaceId: uuid()
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    debtId: uuid().notNull(),
    entryId: uuid().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique('debt_entries_entry_unique').on(t.entryId),
    foreignKey({
      name: 'debt_entries_debt_fk',
      columns: [t.workspaceId, t.debtId],
      foreignColumns: [debts.workspaceId, debts.id],
    }),
    foreignKey({
      name: 'debt_entries_entry_fk',
      columns: [t.workspaceId, t.entryId],
      foreignColumns: [journalEntries.workspaceId, journalEntries.id],
    }),
    index('debt_entries_debt_idx').on(t.workspaceId, t.debtId),
  ],
);
