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

// Development scenarios (users with accounts and history) live in the API, which seeds them
// through its own services: apps/api/src/dev/scenarios.ts, run by `pnpm db:seed`.
