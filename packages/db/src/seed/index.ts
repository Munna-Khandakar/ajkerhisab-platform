import { sql } from 'drizzle-orm';
import type { Database } from '../client.js';
import { featureCatalog } from '../schema/index.js';
import { featureCatalogSeed } from './feature-catalog.js';

export { featureCatalogSeed };

/**
 * Upsert reference data. Idempotent and safe in every environment: it only touches the
 * feature catalog and never deletes rows.
 */
export async function seedReferenceData(db: Database): Promise<{ features: number }> {
  await db
    .insert(featureCatalog)
    .values(featureCatalogSeed)
    .onConflictDoUpdate({
      target: featureCatalog.key,
      set: {
        category: sql`excluded.category`,
        state: sql`excluded.state`,
        sortOrder: sql`excluded.sort_order`,
        updatedAt: sql`now()`,
      },
    });
  return { features: featureCatalogSeed.length };
}

/**
 * Synthetic Bangladesh development scenarios (new user, salaried employee with history,
 * cash/bank/bKash/Nagad accounts, transfers, budgets, goals, bills, lending, AI drafts).
 * They depend on the users/workspaces (Phase 2) and ledger (Phase 3) schemas and are
 * registered here as those land. Seed data must never contain real customer information.
 */
export const developmentScenarios: ReadonlyArray<{
  key: string;
  description: string;
  phase: number;
}> = [
  { key: 'new-user', description: 'A new user without financial activity', phase: 2 },
  {
    key: 'salaried-employee',
    description: 'A salaried employee in Dhaka with 6 months of history',
    phase: 3,
  },
];
