import { randomUUID } from 'node:crypto';
import type { Budget, BudgetList, Category } from '@ajkerhisab/contracts';
import { auditEvents, budgets, eq, journalEntries, sql, workspaceMembers } from '@ajkerhisab/db';
import { todayInDhaka } from '../src/common/dates.js';
import { shiftMonth } from '../src/modules/budgets/budget-math.js';
import { boot, onboardedUser, ORIGIN, shutdown, signIn, type Harness } from './helpers.js';

/** Monthly budgets (FR-BUD-*) over real HTTP: spending from the ledger, editable months, copy. */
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
  patch: (path: string, body: unknown) =>
    h.http
      .patch(path)
      .set('Cookie', u.cookie)
      .set('Origin', ORIGIN)
      .send(body as object),
  delete: (path: string) => h.http.delete(path).set('Cookie', u.cookie).set('Origin', ORIGIN),
});

const base = (u: User) => `/v1/workspaces/${u.workspaceId}`;
const today = todayInDhaka();
const thisMonth = today.slice(0, 7);
const lastMonth = shiftMonth(thisMonth, -1);
const nextMonth = shiftMonth(thisMonth, 1);

async function setup() {
  const user = await onboardedUser(h);
  const bank = (
    await as(user)
      .post(
        `${base(user)}/accounts`,
        { name: 'Bank', type: 'bank', openingBalance: '10000000', openingDate: '2025-01-01' },
        randomUUID(),
      )
      .expect(201)
  ).body;
  const cats: Category[] = (
    await as(user)
      .get(`${base(user)}/categories`)
      .expect(200)
  ).body.categories;
  const [food, transport] = cats.filter((c) => c.kind === 'expense' && !c.parentId);
  const income = cats.find((c) => c.kind === 'income')!;
  const restaurants = (
    await as(user)
      .post(`${base(user)}/categories`, {
        name: 'Restaurants',
        kind: 'expense',
        parentId: food!.id,
      })
      .expect(201)
  ).body as Category;
  return { user, bank, food: food!, transport: transport!, restaurants, income };
}

type Setup = Awaited<ReturnType<typeof setup>>;

async function spend(s: Setup, categoryId: string, amount: string, date = today) {
  return (
    await as(s.user)
      .post(
        `${base(s.user)}/transactions`,
        { kind: 'expense', amount, date, accountId: s.bank.id, categoryId, description: 'Spend' },
        randomUUID(),
      )
      .expect(201)
  ).body;
}

const create = (s: Setup, body: Record<string, unknown>) =>
  as(s.user).post(`${base(s.user)}/budgets`, body);

const list = async (s: Setup, month?: string) =>
  (
    await as(s.user)
      .get(`${base(s.user)}/budgets${month ? `?month=${month}` : ''}`)
      .expect(200)
  ).body as BudgetList;

const byCategory = (l: BudgetList, categoryId: string | null) =>
  l.budgets.find((b) => b.categoryId === categoryId)!;

describe('budgets', () => {
  it('tracks spending from the ledger: net of refunds and reversals, subcategories included', async () => {
    const s = await setup();
    const overall = await create(s, {
      month: thisMonth,
      categoryId: null,
      limit: '5000000',
    }).expect(201);
    expect(overall.body).toMatchObject({
      month: thisMonth,
      categoryId: null,
      limit: '5000000',
      spent: '0',
      remaining: '5000000',
      percentUsed: 0,
      over: false,
    });
    await create(s, { month: thisMonth, categoryId: s.food.id, limit: '1000000' }).expect(201);
    await create(s, { month: thisMonth, categoryId: s.restaurants.id, limit: '200000' }).expect(
      201,
    );
    await create(s, { month: thisMonth, categoryId: s.transport.id, limit: '100000' }).expect(201);

    const groceries = await spend(s, s.food.id, '600000');
    await spend(s, s.restaurants.id, '250000');
    await spend(s, s.transport.id, '30000');
    const mistake = await spend(s, s.transport.id, '99999');
    // Last month's spending and income never count.
    await spend(s, s.food.id, '777777', `${lastMonth}-15`);
    await as(s.user)
      .post(
        `${base(s.user)}/transactions`,
        {
          kind: 'income',
          amount: '9000000',
          date: today,
          accountId: s.bank.id,
          categoryId: s.income.id,
          description: 'Salary',
        },
        randomUUID(),
      )
      .expect(201);
    await as(s.user)
      .post(`${base(s.user)}/transactions/${mistake.id}/reverse`, {}, randomUUID())
      .expect(200);
    await as(s.user)
      .post(
        `${base(s.user)}/transactions/${groceries.id}/refunds`,
        { amount: '100000', date: today, description: 'Returned' },
        randomUUID(),
      )
      .expect(201);

    const l = await list(s);
    expect(l.month).toBe(thisMonth);
    expect(l.editable).toBe(true);
    // Overall first, then by category; a main category includes its subcategory.
    expect(l.budgets[0]!.categoryId).toBeNull();
    expect(byCategory(l, null)).toMatchObject({ spent: '780000', percentUsed: 15, over: false });
    expect(byCategory(l, s.food.id)).toMatchObject({
      spent: '750000',
      remaining: '250000',
      percentUsed: 75,
      over: false,
    });
    expect(byCategory(l, s.restaurants.id)).toMatchObject({
      spent: '250000',
      remaining: '-50000',
      percentUsed: 125,
      over: true,
    });
    expect(byCategory(l, s.transport.id)).toMatchObject({ spent: '30000', percentUsed: 30 });

    // The overall budget reconciles with the monthly summary.
    const summary = await as(s.user)
      .get(`${base(s.user)}/summary?month=${thisMonth}`)
      .expect(200);
    expect(byCategory(l, null).spent).toBe(summary.body.expenses);
  });

  it('allows one overall and one budget per category per month', async () => {
    const s = await setup();
    await create(s, { month: thisMonth, categoryId: null, limit: '100' }).expect(201);
    const dupOverall = await create(s, { month: thisMonth, categoryId: null, limit: '200' }).expect(
      409,
    );
    expect(dupOverall.body.code).toBe('duplicate_budget');
    await create(s, { month: thisMonth, categoryId: s.food.id, limit: '100' }).expect(201);
    await create(s, { month: thisMonth, categoryId: s.food.id, limit: '100' }).expect(409);
    await create(s, { month: nextMonth, categoryId: s.food.id, limit: '100' }).expect(201);
    await create(s, { month: nextMonth, categoryId: null, limit: '100' }).expect(201);
    expect((await list(s)).budgets).toHaveLength(2);
    expect((await list(s, nextMonth)).budgets).toHaveLength(2);
  });

  it('validates categories, limits, months and fields', async () => {
    const s = await setup();
    const income = await create(s, {
      month: thisMonth,
      categoryId: s.income.id,
      limit: '100',
    }).expect(400);
    expect(income.body.code).toBe('category_not_expense');
    await create(s, { month: thisMonth, categoryId: randomUUID(), limit: '100' }).expect(404);

    await as(s.user)
      .patch(`${base(s.user)}/categories/${s.transport.id}`, { archived: true })
      .expect(200);
    const archived = await create(s, {
      month: thisMonth,
      categoryId: s.transport.id,
      limit: '100',
    }).expect(422);
    expect(archived.body.code).toBe('category_archived');

    for (const limit of ['0', '-100', '1.5', '100000000001', 100, '']) {
      await create(s, { month: thisMonth, categoryId: null, limit }).expect(400);
    }
    for (const month of ['2026-13', '2026-1', '2026-01-01', '']) {
      await create(s, { month, categoryId: null, limit: '100' }).expect(400);
    }
    await create(s, { month: thisMonth, limit: '100' }).expect(400);
    await create(s, { month: thisMonth, categoryId: null, limit: '100', rollover: true }).expect(
      400,
    );

    const past = await create(s, { month: lastMonth, categoryId: null, limit: '100' }).expect(422);
    expect(past.body).toMatchObject({ code: 'month_in_past', issues: [{ path: 'month' }] });
    await create(s, { month: shiftMonth(thisMonth, 12), categoryId: null, limit: '100' }).expect(
      201,
    );
    const far = await create(s, {
      month: shiftMonth(thisMonth, 13),
      categoryId: null,
      limit: '100',
    }).expect(422);
    expect(far.body.code).toBe('month_too_far');
  });

  it('edits only the limit, removes budgets, keeps past months view-only, and audits changes', async () => {
    const s = await setup();
    const created = (
      await create(s, { month: thisMonth, categoryId: s.food.id, limit: '1000' }).expect(201)
    ).body as Budget;
    const edited = await as(s.user)
      .patch(`${base(s.user)}/budgets/${created.id}`, { limit: '2500' })
      .expect(200);
    expect(edited.body).toMatchObject({ id: created.id, limit: '2500', categoryId: s.food.id });
    await as(s.user)
      .patch(`${base(s.user)}/budgets/${created.id}`, { month: nextMonth })
      .expect(400);
    await as(s.user)
      .patch(`${base(s.user)}/budgets/${created.id}`, {})
      .expect(400);
    await as(s.user)
      .delete(`${base(s.user)}/budgets/${created.id}`)
      .expect(204);
    await as(s.user)
      .delete(`${base(s.user)}/budgets/${created.id}`)
      .expect(404);
    expect((await list(s)).budgets).toEqual([]);

    // A past month's budget (written before it was past) is shown but can't change.
    const [old] = await h.database.db
      .insert(budgets)
      .values({
        workspaceId: s.user.workspaceId,
        month: `${lastMonth}-01`,
        categoryId: null,
        limitAmount: 5000n,
      })
      .returning();
    const past = await list(s, lastMonth);
    expect(past.editable).toBe(false);
    expect(past.budgets.map((b) => b.id)).toEqual([old!.id]);
    const res = await as(s.user)
      .patch(`${base(s.user)}/budgets/${old!.id}`, { limit: '1' })
      .expect(422);
    expect(res.body.code).toBe('month_in_past');
    await as(s.user)
      .delete(`${base(s.user)}/budgets/${old!.id}`)
      .expect(422);

    const audits = await h.database.db
      .select({ action: auditEvents.action, metadata: auditEvents.metadata })
      .from(auditEvents)
      .where(eq(auditEvents.targetId, created.id));
    expect(audits.map((a) => a.action).sort()).toEqual([
      'budget.created',
      'budget.deleted',
      'budget.updated',
    ]);
    expect(JSON.stringify(audits)).not.toContain('2500');
  });

  it('copies last month’s budgets, keeping existing ones and skipping archived categories', async () => {
    const s = await setup();
    await h.database.db.insert(budgets).values(
      [
        { categoryId: null, limitAmount: 5000000n },
        { categoryId: s.food.id, limitAmount: 1000000n },
        { categoryId: s.restaurants.id, limitAmount: 200000n },
        { categoryId: s.transport.id, limitAmount: 100000n },
      ].map((b) => ({ ...b, workspaceId: s.user.workspaceId, month: `${lastMonth}-01` })),
    );
    await create(s, { month: thisMonth, categoryId: s.food.id, limit: '1500000' }).expect(201);
    await as(s.user)
      .patch(`${base(s.user)}/categories/${s.transport.id}`, { archived: true })
      .expect(200);
    expect((await list(s)).previousMonthCount).toBe(4);

    const copied = await as(s.user)
      .post(`${base(s.user)}/budgets/copy`, { month: thisMonth })
      .expect(200);
    expect(copied.body).toEqual({ month: thisMonth, copied: 2, kept: 2 });
    const l = await list(s);
    expect(l.budgets.map((b) => [b.categoryId, b.limit])).toEqual([
      [null, '5000000'],
      [s.food.id, '1500000'],
      [s.restaurants.id, '200000'],
    ]);
    // Copying again changes nothing.
    const again = await as(s.user)
      .post(`${base(s.user)}/budgets/copy`, { month: thisMonth })
      .expect(200);
    expect(again.body).toMatchObject({ copied: 0, kept: 4 });
    // Next month copies from this month; past months can't be copied into.
    expect(
      (
        await as(s.user)
          .post(`${base(s.user)}/budgets/copy`, { month: nextMonth })
          .expect(200)
      ).body.copied,
    ).toBe(3);
    await as(s.user)
      .post(`${base(s.user)}/budgets/copy`, { month: lastMonth })
      .expect(422);
  });

  it('never touches the ledger', async () => {
    const s = await setup();
    const count = async () =>
      (
        await h.database.db
          .select({ n: sql<number>`count(*)::int` })
          .from(journalEntries)
          .where(eq(journalEntries.workspaceId, s.user.workspaceId))
      )[0]!.n;
    const before = await count();
    const b = (await create(s, { month: thisMonth, categoryId: null, limit: '100' }).expect(201))
      .body as Budget;
    await as(s.user)
      .patch(`${base(s.user)}/budgets/${b.id}`, { limit: '200' })
      .expect(200);
    await as(s.user)
      .post(`${base(s.user)}/budgets/copy`, { month: nextMonth })
      .expect(200);
    await as(s.user)
      .delete(`${base(s.user)}/budgets/${b.id}`)
      .expect(204);
    expect(await count()).toBe(before);
  });
});

describe('authorization and isolation', () => {
  it('lets a viewer read budgets but not change them', async () => {
    const s = await setup();
    const b = (await create(s, { month: thisMonth, categoryId: null, limit: '100' }).expect(201))
      .body as Budget;
    const viewer = await signIn(h);
    const { rows } = await h.database.db.execute<{ id: string }>(
      sql`select id from users where email = ${viewer.email}`,
    );
    await h.database.db
      .insert(workspaceMembers)
      .values({ workspaceId: s.user.workspaceId, userId: rows[0]!.id, role: 'viewer' });
    const v = as(viewer);
    expect((await v.get(`${base(s.user)}/budgets`).expect(200)).body.budgets).toHaveLength(1);
    await v
      .post(`${base(s.user)}/budgets`, { month: nextMonth, categoryId: null, limit: '1' })
      .expect(403);
    await v.patch(`${base(s.user)}/budgets/${b.id}`, { limit: '1' }).expect(403);
    await v.delete(`${base(s.user)}/budgets/${b.id}`).expect(403);
    await v.post(`${base(s.user)}/budgets/copy`, { month: nextMonth }).expect(403);
  });

  it('never leaks or accepts budgets or categories across workspaces', async () => {
    const a = await setup();
    const b = await setup();
    const budget = (
      await create(a, { month: thisMonth, categoryId: a.food.id, limit: '100' }).expect(201)
    ).body as Budget;
    const asB = as(b.user);

    await asB.get(`${base(a.user)}/budgets`).expect(404);
    await asB
      .post(`${base(a.user)}/budgets`, { month: thisMonth, categoryId: null, limit: '1' })
      .expect(404);
    await asB.post(`${base(a.user)}/budgets/copy`, { month: thisMonth }).expect(404);
    for (const ws of [base(a.user), base(b.user)]) {
      await asB.patch(`${ws}/budgets/${budget.id}`, { limit: '1' }).expect(404);
      await asB.delete(`${ws}/budgets/${budget.id}`).expect(404);
    }
    // A's category can't be budgeted in B's workspace.
    await asB
      .post(`${base(b.user)}/budgets`, { month: thisMonth, categoryId: a.food.id, limit: '1' })
      .expect(404);
    // B sees only its own; A's spending never shows up in B's overall budget.
    await spend(a, a.food.id, '5000');
    await create(b, { month: thisMonth, categoryId: null, limit: '100' }).expect(201);
    const mine = await list(b);
    expect(mine.budgets).toHaveLength(1);
    expect(mine.budgets[0]!.spent).toBe('0');
    expect((await list(a)).budgets[0]).toMatchObject({
      id: budget.id,
      limit: '100',
      spent: '5000',
    });
  });

  it('rejects writes without a trusted Origin (CSRF)', async () => {
    const s = await setup();
    await h.http
      .post(`${base(s.user)}/budgets`)
      .set('Cookie', s.user.cookie)
      .send({ month: thisMonth, categoryId: null, limit: '100' })
      .expect(403);
  });
});
