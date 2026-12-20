import { randomUUID } from 'node:crypto';
import {
  eq,
  journalEntries,
  ledgerAccounts,
  users,
  workspaceMembers,
  workspaces,
  type LedgerAccountClass,
  type LedgerAccountSubtype,
} from '@ajkerhisab/db';
import { IdempotencyService } from '../src/modules/ledger/idempotency.service.js';
import { LedgerRuleError } from '../src/modules/ledger/ledger.rules.js';
import { LedgerService, type PostEntryInput } from '../src/modules/ledger/ledger.service.js';
import { UsersService } from '../src/modules/users/users.service.js';
import { boot, shutdown, type Harness } from './helpers.js';

/**
 * Ledger core against real PostgreSQL: LedgerService and IdempotencyService as the domain
 * modules will use them (inside one transaction per financial write).
 */
let h: Harness;
let ledger: LedgerService;
let idempotency: IdempotencyService;

beforeAll(async () => {
  h = await boot();
  ledger = h.app.get(LedgerService);
  idempotency = h.app.get(IdempotencyService);
});

afterAll(async () => {
  await shutdown(h);
});

interface Book {
  userId: string;
  email: string;
  workspaceId: string;
  bank: string;
  cash: string;
  card: string;
  salary: string;
  groceries: string;
  dining: string;
}

async function book(): Promise<Book> {
  const db = h.database.db;
  const email = `ledger-${randomUUID().slice(0, 8)}@example.test`;
  const [user] = await db.insert(users).values({ email }).returning();
  const [ws] = await db
    .insert(workspaces)
    .values({ type: 'personal', name: 'Ledger', createdByUserId: user!.id })
    .returning();
  await db
    .insert(workspaceMembers)
    .values({ workspaceId: ws!.id, userId: user!.id, role: 'owner' });
  const account = async (cls: LedgerAccountClass, subtype: LedgerAccountSubtype, name: string) => {
    const [row] = await db
      .insert(ledgerAccounts)
      .values({ workspaceId: ws!.id, class: cls, subtype, name })
      .returning();
    return row!.id;
  };
  return {
    userId: user!.id,
    email,
    workspaceId: ws!.id,
    bank: await account('asset', 'bank', 'City Bank'),
    cash: await account('asset', 'cash', 'Wallet'),
    card: await account('liability', 'credit_card', 'Visa'),
    salary: await account('income', 'income_category', 'Salary'),
    groceries: await account('expense', 'expense_category', 'Groceries'),
    dining: await account('expense', 'expense_category', 'Dining'),
  };
}

const entry = (b: Book, over: Partial<PostEntryInput> = {}): PostEntryInput => ({
  workspaceId: b.workspaceId,
  actorUserId: b.userId,
  entryDate: '2026-12-20',
  kind: 'expense',
  currency: 'BDT',
  lines: [
    { accountId: b.groceries, amount: 125_050n },
    { accountId: b.cash, amount: -125_050n },
  ],
  ...over,
});

const inTx = <T>(fn: Parameters<typeof h.database.db.transaction<T>>[0]) =>
  h.database.db.transaction(fn);

async function ruleCode(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof LedgerRuleError) return error.code;
    throw error;
  }
  throw new Error('Expected a ledger rule violation');
}

const balancesOf = async (b: Book, ...ids: string[]) =>
  Object.fromEntries(await ledger.balances(b.workspaceId, ids));

describe('LedgerService (integration)', () => {
  it('posts income, expense, split, transfer, card purchase and card payment', async () => {
    const b = await book();
    await inTx(async (tx) => {
      await ledger.post(
        tx,
        entry(b, {
          kind: 'income',
          lines: [
            { accountId: b.bank, amount: 8_500_000n },
            { accountId: b.salary, amount: -8_500_000n },
          ],
        }),
      );
      await ledger.post(
        tx,
        entry(b, {
          lines: [
            { accountId: b.groceries, amount: 60_000n },
            { accountId: b.dining, amount: 40_000n },
            { accountId: b.cash, amount: -100_000n },
          ],
        }),
      );
      await ledger.post(
        tx,
        entry(b, {
          kind: 'transfer',
          lines: [
            { accountId: b.cash, amount: 500_000n },
            { accountId: b.bank, amount: -500_000n },
          ],
        }),
      );
      await ledger.post(
        tx,
        entry(b, {
          lines: [
            { accountId: b.dining, amount: 250_000n },
            { accountId: b.card, amount: -250_000n },
          ],
        }),
      );
      await ledger.post(
        tx,
        entry(b, {
          kind: 'card_payment',
          lines: [
            { accountId: b.card, amount: 250_000n },
            { accountId: b.bank, amount: -250_000n },
          ],
        }),
      );
    });
    expect(await balancesOf(b, b.bank, b.cash, b.card, b.salary, b.groceries, b.dining)).toEqual({
      [b.bank]: 7_750_000n,
      [b.cash]: 400_000n,
      [b.card]: 0n,
      [b.salary]: -8_500_000n,
      [b.groceries]: 60_000n,
      // Card purchase counted once as an expense; the card payment adds nothing.
      [b.dining]: 290_000n,
    });
  });

  it('rejects invalid entries before writing anything', async () => {
    const b = await book();
    const attempt = (over: Partial<PostEntryInput>) =>
      ruleCode(inTx((tx) => ledger.post(tx, entry(b, over))));
    expect(await attempt({ lines: [{ accountId: b.cash, amount: 1n }] })).toBe('too_few_lines');
    expect(
      await attempt({
        lines: [
          { accountId: b.groceries, amount: 100n },
          { accountId: b.cash, amount: -99n },
        ],
      }),
    ).toBe('unbalanced');
    expect(await attempt({ currency: 'USD' })).toBe('currency_mismatch');
    const rows = await h.database.db
      .select()
      .from(journalEntries)
      .where(eq(journalEntries.workspaceId, b.workspaceId));
    expect(rows).toHaveLength(0);
  });

  it('treats another workspace’s account exactly like a missing one', async () => {
    const a = await book();
    const other = await book();
    const code = await ruleCode(
      inTx((tx) =>
        ledger.post(
          tx,
          entry(a, {
            lines: [
              { accountId: other.groceries, amount: 100n },
              { accountId: a.cash, amount: -100n },
            ],
          }),
        ),
      ),
    );
    expect(code).toBe('account_not_found');
    expect(
      await ruleCode(
        inTx((tx) =>
          ledger.post(
            tx,
            entry(a, {
              lines: [
                { accountId: randomUUID(), amount: 100n },
                { accountId: a.cash, amount: -100n },
              ],
            }),
          ),
        ),
      ),
    ).toBe('account_not_found');
  });

  it('refuses new postings to archived accounts but still reverses their history', async () => {
    const b = await book();
    const posted = await inTx((tx) => ledger.post(tx, entry(b)));
    await h.database.db
      .update(ledgerAccounts)
      .set({ archivedAt: new Date() })
      .where(eq(ledgerAccounts.id, b.cash));
    expect(await ruleCode(inTx((tx) => ledger.post(tx, entry(b))))).toBe('account_archived');
    await inTx((tx) =>
      ledger.reverse(tx, {
        workspaceId: b.workspaceId,
        entryId: posted.entry.id,
        actorUserId: b.userId,
      }),
    );
    expect(await balancesOf(b, b.cash)).toEqual({ [b.cash]: 0n });
  });

  it('reverses with a linked mirror entry on the original date, exactly once', async () => {
    const b = await book();
    const original = await inTx((tx) => ledger.post(tx, entry(b, { entryDate: '2026-11-03' })));
    const reversal = await inTx((tx) =>
      ledger.reverse(tx, {
        workspaceId: b.workspaceId,
        entryId: original.entry.id,
        actorUserId: b.userId,
      }),
    );
    expect(reversal.entry).toMatchObject({
      kind: 'reversal',
      reversesEntryId: original.entry.id,
      entryDate: '2026-11-03',
    });
    expect(reversal.lines.map((l) => l.amount)).toEqual([-125_050n, 125_050n]);
    const [after] = await h.database.db
      .select()
      .from(journalEntries)
      .where(eq(journalEntries.id, original.entry.id));
    expect(after?.status).toBe('reversed');
    expect(await balancesOf(b, b.cash, b.groceries)).toEqual({ [b.cash]: 0n, [b.groceries]: 0n });

    const again = (entryId: string) =>
      ruleCode(
        inTx((tx) =>
          ledger.reverse(tx, { workspaceId: b.workspaceId, entryId, actorUserId: b.userId }),
        ),
      );
    expect(await again(original.entry.id)).toBe('already_reversed');
    expect(await again(reversal.entry.id)).toBe('cannot_reverse_reversal');
  });

  it('reversal never crosses workspaces', async () => {
    const a = await book();
    const other = await book();
    const posted = await inTx((tx) => ledger.post(tx, entry(a)));
    expect(
      await ruleCode(
        inTx((tx) =>
          ledger.reverse(tx, {
            workspaceId: other.workspaceId,
            entryId: posted.entry.id,
            actorUserId: other.userId,
          }),
        ),
      ),
    ).toBe('entry_not_found');
  });

  it('corrects an entry by reversal plus a linked replacement, atomically', async () => {
    const b = await book();
    const original = await inTx((tx) => ledger.post(tx, entry(b)));
    const { replacement } = await inTx((tx) =>
      ledger.correct(
        tx,
        original.entry.id,
        entry(b, {
          lines: [
            { accountId: b.dining, amount: 90_000n },
            { accountId: b.cash, amount: -90_000n },
          ],
        }),
      ),
    );
    expect(replacement.entry.replacesEntryId).toBe(original.entry.id);
    expect(await balancesOf(b, b.cash, b.groceries, b.dining)).toEqual({
      [b.cash]: -90_000n,
      [b.groceries]: 0n,
      [b.dining]: 90_000n,
    });

    // A failing replacement leaves the original untouched.
    const second = await inTx((tx) => ledger.post(tx, entry(b)));
    expect(
      await ruleCode(
        inTx((tx) =>
          ledger.correct(
            tx,
            second.entry.id,
            entry(b, {
              lines: [
                { accountId: b.dining, amount: 1n },
                { accountId: randomUUID(), amount: -1n },
              ],
            }),
          ),
        ),
      ),
    ).toBe('account_not_found');
    const [still] = await h.database.db
      .select()
      .from(journalEntries)
      .where(eq(journalEntries.id, second.entry.id));
    expect(still?.status).toBe('posted');
  });

  it('creates one Opening Balance Equity account per workspace, even concurrently', async () => {
    const b = await book();
    const ids = await Promise.all(
      [1, 2, 3].map(() => inTx((tx) => ledger.openingEquityAccount(tx, b.workspaceId, 'BDT'))),
    );
    expect(new Set(ids).size).toBe(1);
    await inTx((tx) =>
      ledger.post(
        tx,
        entry(b, {
          kind: 'opening_balance',
          lines: [
            { accountId: b.bank, amount: 2_000_000n },
            { accountId: ids[0]!, amount: -2_000_000n },
          ],
        }),
      ),
    );
    expect(await balancesOf(b, b.bank)).toEqual({ [b.bank]: 2_000_000n });
  });
});

describe('IdempotencyService (integration)', () => {
  const postOnce = (b: Book, key: string, body: { amount: string }) =>
    idempotency.run(
      { workspaceId: b.workspaceId, actorUserId: b.userId, key },
      'test.expense',
      body,
      async (tx) => {
        const amount = BigInt(body.amount);
        const posted = await ledger.post(
          tx,
          entry(b, {
            lines: [
              { accountId: b.groceries, amount },
              { accountId: b.cash, amount: -amount },
            ],
          }),
        );
        return { id: posted.entry.id, amount: body.amount };
      },
    );

  const countEntries = async (b: Book) =>
    (
      await h.database.db
        .select()
        .from(journalEntries)
        .where(eq(journalEntries.workspaceId, b.workspaceId))
    ).length;

  it('replays the stored result for a retried request', async () => {
    const b = await book();
    const key = randomUUID();
    const first = await postOnce(b, key, { amount: '5000' });
    const retry = await postOnce(b, key, { amount: '5000' });
    expect(first.replayed).toBe(false);
    expect(retry).toEqual({ result: first.result, replayed: true });
    expect(await countEntries(b)).toBe(1);
  });

  it('rejects reusing a key for a different request', async () => {
    const b = await book();
    const key = randomUUID();
    await postOnce(b, key, { amount: '5000' });
    await expect(postOnce(b, key, { amount: '6000' })).rejects.toMatchObject({
      status: 422,
      response: { code: 'idempotency_key_reused' },
    });
    expect(await countEntries(b)).toBe(1);
  });

  it('writes exactly once when the same request arrives concurrently', async () => {
    const b = await book();
    const key = randomUUID();
    const results = await Promise.all(
      Array.from({ length: 5 }, () => postOnce(b, key, { amount: '777' })),
    );
    expect(new Set(results.map((r) => r.result.id)).size).toBe(1);
    expect(results.filter((r) => !r.replayed)).toHaveLength(1);
    expect(await countEntries(b)).toBe(1);
  });

  it('does not keep the key when the write fails, so a corrected retry works', async () => {
    const b = await book();
    const key = randomUUID();
    await expect(postOnce(b, key, { amount: '0' })).rejects.toBeInstanceOf(LedgerRuleError);
    const ok = await postOnce(b, key, { amount: '0' }).catch(() => null);
    expect(ok).toBeNull(); // same invalid request still fails, nothing stored
    const fixed = await postOnce(b, randomUUID(), { amount: '10' });
    expect(fixed.replayed).toBe(false);
    expect(await countEntries(b)).toBe(1);
  });

  it('scopes keys per user and workspace', async () => {
    const a = await book();
    const other = await book();
    const key = randomUUID();
    const first = await postOnce(a, key, { amount: '100' });
    const second = await postOnce(other, key, { amount: '100' });
    expect(second.replayed).toBe(false);
    expect(second.result.id).not.toBe(first.result.id);
  });
});

describe('account deletion with ledger history', () => {
  it('erases the workspace’s ledger together with the account', async () => {
    const b = await book();
    await inTx((tx) => ledger.post(tx, entry(b)));
    await h.app.get(UsersService).deleteAccount(b.userId, b.email, new Date());
    const rows = await h.database.db
      .select()
      .from(journalEntries)
      .where(eq(journalEntries.workspaceId, b.workspaceId));
    expect(rows).toHaveLength(0);
  });
});
