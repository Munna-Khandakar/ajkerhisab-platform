import { foreignKey, index, pgTable, primaryKey, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { workspaceMembers } from './workspaces.js';

/**
 * Which in-app reminders a member has read (FR-NOTIF-001). Reminders themselves are not stored:
 * they are built from current data (bills, scheduled transactions, debts, budgets), each with a
 * key that changes when the situation does (e.g. `bill_due:<id>:<date>` becoming
 * `bill_overdue:<id>:<date>`), so a changed reminder is unread again. Old rows are pruned.
 */
export const notificationReads = pgTable(
  'notification_reads',
  {
    workspaceId: uuid().notNull(),
    userId: uuid().notNull(),
    key: text().notNull(),
    readAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.workspaceId, t.userId, t.key] }),
    foreignKey({
      name: 'notification_reads_member_fk',
      columns: [t.workspaceId, t.userId],
      foreignColumns: [workspaceMembers.workspaceId, workspaceMembers.userId],
    }).onDelete('cascade'),
    index('notification_reads_read_at_idx').on(t.workspaceId, t.userId, t.readAt),
  ],
);
