import { sql } from 'drizzle-orm';
import {
  bigint,
  check,
  date,
  foreignKey,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';
import { users } from './auth.js';
import { categories } from './organize.js';
import { workspaces } from './workspaces.js';

/**
 * Monthly spending limits (FR-BUD-001): one overall budget (`category_id` null) and at most one
 * per expense category per month. A plan, not a posting: nothing here touches the ledger, and
 * spending is always computed from journal lines (expenses net of refunds).
 */
export const budgets = pgTable(
  'budgets',
  {
    id: uuid().primaryKey().defaultRandom(),
    workspaceId: uuid()
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    /** The month's first day (Asia/Dhaka calendar). */
    month: date({ mode: 'string' }).notNull(),
    /** Null: the overall budget for all spending. */
    categoryId: uuid(),
    /** Minor units, more than zero. */
    limitAmount: bigint({ mode: 'bigint' }).notNull(),
    currency: text().notNull().default('BDT'),
    createdByUserId: uuid().references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    unique('budgets_month_category_unique')
      .on(t.workspaceId, t.month, t.categoryId)
      .nullsNotDistinct(),
    foreignKey({
      name: 'budgets_category_fk',
      columns: [t.workspaceId, t.categoryId],
      foreignColumns: [categories.workspaceId, categories.id],
    }),
    check('budgets_month_first_day', sql`extract(day from ${t.month}) = 1`),
    check('budgets_limit_positive', sql`${t.limitAmount} > 0`),
  ],
);
