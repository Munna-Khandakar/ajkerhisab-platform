import { sql } from 'drizzle-orm';
import {
  index,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { users } from './auth.js';

export const workspaceType = pgEnum('workspace_type', [
  'personal',
  'family',
  'business',
  'restaurant',
  'freelance',
  'property',
  'mess',
]);

/** Roles map to permissions in code (apps/api/src/modules/workspaces/permissions.ts). */
export const workspaceRole = pgEnum('workspace_role', ['owner', 'admin', 'member', 'viewer']);

/**
 * The tenant boundary. Every workspace-owned record references a workspace; workspaces are
 * isolated by default and never share data implicitly.
 */
export const workspaces = pgTable(
  'workspaces',
  {
    id: uuid().primaryKey().defaultRandom(),
    type: workspaceType().notNull(),
    name: text().notNull(),
    baseCurrency: text().notNull().default('BDT'),
    timeZone: text().notNull().default('Asia/Dhaka'),
    /** Onboarding choices (objectives, dashboard widgets). Validated by @ajkerhisab/contracts. */
    settings: jsonb().notNull().default({}),
    /**
     * Who created it; null once that user deletes their account. Never cascades: a workspace
     * is deleted only by account deletion's sole-owner rule (users.service deleteAccount), so
     * a workspace shared with another owner survives its creator.
     */
    createdByUserId: uuid().references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    // V1: exactly one personal workspace per user; makes onboarding race-safe and idempotent.
    uniqueIndex('workspaces_one_personal_per_user')
      .on(t.createdByUserId)
      .where(sql`${t.type} = 'personal'`),
  ],
);

export const workspaceMembers = pgTable(
  'workspace_members',
  {
    workspaceId: uuid()
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    role: workspaceRole().notNull(),
    /**
     * This member's dashboard widgets for this workspace (FR-DASH-003): `[{ id, visible }]` in
     * order. Null: the default layout. Validated by the API, never trusted as stored.
     */
    dashboardLayout: jsonb(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.workspaceId, t.userId] }),
    index('workspace_members_user_idx').on(t.userId),
  ],
);

export type WorkspaceRow = typeof workspaces.$inferSelect;
export type WorkspaceRole = (typeof workspaceRole.enumValues)[number];
export type WorkspaceType = (typeof workspaceType.enumValues)[number];
