import { sql } from 'drizzle-orm';
import {
  bigint,
  check,
  date,
  foreignKey,
  index,
  integer,
  pgEnum,
  pgTable,
  smallint,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';
import { users } from './auth.js';
import { journalEntries, ledgerAccounts } from './ledger.js';
import { categories, categoryKind, payees } from './organize.js';
import { workspaces } from './workspaces.js';

/**
 * Recurring income and expense templates (FR-REC-*). Nothing posts by itself: the user records
 * (or skips) each due occurrence, oldest first, and only then does `next_date` move on. Each
 * occurrence is a row with unique(template_id, occurrence_date), so the same date can never be
 * recorded twice, whatever the client sends. Month-based schedules keep their anchor day:
 * 31 Jan → 28 Feb → 31 Mar.
 */
export const recurringFrequency = pgEnum('recurring_frequency', ['weekly', 'monthly', 'yearly']);
export const recurringStatus = pgEnum('recurring_status', ['active', 'paused']);
export const occurrenceStatus = pgEnum('recurring_occurrence_status', ['recorded', 'skipped']);

export const recurringTemplates = pgTable(
  'recurring_templates',
  {
    id: uuid().primaryKey().defaultRandom(),
    workspaceId: uuid()
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    /** Becomes each transaction's description. */
    name: text().notNull(),
    /** Income or expense (the category's kind). */
    kind: categoryKind().notNull(),
    /** Minor units, more than zero; each occurrence can be recorded with another amount. */
    amount: bigint({ mode: 'bigint' }).notNull(),
    currency: text().notNull().default('BDT'),
    accountId: uuid().notNull(),
    categoryId: uuid().notNull(),
    payeeId: uuid(),
    frequency: recurringFrequency().notNull(),
    /** Every `interval` weeks, months or years. */
    interval: integer().notNull().default(1),
    /** Day of month the schedule returns to (monthly and yearly); 1–31. */
    anchorDay: smallint().notNull(),
    /** The oldest occurrence not yet recorded or skipped. */
    nextDate: date({ mode: 'string' }).notNull(),
    status: recurringStatus().notNull().default('active'),
    /** Deleted from the user's view; recorded transactions stay linked. */
    archivedAt: timestamp({ withTimezone: true }),
    createdByUserId: uuid().references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    unique('recurring_templates_workspace_id_id').on(t.workspaceId, t.id),
    foreignKey({
      name: 'recurring_templates_account_fk',
      columns: [t.workspaceId, t.accountId],
      foreignColumns: [ledgerAccounts.workspaceId, ledgerAccounts.id],
    }),
    foreignKey({
      name: 'recurring_templates_category_fk',
      columns: [t.workspaceId, t.categoryId],
      foreignColumns: [categories.workspaceId, categories.id],
    }),
    foreignKey({
      name: 'recurring_templates_payee_fk',
      columns: [t.workspaceId, t.payeeId],
      foreignColumns: [payees.workspaceId, payees.id],
    }),
    check('recurring_templates_amount_positive', sql`${t.amount} > 0`),
    check('recurring_templates_interval', sql`${t.interval} between 1 and 12`),
    check('recurring_templates_anchor_day', sql`${t.anchorDay} between 1 and 31`),
    index('recurring_templates_workspace_next_idx').on(t.workspaceId, t.nextDate),
  ],
);

export const recurringOccurrences = pgTable(
  'recurring_occurrences',
  {
    id: uuid().primaryKey().defaultRandom(),
    workspaceId: uuid()
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    templateId: uuid().notNull(),
    /** The scheduled date (the transaction itself may be dated differently). */
    occurrenceDate: date({ mode: 'string' }).notNull(),
    status: occurrenceStatus().notNull(),
    /** The transaction recorded for it; null when skipped. */
    entryId: uuid(),
    createdByUserId: uuid().references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique('recurring_occurrences_template_date_unique').on(t.templateId, t.occurrenceDate),
    unique('recurring_occurrences_entry_unique').on(t.entryId),
    foreignKey({
      name: 'recurring_occurrences_template_fk',
      columns: [t.workspaceId, t.templateId],
      foreignColumns: [recurringTemplates.workspaceId, recurringTemplates.id],
    }).onDelete('cascade'),
    foreignKey({
      name: 'recurring_occurrences_entry_fk',
      columns: [t.workspaceId, t.entryId],
      foreignColumns: [journalEntries.workspaceId, journalEntries.id],
    }),
    check(
      'recurring_occurrences_entry_status',
      sql`(${t.status} = 'recorded') = (${t.entryId} is not null)`,
    ),
    index('recurring_occurrences_template_idx').on(t.workspaceId, t.templateId, t.occurrenceDate),
  ],
);
