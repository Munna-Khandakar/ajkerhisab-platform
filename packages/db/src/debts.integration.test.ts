import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createDatabase,
  debtEntries,
  debts,
  ledgerAccounts,
  runMigrations,
  users,
  workspaces,
  type DatabaseHandle,
} from './index.js';
import { loadDbEnv, requireDatabaseUrl } from './env.js';

/** A debt owns one ledger account of its workspace, and links only to its own entries (0016). */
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
    .values({ email: `debts-${randomUUID()}@example.test` })
    .returning();
  const [ws] = await handle.db
    .insert(workspaces)
    .values({ type: 'personal', name: 'Debts test', createdByUserId: user!.id })
    .returning();
  const workspaceId = ws!.id;
  const account = async () =>
    (
      await handle.db
        .insert(ledgerAccounts)
        .values({ workspaceId, class: 'liability', subtype: 'loan_payable', name: 'Loan' })
        .returning()
    )[0]!.id;
  const debt = async (values: Partial<typeof debts.$inferInsert> = {}) =>
    handle.db
      .insert(debts)
      .values({
        workspaceId,
        direction: 'borrowed',
        name: 'Loan',
        counterparty: 'Karim',
        ledgerAccountId: values.ledgerAccountId ?? (await account()),
        principal: 5_000_000n,
        startDate: '2026-12-01',
        ...values,
      })
      .returning();
  return { workspaceId, account, debt };
}

describe('debts (PostgreSQL integration)', () => {
  it('gives each debt its own account and checks principal and dates', async () => {
    const f = await fixture();
    const [first] = await f.debt();
    expect(await pgError(f.debt({ ledgerAccountId: first!.ledgerAccountId }))).toMatch(
      /debts_ledger_account_unique/,
    );
    expect(await pgError(f.debt({ principal: 0n }))).toMatch(/debts_principal_positive/);
    expect(await pgError(f.debt({ dueDate: '2026-11-30' }))).toMatch(/debts_due_after_start/);
  });

  it('rejects another workspace’s account or a missing entry', async () => {
    const a = await fixture();
    const b = await fixture();
    const foreign = await a.account();
    expect(await pgError(b.debt({ ledgerAccountId: foreign }))).toMatch(/debts_ledger_account_fk/);
    const [debt] = await a.debt();
    expect(
      await pgError(
        handle.db
          .insert(debtEntries)
          .values({ workspaceId: a.workspaceId, debtId: debt!.id, entryId: randomUUID() }),
      ),
    ).toMatch(/debt_entries_entry_fk/);
    expect(
      await pgError(
        handle.db
          .insert(debtEntries)
          .values({ workspaceId: b.workspaceId, debtId: debt!.id, entryId: randomUUID() }),
      ),
    ).toMatch(/debt_entries_debt_fk|debt_entries_entry_fk/);
  });
});
