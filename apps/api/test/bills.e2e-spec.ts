import { randomUUID } from 'node:crypto';
import type {
  Bill,
  BillList,
  BillPaymentList,
  Category,
  PayBillResult,
} from '@ajkerhisab/contracts';
import { auditEvents, eq, sql, workspaceMembers } from '@ajkerhisab/db';
import { addDays, shiftMonth, todayInDhaka } from '../src/common/dates.js';
import {
  boot,
  legacyOtherLiability,
  onboardedUser,
  ORIGIN,
  shutdown,
  signIn,
  type Harness,
} from './helpers.js';

/** Bills and subscriptions (FR-BILL-*) over real HTTP. */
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
  post: (path: string, body: unknown, key: string | null = null) => {
    const req = h.http.post(path).set('Cookie', u.cookie).set('Origin', ORIGIN);
    return (key ? req.set('Idempotency-Key', key) : req).send(body as object);
  },
  patch: (path: string, body: unknown, key: string | null = null) => {
    const req = h.http.patch(path).set('Cookie', u.cookie).set('Origin', ORIGIN);
    return (key ? req.set('Idempotency-Key', key) : req).send(body as object);
  },
  delete: (path: string) => h.http.delete(path).set('Cookie', u.cookie).set('Origin', ORIGIN),
});

const base = (u: User) => `/v1/workspaces/${u.workspaceId}`;
const today = todayInDhaka();
const thisMonth = today.slice(0, 7);
/** The latest 31 January up to today (within the allowed year back): a month-end anchor. */
const janYear = Number(today.slice(0, 4)) - (today < `${today.slice(0, 4)}-01-31` ? 1 : 0);
const leap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;

async function setup() {
  const user = await onboardedUser(h);
  const account = async (body: Record<string, unknown>) =>
    (
      await as(user)
        .post(`${base(user)}/accounts`, { openingDate: '2025-01-01', ...body }, randomUUID())
        .expect(201)
    ).body as { id: string };
  const bank = await account({ name: 'Bank', type: 'bank', openingBalance: '10000000' });
  const card = await account({ name: 'Card', type: 'credit_card' });
  const loan = await legacyOtherLiability(h, user);
  const cats: Category[] = (
    await as(user)
      .get(`${base(user)}/categories`)
      .expect(200)
  ).body.categories;
  const expense = cats.find((c) => c.kind === 'expense' && !c.parentId)!;
  const otherExpense = cats.find((c) => c.kind === 'expense' && !c.parentId && c !== expense)!;
  const income = cats.find((c) => c.kind === 'income')!;
  return { user, bank, card, loan, expense, otherExpense, income };
}

type Setup = Awaited<ReturnType<typeof setup>>;

const internet = (s: Setup, extra: Record<string, unknown> = {}) => ({
  name: 'Internet bill',
  amount: '120000',
  dueDate: addDays(today, 3),
  categoryId: s.expense.id,
  frequency: 'monthly',
  ...extra,
});

const createBill = async (s: Setup, extra: Record<string, unknown> = {}) =>
  (
    await as(s.user)
      .post(`${base(s.user)}/bills`, internet(s, extra))
      .expect(201)
  ).body as Bill;

const pay = (s: Setup, id: string, body: Record<string, unknown>, key = randomUUID()) =>
  as(s.user).post(
    `${base(s.user)}/bills/${id}/pay`,
    { date: today, accountId: s.bank.id, ...body },
    key,
  );

const getBill = async (s: Setup, id: string) =>
  (
    await as(s.user)
      .get(`${base(s.user)}/bills/${id}`)
      .expect(200)
  ).body as Bill;

const list = async (s: Setup, view = 'open') =>
  (
    await as(s.user)
      .get(`${base(s.user)}/bills?view=${view}`)
      .expect(200)
  ).body as BillList;

describe('payments', () => {
  it('records partial then full payment as expenses and creates the next bill once', async () => {
    const s = await setup();
    const bill = await createBill(s);
    expect(bill).toMatchObject({
      status: 'upcoming',
      paid: '0',
      outstanding: '120000',
      dueSoon: true,
      nextBillId: null,
    });

    const first = (await pay(s, bill.id, { amount: '20000', note: 'first part' }).expect(201))
      .body as PayBillResult;
    expect(first.bill).toMatchObject({ status: 'partial', paid: '20000', outstanding: '100000' });
    expect(first.nextBill).toBeNull();
    const tx = (
      await as(s.user)
        .get(`${base(s.user)}/transactions/${first.transactionId}`)
        .expect(200)
    ).body;
    expect(tx).toMatchObject({
      kind: 'expense',
      amount: '20000',
      categoryId: s.expense.id,
      accountId: s.bank.id,
      description: 'Internet bill',
      note: 'first part',
    });

    const over = await pay(s, bill.id, { amount: '100001' }).expect(422);
    expect(over.body.code).toBe('exceeds_outstanding');

    const second = (await pay(s, bill.id, { amount: '100000', accountId: s.card.id }).expect(201))
      .body as PayBillResult;
    expect(second.bill).toMatchObject({ status: 'paid', paid: '120000', outstanding: '0' });
    expect(second.nextBill).toMatchObject({
      name: 'Internet bill',
      amount: '120000',
      status: 'upcoming',
      previousBillId: bill.id,
      dueDate: shiftMonth(addDays(today, 3).slice(0, 7), 1) + addDays(today, 3).slice(7),
    });
    expect(second.bill.nextBillId).toBe(second.nextBill!.id);
    expect((await pay(s, bill.id, { amount: '1' }).expect(422)).body.code).toBe('bill_paid');

    const payments = (
      await as(s.user)
        .get(`${base(s.user)}/bills/${bill.id}/payments`)
        .expect(200)
    ).body as BillPaymentList;
    expect(payments.payments.map((p) => [p.amount, p.accountId, p.status]).sort()).toEqual([
      ['100000', s.card.id, 'posted'],
      ['20000', s.bank.id, 'posted'],
    ]);

    const open = await list(s);
    expect(open.bills.map((b) => b.id)).toEqual([second.nextBill!.id]);
    expect(open.summary).toMatchObject({
      outstanding: '120000',
      openCount: 1,
      overdueCount: 0,
      settledCount: 1,
      paidThisMonth: '120000',
    });
    expect((await list(s, 'settled')).bills.map((b) => b.id)).toEqual([bill.id]);
  });

  it('pays a one-time bill without creating a next one and keeps the month-end anchor', async () => {
    const s = await setup();
    const once = await createBill(s, { frequency: 'one_time' });
    expect((await pay(s, once.id, { amount: '120000' }).expect(201)).body.nextBill).toBeNull();

    const anchored = await createBill(s, { dueDate: `${thisMonth}-01`, frequency: 'monthly' });
    await as(s.user)
      .patch(`${base(s.user)}/bills/${anchored.id}`, { dueDate: `${janYear}-01-31` })
      .expect(200);
    const next = (await pay(s, anchored.id, { amount: '120000' }).expect(201)).body
      .nextBill as Bill;
    expect(next.dueDate).toBe(`${janYear}-02-${leap(janYear) ? 29 : 28}`);
    const after = (await pay(s, next.id, { amount: '120000' }).expect(201)).body.nextBill as Bill;
    expect(after.dueDate).toBe(`${janYear}-03-31`);
  });

  it('never double-pays or creates two next bills (key replay, retry, race)', async () => {
    const s = await setup();
    const bill = await createBill(s);
    const key = randomUUID();
    const a = (await pay(s, bill.id, { amount: '120000' }, key).expect(201)).body as PayBillResult;
    const b = (await pay(s, bill.id, { amount: '120000' }, key).expect(201)).body as PayBillResult;
    expect(b.transactionId).toBe(a.transactionId);
    expect(b.nextBill?.id).toBe(a.nextBill?.id);

    const racer = await createBill(s, { name: 'Electricity bill' });
    const results = await Promise.all(
      [1, 2, 3, 4].map(() => pay(s, racer.id, { amount: '120000' })),
    );
    expect(results.map((r) => r.status).sort()).toEqual([201, 422, 422, 422]);
    const { rows } = await h.database.db.execute<{ n: number }>(
      sql`select count(*)::int as n from bills where previous_bill_id = ${racer.id}::uuid`,
    );
    expect(rows[0]!.n).toBe(1);
  });

  it('reopens a bill when a payment is reversed; blocks financial edits and refunds', async () => {
    const s = await setup();
    const bill = await createBill(s);
    const paid = (await pay(s, bill.id, { amount: '120000' }).expect(201)).body as PayBillResult;
    const txPath = `${base(s.user)}/transactions/${paid.transactionId}`;

    const edit = await as(s.user).patch(txPath, { amount: '100000' }, randomUUID()).expect(409);
    expect(edit.body.code).toBe('bill_payment_locked');
    // Same amount and text-only changes are fine.
    await as(s.user)
      .patch(txPath, { amount: '120000', description: 'Internet' }, randomUUID())
      .expect(200);
    const refund = await as(s.user)
      .post(
        `${txPath}/refunds`,
        { amount: '1000', date: today, description: 'Refund' },
        randomUUID(),
      )
      .expect(400);
    expect(refund.body.code).toBe('bill_payment_not_refundable');

    await as(s.user).post(`${txPath}/reverse`, {}, randomUUID()).expect(200);
    expect(await getBill(s, bill.id)).toMatchObject({
      status: 'upcoming',
      paid: '0',
      outstanding: '120000',
      nextBillId: paid.nextBill!.id,
    });
    const payments = (
      await as(s.user)
        .get(`${base(s.user)}/bills/${bill.id}/payments`)
        .expect(200)
    ).body as BillPaymentList;
    expect(payments.payments.map((p) => p.status)).toEqual(['reversed']);

    // Its schedule can't change while the next bill (made on the old schedule) exists.
    const billPath = `${base(s.user)}/bills/${bill.id}`;
    const moved = await as(s.user).patch(billPath, { frequency: 'weekly' }).expect(422);
    expect(moved.body.code).toBe('next_bill_exists');
    await as(s.user).patch(billPath, { name: 'Internet (fibre)' }).expect(200);

    // Paying again settles it, and the existing next bill stays the only one.
    const again = (await pay(s, bill.id, { amount: '120000' }).expect(201)).body as PayBillResult;
    expect(again.nextBill).toBeNull();
    expect(again.bill).toMatchObject({ status: 'paid', nextBillId: paid.nextBill!.id });
  });

  it('only pays from cash, bank, wallet, savings or a credit card', async () => {
    const s = await setup();
    const bill = await createBill(s);
    const loan = await pay(s, bill.id, { amount: '1000', accountId: s.loan.id }).expect(400);
    expect(loan.body.code).toBe('account_not_payable');
    await pay(s, bill.id, { amount: '1000', date: addDays(today, 1) }).expect(400);
    await pay(s, bill.id, { amount: '0' }).expect(400);
    // A payment needs an Idempotency-Key.
    await as(s.user)
      .post(`${base(s.user)}/bills/${bill.id}/pay`, {
        amount: '1000',
        date: today,
        accountId: s.bank.id,
      })
      .expect(400);
  });
});

describe('status, editing, closing and deleting', () => {
  it('marks overdue, lists by due date and sums what is owed', async () => {
    const s = await setup();
    const overdue = await createBill(s, { name: 'Water', dueDate: addDays(today, -2) });
    const later = await createBill(s, { name: 'Gym', dueDate: addDays(today, 20) });
    await pay(s, overdue.id, { amount: '20000' }).expect(201);
    const open = await list(s);
    expect(open.bills.map((b) => [b.id, b.status, b.dueSoon])).toEqual([
      [overdue.id, 'overdue', true],
      [later.id, 'upcoming', false],
    ]);
    expect(open.summary).toMatchObject({
      outstanding: '220000',
      openCount: 2,
      overdue: '100000',
      overdueCount: 1,
    });
  });

  it('edits open bills within what is paid and validates references', async () => {
    const s = await setup();
    const bill = await createBill(s);
    await pay(s, bill.id, { amount: '50000' }).expect(201);
    const below = await as(s.user)
      .patch(`${base(s.user)}/bills/${bill.id}`, { amount: '40000' })
      .expect(400);
    expect(below.body.code).toBe('amount_below_paid');
    const edited = (
      await as(s.user)
        .patch(`${base(s.user)}/bills/${bill.id}`, {
          name: 'Fibre internet',
          amount: '150000',
          categoryId: s.otherExpense.id,
          frequency: 'yearly',
        })
        .expect(200)
    ).body as Bill;
    expect(edited).toMatchObject({
      name: 'Fibre internet',
      amount: '150000',
      outstanding: '100000',
      frequency: 'yearly',
    });
    // Lowering the amount to what is paid settles it and moves on a year.
    const settled = (
      await as(s.user)
        .patch(`${base(s.user)}/bills/${bill.id}`, { amount: '50000' })
        .expect(200)
    ).body as Bill;
    expect(settled.status).toBe('paid');
    // A paid bill is settled: no more edits.
    const locked = await as(s.user)
      .patch(`${base(s.user)}/bills/${bill.id}`, { amount: '150000' })
      .expect(422);
    expect(locked.body.code).toBe('bill_paid');
    expect((await getBill(s, settled.nextBillId!)).dueDate).toBe(
      `${Number(bill.dueDate.slice(0, 4)) + 1}${bill.dueDate.slice(4)}`,
    );

    const wrongKind = await as(s.user)
      .post(`${base(s.user)}/bills`, internet(s, { categoryId: s.income.id }))
      .expect(400);
    expect(wrongKind.body.code).toBe('category_kind_mismatch');
    await as(s.user)
      .post(`${base(s.user)}/bills`, internet(s, { dueDate: addDays(today, -400) }))
      .expect(400);
    await as(s.user)
      .post(`${base(s.user)}/bills`, internet(s, { frequency: 'daily' }))
      .expect(400);
    await as(s.user)
      .patch(`${base(s.user)}/bills/${bill.id}`, {})
      .expect(400);
  });

  it('closes an unpaid bill and moves a repeating one on; deletes only bills without history', async () => {
    const s = await setup();
    const bill = await createBill(s);
    await pay(s, bill.id, { amount: '20000' }).expect(201);
    const conflict = await as(s.user)
      .delete(`${base(s.user)}/bills/${bill.id}`)
      .expect(409);
    expect(conflict.body.code).toBe('bill_has_history');

    const closed = (
      await as(s.user)
        .post(`${base(s.user)}/bills/${bill.id}/close`, {})
        .expect(200)
    ).body as Bill;
    expect(closed).toMatchObject({ status: 'closed', outstanding: '0', paid: '20000' });
    expect(closed.nextBillId).not.toBeNull();
    await as(s.user)
      .post(`${base(s.user)}/bills/${bill.id}/close`, {})
      .expect(422);
    expect((await pay(s, bill.id, { amount: '1000' }).expect(422)).body.code).toBe('bill_closed');
    await as(s.user)
      .patch(`${base(s.user)}/bills/${bill.id}`, { name: 'x' })
      .expect(422);

    const fresh = await getBill(s, closed.nextBillId!);
    await as(s.user)
      .delete(`${base(s.user)}/bills/${fresh.id}`)
      .expect(204);
    await as(s.user)
      .get(`${base(s.user)}/bills/${fresh.id}`)
      .expect(404);

    const audits = await h.database.db
      .select({ action: auditEvents.action, metadata: auditEvents.metadata })
      .from(auditEvents)
      .where(eq(auditEvents.targetId, bill.id));
    expect(audits.map((a) => a.action).sort()).toEqual([
      'bill.closed',
      'bill.created',
      'bill.paid',
    ]);
    expect(JSON.stringify(audits)).not.toMatch(/120000|20000|internet/i);

    const exported = (await as(s.user).get('/v1/me/export').expect(200)).body;
    const bills = exported.workspaces[0].planning.bills;
    expect(bills).toHaveLength(1);
    expect(bills[0]).toMatchObject({ id: bill.id, amount: '120000' });
    expect(bills[0].closedAt).not.toBeNull();
    expect(bills[0].payments).toHaveLength(1);
  });
});

describe('account deletion', () => {
  it('erases bills, payments and their transactions together', async () => {
    const s = await setup();
    const bill = await createBill(s);
    await pay(s, bill.id, { amount: '120000' }).expect(201);
    await h.http
      .delete('/v1/me')
      .set('Cookie', s.user.cookie)
      .set('Origin', ORIGIN)
      .send({ confirmEmail: s.user.email })
      .expect(204);
    const { rows } = await h.database.db.execute<{ n: number }>(
      sql`select (select count(*) from bills where workspace_id = ${s.user.workspaceId}::uuid)
               + (select count(*) from bill_payments where workspace_id = ${s.user.workspaceId}::uuid)
               + (select count(*) from journal_entries where workspace_id = ${s.user.workspaceId}::uuid) as n`,
    );
    expect(Number(rows[0]!.n)).toBe(0);
  });
});

describe('authorization and isolation', () => {
  it('lets a viewer read bills but not change or pay them', async () => {
    const s = await setup();
    const bill = await createBill(s);
    const viewer = await signIn(h);
    const { rows } = await h.database.db.execute<{ id: string }>(
      sql`select id from users where email = ${viewer.email}`,
    );
    await h.database.db
      .insert(workspaceMembers)
      .values({ workspaceId: s.user.workspaceId, userId: rows[0]!.id, role: 'viewer' });
    const v = as(viewer);
    await v.get(`${base(s.user)}/bills`).expect(200);
    await v.get(`${base(s.user)}/bills/${bill.id}/payments`).expect(200);
    await v.post(`${base(s.user)}/bills`, internet(s)).expect(403);
    await v.patch(`${base(s.user)}/bills/${bill.id}`, { name: 'x' }).expect(403);
    await v.delete(`${base(s.user)}/bills/${bill.id}`).expect(403);
    await v.post(`${base(s.user)}/bills/${bill.id}/close`, {}).expect(403);
    await v
      .post(
        `${base(s.user)}/bills/${bill.id}/pay`,
        { amount: '1000', date: today, accountId: s.bank.id },
        randomUUID(),
      )
      .expect(403);
  });

  it('never leaks or accepts bills, accounts or categories across workspaces', async () => {
    const a = await setup();
    const b = await setup();
    const bill = await createBill(a);
    const asB = as(b.user);
    await asB.get(`${base(a.user)}/bills`).expect(404);
    for (const ws of [base(a.user), base(b.user)]) {
      await asB.get(`${ws}/bills/${bill.id}`).expect(404);
      await asB.get(`${ws}/bills/${bill.id}/payments`).expect(404);
      await asB.patch(`${ws}/bills/${bill.id}`, { name: 'x' }).expect(404);
      await asB.delete(`${ws}/bills/${bill.id}`).expect(404);
      await asB.post(`${ws}/bills/${bill.id}/close`, {}).expect(404);
      await asB
        .post(
          `${ws}/bills/${bill.id}/pay`,
          { amount: '1000', date: today, accountId: b.bank.id },
          randomUUID(),
        )
        .expect(404);
    }
    await asB.post(`${base(a.user)}/bills`, internet(a)).expect(404);
    await asB.post(`${base(b.user)}/bills`, internet(b, { categoryId: a.expense.id })).expect(404);
    const own = await createBill(b);
    await asB.patch(`${base(b.user)}/bills/${own.id}`, { categoryId: a.expense.id }).expect(404);
    await asB
      .post(
        `${base(b.user)}/bills/${own.id}/pay`,
        { amount: '1000', date: today, accountId: a.bank.id },
        randomUUID(),
      )
      .expect(404);
    expect((await list(b)).bills.map((x) => x.id)).toEqual([own.id]);
    expect((await getBill(a, bill.id)).paid).toBe('0');
  });

  it('rejects writes without a trusted Origin (CSRF)', async () => {
    const s = await setup();
    await h.http
      .post(`${base(s.user)}/bills`)
      .set('Cookie', s.user.cookie)
      .send(internet(s))
      .expect(403);
  });
});
