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
import { ledgerAccounts } from './ledger.js';
import { workspaces } from './workspaces.js';

/**
 * Savings goals (FR-GOAL-*). Allocations are virtual: they record money the user sets aside in
 * their head (or in a linked account) and are never journal lines, so balances, income and
 * expenses never change. Allocation history is append-only (migration 0013): a mistake is
 * corrected with an opposite allocation.
 */
export const goalStatus = pgEnum('goal_status', ['active', 'completed', 'archived']);

export const goals = pgTable(
  'goals',
  {
    id: uuid().primaryKey().defaultRandom(),
    workspaceId: uuid()
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    name: text().notNull(),
    /** Minor units, more than zero. */
    targetAmount: bigint({ mode: 'bigint' }).notNull(),
    currency: text().notNull().default('BDT'),
    targetDate: date({ mode: 'string' }),
    /** Optional asset account the savings are kept in; only used for a shortfall warning. */
    linkedAccountId: uuid(),
    status: goalStatus().notNull().default('active'),
    /** Set when first marked completed; kept if later archived. */
    completedAt: timestamp({ withTimezone: true }),
    createdByUserId: uuid().references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    unique('goals_workspace_id_id').on(t.workspaceId, t.id),
    foreignKey({
      name: 'goals_linked_account_fk',
      columns: [t.workspaceId, t.linkedAccountId],
      foreignColumns: [ledgerAccounts.workspaceId, ledgerAccounts.id],
    }),
    check('goals_target_positive', sql`${t.targetAmount} > 0`),
    check('goals_completed_at', sql`${t.status} <> 'completed' or ${t.completedAt} is not null`),
    index('goals_workspace_status_idx').on(t.workspaceId, t.status),
  ],
);

export const goalAllocations = pgTable(
  'goal_allocations',
  {
    id: uuid().primaryKey().defaultRandom(),
    workspaceId: uuid()
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    goalId: uuid().notNull(),
    /** Signed minor units: positive sets money aside, negative releases it. Never zero. */
    amount: bigint({ mode: 'bigint' }).notNull(),
    allocationDate: date({ mode: 'string' }).notNull(),
    note: text(),
    createdByUserId: uuid().references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    foreignKey({
      name: 'goal_allocations_goal_fk',
      columns: [t.workspaceId, t.goalId],
      foreignColumns: [goals.workspaceId, goals.id],
    }).onDelete('cascade'),
    check('goal_allocations_amount_nonzero', sql`${t.amount} <> 0`),
    index('goal_allocations_goal_idx').on(t.workspaceId, t.goalId, t.allocationDate),
  ],
);
