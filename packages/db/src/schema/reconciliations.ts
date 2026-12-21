import {
  bigint,
  date,
  foreignKey,
  index,
  pgTable,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import { users } from './auth.js';
import { ledgerAccounts } from './ledger.js';
import { workspaces } from './workspaces.js';

/**
 * Reconciliation checkpoints (FR-ACC-006): "on this date, my statement said this, and it matched
 * the recorded balance". Only matching statements are recorded; nothing here changes the ledger.
 * Append-only: a later change to transactions dated on or before `statement_date` shows up as a
 * checkpoint that no longer matches, never as an edit to this row.
 */
export const accountReconciliations = pgTable(
  'account_reconciliations',
  {
    id: uuid().primaryKey().defaultRandom(),
    workspaceId: uuid()
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    accountId: uuid().notNull(),
    /** The statement's closing date (Asia/Dhaka). */
    statementDate: date({ mode: 'string' }).notNull(),
    /** The statement's closing balance, in minor units: what an asset holds, what a liability owes. */
    statementBalance: bigint({ mode: 'bigint' }).notNull(),
    currency: text().notNull().default('BDT'),
    createdByUserId: uuid().references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    foreignKey({
      name: 'account_reconciliations_account_fk',
      columns: [t.workspaceId, t.accountId],
      foreignColumns: [ledgerAccounts.workspaceId, ledgerAccounts.id],
    }),
    index('account_reconciliations_account_idx').on(
      t.workspaceId,
      t.accountId,
      t.statementDate.desc(),
      t.createdAt.desc(),
    ),
  ],
);
