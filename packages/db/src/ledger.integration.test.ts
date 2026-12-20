import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createDatabase,
  eq,
  journalEntries,
  journalLines,
  ledgerAccounts,
  runMigrations,
  sql,
  users,
  workspaces,
  type Database,
  type DatabaseHandle,
} from './index.js';
import { loadDbEnv, requireDatabaseUrl } from './env.js';

/**
 * Database-level ledger guarantees (migration 0004). These hold even if application code is
 * wrong, so they are tested with raw inserts that bypass the API's LedgerService.
 */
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

/** The PostgreSQL message behind a Drizzle error (Drizzle wraps it as `cause`). */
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

interface Fixture {
  workspaceId: string;
  cash: string;
  bank: string;
  groceries: string;
  usd: string;
}

async function fixture(): Promise<Fixture> {
  const [user] = await handle.db
    .insert(users)
    .values({ email: `ledger-${randomUUID()}@example.test` })
    .returning();
  const [ws] = await handle.db
    .insert(workspaces)
    .values({ type: 'personal', name: 'Ledger test', createdByUserId: user!.id })
    .returning();
  const workspaceId = ws!.id;
  const account = async (
    cls: 'asset' | 'expense',
    subtype: 'cash' | 'bank' | 'expense_category',
    currency = 'BDT',
  ) => {
    const [row] = await handle.db
      .insert(ledgerAccounts)
      .values({ workspaceId, class: cls, subtype, name: subtype, currency })
      .returning();
    return row!.id;
  };
  return {
    workspaceId,
    cash: await account('asset', 'cash'),
    bank: await account('asset', 'bank'),
    groceries: await account('expense', 'expense_category'),
    usd: await account('asset', 'bank', 'USD'),
  };
}

type Line = { account: string; amount: bigint; currency?: string };

async function post(
  f: Fixture,
  lines: Line[],
  extra: Partial<typeof journalEntries.$inferInsert> = {},
  db: Database = handle.db,
): Promise<string> {
  return db.transaction(async (tx) => {
    const [entry] = await tx
      .insert(journalEntries)
      .values({ workspaceId: f.workspaceId, entryDate: '2026-12-20', kind: 'expense', ...extra })
      .returning();
    if (lines.length) {
      await tx.insert(journalLines).values(
        lines.map((l, i) => ({
          workspaceId: f.workspaceId,
          entryId: entry!.id,
          lineNo: i + 1,
          ledgerAccountId: l.account,
          amount: l.amount,
          currency: l.currency ?? 'BDT',
        })),
      );
    }
    return entry!.id;
  });
}

const balance = async (accountId: string) => {
  const result = await handle.db.execute<{ total: string }>(
    sql`select coalesce(sum(amount), 0)::text as total from journal_lines where ledger_account_id = ${accountId}`,
  );
  return BigInt(result.rows[0]!.total);
};

describe('ledger guarantees (PostgreSQL integration)', () => {
  it('accepts a balanced entry and balances are exact sums of lines', async () => {
    const f = await fixture();
    await post(f, [
      { account: f.groceries, amount: 125_050n },
      { account: f.cash, amount: -125_050n },
    ]);
    expect(await balance(f.cash)).toBe(-125_050n);
    expect(await balance(f.groceries)).toBe(125_050n);
  });

  it('handles amounts beyond the float-safe range exactly', async () => {
    const f = await fixture();
    const big = 9_007_199_254_740_993n; // 2^53 + 1
    await post(f, [
      { account: f.bank, amount: big },
      { account: f.cash, amount: -big },
    ]);
    expect(await balance(f.bank)).toBe(big);
  });

  it('rejects an unbalanced entry at commit and persists nothing', async () => {
    const f = await fixture();
    const message = await pgError(
      post(f, [
        { account: f.groceries, amount: 100n },
        { account: f.cash, amount: -99n },
      ]),
    );
    expect(message).toMatch(/is not balanced/);
    const rows = await handle.db
      .select()
      .from(journalEntries)
      .where(eq(journalEntries.workspaceId, f.workspaceId));
    expect(rows).toHaveLength(0);
  });

  it('rejects entries with fewer than two lines, including none', async () => {
    const f = await fixture();
    expect(await pgError(post(f, [{ account: f.cash, amount: 0n }]))).toMatch(/nonzero|<> 0/);
    expect(await pgError(post(f, []))).toMatch(/at least two lines/);
    expect(await pgError(post(f, [{ account: f.cash, amount: 5n }]))).toMatch(/at least two/);
  });

  it('rejects mixing currencies within one entry', async () => {
    const f = await fixture();
    expect(
      await pgError(
        post(f, [
          { account: f.usd, amount: 100n, currency: 'USD' },
          { account: f.cash, amount: -100n },
        ]),
      ),
    ).toMatch(/mixes currencies/);
    // Line currency says BDT but the account is USD: still rejected.
    expect(
      await pgError(
        post(f, [
          { account: f.usd, amount: 100n },
          { account: f.cash, amount: -100n },
        ]),
      ),
    ).toMatch(/mixes currencies/);
  });

  it('rejects lines that point at another workspace’s account', async () => {
    const a = await fixture();
    const b = await fixture();
    expect(
      await pgError(
        post(a, [
          { account: b.groceries, amount: 100n },
          { account: a.cash, amount: -100n },
        ]),
      ),
    ).toMatch(/journal_lines_account_fk|foreign key/);
  });

  it('never updates, deletes, adds to or truncates posted lines', async () => {
    const f = await fixture();
    const entryId = await post(f, [
      { account: f.groceries, amount: 500n },
      { account: f.cash, amount: -500n },
    ]);
    expect(
      await pgError(
        handle.db
          .update(journalLines)
          .set({ amount: 600n })
          .where(eq(journalLines.entryId, entryId)),
      ),
    ).toMatch(/immutable/);
    expect(
      await pgError(handle.db.delete(journalLines).where(eq(journalLines.entryId, entryId))),
    ).toMatch(/immutable/);
    // Even a balanced pair cannot be appended to an existing entry.
    expect(
      await pgError(
        handle.db.insert(journalLines).values([
          {
            workspaceId: f.workspaceId,
            entryId,
            lineNo: 3,
            ledgerAccountId: f.bank,
            amount: 1n,
            currency: 'BDT',
          },
          {
            workspaceId: f.workspaceId,
            entryId,
            lineNo: 4,
            ledgerAccountId: f.cash,
            amount: -1n,
            currency: 'BDT',
          },
        ]),
      ),
    ).toMatch(/cannot be added to an existing journal entry/);
    expect(await pgError(handle.db.execute(sql`truncate journal_lines`))).toMatch(
      /cannot be truncated/,
    );
    expect(await balance(f.groceries)).toBe(500n);
  });

  it('keeps financial fields of posted entries immutable but allows descriptive edits', async () => {
    const f = await fixture();
    const entryId = await post(f, [
      { account: f.groceries, amount: 500n },
      { account: f.cash, amount: -500n },
    ]);
    const where = eq(journalEntries.id, entryId);
    expect(
      await pgError(handle.db.update(journalEntries).set({ entryDate: '2026-01-01' }).where(where)),
    ).toMatch(/immutable/);
    expect(
      await pgError(handle.db.update(journalEntries).set({ kind: 'income' }).where(where)),
    ).toMatch(/immutable/);
    await handle.db
      .update(journalEntries)
      .set({ description: 'Shwapno', note: 'weekly shop' })
      .where(where);
    expect(await pgError(handle.db.delete(journalEntries).where(where))).toMatch(
      /reversal instead/,
    );
    expect(await pgError(handle.db.execute(sql`truncate journal_entries cascade`))).toMatch(
      /cannot be truncated/,
    );
  });

  it('lets status move posted → reversed once, never back', async () => {
    const f = await fixture();
    const entryId = await post(f, [
      { account: f.groceries, amount: 500n },
      { account: f.cash, amount: -500n },
    ]);
    const where = eq(journalEntries.id, entryId);
    await handle.db.update(journalEntries).set({ status: 'reversed' }).where(where);
    expect(
      await pgError(handle.db.update(journalEntries).set({ status: 'posted' }).where(where)),
    ).toMatch(/posted to reversed/);
  });

  it('links reversals and allows only one reversal per entry', async () => {
    const f = await fixture();
    const original = await post(f, [
      { account: f.groceries, amount: 500n },
      { account: f.cash, amount: -500n },
    ]);
    const mirror = [
      { account: f.groceries, amount: -500n },
      { account: f.cash, amount: 500n },
    ];
    expect(await pgError(post(f, mirror, { kind: 'reversal' }))).toMatch(/reversal_link/);
    await post(f, mirror, { kind: 'reversal', reversesEntryId: original });
    expect(await pgError(post(f, mirror, { kind: 'reversal', reversesEntryId: original }))).toMatch(
      /one_reversal|duplicate key/,
    );
    expect(await balance(f.cash)).toBe(0n);
  });

  it('fixes the type and currency of an account once it has history', async () => {
    const f = await fixture();
    await post(f, [
      { account: f.groceries, amount: 500n },
      { account: f.cash, amount: -500n },
    ]);
    expect(
      await pgError(
        handle.db
          .update(ledgerAccounts)
          .set({ currency: 'USD' })
          .where(eq(ledgerAccounts.id, f.cash)),
      ),
    ).toMatch(/cannot change/);
    await handle.db
      .update(ledgerAccounts)
      .set({ name: 'Wallet' })
      .where(eq(ledgerAccounts.id, f.cash));
  });

  it('erases ledger history only inside an explicit erasure transaction', async () => {
    const f = await fixture();
    await post(f, [
      { account: f.groceries, amount: 500n },
      { account: f.cash, amount: -500n },
    ]);
    const deleteWorkspace = (tx: Database) =>
      tx.delete(workspaces).where(eq(workspaces.id, f.workspaceId));
    expect(await pgError(handle.db.transaction(deleteWorkspace))).toMatch(/cannot be deleted/);
    await handle.db.transaction(async (tx) => {
      await tx.execute(sql`SET LOCAL ajkerhisab.erasure = 'on'`);
      await deleteWorkspace(tx);
    });
    expect(await balance(f.cash)).toBe(0n);
    // The setting is transaction-local: the next transaction is protected again.
    const g = await fixture();
    await post(g, [
      { account: g.groceries, amount: 1n },
      { account: g.cash, amount: -1n },
    ]);
    expect(
      await pgError(
        handle.db.delete(journalLines).where(eq(journalLines.workspaceId, g.workspaceId)),
      ),
    ).toMatch(/immutable/);
  });
});
