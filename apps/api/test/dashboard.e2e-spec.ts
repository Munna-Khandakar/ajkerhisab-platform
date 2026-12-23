import { randomUUID } from 'node:crypto';
import { dashboardWidgetIds } from '@ajkerhisab/contracts';
import { sql, workspaceMembers } from '@ajkerhisab/db';
import { addDays, todayInDhaka } from '../src/common/dates.js';
import { previousWindow } from '../src/modules/dashboard/insight-rules.js';
import { boot, onboardedUser, ORIGIN, shutdown, signIn, type Harness } from './helpers.js';

/**
 * Dashboard (FR-DASH-002/003/006, P4-07): each member's widget layout, rule-based insights for
 * the current month, and the top-payees report that reconciles with Spending.
 */
let h: Harness;

beforeAll(async () => {
  h = await boot();
});

afterAll(async () => {
  await shutdown(h);
});

const as = (u: { cookie: string }) => {
  const send = (method: 'post' | 'put' | 'delete' | 'patch') => (path: string, body?: object) =>
    h.http[method](path)
      .set('Cookie', u.cookie)
      .set('Origin', ORIGIN)
      .set('Idempotency-Key', randomUUID())
      .send(body);
  return {
    get: (path: string) => h.http.get(path).set('Cookie', u.cookie).set('Origin', ORIGIN),
    post: send('post'),
    put: send('put'),
    delete: send('delete'),
    patch: send('patch'),
  };
};

const base = (u: { workspaceId: string }) => `/v1/workspaces/${u.workspaceId}`;
const visible = (widgets: { id: string; visible: boolean }[]) =>
  widgets.filter((w) => w.visible).map((w) => w.id);

describe('dashboard', () => {
  it('keeps a layout per member: onboarding defaults, save, reset, validation', async () => {
    const user = await onboardedUser(h);
    const api = as(user);
    const url = `${base(user)}/dashboard/layout`;

    const first = (await api.get(url).expect(200)).body;
    expect(first.customized).toBe(false);
    expect(first.widgets.map((w: { id: string }) => w.id)).toEqual([...dashboardWidgetIds]);
    // Onboarding objectives `track` and `save` (J1): insights and trend always, their widgets.
    expect(visible(first.widgets)).toEqual(['insights', 'trend', 'accounts', 'recent', 'goals']);

    // Move Payees to the top and hide Insights.
    const widgets = [
      { id: 'payees', visible: true },
      ...first.widgets
        .filter((w: { id: string }) => w.id !== 'payees')
        .map((w: { id: string; visible: boolean }) =>
          w.id === 'insights' ? { ...w, visible: false } : w,
        ),
    ];
    const saved = (await api.put(url, { widgets }).expect(200)).body;
    expect(saved).toEqual({ widgets, customized: true });
    expect((await api.get(url).expect(200)).body.widgets).toEqual(widgets);

    // Every widget exactly once.
    await api.put(url, { widgets: widgets.slice(1) }).expect(400);
    await api.put(url, { widgets: [widgets[0], ...widgets.slice(0, -1)] }).expect(400);
    await api
      .put(url, { widgets: [{ id: 'nope', visible: true }, ...widgets.slice(1)] })
      .expect(400);

    // A viewer arranges their own dashboard without touching the owner's.
    const viewer = await signIn(h);
    const { rows } = await h.database.db.execute<{ id: string }>(
      sql`select id from users where email = ${viewer.email}`,
    );
    await h.database.db
      .insert(workspaceMembers)
      .values({ workspaceId: user.workspaceId, userId: rows[0]!.id, role: 'viewer' });
    const asViewer = as(viewer);
    expect((await asViewer.get(url).expect(200)).body.customized).toBe(false);
    const viewerWidgets = first.widgets.map((w: { id: string }) => ({ id: w.id, visible: false }));
    await asViewer.put(url, { widgets: viewerWidgets }).expect(200);
    expect((await api.get(url).expect(200)).body.widgets).toEqual(widgets);
    await asViewer.get(`${base(user)}/dashboard/insights`).expect(200);

    // Reset goes back to the defaults.
    expect((await api.delete(url).expect(200)).body).toEqual(first);

    // Another workspace's layout is out of reach.
    const stranger = await onboardedUser(h);
    await as(stranger).get(url).expect(404);
    await as(stranger).put(url, { widgets }).expect(404);
    await as(stranger).delete(url).expect(404);
    await as(stranger)
      .get(`${base(user)}/dashboard/insights`)
      .expect(404);
    await as(stranger)
      .get(`${base(user)}/reports/payees?from=2025-01&to=2025-01`)
      .expect(404);
  });

  it('derives insights from budgets, bills, debts, goals and spending', async () => {
    const user = await onboardedUser(h);
    const api = as(user);
    const today = todayInDhaka();
    const month = today.slice(0, 7);
    const day = Number(today.slice(8));

    expect((await api.get(`${base(user)}/dashboard/insights`).expect(200)).body).toEqual({
      month,
      asOf: today,
      insights: [],
    });

    const cash = (
      await api
        .post(`${base(user)}/accounts`, {
          name: 'Cash',
          type: 'cash',
          openingBalance: '10000000',
          openingDate: addDays(today, -60),
        })
        .expect(201)
    ).body.id as string;
    const cats = (await api.get(`${base(user)}/categories`).expect(200)).body.categories as {
      id: string;
      kind: string;
      name: string;
      parentId: string | null;
    }[];
    const [food, rent] = cats.filter((c) => c.kind === 'expense' && !c.parentId) as [
      (typeof cats)[number],
      (typeof cats)[number],
    ];
    const spend = (amount: string, date: string, categoryId = food.id) =>
      api
        .post(`${base(user)}/transactions`, {
          kind: 'expense',
          amount,
          date,
          accountId: cash,
          categoryId,
          description: 'Spending',
        })
        .expect(201);

    // Overall ৳1,000 budget, ৳1,500 spent; rent ৳1,000 budget with ৳900 of it spent.
    await spend('60000', today);
    await spend('90000', today, rent.id);
    await api
      .post(`${base(user)}/budgets`, { month, categoryId: null, limit: '100000' })
      .expect(201);
    await api
      .post(`${base(user)}/budgets`, { month, categoryId: rent.id, limit: '100000' })
      .expect(201);
    // The same days last month: ৳1,000, so this month is 50% up.
    await spend('100000', previousWindow(today).start);

    // A bill already overdue, one due in two days, one due later.
    const bill = (name: string, dueDate: string, amount: string) =>
      api
        .post(`${base(user)}/bills`, {
          name,
          amount,
          dueDate,
          categoryId: food.id,
          frequency: 'one_time',
        })
        .expect(201);
    await bill('Internet', addDays(today, -2), '150000');
    await bill('Electricity', addDays(today, 2), '200000');
    await bill('Gas', addDays(today, 20), '90000');

    // A borrowed debt past its due date, and a lent one not yet due.
    const debt = (direction: string, dueDate: string) =>
      api
        .post(`${base(user)}/debts`, {
          direction,
          name: `${direction} money`,
          counterparty: 'Karim',
          amount: '500000',
          opening: 'existing',
          startDate: addDays(today, -30),
          dueDate,
        })
        .expect(201);
    await debt('borrowed', addDays(today, -1));
    await debt('lent', addDays(today, 40));

    // Needs ৳10,000 a month for ten months; ৳1,000 set aside so far.
    await api
      .post(`${base(user)}/goals`, {
        name: 'Hajj',
        target: '10100000',
        targetDate: addDays(today, 310),
        initialAmount: '100000',
      })
      .expect(201);

    const { insights } = (await api.get(`${base(user)}/dashboard/insights`).expect(200)).body as {
      insights: { rule: string; tone: string }[];
    };
    const expected = [
      {
        rule: 'budget_over',
        tone: 'warning',
        categoryId: null,
        name: null,
        spent: '150000',
        limit: '100000',
      },
      { rule: 'bills_overdue', tone: 'warning', count: 1, amount: '150000' },
      { rule: 'debts_overdue', tone: 'warning', direction: 'borrowed', count: 1, amount: '500000' },
      ...(day >= 7
        ? [
            {
              rule: 'spending_change',
              tone: 'warning',
              direction: 'up',
              percent: 50,
              current: '150000',
              previous: '100000',
              day,
            },
          ]
        : []),
      { rule: 'budget_near', tone: 'info', categoryId: rent.id, name: rent.name, percent: 90 },
      { rule: 'bills_due', tone: 'info', count: 1, amount: '200000' },
      { rule: 'goal_behind', tone: 'info', name: 'Hajj' },
    ];
    expect(insights).toMatchObject(expected);
    expect(insights).toHaveLength(expected.length);
  });

  it('splits spending by payee, refunds and reversals included, matching Spending', async () => {
    const user = await onboardedUser(h);
    const api = as(user);
    const cash = (
      await api
        .post(`${base(user)}/accounts`, {
          name: 'Cash',
          type: 'cash',
          openingBalance: '1000000',
          openingDate: '2025-06-01',
        })
        .expect(201)
    ).body.id as string;
    const food = (
      (await api.get(`${base(user)}/categories`).expect(200)).body.categories as {
        id: string;
        kind: string;
      }[]
    ).find((c) => c.kind === 'expense')!;
    const payee = async (name: string) =>
      (await api.post(`${base(user)}/payees`, { name }).expect(201)).body.id as string;
    const shwapno = await payee('Shwapno');
    const daraz = await payee('Daraz');
    const spend = async (amount: string, date: string, payeeId: string | null) =>
      (
        await api
          .post(`${base(user)}/transactions`, {
            kind: 'expense',
            amount,
            date,
            accountId: cash,
            categoryId: food.id,
            payeeId,
            description: 'Shopping',
          })
          .expect(201)
      ).body.id as string;

    await spend('50000', '2025-07-02', shwapno);
    await spend('20000', '2025-07-03', null);
    const order = await spend('30000', '2025-07-04', daraz);
    // A part refund (no payee of its own) counts against Daraz; reversing it counts back.
    const refund = (
      await api
        .post(`${base(user)}/transactions/${order}/refunds`, {
          amount: '10000',
          date: '2025-07-06',
          description: 'Return',
        })
        .expect(201)
    ).body.id as string;
    await api.post(`${base(user)}/transactions/${refund}/reverse`, {}).expect(200);
    await api
      .post(`${base(user)}/transactions/${order}/refunds`, {
        amount: '5000',
        date: '2025-07-07',
        description: 'Return',
      })
      .expect(201);
    // Reversed: neither side counts for Shwapno.
    const mistake = await spend('99900', '2025-07-08', shwapno);
    await api.post(`${base(user)}/transactions/${mistake}/reverse`, {}).expect(200);
    // Spending outside the range is left out.
    await spend('7000', '2025-08-01', shwapno);

    const range = 'from=2025-07&to=2025-07';
    const report = (await api.get(`${base(user)}/reports/payees?${range}`).expect(200)).body;
    expect(report).toEqual({
      from: '2025-07',
      to: '2025-07',
      firstMonth: '2025-06',
      total: '95000',
      payees: [
        { payeeId: shwapno, name: 'Shwapno', archived: false, amount: '50000' },
        { payeeId: daraz, name: 'Daraz', archived: false, amount: '25000' },
        { payeeId: null, name: null, archived: false, amount: '20000' },
      ],
    });
    const spending = (await api.get(`${base(user)}/reports/spending?${range}`).expect(200)).body;
    expect(spending.total).toBe(report.total);
    await api.get(`${base(user)}/reports/payees?from=2025-08&to=2025-07`).expect(400);
  });
});
