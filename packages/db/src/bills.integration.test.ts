import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  billPayments,
  bills,
  categories,
  createDatabase,
  ledgerAccounts,
  runMigrations,
  users,
  workspaces,
  type DatabaseHandle,
} from './index.js';
import { loadDbEnv, requireDatabaseUrl } from './env.js';

/** A bill has at most one next occurrence, and links only to its own workspace (migration 0015). */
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
    .values({ email: `bills-${randomUUID()}@example.test` })
    .returning();
  const [ws] = await handle.db
    .insert(workspaces)
    .values({ type: 'personal', name: 'Bills test', createdByUserId: user!.id })
    .returning();
  const workspaceId = ws!.id;
  const [utilitiesAccount] = await handle.db
    .insert(ledgerAccounts)
    .values({ workspaceId, class: 'expense', subtype: 'expense_category', name: 'Utilities' })
    .returning();
  const [utilities] = await handle.db
    .insert(categories)
    .values({
      workspaceId,
      kind: 'expense',
      name: 'Utilities',
      color: '#427b60',
      ledgerAccountId: utilitiesAccount!.id,
    })
    .returning();
  const bill = (values: Partial<typeof bills.$inferInsert> = {}) =>
    handle.db
      .insert(bills)
      .values({
        workspaceId,
        name: 'Electricity bill',
        amount: 230_000n,
        dueDate: '2027-01-31',
        categoryId: utilities!.id,
        frequency: 'monthly',
        anchorDay: 31,
        ...values,
      })
      .returning();
  return { workspaceId, categoryId: utilities!.id, bill };
}

describe('bills (PostgreSQL integration)', () => {
  it('allows one next occurrence per bill and checks amounts and anchors', async () => {
    const f = await fixture();
    const [first] = await f.bill();
    await f.bill({ previousBillId: first!.id, dueDate: '2027-02-28' });
    expect(await pgError(f.bill({ previousBillId: first!.id, dueDate: '2027-02-28' }))).toMatch(
      /bills_previous_bill_unique/,
    );
    expect(await pgError(f.bill({ amount: 0n }))).toMatch(/bills_amount_positive/);
    expect(await pgError(f.bill({ anchorDay: 32 }))).toMatch(/bills_anchor_day/);
  });

  it('rejects references to another workspace or a missing entry', async () => {
    const a = await fixture();
    const b = await fixture();
    const [billA] = await a.bill();
    expect(await pgError(b.bill({ previousBillId: billA!.id }))).toMatch(/bills_previous_bill_fk/);
    expect(await pgError(b.bill({ categoryId: a.categoryId }))).toMatch(/bills_category_fk/);
    expect(
      await pgError(
        handle.db
          .insert(billPayments)
          .values({ workspaceId: b.workspaceId, billId: billA!.id, entryId: randomUUID() }),
      ),
    ).toMatch(/bill_payments_bill_fk|bill_payments_entry_fk/);
    expect(
      await pgError(
        handle.db
          .insert(billPayments)
          .values({ workspaceId: a.workspaceId, billId: billA!.id, entryId: randomUUID() }),
      ),
    ).toMatch(/bill_payments_entry_fk/);
  });
});
