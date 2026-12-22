import { sql } from 'drizzle-orm';
import {
  bigint,
  check,
  date,
  foreignKey,
  index,
  pgEnum,
  pgTable,
  smallint,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';
import { users } from './auth.js';
import { journalEntries } from './ledger.js';
import { categories, payees } from './organize.js';
import { workspaces } from './workspaces.js';

/**
 * Bills and subscriptions (FR-BILL-*). A bill is a plan until paid: each payment is a normal
 * expense journal entry (`source: bill`) linked through `bill_payments`, so the paid amount and
 * status (upcoming, partial, paid, overdue) are always derived from posted entries; reversing a
 * payment reopens the bill. Fully paying or closing a repeating bill creates its next
 * occurrence, and unique(previous_bill_id) means that happens exactly once.
 */
export const billFrequency = pgEnum('bill_frequency', ['one_time', 'weekly', 'monthly', 'yearly']);

export const bills = pgTable(
  'bills',
  {
    id: uuid().primaryKey().defaultRandom(),
    workspaceId: uuid()
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    name: text().notNull(),
    /** Minor units, more than zero. */
    amount: bigint({ mode: 'bigint' }).notNull(),
    currency: text().notNull().default('BDT'),
    dueDate: date({ mode: 'string' }).notNull(),
    /** The expense category payments are recorded under. */
    categoryId: uuid().notNull(),
    payeeId: uuid(),
    frequency: billFrequency().notNull(),
    /** Day of month monthly and yearly bills return to (1–31). */
    anchorDay: smallint().notNull(),
    /** The occurrence this one follows; unique, so each bill has at most one next. */
    previousBillId: uuid(),
    /** Closed without full payment (waived, cancelled, settled for less). */
    closedAt: timestamp({ withTimezone: true }),
    createdByUserId: uuid().references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    unique('bills_workspace_id_id').on(t.workspaceId, t.id),
    unique('bills_previous_bill_unique').on(t.previousBillId),
    foreignKey({
      name: 'bills_previous_bill_fk',
      columns: [t.workspaceId, t.previousBillId],
      foreignColumns: [t.workspaceId, t.id],
    }),
    foreignKey({
      name: 'bills_category_fk',
      columns: [t.workspaceId, t.categoryId],
      foreignColumns: [categories.workspaceId, categories.id],
    }),
    foreignKey({
      name: 'bills_payee_fk',
      columns: [t.workspaceId, t.payeeId],
      foreignColumns: [payees.workspaceId, payees.id],
    }),
    check('bills_amount_positive', sql`${t.amount} > 0`),
    check('bills_anchor_day', sql`${t.anchorDay} between 1 and 31`),
    index('bills_workspace_due_idx').on(t.workspaceId, t.dueDate),
  ],
);

export const billPayments = pgTable(
  'bill_payments',
  {
    id: uuid().primaryKey().defaultRandom(),
    workspaceId: uuid()
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    billId: uuid().notNull(),
    /** The expense entry; a reversed one no longer counts as paid. */
    entryId: uuid().notNull(),
    createdByUserId: uuid().references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique('bill_payments_entry_unique').on(t.entryId),
    foreignKey({
      name: 'bill_payments_bill_fk',
      columns: [t.workspaceId, t.billId],
      foreignColumns: [bills.workspaceId, bills.id],
    }),
    foreignKey({
      name: 'bill_payments_entry_fk',
      columns: [t.workspaceId, t.entryId],
      foreignColumns: [journalEntries.workspaceId, journalEntries.id],
    }),
    index('bill_payments_bill_idx').on(t.workspaceId, t.billId),
  ],
);
