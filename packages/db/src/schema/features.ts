import { integer, pgEnum, pgTable, text, timestamp } from 'drizzle-orm/pg-core';

export const featureState = pgEnum('feature_state', [
  'coming_soon',
  'available',
  'enabled',
  'disabled',
]);

/**
 * Platform-wide feature catalog. Display names and descriptions live in @ajkerhisab/i18n;
 * this table holds the authoritative availability state the backend enforces.
 * Per-workspace enablement and interest registrations arrive in Phase 2.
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

export type FeatureCatalogRow = typeof featureCatalog.$inferSelect;
export type NewFeatureCatalogRow = typeof featureCatalog.$inferInsert;
