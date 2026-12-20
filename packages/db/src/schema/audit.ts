import { index, jsonb, pgEnum, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { users } from './auth.js';
import { workspaces } from './workspaces.js';

export const auditActorType = pgEnum('audit_actor_type', ['user', 'system', 'client']);

/**
 * Append-only audit trail. A trigger (migration 0002) rejects UPDATE and DELETE unless the
 * transaction explicitly sets `ajkerhisab.audit_erasure = 'on'` — used only by account
 * deletion, so erasing a user's data can cascade. Metadata is redacted before insert.
 */
export const auditEvents = pgTable(
  'audit_events',
  {
    id: uuid().primaryKey().defaultRandom(),
    occurredAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    workspaceId: uuid().references(() => workspaces.id, { onDelete: 'cascade' }),
    actorType: auditActorType().notNull(),
    actorUserId: uuid().references(() => users.id, { onDelete: 'set null' }),
    action: text().notNull(),
    targetType: text(),
    targetId: text(),
    metadata: jsonb().notNull().default({}),
    requestId: text(),
  },
  (t) => [
    index('audit_events_workspace_idx').on(t.workspaceId, t.occurredAt),
    index('audit_events_actor_idx').on(t.actorUserId, t.occurredAt),
  ],
);

export type AuditEventRow = typeof auditEvents.$inferSelect;
