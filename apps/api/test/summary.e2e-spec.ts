import { randomUUID } from 'node:crypto';
import { sql, workspaceMembers } from '@ajkerhisab/db';
import { todayInDhaka } from '../src/common/dates.js';
import { boot, onboardedUser, ORIGIN, shutdown, signIn, type Harness } from './helpers.js';

/**
 * Financial summary (FR-DASH-001, P3-11): monthly income, expenses, net cash flow and balances.
 * The reconciliation test builds a month with every kind of transaction, checks the figures by
 * hand, then checks they match the transaction list, the accounts page and the raw journal.
 */
let h: Harness;

beforeAll(async () => {
  h = await boot();
});

afterAll(async () => {
  await shutdown(h);
});

type User = Awaited<ReturnType<typeof onboardedUser>>;
interface Summary {
  month: string;
  asOf: string;
  income: string;
  expenses: string;
  netCashFlow: string;
  balances: { liquid: string; assets: string; liabilities: string; netWorth: string };
}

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

const summaryOf = async (u: User, month?: string) =>
  (
    await as(u)
      .get(`${base(u)}/summary${month ? `?month=${month}` : ''}`)
      .expect(200)
  ).body as Summary;

/**
 * Cash ৳1,000 and Bank ৳5,000 opened mid-June 2025, an Investments account (other asset, not
 * liquid) and a credit card; then
 * July and August 2025 with income, expenses (cash, bank, card, split), transfers, a card
 * payment, a correction, a reversal, a date change across months and a refund the next month.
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
  }[];
  const income = cats.find((c) => c.kind === 'income')!.id;
  const [food, dining] = cats.filter((c) => c.kind === 'expense').map((c) => c.id) as [
    string,
    string,
  ];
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

  await post(tx('income', '300000', '2025-07-01', bank, { categoryId: income }));
  await post(tx('expense', '20000', '2025-07-05', cash, { categoryId: food }));
  await post(
    tx('expense', '30000', '2025-07-06', bank, {
      splits: [
        { categoryId: food, amount: '18000' },
        { categoryId: dining, amount: '12000' },
      ],
    }),
  );
  await post(tx('expense', '15000', '2025-07-07', card, { categoryId: dining }));
  await post(tx('transfer', '50000', '2025-07-08', bank, { toAccountId: cash }));
  await post(tx('transfer', '40000', '2025-07-09', bank, { toAccountId: investments }));
  await post(tx('card_payment', '10000', '2025-07-10', bank, { toAccountId: card }));
  // Corrected from ৳99.99 to ৳50: only the new amount counts.
  const corrected = await post(tx('expense', '9999', '2025-07-11', cash, { categoryId: food }));
  await api.patch(`${base(user)}/transactions/${corrected}`, { amount: '5000' }).expect(200);
  // Reversed: nets to zero.
  const reversed = await post(tx('expense', '7000', '2025-07-12', cash, { categoryId: food }));
  await api.post(`${base(user)}/transactions/${reversed}/reverse`, {}).expect(200);
  // Moved from July to August by an edit.
  const bonus = await post(tx('income', '1000', '2025-07-13', cash, { categoryId: income }));
  await api.patch(`${base(user)}/transactions/${bonus}`, { date: '2025-08-02' }).expect(200);
  // Refunded ৳30 in August: reduces August's expenses, not July's.
  const dinner = await post(tx('expense', '8000', '2025-07-20', cash, { categoryId: dining }));
  await api
    .post(`${base(user)}/transactions/${dinner}/refunds`, {
      amount: '3000',
      date: '2025-08-03',
      description: 'Part refund',
    })
    .expect(201);
  return { user, cash, bank, investments, card };
}

describe('financial summary', () => {
  it('reconciles with the ledger: hand-checked totals, the transaction list, accounts and journal', async () => {
    const { user } = await scenario();

    // July by hand. Income: salary only (the bonus moved to August).
    // Expenses: 20000 + 30000 split + 15000 card + 5000 corrected + 8000 dinner = 78000.
    // Cash flow: Bank +300000 −30000 −50000 −40000 −10000 = +170000;
    //            Cash −20000 +50000 −5000 −8000 = +17000. Card purchase and investments are not liquid.
    const july = await summaryOf(user, '2025-07');
    expect(july).toEqual({
      month: '2025-07',
      asOf: '2025-07-31',
      income: '300000',
      expenses: '78000',
      netCashFlow: '187000',
      balances: {
        liquid: '787000', // Cash 117000 + Bank 670000
        assets: '827000', // + Investments 40000
        liabilities: '5000', // card 15000 − 10000 paid
        netWorth: '822000',
      },
    });

    // August: the bonus and the refund (expenses can be negative in a refund-only month).
    const august = await summaryOf(user, '2025-08');
    expect(august).toMatchObject({
      income: '1000',
      expenses: '-3000',
      netCashFlow: '4000',
      balances: { liquid: '791000', assets: '831000', liabilities: '5000', netWorth: '826000' },
    });

    // June: opening balances are balances, never income or cash flow.
    expect(await summaryOf(user, '2025-06')).toMatchObject({
      asOf: '2025-06-30',
      income: '0',
      expenses: '0',
      netCashFlow: '0',
      balances: { liquid: '600000', assets: '600000', liabilities: '0', netWorth: '600000' },
    });
    expect((await summaryOf(user, '2025-05')).balances.netWorth).toBe('0');

    // The transaction list agrees: posted income, and posted expenses less posted refunds.
    for (const s of [july, august]) {
      const listed = (
        await as(user)
          .get(`${base(user)}/transactions?month=${s.month}&kind=income,expense,refund&limit=100`)
          .expect(200)
      ).body.transactions as { kind: string; amount: string; status: string }[];
      const total = (kind: string) =>
        listed
          .filter((t) => t.kind === kind && t.status === 'posted')
          .reduce((sum, t) => sum + BigInt(t.amount), 0n);
      expect(BigInt(s.income)).toBe(total('income'));
      expect(BigInt(s.expenses)).toBe(total('expense') - total('refund'));
    }

    // Today's balances are the accounts page's.
    const now = await summaryOf(user);
    expect(now.month).toBe(todayInDhaka().slice(0, 7));
    expect(now.asOf).toBe(todayInDhaka());
    const accounts = (
      await as(user)
        .get(`${base(user)}/accounts`)
        .expect(200)
    ).body;
    expect(now.balances).toEqual(accounts.summary);

    // And the raw journal: all income and expense lines ever posted add up to the monthly totals.
    const { rows } = await h.database.db.execute<{ income: string; expenses: string }>(sql`
      select (-coalesce(sum(l.amount) filter (where a.class = 'income'), 0))::text as income,
             coalesce(sum(l.amount) filter (where a.class = 'expense'), 0)::text as expenses
        from journal_lines l
        join ledger_accounts a on a.workspace_id = l.workspace_id and a.id = l.ledger_account_id
       where l.workspace_id = ${user.workspaceId}`);
    expect(BigInt(rows[0]!.income)).toBe(BigInt(july.income) + BigInt(august.income));
    expect(BigInt(rows[0]!.expenses)).toBe(BigInt(july.expenses) + BigInt(august.expenses));
  });

  it('starts at zero, defaults to this month and refuses future or malformed months', async () => {
    const user = await onboardedUser(h);
    const today = todayInDhaka();
    expect(await summaryOf(user)).toEqual({
      month: today.slice(0, 7),
      asOf: today,
      income: '0',
      expenses: '0',
      netCashFlow: '0',
      balances: { liquid: '0', assets: '0', liabilities: '0', netWorth: '0' },
    });
    const [y, m] = today.split('-').map(Number) as [number, number];
    const nextMonth = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`;
    const res = await as(user)
      .get(`${base(user)}/summary?month=${nextMonth}`)
      .expect(400);
    expect(res.body.code).toBe('future_month');
    await as(user)
      .get(`${base(user)}/summary?month=2025-13`)
      .expect(400);
    await as(user)
      .get(`${base(user)}/summary?month=july`)
      .expect(400);
  });

  it('lets a viewer read it, and never mixes in or leaks another workspace', async () => {
    const { user } = await scenario();
    const viewer = await signIn(h);
    const { rows } = await h.database.db.execute<{ id: string }>(
      sql`select id from users where email = ${viewer.email}`,
    );
    await h.database.db
      .insert(workspaceMembers)
      .values({ workspaceId: user.workspaceId, userId: rows[0]!.id, role: 'viewer' });
    expect(
      (await summaryOf({ ...viewer, workspaceId: user.workspaceId } as User, '2025-07')).income,
    ).toBe('300000');

    const other = await onboardedUser(h);
    await as(other)
      .get(`${base(user)}/summary`)
      .expect(404);
    expect(await summaryOf(other, '2025-07')).toMatchObject({
      income: '0',
      expenses: '0',
      netCashFlow: '0',
      balances: { netWorth: '0' },
    });
    await h.http
      .get(`${base(user)}/summary`)
      .set('Origin', ORIGIN)
      .expect(401);
  });
});
