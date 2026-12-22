import { randomUUID } from 'node:crypto';
import { eq, sql, users, workspaceMembers } from '@ajkerhisab/db';
import { seedScenarios } from '../src/dev/scenarios.js';
import { boot, ORIGIN, shutdown, signIn, type Harness } from './helpers.js';

/** Development scenarios (P3-16): created through the app's services, usable, consistent. */
let h: Harness;

beforeAll(async () => {
  h = await boot();
});

afterAll(async () => {
  await shutdown(h);
});

const get = (cookie: string, path: string) =>
  h.http.get(path).set('Cookie', cookie).set('Origin', ORIGIN).expect(200);

async function workspaceOf(email: string) {
  const [row] = await h.database.db
    .select({ id: workspaceMembers.workspaceId })
    .from(workspaceMembers)
    .innerJoin(users, eq(users.id, workspaceMembers.userId))
    .where(eq(users.email, email));
  return row!.id;
}

describe('development scenarios', () => {
  it('seeds a new user and a salaried employee once, both able to sign in', async () => {
    const tag = randomUUID().slice(0, 8);
    const results = await seedScenarios(h.app, { tag });
    expect(results.map((r) => [r.key, r.status])).toEqual([
      ['new-user', 'created'],
      ['salaried-employee', 'created'],
    ]);
    const [fresh, salaried] = results as [(typeof results)[0], (typeof results)[0]];
    expect(salaried.email).toBe(`salaried+${tag}@example.test`);
    // Five full months plus the current one so far.
    expect(salaried.transactions).toBeGreaterThan(120);

    // The new user: onboarded in Bangla, default categories, nothing else.
    const n = await signIn(h, fresh.email);
    const nws = await workspaceOf(fresh.email);
    expect((await get(n.cookie, '/v1/me')).body.user).toMatchObject({ locale: 'bn' });
    expect((await get(n.cookie, `/v1/workspaces/${nws}/accounts`)).body.accounts).toEqual([]);
    expect(
      (await get(n.cookie, `/v1/workspaces/${nws}/categories`)).body.categories.length,
    ).toBeGreaterThan(10);

    // The salaried employee: six accounts with sensible balances and every kind of record.
    const s = await signIn(h, salaried.email);
    const ws = await workspaceOf(salaried.email);
    const accounts = (await get(s.cookie, `/v1/workspaces/${ws}/accounts`)).body;
    expect(accounts.accounts).toHaveLength(6);
    for (const a of accounts.accounts as { type: string; balance: string }[]) {
      // Cash, bank, wallets and savings never go below zero; the card is paid each month.
      expect(BigInt(a.balance)).toBeGreaterThanOrEqual(0n);
    }
    expect(BigInt(accounts.summary.liquid)).toBeGreaterThan(0n);

    const list = (await get(s.cookie, `/v1/workspaces/${ws}/transactions?limit=100`)).body;
    const all: { kind: string; status: string; splits: unknown[]; tagIds: string[] }[] = [
      ...list.transactions,
    ];
    let cursor = list.nextCursor as string | null;
    while (cursor) {
      const page = (
        await get(s.cookie, `/v1/workspaces/${ws}/transactions?limit=100&cursor=${cursor}`)
      ).body;
      all.push(...page.transactions);
      cursor = page.nextCursor;
    }
    expect(all).toHaveLength(salaried.transactions);
    const kinds = new Set(all.map((t) => t.kind));
    for (const kind of ['income', 'expense', 'transfer', 'card_payment', 'refund']) {
      expect(kinds).toContain(kind);
    }
    expect(all.some((t) => t.status === 'reversed')).toBe(true);
    expect(all.some((t) => t.splits.length > 1)).toBe(true);
    expect(all.some((t) => t.tagIds.length > 0)).toBe(true);

    // The journal balances and the dashboard summary answers for the current month.
    const { rows } = await h.database.db.execute<{ total: string }>(
      sql`select coalesce(sum(amount), 0)::text as total from journal_lines
           where workspace_id = ${ws}::uuid`,
    );
    expect(rows[0]!.total).toBe('0');
    const summary = (await get(s.cookie, `/v1/workspaces/${ws}/summary`)).body;
    expect(summary.balances.liquid).toBe(accounts.summary.liquid);

    // Budgets: six this month (editable) and six in each earlier month (view-only); the
    // overall budget's spending is the month's expenses.
    expect(salaried.budgets).toBe(36);
    const budgets = (await get(s.cookie, `/v1/workspaces/${ws}/budgets`)).body;
    expect(budgets.editable).toBe(true);
    expect(budgets.budgets).toHaveLength(6);
    expect(budgets.previousMonthCount).toBe(6);
    expect(budgets.budgets[0]).toMatchObject({ categoryId: null, spent: summary.expenses });
    const month = summary.month as string;
    const [y, m] = month.split('-').map(Number) as [number, number];
    const previous = m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
    const past = (await get(s.cookie, `/v1/workspaces/${ws}/budgets?month=${previous}`)).body;
    expect(past.editable).toBe(false);
    expect(past.budgets).toHaveLength(6);

    // Savings goals: the emergency fund mirrors the DPS account exactly, so no shortfall.
    expect(salaried.goals).toBe(2);
    const goals = (await get(s.cookie, `/v1/workspaces/${ws}/goals`)).body;
    expect(goals.goals.map((g: { name: string }) => g.name).sort()).toEqual([
      'Emergency fund',
      'New laptop',
    ]);
    const dps = accounts.accounts.find((a: { type: string }) => a.type === 'savings');
    const emergency = goals.goals.find((g: { name: string }) => g.name === 'Emergency fund');
    expect(emergency).toMatchObject({
      linkedAccountId: dps.id,
      saved: dps.balance,
      linkedAccountShortfall: null,
      status: 'active',
    });
    expect(BigInt(emergency.monthlyPace)).toBeGreaterThan(0n);

    // Recurring: three monthly templates, none due yet (history already covers this month).
    expect(salaried.recurring).toBe(3);
    const recurring = (await get(s.cookie, `/v1/workspaces/${ws}/recurring`)).body;
    expect(recurring.templates.map((t: { name: string }) => t.name).sort()).toEqual([
      'House rent',
      'Music and video subscription',
      'Salary',
    ]);
    expect(recurring.templates.every((t: { due: boolean }) => !t.due)).toBe(true);
    expect(salaried.bills).toBe(2);
    expect(salaried.debts).toBe(2);
    const debts = (await get(s.cookie, `/v1/workspaces/${ws}/debts`)).body;
    expect(debts.summary).toMatchObject({ borrowed: '2500000', lent: '500000', overdueCount: 0 });
    const bills = (await get(s.cookie, `/v1/workspaces/${ws}/bills`)).body;
    expect(bills.bills.map((b: { name: string; status: string }) => [b.name, b.status])).toEqual(
      expect.arrayContaining([
        ['Electricity bill', 'upcoming'],
        ['Internet bill', 'upcoming'],
      ]),
    );

    // A second run leaves both alone.
    const again = await seedScenarios(h.app, { tag });
    expect(again.map((r) => r.status)).toEqual(['exists', 'exists']);
    const count = await h.database.db.execute<{ n: string }>(
      sql`select count(*)::text as n from journal_entries
           where workspace_id = ${ws}::uuid
             and kind not in ('reversal', 'opening_balance', 'debt_open', 'debt_repayment')`,
    );
    expect(Number(count.rows[0]!.n)).toBe(salaried.transactions);
    // Two debts opened, one repayment: debt entries, not transactions.
    const debtEntries = await h.database.db.execute<{ n: string }>(
      sql`select count(*)::text as n from journal_entries
           where workspace_id = ${ws}::uuid and kind in ('debt_open', 'debt_repayment')`,
    );
    expect(Number(debtEntries.rows[0]!.n)).toBe(3);
  }, 120_000);
});
