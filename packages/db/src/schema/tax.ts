import { sql } from 'drizzle-orm';
import { check, index, jsonb, pgTable, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core';
import { users } from './auth.js';
import { workspaces } from './workspaces.js';

/**
 * Saved tax estimate scenarios (P5-07, FR-CALC-008). A scenario keeps the inputs (which income
 * categories, expected income, exemptions, taxpayer details) and the rule version it was saved
 * with, never a computed tax: the estimate is worked out again from the inputs when reopened.
 * Not financial records, so they are edited and deleted freely (FR-CALC-012).
 */
export const taxScenarios = pgTable(
  'tax_scenarios',
  {
    id: uuid().primaryKey().defaultRandom(),
    workspaceId: uuid()
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    name: text().notNull(),
    /** July–June income year, e.g. 2026-27. */
    incomeYear: text().notNull(),
    ruleVersion: text().notNull(),
    /** `taxScenarioInputsSchema` from @ajkerhisab/contracts, validated before every write. */
    inputs: jsonb().notNull(),
    createdByUserId: uuid().references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    unique('tax_scenarios_workspace_id_id').on(t.workspaceId, t.id),
    check('tax_scenarios_name_length', sql`char_length(${t.name}) between 1 and 80`),
    check('tax_scenarios_income_year', sql`${t.incomeYear} ~ '^[0-9]{4}-[0-9]{2}$'`),
    index('tax_scenarios_workspace_idx').on(t.workspaceId, t.updatedAt),
  ],
);
