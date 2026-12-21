import { sql } from 'drizzle-orm';
import {
  check,
  foreignKey,
  index,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { journalEntries, ledgerAccounts } from './ledger.js';
import { workspaces } from './workspaces.js';

/**
 * Organization data for Personal Finance (FR-ORG-001..004): categories, payees and tags.
 *
 * Nothing here is ever deleted, only archived, so historical records keep their references.
 * Each category is backed 1:1 by an income or expense ledger account; category reports are sums
 * over those accounts (DATABASE.md §4.1). A category's kind is fixed at creation because its
 * ledger account's class is.
 */

export const categoryKind = pgEnum('category_kind', ['income', 'expense']);
export const payeeKind = pgEnum('payee_kind', ['payee', 'payer', 'both']);

const colorCheck = (column: string) => sql.raw(`${column} ~ '^#[0-9a-f]{6}$'`);
/** Top-level categories share this parent key in the uniqueness index. */
const NO_PARENT = sql.raw(`'00000000-0000-0000-0000-000000000000'::uuid`);

export const categories = pgTable(
  'categories',
  {
    id: uuid().primaryKey().defaultRandom(),
    workspaceId: uuid()
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    /** One level of nesting: a parent is always a top-level category of the same kind. */
    parentId: uuid(),
    kind: categoryKind().notNull(),
    name: text().notNull(),
    /** Icon key from the UI's category icon set (contracts `categoryIcons`). */
    icon: text().notNull().default('tag'),
    color: text().notNull(),
    ledgerAccountId: uuid().notNull(),
    /** Marks seeded default categories (e.g. `groceries`); null for user-created ones. */
    defaultKey: text(),
    archivedAt: timestamp({ withTimezone: true }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    unique('categories_workspace_id_id').on(t.workspaceId, t.id),
    foreignKey({
      name: 'categories_parent_fk',
      columns: [t.workspaceId, t.parentId],
      foreignColumns: [t.workspaceId, t.id],
    }),
    foreignKey({
      name: 'categories_ledger_account_fk',
      columns: [t.workspaceId, t.ledgerAccountId],
      foreignColumns: [ledgerAccounts.workspaceId, ledgerAccounts.id],
    }),
    uniqueIndex('categories_ledger_account_unique').on(t.ledgerAccountId),
    uniqueIndex('categories_name_unique').on(
      t.workspaceId,
      t.kind,
      sql`coalesce(${t.parentId}, ${NO_PARENT})`,
      sql`lower(${t.name})`,
    ),
    uniqueIndex('categories_default_key_unique')
      .on(t.workspaceId, t.defaultKey)
      .where(sql`${t.defaultKey} IS NOT NULL`),
    index('categories_workspace_idx').on(t.workspaceId, t.kind),
    check('categories_color_format', colorCheck('color')),
    check('categories_not_own_parent', sql`${t.parentId} IS DISTINCT FROM ${t.id}`),
  ],
);

export const payees = pgTable(
  'payees',
  {
    id: uuid().primaryKey().defaultRandom(),
    workspaceId: uuid()
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    name: text().notNull(),
    kind: payeeKind().notNull().default('payee'),
    archivedAt: timestamp({ withTimezone: true }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    unique('payees_workspace_id_id').on(t.workspaceId, t.id),
    uniqueIndex('payees_name_unique').on(t.workspaceId, sql`lower(${t.name})`),
  ],
);

export const tags = pgTable(
  'tags',
  {
    id: uuid().primaryKey().defaultRandom(),
    workspaceId: uuid()
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    name: text().notNull(),
    color: text().notNull(),
    /** Marks seeded default tags (e.g. `essential`); null for user-created ones. */
    defaultKey: text(),
    archivedAt: timestamp({ withTimezone: true }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    unique('tags_workspace_id_id').on(t.workspaceId, t.id),
    uniqueIndex('tags_name_unique').on(t.workspaceId, sql`lower(${t.name})`),
    uniqueIndex('tags_default_key_unique')
      .on(t.workspaceId, t.defaultKey)
      .where(sql`${t.defaultKey} IS NOT NULL`),
    check('tags_color_format', colorCheck('color')),
  ],
);

/**
 * Tags on a journal entry (FR-TX-007). Descriptive like the payee: changed in place, never by
 * reversal. An edit that posts a replacement entry copies the tags to it.
 */
export const entryTags = pgTable(
  'entry_tags',
  {
    workspaceId: uuid()
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    entryId: uuid().notNull(),
    tagId: uuid().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.entryId, t.tagId] }),
    foreignKey({
      name: 'entry_tags_entry_fk',
      columns: [t.workspaceId, t.entryId],
      foreignColumns: [journalEntries.workspaceId, journalEntries.id],
    }).onDelete('cascade'),
    foreignKey({
      name: 'entry_tags_tag_fk',
      columns: [t.workspaceId, t.tagId],
      foreignColumns: [tags.workspaceId, tags.id],
    }),
    index('entry_tags_tag_idx').on(t.workspaceId, t.tagId),
  ],
);

export type CategoryRow = typeof categories.$inferSelect;
export type PayeeRow = typeof payees.$inferSelect;
export type TagRow = typeof tags.$inferSelect;
