import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createDatabase,
  featureCatalog,
  runMigrations,
  seedReferenceData,
  sql,
  type DatabaseHandle,
} from './index.js';
import { loadDbEnv, requireDatabaseUrl } from './env.js';

loadDbEnv();
const url = requireDatabaseUrl('TEST_DATABASE_URL');
let handle: DatabaseHandle;

beforeAll(async () => {
  await runMigrations(url);
  handle = createDatabase({ connectionString: url, max: 2 });
});

afterAll(async () => {
  await handle?.close();
});

describe('database (PostgreSQL integration)', () => {
  it('is reachable', async () => {
    const result = await handle.db.execute(sql`select 1 as ok`);
    expect(result.rows[0]).toEqual({ ok: 1 });
  });

  it('migrations are idempotent and safe to run concurrently', async () => {
    await expect(Promise.all([runMigrations(url), runMigrations(url)])).resolves.toBeDefined();
  });

  it('migrations load reference data, so production never starts with an empty catalog', async () => {
    const rows = await handle.db.select().from(featureCatalog);
    expect(rows.map((r) => r.key)).toContain('personal-finance');
  });

  it('reference seed is idempotent', async () => {
    await seedReferenceData(handle.db);
    await seedReferenceData(handle.db);
    const rows = await handle.db.select().from(featureCatalog);
    expect(rows.length).toBe(13);
    expect(rows.find((r) => r.key === 'personal-finance')?.state).toBe('enabled');
  });

  it('rejects unknown feature states at the database level', async () => {
    await expect(
      handle.db.execute(
        sql`insert into feature_catalog (key, category, state) values ('x', 'y', 'bogus')`,
      ),
    ).rejects.toThrow();
  });
});
