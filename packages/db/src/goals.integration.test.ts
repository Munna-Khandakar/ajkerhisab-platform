import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createDatabase,
  eq,
  goalAllocations,
  goals,
  runMigrations,
  sql,
  users,
  workspaces,
  type DatabaseHandle,
} from './index.js';
import { loadDbEnv, requireDatabaseUrl } from './env.js';

/** Savings-goal allocation history is append-only (migration 0013), even for raw SQL. */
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

async function pgError(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (error) {
    let e: unknown = error;
    const messages: string[] = [];
    while (e instanceof Error) {
      messages.push(e.message);
      e = (e as Error & { cause?: unknown }).cause;
    }
    return messages.join(' | ');
  }
  throw new Error('Expected the database to reject the operation');
}

async function fixture() {
  const [user] = await handle.db
    .insert(users)
    .values({ email: `goals-${randomUUID()}@example.test` })
    .returning();
  const [ws] = await handle.db
    .insert(workspaces)
    .values({ type: 'personal', name: 'Goals test', createdByUserId: user!.id })
    .returning();
  const [goal] = await handle.db
    .insert(goals)
    .values({ workspaceId: ws!.id, name: 'Emergency fund', targetAmount: 100000n })
    .returning();
  const [allocation] = await handle.db
    .insert(goalAllocations)
    .values({ workspaceId: ws!.id, goalId: goal!.id, amount: 5000n, allocationDate: '2026-01-05' })
    .returning();
  return { workspaceId: ws!.id, goalId: goal!.id, allocationId: allocation!.id };
}

describe('goal allocations (PostgreSQL integration)', () => {
  it('rejects zero amounts, non-positive targets and completed goals without a date', async () => {
    const f = await fixture();
    expect(
      await pgError(
        handle.db.insert(goalAllocations).values({
          workspaceId: f.workspaceId,
          goalId: f.goalId,
          amount: 0n,
          allocationDate: '2026-01-06',
        }),
      ),
    ).toMatch(/goal_allocations_amount_nonzero/);
    expect(
      await pgError(
        handle.db.insert(goals).values({ workspaceId: f.workspaceId, name: 'x', targetAmount: 0n }),
      ),
    ).toMatch(/goals_target_positive/);
    expect(
      await pgError(
        handle.db.update(goals).set({ status: 'completed' }).where(eq(goals.id, f.goalId)),
      ),
    ).toMatch(/goals_completed_at/);
  });

  it('never updates, deletes or truncates allocation history', async () => {
    const f = await fixture();
    expect(
      await pgError(
        handle.db
          .update(goalAllocations)
          .set({ amount: 1n })
          .where(eq(goalAllocations.id, f.allocationId)),
      ),
    ).toMatch(/append-only/);
    expect(
      await pgError(
        handle.db.delete(goalAllocations).where(eq(goalAllocations.id, f.allocationId)),
      ),
    ).toMatch(/append-only/);
    expect(await pgError(handle.db.execute(sql`truncate goal_allocations`))).toMatch(
      /cannot be truncated/,
    );
  });

  it('erases goals and their history only inside an erasure transaction', async () => {
    const f = await fixture();
    const deleteWorkspace = () =>
      handle.db.delete(workspaces).where(eq(workspaces.id, f.workspaceId));
    expect(await pgError(deleteWorkspace())).toMatch(/append-only/);
    await handle.db.transaction(async (tx) => {
      await tx.execute(sql`SET LOCAL ajkerhisab.erasure = 'on'`);
      await tx.delete(workspaces).where(eq(workspaces.id, f.workspaceId));
    });
    const left = await handle.db
      .select()
      .from(goalAllocations)
      .where(eq(goalAllocations.workspaceId, f.workspaceId));
    expect(left).toEqual([]);
  });
});
