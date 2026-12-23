import { randomUUID } from 'node:crypto';
import { reportNameSchema } from '@ajkerhisab/contracts';
import { auditEvents, budgets, eq, sql, workspaceMembers } from '@ajkerhisab/db';
import { shiftMonth, todayInDhaka } from '../src/common/dates.js';
import { boot, onboardedUser, ORIGIN, shutdown, signIn, type Harness } from './helpers.js';

/**
 * Reports (FR-REP-*, P4-06): cash flow, spending by category and net worth. The reconciliation
 * test (FR-REP-006) builds two months with every kind of entry, checks the figures by hand, then
 * checks every month against `/summary` and the raw journal.
 */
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
  post: (path: string, body: object) =>
    h.http
      .post(path)
      .set('Cookie', u.cookie)
      .set('Origin', ORIGIN)
      .set('Idempotency-Key', randomUUID())
      .send(body),
  patch: (path: string, body: object) =>
    h.http
      .patch(path)
      .set('Cookie', u.cookie)
      .set('Origin', ORIGIN)
      .set('Idempotency-Key', randomUUID())
      .send(body),
});

const base = (u: { workspaceId: string }) => `/v1/workspaces/${u.workspaceId}`;

/**
 * Cash ৳1,000 and Bank ৳5,000 opened mid-June 2025, Investments (not liquid) and a card; July
 * and August 2025 with income, expenses (cash, bank, card, split, subcategory), transfers, a card
 * payment, a correction, a reversal, a date change across months, a refund, and a loan borrowed
 * into the bank then partly repaid with interest.
 */
async function scenario() {
  const user = await onboardedUser(h);
  const api = as(user);
  const account = async (name: string, type: string, openingBalance = '0') =>
    (
      await api
        .post(`${base(user)}/accounts`, { name, type, openingBalance, openingDate: '2025-06-15' })
        .expect(201)
    ).body.id as string;
  const cash = await account('Cash', 'cash', '100000');
  const bank = await account('Bank', 'bank', '500000');
  const investments = await account('Investments', 'other_asset');
  const card = await account('Card', 'credit_card');
  const cats = (await api.get(`${base(user)}/categories`).expect(200)).body.categories as {
    id: string;
    kind: string;
    name: string;
    defaultKey: string | null;
  }[];
  const income = cats.find((c) => c.kind === 'income')!;
  const [food, dining] = cats.filter(
    (c) => c.kind === 'expense' && c.defaultKey !== 'interest',
  ) as [(typeof cats)[number], (typeof cats)[number]];
  const interest = cats.find((c) => c.defaultKey === 'interest')!;
  const groceries = (
    await api
      .post(`${base(user)}/categories`, { name: 'Groceries', kind: 'expense', parentId: food.id })
      .expect(201)
  ).body.id as string;
  const post = async (body: object) =>
    (await api.post(`${base(user)}/transactions`, body).expect(201)).body.id as string;
  const tx = (kind: string, amount: string, date: string, accountId: string, extra = {}) => ({
    kind,
    amount,
    date,
    accountId,
    description: `${kind} ${date}`,
    ...extra,
  });

  await post(tx('income', '300000', '2025-07-01', bank, { categoryId: income.id }));
  await post(tx('expense', '20000', '2025-07-05', cash, { categoryId: food.id }));
  await post(
    tx('expense', '30000', '2025-07-06', bank, {
      splits: [
        { categoryId: food.id, amount: '18000' },
        { categoryId: dining.id, amount: '12000' },
      ],
    }),
  );
  await post(tx('expense', '15000', '2025-07-07', card, { categoryId: dining.id }));
  await post(tx('transfer', '50000', '2025-07-08', bank, { toAccountId: cash }));
  await post(tx('transfer', '40000', '2025-07-09', bank, { toAccountId: investments }));
  await post(tx('card_payment', '10000', '2025-07-10', bank, { toAccountId: card }));
  const corrected = await post(tx('expense', '9999', '2025-07-11', cash, { categoryId: food.id }));
  await api.patch(`${base(user)}/transactions/${corrected}`, { amount: '5000' }).expect(200);
  const reversed = await post(tx('expense', '7000', '2025-07-12', cash, { categoryId: food.id }));
  await api.post(`${base(user)}/transactions/${reversed}/reverse`, {}).expect(200);
  const bonus = await post(tx('income', '1000', '2025-07-13', cash, { categoryId: income.id }));
  await api.patch(`${base(user)}/transactions/${bonus}`, { date: '2025-08-02' }).expect(200);
  const dinner = await post(tx('expense', '8000', '2025-07-20', cash, { categoryId: dining.id }));
  await api
    .post(`${base(user)}/transactions/${dinner}/refunds`, {
      amount: '3000',
      date: '2025-08-03',
      description: 'Part refund',
    })
    .expect(201);
  await post(tx('expense', '6000', '2025-07-15', cash, { categoryId: groceries }));
  const loan = (
    await api
      .post(`${base(user)}/debts`, {
        direction: 'borrowed',
        name: 'Loan',
        counterparty: 'A friend',
        amount: '100000',
        opening: 'moved',
        accountId: bank,
        startDate: '2025-07-16',
      })
      .expect(201)
  ).body.id as string;
  await api
    .post(`${base(user)}/debts/${loan}/repay`, {
      principal: '20000',
      interest: '1000',
      accountId: bank,
      date: '2025-08-05',
    })
    .expect(201);
  return { user, food, dining, interest, income, groceries, loan };
}

const report = async (u: User, path: string) =>
  (
    await as(u)
      .get(`${base(u)}/reports/${path}`)
      .expect(200)
  ).body;

describe('reports', () => {
  it('reconcile with the ledger and the monthly summary (FR-REP-006)', async () => {
    const s = await scenario();
    const { user } = s;

    // Cash flow, by hand. July: income 300000; expenses 78000 + groceries 6000 = 84000.
    // Money in: salary 300000 + loan 100000. Money out: 20000 + 30000 + 40000 (to investments)
    // + 10000 (card payment) + 5000 (corrected) + 8000 + 6000 = 119000. The card purchase, the
    // cash ↔ bank transfer and the reversed pairs move no liquid money.
    // August: bonus 1000; refund −3000 + interest 1000; in 1000 + 3000, out 21000 repayment.
    const cashflow = await report(user, 'cashflow?from=2025-06&to=2025-08');
    expect(cashflow).toEqual({
      from: '2025-06',
      to: '2025-08',
      firstMonth: '2025-06',
      // The June opening balance isn't activity: the pace starts from July's first income.
      firstActivityMonth: '2025-07',
      months: [
        {
          month: '2025-06',
          income: '0',
          expenses: '0',
          net: '0',
          cashIn: '0',
          cashOut: '0',
          netCash: '0',
        },
        {
          month: '2025-07',
          income: '300000',
          expenses: '84000',
          net: '216000',
          cashIn: '400000',
          cashOut: '119000',
          netCash: '281000',
        },
        {
          month: '2025-08',
          income: '1000',
          expenses: '-2000',
          net: '3000',
          cashIn: '4000',
          cashOut: '21000',
          netCash: '-17000',
        },
      ],
      totals: {
        income: '301000',
        expenses: '82000',
        net: '219000',
        cashIn: '404000',
        cashOut: '140000',
        netCash: '264000',
      },
    });

    // Spending: subcategories roll up into their main category; split lines and refunds count.
    // Food 20000 + 18000 + 5000 + groceries 6000 = 49000; dining 12000 + 15000 + 8000 − 3000.
    const spending = await report(user, 'spending?from=2025-07&to=2025-08');
    expect(spending.total).toBe('82000');
    expect(
      spending.categories.map(
        (c: { categoryId: string; amount: string; own: string; shareBp: number }) => [
          c.categoryId,
          c.amount,
          c.own,
          c.shareBp,
        ],
      ),
    ).toEqual([
      [s.food.id, '49000', '43000', 5976],
      [s.dining.id, '32000', '32000', 3902],
      [s.interest.id, '1000', '1000', 122],
    ]);
    expect(spending.categories[0].subcategories).toEqual([
      { categoryId: s.groceries, name: 'Groceries', archived: false, amount: '6000' },
    ]);
    const incomeReport = await report(user, 'spending?from=2025-07&to=2025-08&kind=income');
    expect(incomeReport).toMatchObject({
      kind: 'income',
      total: '301000',
      categories: [{ categoryId: s.income.id, amount: '301000', shareBp: 10000 }],
    });

    // Net worth: the loan is a liability (net worth falls only by the interest).
    const networth = await report(user, 'networth?from=2025-05&to=2025-08');
    expect(networth.points).toEqual([
      {
        month: '2025-05',
        asOf: '2025-05-31',
        liquid: '0',
        assets: '0',
        liabilities: '0',
        netWorth: '0',
      },
      {
        month: '2025-06',
        asOf: '2025-06-30',
        liquid: '600000',
        assets: '600000',
        liabilities: '0',
        netWorth: '600000',
      },
      {
        month: '2025-07',
        asOf: '2025-07-31',
        liquid: '881000',
        assets: '921000',
        liabilities: '105000',
        netWorth: '816000',
      },
      {
        month: '2025-08',
        asOf: '2025-08-31',
        liquid: '864000',
        assets: '904000',
        liabilities: '85000',
        netWorth: '819000',
      },
    ]);
    expect(
      networth.accounts.map((a: { name: string; class: string; balance: string }) => [
        a.name,
        a.class,
        a.balance,
      ]),
    ).toEqual([
      ['Bank', 'asset', '749000'],
      ['Cash', 'asset', '115000'],
      ['Investments', 'asset', '40000'],
      ['Loan', 'liability', '80000'],
      ['Card', 'liability', '5000'],
    ]);

    // Every month agrees with the summary.
    for (const m of cashflow.months) {
      const summary = (
        await as(user)
          .get(`${base(user)}/summary?month=${m.month}`)
          .expect(200)
      ).body;
      expect([m.income, m.expenses, m.netCash]).toEqual([
        summary.income,
        summary.expenses,
        summary.netCashFlow,
      ]);
      const point = networth.points.find((p: { month: string }) => p.month === m.month);
      expect({ asOf: point.asOf, ...summary.balances }).toEqual({
        asOf: summary.asOf,
        liquid: point.liquid,
        assets: point.assets,
        liabilities: point.liabilities,
        netWorth: point.netWorth,
      });
    }

    // And the raw journal: every income and expense line, and every liquid line outside opening
    // balances, adds up to the totals.
    const { rows } = await h.database.db.execute<{
      income: string;
      expenses: string;
      liquid: string;
    }>(sql`
      select (-coalesce(sum(l.amount) filter (where a.class = 'income'), 0))::text as income,
             coalesce(sum(l.amount) filter (where a.class = 'expense'), 0)::text as expenses,
             coalesce(sum(l.amount) filter (
               where a.subtype in ('cash', 'bank') and e.kind <> 'opening_balance'), 0)::text as liquid
        from journal_lines l
        join journal_entries e on e.workspace_id = l.workspace_id and e.id = l.entry_id
        join ledger_accounts a on a.workspace_id = l.workspace_id and a.id = l.ledger_account_id
       where l.workspace_id = ${user.workspaceId}`);
    expect(rows[0]).toEqual({
      income: cashflow.totals.income,
      expenses: cashflow.totals.expenses,
      liquid: cashflow.totals.netCash,
    });
    expect(spending.total).toBe(cashflow.totals.expenses);

    // A range that ends this month stops at today.
    const thisMonth = todayInDhaka().slice(0, 7);
    const current = await report(user, `networth?from=${thisMonth}&to=${thisMonth}`);
    expect(current.points[0]).toMatchObject({ asOf: todayInDhaka(), netWorth: '819000' });
  });

  it('exports each report as CSV, formula-safe and audited without amounts', async () => {
    const { user, food } = await scenario();
    await as(user)
      .patch(`${base(user)}/categories/${food.id}`, { name: '=SUM(A1)' })
      .expect(200);

    const cashflow = await as(user)
      .get(`${base(user)}/reports/cashflow/export?from=2025-07&to=2025-08`)
      .expect(200);
    expect(cashflow.headers['content-type']).toContain('text/csv');
    expect(cashflow.headers['cache-control']).toBe('no-store');
    expect(cashflow.headers['content-disposition']).toBe(
      'attachment; filename="ajkerhisab-cashflow-2025-07-to-2025-08.csv"',
    );
    expect(cashflow.text.split('\r\n')).toEqual([
      '\uFEFF"Month","Income","Expenses","Net","Money in","Money out","Net money"',
      '"2025-07","3000.00","840.00","2160.00","4000.00","1190.00","2810.00"',
      '"2025-08","10.00","-20.00","30.00","40.00","210.00","-170.00"',
      '"Total","3010.00","820.00","2190.00","4040.00","1400.00","2640.00"',
      '',
    ]);

    const spending = await as(user)
      .get(`${base(user)}/reports/spending/export?from=2025-07&to=2025-08`)
      .expect(200);
    expect(spending.headers['content-disposition']).toContain(
      'ajkerhisab-spending-2025-07-to-2025-08.csv',
    );
    const lines = spending.text.split('\r\n');
    expect(lines[0]).toBe('\uFEFF"Category","Subcategory","Amount","Share %"');
    expect(lines[1]).toBe(`"'=SUM(A1)","","490.00","59.76"`);
    expect(lines[2]).toBe(`"'=SUM(A1)","(=SUM(A1))","430.00",""`);
    expect(lines[3]).toBe(`"'=SUM(A1)","Groceries","60.00",""`);
    expect(lines.at(-2)).toBe('"Total","","820.00",""');

    const income = await as(user)
      .get(`${base(user)}/reports/spending/export?from=2025-07&to=2025-08&kind=income`)
      .expect(200);
    expect(income.headers['content-disposition']).toContain('ajkerhisab-income-');

    const networth = await as(user)
      .get(`${base(user)}/reports/networth/export?from=2025-07&to=2025-08`)
      .expect(200);
    expect(networth.text.split('\r\n').slice(0, 3)).toEqual([
      '\uFEFF"Month","As of","Liquid","Assets","Liabilities","Net worth"',
      '"2025-07","2025-07-31","8810.00","9210.00","1050.00","8160.00"',
      '"2025-08","2025-08-31","8640.00","9040.00","850.00","8190.00"',
    ]);

    await as(user)
      .get(`${base(user)}/reports/goals/export?from=2025-07&to=2025-08`)
      .expect(400);

    const audits = await h.database.db
      .select({ action: auditEvents.action, metadata: auditEvents.metadata })
      .from(auditEvents)
      .where(eq(auditEvents.workspaceId, user.workspaceId));
    const exported = audits.filter((a) => a.action === 'reports.exported');
    expect(exported.map((a) => a.metadata)).toEqual([
      { report: 'cashflow', from: '2025-07', to: '2025-08', format: 'csv' },
      { report: 'spending', from: '2025-07', to: '2025-08', format: 'csv' },
      { report: 'spending', from: '2025-07', to: '2025-08', format: 'csv' },
      { report: 'networth', from: '2025-07', to: '2025-08', format: 'csv' },
    ]);
  });

  it('starts empty and refuses bad ranges', async () => {
    const user = await onboardedUser(h);
    const thisMonth = todayInDhaka().slice(0, 7);
    const from = shiftMonth(thisMonth, -11);
    const empty = await report(user, `cashflow?from=${from}&to=${thisMonth}`);
    expect(empty.firstMonth).toBeNull();
    expect(empty.firstActivityMonth).toBeNull();
    expect(empty.months).toHaveLength(12);
    expect(empty.totals).toEqual({
      income: '0',
      expenses: '0',
      net: '0',
      cashIn: '0',
      cashOut: '0',
      netCash: '0',
    });
    expect(await report(user, `spending?from=${from}&to=${thisMonth}`)).toMatchObject({
      total: '0',
      categories: [],
    });
    expect((await report(user, `networth?from=${thisMonth}&to=${thisMonth}`)).accounts).toEqual([]);

    // 24 months is the longest range.
    await as(user)
      .get(`${base(user)}/reports/cashflow?from=${shiftMonth(thisMonth, -23)}&to=${thisMonth}`)
      .expect(200);
    for (const query of [
      `from=${shiftMonth(thisMonth, -24)}&to=${thisMonth}`,
      'from=2025-08&to=2025-07',
      'from=2025-13&to=2025-12',
      'from=2025-07',
    ]) {
      await as(user)
        .get(`${base(user)}/reports/cashflow?${query}`)
        .expect(400);
    }
    const future = await as(user)
      .get(`${base(user)}/reports/networth?from=${thisMonth}&to=${shiftMonth(thisMonth, 1)}`)
      .expect(400);
    expect(future.body.code).toBe('future_month');
    await as(user)
      .get(`${base(user)}/reports/spending?from=2025-07&to=2025-07&kind=transfer`)
      .expect(400);
  });

  it('lets a viewer read and export, and never mixes in or leaks another workspace', async () => {
    const { user } = await scenario();
    const viewer = await signIn(h);
    const { rows } = await h.database.db.execute<{ id: string }>(
      sql`select id from users where email = ${viewer.email}`,
    );
    await h.database.db
      .insert(workspaceMembers)
      .values({ workspaceId: user.workspaceId, userId: rows[0]!.id, role: 'viewer' });
    const asViewer = { ...viewer, workspaceId: user.workspaceId } as User;
    expect((await report(asViewer, 'cashflow?from=2025-07&to=2025-07')).totals.income).toBe(
      '300000',
    );
    await as(asViewer)
      .get(`${base(user)}/reports/spending/export?from=2025-07&to=2025-07`)
      .expect(200);

    const other = await onboardedUser(h);
    for (const path of [
      'cashflow?from=2025-07&to=2025-08',
      'spending?from=2025-07&to=2025-08',
      'networth?from=2025-07&to=2025-08',
      // Every CSV export, not just one.
      ...reportNameSchema.options.map((r) => `${r}/export?from=2025-07&to=2025-08`),
    ]) {
      await as(other)
        .get(`${base(user)}/reports/${path}`)
        .expect(404);
      await h.http
        .get(`${base(user)}/reports/${path}`)
        .set('Origin', ORIGIN)
        .expect(401);
    }
    expect((await report(other, 'cashflow?from=2025-07&to=2025-08')).totals.income).toBe('0');
    expect((await report(other, 'networth?from=2025-07&to=2025-08')).accounts).toEqual([]);
  });
});

/**
 * Budget performance, savings progress and debt summary (FR-REP-004, P4-06b) over last month (P)
 * and this month (T). Past budgets can't be set through the API, so last month's are inserted.
 */
describe('planning reports', () => {
  const T = todayInDhaka().slice(0, 7);
  const P = shiftMonth(T, -1);

  async function planningScenario() {
    const user = await onboardedUser(h);
    const api = as(user);
    const cash = (
      await api
        .post(`${base(user)}/accounts`, {
          name: 'Cash',
          type: 'cash',
          openingBalance: '100000',
          openingDate: `${P}-01`,
        })
        .expect(201)
    ).body.id as string;
    const cats = (await api.get(`${base(user)}/categories`).expect(200)).body.categories as {
      id: string;
      kind: string;
      defaultKey: string | null;
    }[];
    const food = cats.find((c) => c.kind === 'expense' && c.defaultKey !== 'interest')!.id;
    const interest = cats.find((c) => c.defaultKey === 'interest')!.id;
    const groceries = (
      await api
        .post(`${base(user)}/categories`, { name: 'Groceries', kind: 'expense', parentId: food })
        .expect(201)
    ).body.id as string;
    const spend = (amount: string, date: string, categoryId: string) =>
      api
        .post(`${base(user)}/transactions`, {
          kind: 'expense',
          amount,
          date,
          accountId: cash,
          categoryId,
          description: 'Spend',
        })
        .expect(201);
    await spend('20000', `${P}-10`, food);
    await spend('5000', `${P}-11`, groceries);
    await spend('3000', `${T}-01`, food);

    // Budgets: last month overall 300 (spent 255 with groceries and the loan interest) and food
    // 200 (spent 250 with groceries: over);
    // this month overall 20 (spent 30: over) and food 50.
    await h.database.db.insert(budgets).values([
      { workspaceId: user.workspaceId, month: `${P}-01`, categoryId: null, limitAmount: 30000n },
      { workspaceId: user.workspaceId, month: `${P}-01`, categoryId: food, limitAmount: 20000n },
    ]);
    await api
      .post(`${base(user)}/budgets`, { month: T, categoryId: null, limit: '2000' })
      .expect(201);
    await api
      .post(`${base(user)}/budgets`, { month: T, categoryId: food, limit: '5000' })
      .expect(201);

    // Savings: ৳100 set aside last month; this month ৳50 more and ৳20 withdrawn.
    const trip = (
      await api.post(`${base(user)}/goals`, { name: 'Trip', target: '50000' }).expect(201)
    ).body.id as string;
    const allocate = (type: string, amount: string, date: string) =>
      api.post(`${base(user)}/goals/${trip}/allocations`, { type, amount, date }).expect(201);
    await allocate('add', '10000', `${P}-05`);
    await allocate('add', '5000', `${T}-01`);
    await allocate('withdraw', '2000', `${T}-01`);

    // Debts: borrowed ৳400 into cash, due on the 20th of last month; repaid ৳100 + ৳5 interest
    // last month and the rest this month. Lent ৳70 from before; a ৳20 + ৳1 collection this
    // month is reversed. A cancelled debt never appears.
    const debt = async (body: object) =>
      (await api.post(`${base(user)}/debts`, body).expect(201)).body.id as string;
    const loan = await debt({
      direction: 'borrowed',
      name: 'Loan',
      counterparty: 'Karim',
      amount: '40000',
      opening: 'moved',
      accountId: cash,
      startDate: `${P}-02`,
      dueDate: `${P}-20`,
    });
    const lent = await debt({
      direction: 'lent',
      name: 'Lent',
      counterparty: 'Rina',
      amount: '7000',
      opening: 'existing',
      startDate: `${P}-03`,
    });
    const mistake = await debt({
      direction: 'borrowed',
      name: 'Mistake',
      counterparty: 'Nobody',
      amount: '999',
      opening: 'existing',
      startDate: `${P}-04`,
    });
    await api.post(`${base(user)}/debts/${mistake}/cancel`, {}).expect(200);
    const repay = async (id: string, principal: string, interestAmount: string, date: string) =>
      (
        await api
          .post(`${base(user)}/debts/${id}/repay`, {
            principal,
            interest: interestAmount,
            accountId: cash,
            date,
          })
          .expect(201)
      ).body.entryId as string;
    await repay(loan, '10000', '500', `${P}-15`);
    await repay(loan, '30000', '0', `${T}-01`);
    const collection = await repay(lent, '2000', '100', `${T}-01`);
    await api.post(`${base(user)}/debts/${lent}/repayments/${collection}/reverse`, {}).expect(200);
    return { user, food, groceries, interest, trip, loan, lent };
  }

  it('match the Budgets page, goal allocations and debt entries month by month', async () => {
    const s = await planningScenario();
    const { user } = s;

    const budgetReport = await report(user, `budgets?from=${P}&to=${T}`);
    expect(budgetReport.months).toEqual([
      { month: P, budgetCount: 2, overCount: 1, overallLimit: '30000', spent: '25500' },
      { month: T, budgetCount: 2, overCount: 1, overallLimit: '2000', spent: '3000' },
    ]);
    expect(budgetReport.categories).toEqual([
      {
        categoryId: s.food,
        name: expect.any(String),
        parentName: null,
        budgetedMonths: 2,
        limit: '25000',
        spent: '28000',
        overMonths: 1,
      },
    ]);
    // The Budgets page agrees, month by month.
    for (const month of [P, T]) {
      const page = (
        await as(user)
          .get(`${base(user)}/budgets?month=${month}`)
          .expect(200)
      ).body;
      const m = budgetReport.months.find((x: { month: string }) => x.month === month);
      expect(page.budgets.length).toBe(m.budgetCount);
      expect(page.budgets.filter((b: { over: boolean }) => b.over).length).toBe(m.overCount);
      expect(page.budgets.find((b: { categoryId: string | null }) => !b.categoryId).spent).toBe(
        m.spent,
      );
    }

    expect(await report(user, `savings?from=${P}&to=${P}`)).toMatchObject({
      months: [{ month: P, allocated: '10000' }],
      totals: { allocated: '10000', savedAtEnd: '10000', target: '50000' },
      goals: [{ goalId: s.trip, allocated: '10000', savedAtEnd: '10000', percentAtEnd: 20 }],
    });
    const savings = await report(user, `savings?from=${P}&to=${T}`);
    expect(savings.months).toEqual([
      { month: P, allocated: '10000' },
      { month: T, allocated: '3000' },
    ]);
    expect(savings.goals[0]).toMatchObject({
      savedAtEnd: '13000',
      allocated: '13000',
      percentAtEnd: 26,
    });
    const goal = (
      await as(user)
        .get(`${base(user)}/goals/${s.trip}`)
        .expect(200)
    ).body;
    expect(goal.saved).toBe(savings.goals[0].savedAtEnd);

    const last = await report(user, `debts?from=${P}&to=${P}`);
    expect(last.totals).toEqual({
      borrowedOutstanding: '30000',
      lentOutstanding: '7000',
      principalRepaid: '10000',
      interestPaid: '500',
      principalCollected: '0',
      interestReceived: '0',
    });
    expect(
      last.debts.map((d: { debtId: string; outstandingAtEnd: string; status: string }) => [
        d.debtId,
        d.outstandingAtEnd,
        d.status,
      ]),
    ).toEqual([
      [s.loan, '30000', 'overdue'],
      [s.lent, '7000', 'open'],
    ]);
    // Interest paid is what Spending shows for the Interest category.
    const spending = await report(user, `spending?from=${P}&to=${P}`);
    expect(
      spending.categories.find((c: { categoryId: string }) => c.categoryId === s.interest).amount,
    ).toBe('500');

    const now = await report(user, `debts?from=${T}&to=${T}`);
    expect(now.totals).toEqual({
      borrowedOutstanding: '0',
      lentOutstanding: '7000',
      principalRepaid: '30000',
      interestPaid: '0',
      principalCollected: '0', // collected, then reversed
      interestReceived: '0',
    });
    expect(now.debts.map((d: { status: string }) => d.status)).toEqual(['settled', 'open']);
    const debtsPage = (
      await as(user)
        .get(`${base(user)}/debts`)
        .expect(200)
    ).body;
    expect(debtsPage.summary.lent).toBe(now.totals.lentOutstanding);
    expect(debtsPage.summary.borrowed).toBe(now.totals.borrowedOutstanding);

    // Before anything existed: no debts, nothing saved.
    const before = shiftMonth(P, -1);
    expect((await report(user, `debts?from=${before}&to=${before}`)).debts).toEqual([]);
    expect((await report(user, `savings?from=${before}&to=${before}`)).totals.savedAtEnd).toBe('0');
  });

  it('exports budgets, savings and debts as CSV, audited', async () => {
    const { user } = await planningScenario();
    const budgetsCsv = await as(user)
      .get(`${base(user)}/reports/budgets/export?from=${P}&to=${T}`)
      .expect(200);
    const budgetLines = budgetsCsv.text.split('\r\n');
    expect(budgetLines[0]).toBe(
      '\uFEFF"Budget","Main category","Budgeted months","Limit","Spent","Over months"',
    );
    expect(budgetLines[1]).toBe('"Overall","","2","320.00","285.00","1"');
    expect(budgetLines[2]).toMatch(/^"[^"]+","","2","250.00","280.00","1"$/);

    const savingsCsv = await as(user)
      .get(`${base(user)}/reports/savings/export?from=${P}&to=${T}`)
      .expect(200);
    expect(savingsCsv.text.split('\r\n').slice(1, 3)).toEqual([
      '"Trip","active","500.00","130.00","130.00","26"',
      '"Total","","500.00","130.00","130.00",""',
    ]);

    const debtsCsv = await as(user)
      .get(`${base(user)}/reports/debts/export?from=${P}&to=${P}`)
      .expect(200);
    expect(debtsCsv.headers['content-disposition']).toContain(`ajkerhisab-debts-${P}-to-${P}.csv`);
    expect(debtsCsv.text.split('\r\n').slice(1, 3)).toEqual([
      '"Loan","Karim","borrowed","400.00","300.00","100.00","5.00","overdue"',
      '"Lent","Rina","lent","70.00","70.00","0.00","0.00","open"',
    ]);

    const audits = await h.database.db
      .select({ metadata: auditEvents.metadata })
      .from(auditEvents)
      .where(eq(auditEvents.workspaceId, user.workspaceId));
    expect(
      audits
        .map((a) => (a.metadata as { report?: string }).report)
        .filter((r): r is string => Boolean(r)),
    ).toEqual(['budgets', 'savings', 'debts']);
  });

  it('keeps each workspace’s planning reports to itself', async () => {
    const { user } = await planningScenario();
    const other = await onboardedUser(h);
    for (const name of ['budgets', 'savings', 'debts']) {
      await as(other)
        .get(`${base(user)}/reports/${name}?from=${P}&to=${T}`)
        .expect(404);
      await h.http
        .get(`${base(user)}/reports/${name}?from=${P}&to=${T}`)
        .set('Origin', ORIGIN)
        .expect(401);
    }
    expect(await report(other, `budgets?from=${P}&to=${T}`)).toMatchObject({ categories: [] });
    expect((await report(other, `savings?from=${P}&to=${T}`)).goals).toEqual([]);
    expect((await report(other, `debts?from=${P}&to=${T}`)).debts).toEqual([]);
    const future = await as(user)
      .get(`${base(user)}/reports/budgets?from=${T}&to=${shiftMonth(T, 1)}`)
      .expect(400);
    expect(future.body.code).toBe('future_month');
  });
});
