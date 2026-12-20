import {
  boolean,
  integer,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import { users } from './auth.js';
import { workspaces } from './workspaces.js';

export const featureState = pgEnum('feature_state', [
  'coming_soon',
  'available',
  'enabled',
  'disabled',
]);

/**
 * Platform-wide feature catalog. Display names and descriptions live in @ajkerhisab/i18n;
 * this table holds the authoritative availability state the backend enforces.
 */
export const featureCatalog = pgTable('feature_catalog', {
  key: text().primaryKey(),
  category: text().notNull(),
  state: featureState().notNull().default('coming_soon'),
  sortOrder: integer().notNull().default(0),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp({ withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});

/** Per-workspace opt-in for features whose catalog state is `available` (e.g. AI Connect). */
export const workspaceFeatures = pgTable(
  'workspace_features',
  {
    workspaceId: uuid()
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    featureKey: text()
      .notNull()
      .references(() => featureCatalog.key, { onDelete: 'cascade' }),
    enabled: boolean().notNull(),
    updatedByUserId: uuid().references(() => users.id, { onDelete: 'set null' }),
    updatedAt: timestamp({ withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [primaryKey({ columns: [t.workspaceId, t.featureKey] })],
);

/** "Notify me" registrations for Coming Soon features. No email is sent in V1. */
export const featureInterests = pgTable(
  'feature_interests',
  {
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    featureKey: text()
      .notNull()
      .references(() => featureCatalog.key, { onDelete: 'cascade' }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.featureKey] })],
);

export type FeatureCatalogRow = typeof featureCatalog.$inferSelect;
export type NewFeatureCatalogRow = typeof featureCatalog.$inferInsert;
