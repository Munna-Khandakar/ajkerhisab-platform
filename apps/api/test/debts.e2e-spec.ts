import { randomUUID } from 'node:crypto';
import type {
  Category,
  Debt,
  DebtList,
  DebtMovementList,
  FinancialSummary,
  RepayDebtResult,
} from '@ajkerhisab/contracts';
import { auditEvents, eq, sql, workspaceMembers } from '@ajkerhisab/db';
import { addDays, todayInDhaka } from '../src/common/dates.js';
import { boot, onboardedUser, ORIGIN, shutdown, signIn, type Harness } from './helpers.js';

/** Money borrowed and lent (FR-DEBT-*) over real HTTP, checked against the ledger. */
let h: Harness;

beforeAll(async () => {
  h = await boot();
});

afterAll(async () => {
  await shutdown(h);
});

type User = Awaited<ReturnType<typeof onboardedUser>>;

const as = (u: { cookie: string }) => ({
  get: (path: string) => h.http.get(path).set('Cookie', u.cookie).set('Origin', ORIGIN),
  post: (path: string, body: unknown, key: string | null = randomUUID()) => {
    const req = h.http.post(path).set('Cookie', u.cookie).set('Origin', ORIGIN);
    return (key ? req.set('Idempotency-Key', key) : req).send(body as object);
  },
  patch: (path: string, body: unknown) =>
    h.http
      .patch(path)
      .set('Cookie', u.cookie)
      .set('Origin', ORIGIN)
      .send(body as object),
});

const base = (u: User) => `/v1/workspaces/${u.workspaceId}`;
const today = todayInDhaka();
const lastWeek = addDays(today, -7);

async function setup() {
  const user = await onboardedUser(h);
  const account = async (body: Record<string, unknown>) =>
    (
      await as(user)
        .post(`${base(user)}/accounts`, { openingDate: '2025-01-01', ...body })
        .expect(201)
    ).body as { id: string };
  const bank = await account({ name: 'Bank', type: 'bank', openingBalance: '10000000' });
  const cash = await account({ name: 'Cash', type: 'cash', openingBalance: '500000' });
  const card = await account({ name: 'Card', type: 'credit_card' });
  const cats: Category[] = (
    await as(user)
      .get(`${base(user)}/categories`)
      .expect(200)
  ).body.categories;
  const interest = cats.find((c) => c.defaultKey === 'interest')!;
  const otherIncome = cats.find((c) => c.defaultKey === 'other_income')!;
  const salary = cats.find((c) => c.defaultKey === 'salary')!;
  return { user, bank, cash, card, interest, otherIncome, salary };
}

type Setup = Awaited<ReturnType<typeof setup>>;

const borrow = (s: Setup, extra: Record<string, unknown> = {}) =>
  as(s.user).post(`${base(s.user)}/debts`, {
    direction: 'borrowed',
    name: 'Loan from Karim',
    counterparty: 'Karim',
    amount: '5000000',
    opening: 'moved',
    accountId: s.bank.id,
    startDate: lastWeek,
    dueDate: addDays(today, 90),
    ...extra,
  });

const repay = (s: Setup, id: string, body: Record<string, unknown>, key = randomUUID()) =>
  as(s.user).post(
    `${base(s.user)}/debts/${id}/repay`,
    { accountId: s.bank.id, date: today, ...body },
    key,
  );

const summary = async (s: Setup) =>
  (
    await as(s.user)
      .get(`${base(s.user)}/summary`)
      .expect(200)
  ).body as FinancialSummary;

const balanceOf = async (s: Setup, id: string) =>
  (
    await as(s.user)
      .get(`${base(s.user)}/accounts/${id}`)
      .expect(200)
  ).body.balance as string;

const getDebt = async (s: Setup, id: string) =>
  (
    await as(s.user)
      .get(`${base(s.user)}/debts/${id}`)
      .expect(200)
  ).body as Debt;

describe('borrowing', () => {
  it('moves principal without income or expense, and posts interest as an expense', async () => {
    const s = await setup();
    const before = await summary(s);
    const debt = (await borrow(s).expect(201)).body as Debt;
    expect(debt).toMatchObject({
      direction: 'borrowed',
      principal: '5000000',
      outstanding: '5000000',
      repaid: '0',
      status: 'open',
      opening: 'moved',
    });
    expect(await balanceOf(s, s.bank.id)).toBe('15000000');
    const opened = await summary(s);
    expect(opened.income).toBe(before.income);
    expect(opened.expenses).toBe(before.expenses);
    expect(BigInt(opened.balances.liabilities) - BigInt(before.balances.liabilities)).toBe(
      5_000_000n,
    );
    expect(opened.balances.netWorth).toBe(before.balances.netWorth);

    // Principal 20,000 + interest 1,500: only the interest is an expense.
    const paid = (await repay(s, debt.id, { principal: '2000000', interest: '150000' }).expect(201))
      .body as RepayDebtResult;
    expect(paid.debt).toMatchObject({
      outstanding: '3000000',
      repaid: '2000000',
      interest: '150000',
      status: 'open',
    });
    expect(await balanceOf(s, s.bank.id)).toBe('12850000');
    const repaid = await summary(s);
    expect(BigInt(repaid.expenses) - BigInt(opened.expenses)).toBe(150_000n);
    expect(repaid.income).toBe(opened.income);

    const over = await repay(s, debt.id, { principal: '3000001' }).expect(422);
    expect(over.body.code).toBe('exceeds_outstanding');
    const settled = (await repay(s, debt.id, { principal: '3000000' }).expect(201))
      .body as RepayDebtResult;
    expect(settled.debt).toMatchObject({ outstanding: '0', status: 'settled' });

    const { movements } = (
      await as(s.user)
        .get(`${base(s.user)}/debts/${debt.id}/movements`)
        .expect(200)
    ).body as DebtMovementList;
    expect(movements.map((m) => [m.kind, m.principal, m.interest, m.accountId])).toEqual(
      expect.arrayContaining([
        ['opening', '5000000', '0', s.bank.id],
        ['repayment', '2000000', '150000', s.bank.id],
        ['repayment', '3000000', '0', s.bank.id],
      ]),
    );
    expect(movements.find((m) => m.interest === '150000')!.interestCategoryId).toBe(s.interest.id);
  });

  it('records an existing debt without moving money, and hides debt accounts from Accounts', async () => {
    const s = await setup();
    const before = await summary(s);
    const debt = (
      await borrow(s, { opening: 'existing', accountId: undefined, amount: '1200000' }).expect(201)
    ).body as Debt;
    expect(debt.opening).toBe('existing');
    expect(await balanceOf(s, s.bank.id)).toBe('10000000');
    const after = await summary(s);
    expect(after.balances.liquid).toBe(before.balances.liquid);
    expect(BigInt(before.balances.netWorth) - BigInt(after.balances.netWorth)).toBe(1_200_000n);

    const accounts = (
      await as(s.user)
        .get(`${base(s.user)}/accounts`)
        .expect(200)
    ).body;
    expect(accounts.accounts.map((a: { name: string }) => a.name).sort()).toEqual([
      'Bank',
      'Card',
      'Cash',
    ]);
    expect(accounts.summary.liabilities).toBe('1200000');

    await borrow(s, { opening: 'existing' }).expect(400);
    await borrow(s, { opening: 'moved', accountId: undefined }).expect(400);
  });
});

describe('lending', () => {
  it('collects principal and posts interest received as income', async () => {
    const s = await setup();
    const lend = (
      await borrow(s, {
        direction: 'lent',
        name: 'Lent to Rina',
        counterparty: 'Rina',
        amount: '300000',
        accountId: s.cash.id,
        dueDate: null,
      }).expect(201)
    ).body as Debt;
    expect(await balanceOf(s, s.cash.id)).toBe('200000');
    const before = await summary(s);

    const collected = (
      await repay(s, lend.id, {
        principal: '100000',
        interest: '5000',
        accountId: s.cash.id,
      }).expect(201)
    ).body as RepayDebtResult;
    expect(collected.debt).toMatchObject({
      outstanding: '200000',
      repaid: '100000',
      interest: '5000',
    });
    expect(await balanceOf(s, s.cash.id)).toBe('305000');
    const after = await summary(s);
    expect(BigInt(after.income) - BigInt(before.income)).toBe(5_000n);
    expect(after.expenses).toBe(before.expenses);

    // A chosen income category; an expense category is refused.
    await repay(s, lend.id, {
      interest: '1000',
      interestCategoryId: s.salary.id,
      accountId: s.cash.id,
    }).expect(201);
    const wrong = await repay(s, lend.id, {
      interest: '1000',
      interestCategoryId: s.interest.id,
      accountId: s.cash.id,
    }).expect(400);
    expect(wrong.body.code).toBe('category_kind_mismatch');
    const movements = (
      await as(s.user)
        .get(`${base(s.user)}/debts/${lend.id}/movements`)
        .expect(200)
    ).body as DebtMovementList;
    expect(movements.movements.map((m) => m.interestCategoryId)).toEqual(
      expect.arrayContaining([s.otherIncome.id, s.salary.id]),
    );
  });
});

describe('corrections', () => {
  it('reverses a repayment, and cancels a debt only without repayments', async () => {
    const s = await setup();
    const debt = (await borrow(s).expect(201)).body as Debt;
    const paid = (await repay(s, debt.id, { principal: '1000000', interest: '50000' }).expect(201))
      .body as RepayDebtResult;
    const before = await summary(s);

    const cancelBlocked = await as(s.user)
      .post(`${base(s.user)}/debts/${debt.id}/cancel`, {})
      .expect(409);
    expect(cancelBlocked.body.code).toBe('debt_has_repayments');

    const reversed = (
      await as(s.user)
        .post(`${base(s.user)}/debts/${debt.id}/repayments/${paid.entryId}/reverse`, {})
        .expect(200)
    ).body as Debt;
    expect(reversed).toMatchObject({ outstanding: '5000000', repaid: '0', interest: '0' });
    expect(BigInt(before.expenses) - BigInt((await summary(s)).expenses)).toBe(50_000n);
    await as(s.user)
      .post(`${base(s.user)}/debts/${debt.id}/repayments/${paid.entryId}/reverse`, {})
      .expect(422);

    const { movements } = (
      await as(s.user)
        .get(`${base(s.user)}/debts/${debt.id}/movements`)
        .expect(200)
    ).body as DebtMovementList;
    const opening = movements.find((m) => m.kind === 'opening')!;
    expect(movements.find((m) => m.kind === 'repayment')!.status).toBe('reversed');
    const openingReverse = await as(s.user)
      .post(`${base(s.user)}/debts/${debt.id}/repayments/${opening.id}/reverse`, {})
      .expect(409);
    expect(openingReverse.body.code).toBe('opening_not_reversible');

    const cancelled = (
      await as(s.user)
        .post(`${base(s.user)}/debts/${debt.id}/cancel`, {})
        .expect(200)
    ).body as Debt;
    expect(cancelled).toMatchObject({ status: 'cancelled', outstanding: '0' });
    expect(await balanceOf(s, s.bank.id)).toBe('10000000');
    expect((await repay(s, debt.id, { principal: '1000' }).expect(422)).body.code).toBe(
      'debt_cancelled',
    );
    await as(s.user)
      .patch(`${base(s.user)}/debts/${debt.id}`, { name: 'x' })
      .expect(422);
    await as(s.user)
      .post(`${base(s.user)}/debts/${debt.id}/cancel`, {})
      .expect(422);
  });

  it('never repays twice (key replay, race)', async () => {
    const s = await setup();
    const debt = (await borrow(s).expect(201)).body as Debt;
    const key = randomUUID();
    const a = (await repay(s, debt.id, { principal: '1000000' }, key).expect(201))
      .body as RepayDebtResult;
    const b = (await repay(s, debt.id, { principal: '1000000' }, key).expect(201))
      .body as RepayDebtResult;
    expect(b.entryId).toBe(a.entryId);
    const results = await Promise.all(
      [1, 2, 3, 4].map(() => repay(s, debt.id, { principal: '3000000' })),
    );
    expect(results.map((r) => r.status).sort()).toEqual([201, 422, 422, 422]);
    expect((await getDebt(s, debt.id)).outstanding).toBe('1000000');
  });

  it('validates dates, accounts and details', async () => {
    const s = await setup();
    expect((await borrow(s, { startDate: addDays(today, 1) }).expect(400)).body.code).toBe(
      'future_date',
    );
    await borrow(s, { dueDate: addDays(lastWeek, -1) }).expect(400);
    expect((await borrow(s, { accountId: s.card.id }).expect(400)).body.code).toBe(
      'account_not_allowed',
    );
    const debt = (await borrow(s).expect(201)).body as Debt;
    expect(
      (await repay(s, debt.id, { principal: '1000', date: addDays(lastWeek, -1) }).expect(400)).body
        .code,
    ).toBe('before_start');
    await repay(s, debt.id, { principal: '0', interest: '0' }).expect(400);
    await repay(s, debt.id, { principal: '1000', date: addDays(today, 1) }).expect(400);
    await repay(s, debt.id, { principal: '1000', accountId: s.card.id }).expect(400);

    const edited = (
      await as(s.user)
        .patch(`${base(s.user)}/debts/${debt.id}`, {
          name: 'Family loan',
          counterparty: 'Uncle',
          dueDate: null,
        })
        .expect(200)
    ).body as Debt;
    expect(edited).toMatchObject({ name: 'Family loan', counterparty: 'Uncle', dueDate: null });
    const overdue = (
      await as(s.user)
        .patch(`${base(s.user)}/debts/${debt.id}`, { dueDate: lastWeek })
        .expect(200)
    ).body as Debt;
    expect(overdue.status).toBe('overdue');
    await as(s.user)
      .patch(`${base(s.user)}/debts/${debt.id}`, { dueDate: addDays(lastWeek, -1) })
      .expect(400);
    await as(s.user)
      .patch(`${base(s.user)}/debts/${debt.id}`, {})
      .expect(400);
  });

  it('lists open debts by due date with totals, and closed ones on request; audits without amounts', async () => {
    const s = await setup();
    const late = (await borrow(s, { name: 'Late', dueDate: null }).expect(201)).body as Debt;
    const soon = (
      await borrow(s, {
        name: 'Soon',
        startDate: addDays(today, -30),
        dueDate: addDays(today, -1),
      }).expect(201)
    ).body as Debt;
    const lent = (
      await borrow(s, {
        direction: 'lent',
        name: 'Lent',
        amount: '200000',
        dueDate: addDays(today, 10),
      }).expect(201)
    ).body as Debt;
    const done = (await borrow(s, { name: 'Done', amount: '1000' }).expect(201)).body as Debt;
    await repay(s, done.id, { principal: '1000' }).expect(201);

    const list = (
      await as(s.user)
        .get(`${base(s.user)}/debts`)
        .expect(200)
    ).body as DebtList;
    expect(list.debts.map((d) => d.id)).toEqual([soon.id, lent.id, late.id]);
    expect(list.debts[0]!.status).toBe('overdue');
    expect(list.summary).toMatchObject({
      borrowed: '10000000',
      borrowedCount: 2,
      lent: '200000',
      lentCount: 1,
      overdueCount: 1,
    });
    const borrowedOnly = (
      await as(s.user)
        .get(`${base(s.user)}/debts?direction=borrowed&includeClosed=true`)
        .expect(200)
    ).body as DebtList;
    expect(borrowedOnly.debts.map((d) => d.id)).toEqual([soon.id, late.id, done.id]);

    const audits = await h.database.db
      .select({ action: auditEvents.action, metadata: auditEvents.metadata })
      .from(auditEvents)
      .where(eq(auditEvents.targetId, done.id));
    expect(audits.map((a) => a.action).sort()).toEqual(['debt.created', 'debt.repaid']);
    expect(JSON.stringify(audits)).not.toMatch(/1000|Done|Karim/);

    const exported = (await as(s.user).get('/v1/me/export').expect(200)).body;
    const debts = exported.workspaces[0].planning.debts;
    expect(debts).toHaveLength(4);
    expect(debts.find((d: { id: string }) => d.id === done.id).entryIds).toHaveLength(2);
  });
});

describe('account deletion', () => {
  it('erases debts, their entries and ledger accounts together', async () => {
    const s = await setup();
    const debt = (await borrow(s).expect(201)).body as Debt;
    await repay(s, debt.id, { principal: '1000', interest: '100' }).expect(201);
    await h.http
      .delete('/v1/me')
      .set('Cookie', s.user.cookie)
      .set('Origin', ORIGIN)
      .send({ confirmEmail: s.user.email })
      .expect(204);
    const { rows } = await h.database.db.execute<{ n: number }>(
      sql`select (select count(*) from debts where workspace_id = ${s.user.workspaceId}::uuid)
               + (select count(*) from debt_entries where workspace_id = ${s.user.workspaceId}::uuid)
               + (select count(*) from journal_entries where workspace_id = ${s.user.workspaceId}::uuid)
               + (select count(*) from ledger_accounts where workspace_id = ${s.user.workspaceId}::uuid) as n`,
    );
    expect(Number(rows[0]!.n)).toBe(0);
  });
});

describe('authorization and isolation', () => {
  it('lets a viewer read debts but not change them', async () => {
    const s = await setup();
    const debt = (await borrow(s).expect(201)).body as Debt;
    const viewer = await signIn(h);
    const { rows } = await h.database.db.execute<{ id: string }>(
      sql`select id from users where email = ${viewer.email}`,
    );
    await h.database.db
      .insert(workspaceMembers)
      .values({ workspaceId: s.user.workspaceId, userId: rows[0]!.id, role: 'viewer' });
    const v = as(viewer);
    await v.get(`${base(s.user)}/debts`).expect(200);
    await v.get(`${base(s.user)}/debts/${debt.id}/movements`).expect(200);
    await v
      .post(`${base(s.user)}/debts`, {
        direction: 'lent',
        name: 'x',
        counterparty: 'y',
        amount: '100',
        opening: 'existing',
        startDate: today,
      })
      .expect(403);
    await v.patch(`${base(s.user)}/debts/${debt.id}`, { name: 'x' }).expect(403);
    await v
      .post(`${base(s.user)}/debts/${debt.id}/repay`, {
        principal: '100',
        accountId: s.bank.id,
        date: today,
      })
      .expect(403);
    await v.post(`${base(s.user)}/debts/${debt.id}/cancel`, {}).expect(403);
  });

  it('never leaks or accepts debts, accounts or categories across workspaces', async () => {
    const a = await setup();
    const b = await setup();
    const debt = (await borrow(a).expect(201)).body as Debt;
    const asB = as(b.user);
    await asB.get(`${base(a.user)}/debts`).expect(404);
    for (const ws of [base(a.user), base(b.user)]) {
      await asB.get(`${ws}/debts/${debt.id}`).expect(404);
      await asB.get(`${ws}/debts/${debt.id}/movements`).expect(404);
      await asB.patch(`${ws}/debts/${debt.id}`, { name: 'x' }).expect(404);
      await asB
        .post(`${ws}/debts/${debt.id}/repay`, {
          principal: '100',
          accountId: b.bank.id,
          date: today,
        })
        .expect(404);
      await asB.post(`${ws}/debts/${debt.id}/cancel`, {}).expect(404);
    }
    await borrow(b, { accountId: a.bank.id }).expect(404);
    await asB
      .post(`${base(a.user)}/debts`, {
        direction: 'borrowed',
        name: 'Loan from Karim',
        counterparty: 'Karim',
        amount: '5000000',
        opening: 'moved',
        accountId: a.bank.id,
        startDate: lastWeek,
      })
      .expect(404);
    const own = (await borrow(b).expect(201)).body as Debt;
    await repay(b, own.id, { principal: '100', accountId: a.bank.id }).expect(404);
    await repay(b, own.id, { interest: '100', interestCategoryId: a.interest.id }).expect(404);
    expect((await asB.get(`${base(b.user)}/debts`).expect(200)).body.debts).toHaveLength(1);

    // Reversing a repayment: never another workspace's, and never one of another debt.
    const aPaid = (await repay(a, debt.id, { principal: '1000' }).expect(201))
      .body as RepayDebtResult;
    const reverse = (ws: string, debtId: string, entryId: string) =>
      asB.post(`${ws}/debts/${debtId}/repayments/${entryId}/reverse`, {});
    await reverse(base(a.user), debt.id, aPaid.entryId).expect(404);
    await reverse(base(b.user), debt.id, aPaid.entryId).expect(404);
    await reverse(base(b.user), own.id, aPaid.entryId).expect(404);
    const second = (await borrow(b, { name: 'Second loan' }).expect(201)).body as Debt;
    const bPaid = (await repay(b, own.id, { principal: '100' }).expect(201))
      .body as RepayDebtResult;
    await reverse(base(b.user), second.id, bPaid.entryId).expect(404);
    expect((await getDebt(b, own.id)).repaid).toBe('100');
    expect((await getDebt(a, debt.id)).outstanding).toBe('4999000');
  });

  it('rejects writes without a trusted Origin (CSRF) or an Idempotency-Key', async () => {
    const s = await setup();
    await h.http
      .post(`${base(s.user)}/debts`)
      .set('Cookie', s.user.cookie)
      .set('Idempotency-Key', randomUUID())
      .send({})
      .expect(403);
    await borrow(s).expect(201);
    await as(s.user)
      .post(
        `${base(s.user)}/debts`,
        {
          direction: 'lent',
          name: 'x',
          counterparty: 'y',
          amount: '100',
          opening: 'existing',
          startDate: today,
        },
        null,
      )
      .expect(400);
  });
});
