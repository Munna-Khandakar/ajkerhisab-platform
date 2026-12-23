import { randomUUID } from 'node:crypto';
import {
  auditEvents,
  eq,
  journalEntries,
  journalLines,
  sql,
  workspaceMembers,
} from '@ajkerhisab/db';
import { MAX_EXPORT_ROWS } from '@ajkerhisab/contracts';
import { todayInDhaka } from '../src/common/dates.js';
import { TransactionsService } from '../src/modules/transactions/transactions.service.js';
import {
  boot,
  legacyOtherLiability,
  onboardedUser,
  ORIGIN,
  shutdown,
  signIn,
  type Harness,
} from './helpers.js';

/** Income and expense transactions (FR-TX-001, 006 edit, 007, 009, 010) over real HTTP. */
let h: Harness;

beforeAll(async () => {
  h = await boot();
});

afterAll(async () => {
  await shutdown(h);
});

type User = Awaited<ReturnType<typeof onboardedUser>>;
interface Category {
  id: string;
  name: string;
  kind: 'income' | 'expense';
}

const as = (u: { cookie: string }) => ({
  get: (path: string) => h.http.get(path).set('Cookie', u.cookie).set('Origin', ORIGIN),
  post: (path: string, body: unknown, key: string | null = randomUUID()) => {
    const req = h.http.post(path).set('Cookie', u.cookie).set('Origin', ORIGIN);
    return (key ? req.set('Idempotency-Key', key) : req).send(body as object);
  },
  patch: (path: string, body: unknown, key: string | null = randomUUID()) => {
    const req = h.http.patch(path).set('Cookie', u.cookie).set('Origin', ORIGIN);
    return (key ? req.set('Idempotency-Key', key) : req).send(body as object);
  },
});

const base = (u: { workspaceId: string }) => `/v1/workspaces/${u.workspaceId}`;

const tomorrow = () => {
  const d = new Date(`${todayInDhaka()}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
};

/** A user with Cash (৳1,000.00) and a card, plus the default categories. */
async function setup(u?: User) {
  const user = u ?? (await onboardedUser(h));
  const cash = (
    await as(user)
      .post(`${base(user)}/accounts`, { name: 'Cash', type: 'cash', openingBalance: '100000' })
      .expect(201)
  ).body;
  const card = (
    await as(user)
      .post(`${base(user)}/accounts`, { name: 'Card', type: 'credit_card' })
      .expect(201)
  ).body;
  const cats: Category[] = (
    await as(user)
      .get(`${base(user)}/categories`)
      .expect(200)
  ).body.categories;
  const income = cats.find((c) => c.kind === 'income')!;
  const expense = cats.find((c) => c.kind === 'expense')!;
  const otherExpense = cats.filter((c) => c.kind === 'expense')[1]!;
  return { user, cash, card, income, expense, otherExpense };
}

type Setup = Awaited<ReturnType<typeof setup>>;

const expenseBody = (s: Setup, extra: Record<string, unknown> = {}) => ({
  kind: 'expense',
  amount: '25050',
  date: '2025-03-10',
  accountId: s.cash.id,
  categoryId: s.expense.id,
  description: 'Weekly groceries',
  ...extra,
});

async function create(s: Setup, body: Record<string, unknown>, status = 201) {
  return (
    await as(s.user)
      .post(`${base(s.user)}/transactions`, body)
      .expect(status)
  ).body;
}

const balanceOf = async (s: Setup, accountId: string) =>
  (
    await as(s.user)
      .get(`${base(s.user)}/accounts/${accountId}`)
      .expect(200)
  ).body.balance as string;

const linesOf = (entryId: string) =>
  h.database.db
    .select({ accountId: journalLines.ledgerAccountId, amount: journalLines.amount })
    .from(journalLines)
    .where(eq(journalLines.entryId, entryId))
    .orderBy(journalLines.lineNo);

describe('recording income and expense', () => {
  it('posts an expense as Dr category · Cr account and an income as Dr account · Cr category', async () => {
    const s = await setup();
    const expense = await create(s, expenseBody(s, { note: 'Fish and rice' }));
    expect(expense).toMatchObject({
      kind: 'expense',
      amount: '25050',
      date: '2025-03-10',
      accountId: s.cash.id,
      categoryId: s.expense.id,
      description: 'Weekly groceries',
      note: 'Fish and rice',
      payeeId: null,
      tagIds: [],
      source: 'manual',
      edited: false,
      history: [],
    });
    const [catLine, cashLine] = await linesOf(expense.id);
    expect(catLine!.amount).toBe(25050n);
    expect(cashLine).toMatchObject({ accountId: s.cash.id, amount: -25050n });

    const income = await create(s, {
      ...expenseBody(s),
      kind: 'income',
      categoryId: s.income.id,
      amount: '500000',
      description: 'Salary',
    });
    const [cashIn, catIn] = await linesOf(income.id);
    expect(cashIn).toMatchObject({ accountId: s.cash.id, amount: 500000n });
    expect(catIn!.amount).toBe(-500000n);
    // ৳1,000.00 − ৳250.50 + ৳5,000.00
    expect(await balanceOf(s, s.cash.id)).toBe('574950');
  });

  it('records a card purchase as an expense that increases what is owed', async () => {
    const s = await setup();
    await create(s, expenseBody(s, { accountId: s.card.id, amount: '120000' }));
    expect(await balanceOf(s, s.card.id)).toBe('120000');
  });

  it('stores payee and tags, and audits without amounts or descriptions', async () => {
    const s = await setup();
    const payee = (
      await as(s.user)
        .post(`${base(s.user)}/payees`, { name: 'Shwapno' }, null)
        .expect(201)
    ).body;
    const tags = (
      await as(s.user)
        .get(`${base(s.user)}/tags`)
        .expect(200)
    ).body.tags as {
      id: string;
    }[];
    const tx = await create(
      s,
      expenseBody(s, { payeeId: payee.id, tagIds: [tags[1]!.id, tags[0]!.id] }),
    );
    expect(tx.payeeId).toBe(payee.id);
    expect([...tx.tagIds].sort()).toEqual([tags[0]!.id, tags[1]!.id].sort());

    const [event] = await h.database.db
      .select()
      .from(auditEvents)
      .where(eq(auditEvents.targetId, tx.id));
    expect(event).toMatchObject({
      action: 'transaction.created',
      metadata: { kind: 'expense', source: 'manual' },
    });
    expect(JSON.stringify(event!.metadata)).not.toMatch(/25050|groceries/i);
  });

  it('requires an Idempotency-Key and replays retries instead of posting twice', async () => {
    const s = await setup();
    await as(s.user)
      .post(`${base(s.user)}/transactions`, expenseBody(s), null)
      .expect(400);
    const key = randomUUID();
    const first = await as(s.user)
      .post(`${base(s.user)}/transactions`, expenseBody(s), key)
      .expect(201);
    const again = await as(s.user)
      .post(`${base(s.user)}/transactions`, expenseBody(s), key)
      .expect(201);
    expect(again.body.id).toBe(first.body.id);
    await as(s.user)
      .post(`${base(s.user)}/transactions`, expenseBody(s, { amount: '1' }), key)
      .expect(422);
    expect(await balanceOf(s, s.cash.id)).toBe('74950');
  });

  it('validates amounts, dates, descriptions and the category kind', async () => {
    const s = await setup();
    for (const amount of ['0', '-100', '100000000001', '12.5']) {
      await create(s, expenseBody(s, { amount }), 400);
    }
    await create(s, expenseBody(s, { amount: '100000000000' }));
    const future = await create(s, expenseBody(s, { date: tomorrow() }), 400);
    expect(future.code).toBe('future_date');
    await create(s, expenseBody(s, { date: todayInDhaka() }));
    await create(s, expenseBody(s, { description: '  ' }), 400);
    await create(s, expenseBody(s, { kind: 'transfer' }), 400);
    const mismatch = await create(s, expenseBody(s, { categoryId: s.income.id }), 400);
    expect(mismatch.code).toBe('category_kind_mismatch');
    await create(s, expenseBody(s, { workspaceId: randomUUID() }), 400);
  });

  it('refuses archived accounts, categories, payees and tags for new transactions', async () => {
    const s = await setup();
    const u = s.user;
    const payee = (
      await as(u)
        .post(`${base(u)}/payees`, { name: 'Old shop' }, null)
        .expect(201)
    ).body;
    const tag = (
      await as(u)
        .post(`${base(u)}/tags`, { name: 'Old tag' }, null)
        .expect(201)
    ).body;
    await as(u)
      .patch(`${base(u)}/payees/${payee.id}`, { archived: true }, null)
      .expect(200);
    await as(u)
      .patch(`${base(u)}/tags/${tag.id}`, { archived: true }, null)
      .expect(200);
    await as(u).patch(`${base(u)}/categories/${s.otherExpense.id}`, { archived: true }, null);
    await as(u)
      .patch(`${base(u)}/accounts/${s.card.id}`, { archived: true }, null)
      .expect(200);

    const codes = await Promise.all(
      [
        { accountId: s.card.id },
        { categoryId: s.otherExpense.id },
        { payeeId: payee.id },
        { tagIds: [tag.id] },
      ].map(async (extra) => (await create(s, expenseBody(s, extra), 422)).code),
    );
    expect(codes).toEqual([
      'account_archived',
      'category_archived',
      'payee_archived',
      'tag_archived',
    ]);
    // Internal ledger accounts (a category's, opening equity) are never usable as the account.
    const { rows } = await h.database.db.execute<{ id: string }>(
      sql`select id from ledger_accounts where workspace_id = ${u.workspaceId} and class = 'equity'`,
    );
    await create(s, expenseBody(s, { accountId: rows[0]!.id }), 404);
  });
});

describe('listing', () => {
  it('lists the current versions newest first, filtered by month and kind, with paging', async () => {
    const s = await setup();
    await create(s, expenseBody(s, { date: '2025-02-28', description: 'Feb' }));
    const a = await create(s, expenseBody(s, { date: '2025-03-01', description: 'Mar 1' }));
    const b = await create(s, expenseBody(s, { date: '2025-03-15', description: 'Mar 15' }));
    const c = await create(s, {
      ...expenseBody(s, { date: '2025-03-15', description: 'Pay' }),
      kind: 'income',
      categoryId: s.income.id,
    });

    const march = (
      await as(s.user)
        .get(`${base(s.user)}/transactions?month=2025-03`)
        .expect(200)
    ).body;
    expect(march.transactions.map((t: { id: string }) => t.id)).toEqual([c.id, b.id, a.id]);
    expect(march.nextCursor).toBeNull();
    const incomes = (
      await as(s.user)
        .get(`${base(s.user)}/transactions?month=2025-03&kind=income`)
        .expect(200)
    ).body;
    expect(incomes.transactions.map((t: { id: string }) => t.id)).toEqual([c.id]);

    // Paging over all dates: no duplicates, no gaps, opening balances never listed.
    const seen: string[] = [];
    let cursor: string | null = null;
    do {
      const page: { transactions: { id: string }[]; nextCursor: string | null } = (
        await as(s.user)
          .get(`${base(s.user)}/transactions?limit=2${cursor ? `&cursor=${cursor}` : ''}`)
          .expect(200)
      ).body;
      seen.push(...page.transactions.map((t) => t.id));
      cursor = page.nextCursor;
    } while (cursor);
    expect(seen).toHaveLength(4);
    expect(new Set(seen).size).toBe(4);
    await as(s.user)
      .get(`${base(s.user)}/transactions?cursor=bogus`)
      .expect(400);
    await as(s.user)
      .get(`${base(s.user)}/transactions?month=2025-13`)
      .expect(400);
  });

  it('reconciles: listed expenses for a month equal the expense ledger lines', async () => {
    const s = await setup();
    for (const amount of ['1001', '2002', '3003']) {
      await create(s, expenseBody(s, { amount, date: '2025-04-02' }));
    }
    const edited = await create(s, expenseBody(s, { amount: '9999', date: '2025-04-03' }));
    await as(s.user)
      .patch(`${base(s.user)}/transactions/${edited.id}`, { amount: '4004' })
      .expect(200);
    const listed = (
      await as(s.user)
        .get(`${base(s.user)}/transactions?month=2025-04&kind=expense`)
        .expect(200)
    ).body.transactions as { amount: string }[];
    const listedTotal = listed.reduce((sum, t) => sum + BigInt(t.amount), 0n);
    const { rows } = await h.database.db.execute<{ total: string }>(sql`
      select coalesce(sum(l.amount), 0)::text as total
        from journal_lines l
        join journal_entries e on e.workspace_id = l.workspace_id and e.id = l.entry_id
        join ledger_accounts a on a.workspace_id = l.workspace_id and a.id = l.ledger_account_id
       where l.workspace_id = ${s.user.workspaceId} and a.class = 'expense'
         and e.entry_date >= '2025-04-01' and e.entry_date < '2025-05-01'`);
    expect(listedTotal).toBe(10010n);
    expect(BigInt(rows[0]!.total)).toBe(listedTotal);
  });
});

describe('search and filters', () => {
  /**
   * Cash and a bKash wallet; a subcategory "Hilsa" under the first expense category; a payee;
   * a tag; and five transactions, one of each shape the filters must handle.
   */
  async function fixture() {
    const s = await setup();
    const api = as(s.user);
    const wallet = (
      await api
        .post(`${base(s.user)}/accounts`, { name: 'Wallet bKash', type: 'bkash' })
        .expect(201)
    ).body as { id: string };
    const hilsa = (
      await api
        .post(
          `${base(s.user)}/categories`,
          { name: 'Hilsa', kind: 'expense', parentId: s.expense.id },
          null,
        )
        .expect(201)
    ).body as { id: string };
    const shop = (
      await api.post(`${base(s.user)}/payees`, { name: 'Karwan Bazar Store' }, null).expect(201)
    ).body as { id: string };
    const tag = (await api.get(`${base(s.user)}/tags`).expect(200)).body.tags[0] as { id: string };

    const fish = await create(
      s,
      expenseBody(s, {
        date: '2025-05-02',
        categoryId: hilsa.id,
        description: 'Fish for Eid',
        payeeId: shop.id,
      }),
    );
    const rent = await create(
      s,
      expenseBody(s, {
        date: '2025-05-10',
        categoryId: s.otherExpense.id,
        description: 'Flat rent',
        note: 'Paid 50% now',
        tagIds: [tag.id],
      }),
    );
    const salary = await create(s, {
      ...expenseBody(s, { date: '2025-06-01', description: 'Salary June' }),
      kind: 'income',
      categoryId: s.income.id,
    });
    const topUp = await create(s, {
      kind: 'transfer',
      amount: '5000',
      date: '2025-06-03',
      accountId: s.cash.id,
      toAccountId: wallet.id,
      description: 'Top up',
    });
    const { categoryId: _c, ...noCategory } = expenseBody(s);
    const split = await create(s, {
      ...noCategory,
      amount: '10000',
      date: '2025-06-05',
      description: 'Mixed shopping',
      splits: [
        { categoryId: s.otherExpense.id, amount: '6000' },
        { categoryId: hilsa.id, amount: '4000' },
      ],
    });
    return { s, wallet, hilsa, shop, tag, fish, rent, salary, topUp, split };
  }

  type Fixture = Awaited<ReturnType<typeof fixture>>;

  const ids = async (f: Fixture, query: string, status = 200) => {
    const res = await as(f.s.user)
      .get(`${base(f.s.user)}/transactions?${query}`)
      .expect(status);
    return status === 200 ? (res.body.transactions as { id: string }[]).map((t) => t.id) : [];
  };

  it('searches descriptions, notes, payees, categories and accounts, ignoring case', async () => {
    const f = await fixture();
    expect(await ids(f, 'q=FISH')).toEqual([f.fish.id]);
    expect(await ids(f, `q=${encodeURIComponent('50%')}`)).toEqual([f.rent.id]);
    expect(await ids(f, 'q=karwan')).toEqual([f.fish.id]);
    // A subcategory's name, and its main category's name, find it (and the split using it).
    expect(await ids(f, 'q=hilsa')).toEqual([f.split.id, f.fish.id]);
    expect(await ids(f, `q=${encodeURIComponent(f.s.expense.name)}`)).toEqual(
      expect.arrayContaining([f.split.id, f.fish.id]),
    );
    expect(await ids(f, 'q=bkash')).toEqual([f.topUp.id]);
    // LIKE wildcards are literal: "%" alone matches only text containing "%".
    expect(await ids(f, `q=${encodeURIComponent('%')}`)).toEqual([f.rent.id]);
    expect(await ids(f, 'q=_')).toEqual([]);
    expect(await ids(f, 'q=nothing-like-this')).toEqual([]);
    // Blank is no search.
    expect(await ids(f, 'q=%20%20')).toHaveLength(5);
    await ids(f, `q=${'x'.repeat(101)}`, 400);
  });

  it('filters by account on either side, category with its subcategories, payee and tag', async () => {
    const f = await fixture();
    expect(await ids(f, `accountId=${f.wallet.id}`)).toEqual([f.topUp.id]);
    expect(await ids(f, `accountId=${f.s.cash.id}`)).toHaveLength(5);
    expect(await ids(f, `categoryId=${f.hilsa.id}`)).toEqual([f.split.id, f.fish.id]);
    expect(await ids(f, `categoryId=${f.s.expense.id}`)).toEqual([f.split.id, f.fish.id]);
    expect(await ids(f, `categoryId=${f.s.otherExpense.id}`)).toEqual([f.split.id, f.rent.id]);
    expect(await ids(f, `categoryId=${f.s.income.id}`)).toEqual([f.salary.id]);
    expect(await ids(f, `payeeId=${f.shop.id}`)).toEqual([f.fish.id]);
    expect(await ids(f, `tagId=${f.tag.id}`)).toEqual([f.rent.id]);
    await ids(f, 'categoryId=not-a-uuid', 400);
  });

  it('filters by date range, combines every filter, and pages through the matches', async () => {
    const f = await fixture();
    expect(await ids(f, 'from=2025-05-10&to=2025-06-03')).toEqual([
      f.topUp.id,
      f.salary.id,
      f.rent.id,
    ]);
    expect(await ids(f, 'from=2025-06-02')).toEqual([f.split.id, f.topUp.id]);
    expect(await ids(f, 'to=2025-05-02')).toEqual([f.fish.id]);
    await ids(f, 'from=2025-06-02&to=2025-06-01', 400);
    await ids(f, 'month=2025-06&from=2025-06-01', 400);

    expect(
      await ids(f, `kind=expense&categoryId=${f.s.expense.id}&from=2025-06-01&q=mixed`),
    ).toEqual([f.split.id]);
    expect(await ids(f, `month=2025-05&categoryId=${f.s.otherExpense.id}`)).toEqual([f.rent.id]);

    const seen: string[] = [];
    let cursor: string | null = null;
    do {
      const page: { transactions: { id: string }[]; nextCursor: string | null } = (
        await as(f.s.user)
          .get(
            `${base(f.s.user)}/transactions?accountId=${f.s.cash.id}&limit=2${cursor ? `&cursor=${cursor}` : ''}`,
          )
          .expect(200)
      ).body;
      seen.push(...page.transactions.map((t) => t.id));
      cursor = page.nextCursor;
    } while (cursor);
    expect(seen).toEqual([f.split.id, f.topUp.id, f.salary.id, f.rent.id, f.fish.id]);
  });

  it('finds reversed transactions but never versions an edit replaced', async () => {
    const f = await fixture();
    const edited = (
      await as(f.s.user)
        .patch(`${base(f.s.user)}/transactions/${f.rent.id}`, { amount: '30000' })
        .expect(200)
    ).body as { id: string };
    await as(f.s.user)
      .post(`${base(f.s.user)}/transactions/${f.fish.id}/reverse`, {})
      .expect(200);
    expect(await ids(f, 'q=rent')).toEqual([edited.id]);
    expect(await ids(f, 'q=fish')).toEqual([f.fish.id]);
  });

  it('never finds another workspace’s transactions through its ids or names', async () => {
    const f = await fixture();
    const b = await setup();
    const asB = as(b.user);
    const own = await create(b, expenseBody(b, { description: 'Own groceries' }));
    for (const query of [
      `accountId=${f.s.cash.id}`,
      `categoryId=${f.hilsa.id}`,
      `payeeId=${f.shop.id}`,
      `tagId=${f.tag.id}`,
      'q=karwan',
      'q=fish',
    ]) {
      const list = (await asB.get(`${base(b.user)}/transactions?${query}`).expect(200)).body;
      expect(list.transactions).toEqual([]);
    }
    expect(
      (await asB.get(`${base(b.user)}/transactions?q=own`).expect(200)).body.transactions.map(
        (t: { id: string }) => t.id,
      ),
    ).toEqual([own.id]);
    await asB.get(`${base(f.s.user)}/transactions?q=fish`).expect(404);
  });

  describe('CSV export', () => {
    /** RFC 4180 reader for the tests: quoted fields, doubled quotes, CRLF rows. */
    function parseCsv(text: string): string[][] {
      const rows: string[][] = [];
      let row: string[] = [];
      let field = '';
      let quoted = false;
      for (let i = 0; i < text.length; i++) {
        const c = text[i]!;
        if (quoted) {
          if (c !== '"') {
            field += c;
          } else if (text[i + 1] === '"') {
            field += '"';
            i++;
          } else {
            quoted = false;
          }
        } else if (c === '"') {
          quoted = true;
        } else if (c === ',') {
          row.push(field);
          field = '';
        } else if (c === '\r' && text[i + 1] === '\n') {
          row.push(field);
          rows.push(row);
          row = [];
          field = '';
          i++;
        } else {
          field += c;
        }
      }
      return rows;
    }

    const COLUMNS = [
      'date',
      'type',
      'amount_bdt',
      'account',
      'destination',
      'category',
      'splits',
      'description',
      'note',
      'payee',
      'tags',
      'source',
      'status',
      'id',
      'refund_of_id',
    ];

    /** The export as objects keyed by column, after checking the file's framing. */
    const exported = async (u: User, query = '') => {
      const res = await as(u)
        .get(`${base(u)}/transactions/export${query ? `?${query}` : ''}`)
        .expect(200);
      expect(res.headers['content-type']).toBe('text/csv; charset=utf-8');
      expect(res.headers['cache-control']).toBe('no-store');
      expect(res.headers['content-disposition']).toBe(
        `attachment; filename="ajkerhisab-transactions-${todayInDhaka()}.csv"`,
      );
      const text = res.text;
      expect(text.charCodeAt(0)).toBe(0xfeff);
      expect(text.endsWith('\r\n')).toBe(true);
      const [header, ...rows] = parseCsv(text.slice(1));
      expect(header).toEqual(COLUMNS);
      return rows.map((r) => Object.fromEntries(COLUMNS.map((c, i) => [c, r[i]])));
    };

    it('exports what the list shows, with names, splits, payee, tags and source', async () => {
      const f = await fixture();
      const tagName = (
        await as(f.s.user)
          .get(`${base(f.s.user)}/tags`)
          .expect(200)
      ).body.tags.find((t: { id: string }) => t.id === f.tag.id).name as string;
      const hilsa = `${f.s.expense.name} › Hilsa`;

      const june = await exported(f.s.user, 'month=2025-06');
      expect(june).toEqual([
        {
          date: '2025-06-05',
          type: 'expense',
          amount_bdt: '100.00',
          account: 'Cash',
          destination: '',
          category: '',
          splits: `${f.s.otherExpense.name}: 60.00; ${hilsa}: 40.00`,
          description: 'Mixed shopping',
          note: '',
          payee: '',
          tags: '',
          source: 'manual',
          status: 'posted',
          id: f.split.id,
          refund_of_id: '',
        },
        expect.objectContaining({
          type: 'transfer',
          amount_bdt: '50.00',
          account: 'Cash',
          destination: 'Wallet bKash',
          category: '',
          id: f.topUp.id,
        }),
        expect.objectContaining({
          type: 'income',
          amount_bdt: '250.50',
          category: f.s.income.name,
          description: 'Salary June',
          id: f.salary.id,
        }),
      ]);
      const may = await exported(f.s.user, 'month=2025-05');
      expect(may).toEqual([
        expect.objectContaining({ id: f.rent.id, note: 'Paid 50% now', tags: tagName }),
        expect.objectContaining({ id: f.fish.id, category: hilsa, payee: 'Karwan Bazar Store' }),
      ]);
      // Same filters, same rows, same order as the list.
      for (const query of ['', 'q=hilsa', `categoryId=${f.s.otherExpense.id}`, 'kind=transfer']) {
        const listed = (
          await as(f.s.user)
            .get(`${base(f.s.user)}/transactions?${query}`)
            .expect(200)
        ).body.transactions.map((t: { id: string }) => t.id);
        expect((await exported(f.s.user, query)).map((r) => r.id)).toEqual(listed);
      }
    });

    it('neutralizes formulas, keeps Bangla text, and marks refunds and reversals', async () => {
      const f = await fixture();
      const risky = await create(
        f.s,
        expenseBody(f.s, {
          date: '2025-07-01',
          description: '=HYPERLINK("http://x","y")',
          note: '+8801700000000',
        }),
      );
      const bangla = await create(
        f.s,
        expenseBody(f.s, { date: '2025-07-02', description: 'ঈদের বাজার, "বড়" কেনাকাটা' }),
      );
      await as(f.s.user)
        .post(`${base(f.s.user)}/transactions/${bangla.id}/reverse`, {})
        .expect(200);
      const refund = (
        await as(f.s.user)
          .post(`${base(f.s.user)}/transactions/${risky.id}/refunds`, {
            amount: '1000',
            date: '2025-07-03',
            description: 'Part refund',
          })
          .expect(201)
      ).body;
      const rows = await exported(f.s.user, 'month=2025-07');
      const byId = new Map(rows.map((r) => [r.id, r]));
      expect(byId.get(risky.id)).toMatchObject({
        description: `'=HYPERLINK("http://x","y")`,
        note: `'+8801700000000`,
      });
      expect(byId.get(bangla.id)).toMatchObject({
        description: 'ঈদের বাজার, "বড়" কেনাকাটা',
        status: 'reversed',
      });
      expect(byId.get(refund.id)).toMatchObject({
        type: 'refund',
        amount_bdt: '10.00',
        account: 'Cash',
        category: f.s.expense.name,
        refund_of_id: risky.id,
      });
    });

    it('audits each export by row count only, never its contents', async () => {
      const f = await fixture();
      await exported(f.s.user, 'q=fish');
      const events = await h.database.db
        .select()
        .from(auditEvents)
        .where(eq(auditEvents.workspaceId, f.s.user.workspaceId));
      const exports = events.filter((e) => e.action === 'transactions.exported');
      expect(exports).toHaveLength(1);
      expect(exports[0]!.metadata).toEqual({ rows: 1, format: 'csv' });
      expect(JSON.stringify(exports[0])).not.toMatch(/fish|Karwan|250\.50|25050/i);
    });

    it('lets a viewer export, never leaks another workspace, and checks the filters', async () => {
      const f = await fixture();
      const viewer = await signIn(h);
      const { rows } = await h.database.db.execute<{ id: string }>(
        sql`select id from users where email = ${viewer.email}`,
      );
      await h.database.db
        .insert(workspaceMembers)
        .values({ workspaceId: f.s.user.workspaceId, userId: rows[0]!.id, role: 'viewer' });
      expect(
        await exported({ ...viewer, workspaceId: f.s.user.workspaceId } as User, 'q=fish'),
      ).toHaveLength(1);

      const b = await setup();
      await as(b.user)
        .get(`${base(f.s.user)}/transactions/export`)
        .expect(404);
      for (const query of [`accountId=${f.s.cash.id}`, `categoryId=${f.hilsa.id}`, 'q=fish']) {
        expect(await exported(b.user, query)).toEqual([]);
      }
      await as(f.s.user)
        .get(`${base(f.s.user)}/transactions/export?month=2025-06&from=2025-06-01`)
        .expect(400);
      await h.http
        .get(`${base(f.s.user)}/transactions/export`)
        .set('Origin', ORIGIN)
        .expect(401);
    });

    it('refuses an export over the row limit and asks for a shorter period', async () => {
      const s = await setup();
      // The real limit is MAX_EXPORT_ROWS (20,000). This test's app instance uses 50, so it
      // crosses the limit with 51 rows instead of inserting 20,001 (too slow on CI runners).
      const service = h.app.get(TransactionsService, { strict: false });
      expect(service.maxExportRows).toBe(MAX_EXPORT_ROWS);
      service.maxExportRows = 50;
      try {
        const { rows } = await h.database.db.execute<{ ledger: string }>(
          sql`select ledger_account_id as ledger from categories where id = ${s.expense.id}::uuid`,
        );
        // 51 expenses over 10 days from 2024-01-01: 26 of them fall on 1–5 January.
        await h.database.db.execute(sql`
          with e as (
            insert into journal_entries (workspace_id, entry_date, kind, description)
            select ${s.user.workspaceId}::uuid, date '2024-01-01' + (g % 10), 'expense', 'Bulk ' || g
              from generate_series(1, 51) g
            returning id
          )
          insert into journal_lines (workspace_id, entry_id, line_no, ledger_account_id, amount, currency)
          select ${s.user.workspaceId}::uuid, e.id, n, case n when 1 then ${rows[0]!.ledger}::uuid
                                                       else ${s.cash.id}::uuid end,
                 case n when 1 then 100 else -100 end, 'BDT'
            from e cross join (values (1), (2)) as v(n)`);
        const res = await as(s.user)
          .get(`${base(s.user)}/transactions/export`)
          .expect(400);
        expect(res.body.code).toBe('export_too_large');
        expect(res.body.message).toContain('up to 50 transactions');
        expect(await exported(s.user, 'from=2024-01-01&to=2024-01-05')).toHaveLength(26);
      } finally {
        service.maxExportRows = MAX_EXPORT_ROWS;
      }
    });
  });
});

describe('editing', () => {
  it('changes description, note, payee and tags in place, without touching the ledger', async () => {
    const s = await setup();
    const tx = await create(s, expenseBody(s));
    const payee = (
      await as(s.user)
        .post(`${base(s.user)}/payees`, { name: 'Bazaar' }, null)
        .expect(201)
    ).body;
    const tag = (
      await as(s.user)
        .get(`${base(s.user)}/tags`)
        .expect(200)
    ).body.tags[0];
    const before = await h.database.db.execute<{ n: number }>(
      sql`select count(*)::int as n from journal_entries where workspace_id = ${s.user.workspaceId}`,
    );
    const res = await as(s.user)
      .patch(`${base(s.user)}/transactions/${tx.id}`, {
        description: 'Bazaar run',
        note: 'Vegetables',
        payeeId: payee.id,
        tagIds: [tag.id],
      })
      .expect(200);
    expect(res.body).toMatchObject({
      id: tx.id,
      description: 'Bazaar run',
      note: 'Vegetables',
      payeeId: payee.id,
      tagIds: [tag.id],
      edited: false,
    });
    const after = await h.database.db.execute<{ n: number }>(
      sql`select count(*)::int as n from journal_entries where workspace_id = ${s.user.workspaceId}`,
    );
    expect(after.rows[0]!.n).toBe(before.rows[0]!.n);
    // Clearing works too.
    const cleared = await as(s.user)
      .patch(`${base(s.user)}/transactions/${tx.id}`, { payeeId: null, note: null, tagIds: [] })
      .expect(200);
    expect(cleared.body).toMatchObject({ payeeId: null, note: null, tagIds: [] });
    const actions = await h.database.db
      .select({ action: auditEvents.action, metadata: auditEvents.metadata })
      .from(auditEvents)
      .where(eq(auditEvents.targetId, tx.id));
    expect(actions.map((a) => a.action)).toEqual([
      'transaction.created',
      'transaction.updated',
      'transaction.updated',
    ]);
  });

  it('corrects amount, date, account or category by reversal + linked replacement', async () => {
    const s = await setup();
    const tag = (
      await as(s.user)
        .get(`${base(s.user)}/tags`)
        .expect(200)
    ).body.tags[0];
    const original = await create(s, expenseBody(s, { tagIds: [tag.id] }));
    const res = await as(s.user)
      .patch(`${base(s.user)}/transactions/${original.id}`, {
        amount: '30000',
        date: '2025-03-12',
        categoryId: s.otherExpense.id,
      })
      .expect(200);
    const current = res.body;
    expect(current.id).not.toBe(original.id);
    expect(current).toMatchObject({
      amount: '30000',
      date: '2025-03-12',
      categoryId: s.otherExpense.id,
      description: 'Weekly groceries',
      tagIds: [tag.id],
      edited: true,
    });
    expect(current.history).toEqual([
      expect.objectContaining({ id: original.id, amount: '25050', date: '2025-03-10' }),
    ]);

    // The original is reversed (not deleted) by an entry on its own date.
    const [orig] = await h.database.db
      .select()
      .from(journalEntries)
      .where(eq(journalEntries.id, original.id));
    expect(orig!.status).toBe('reversed');
    const [reversal] = await h.database.db
      .select()
      .from(journalEntries)
      .where(eq(journalEntries.reversesEntryId, original.id));
    expect(reversal).toMatchObject({ kind: 'reversal', entryDate: '2025-03-10' });
    expect(await balanceOf(s, s.cash.id)).toBe('70000');

    // Only the current version is listed; the old id is gone from reads and refuses edits.
    const list = (
      await as(s.user)
        .get(`${base(s.user)}/transactions`)
        .expect(200)
    ).body;
    expect(list.transactions.map((t: { id: string }) => t.id)).toEqual([current.id]);
    await as(s.user)
      .get(`${base(s.user)}/transactions/${original.id}`)
      .expect(404);
    const stale = await as(s.user)
      .patch(`${base(s.user)}/transactions/${original.id}`, { amount: '1' })
      .expect(409);
    expect(stale.body.code).toBe('transaction_replaced');

    // A second edit keeps the whole chain, newest first.
    const second = (
      await as(s.user)
        .patch(`${base(s.user)}/transactions/${current.id}`, { amount: '31000' })
        .expect(200)
    ).body;
    expect(second.history.map((v: { id: string }) => v.id)).toEqual([current.id, original.id]);
    const [event] = await h.database.db
      .select({ action: auditEvents.action, metadata: auditEvents.metadata })
      .from(auditEvents)
      .where(eq(auditEvents.targetId, second.id));
    expect(event).toEqual({
      action: 'transaction.edited',
      metadata: { replaces: current.id, fields: ['amount'] },
    });
  });

  it('can switch income ↔ expense when the category matches the new kind', async () => {
    const s = await setup();
    const tx = await create(s, expenseBody(s));
    await as(s.user)
      .patch(`${base(s.user)}/transactions/${tx.id}`, { kind: 'income' })
      .expect(400);
    const res = await as(s.user)
      .patch(`${base(s.user)}/transactions/${tx.id}`, { kind: 'income', categoryId: s.income.id })
      .expect(200);
    expect(res.body).toMatchObject({ kind: 'income', categoryId: s.income.id });
    expect(await balanceOf(s, s.cash.id)).toBe('125050');
  });

  it('lets an edit keep an archived account or category it already used, but not switch to one', async () => {
    const s = await setup();
    const tx = await create(s, expenseBody(s, { categoryId: s.otherExpense.id }));
    const u = s.user;
    await as(u).patch(`${base(u)}/categories/${s.otherExpense.id}`, { archived: true }, null);
    await as(u)
      .patch(`${base(u)}/accounts/${s.cash.id}`, { archived: true }, null)
      .expect(200);

    const edited = await as(u)
      .patch(`${base(u)}/transactions/${tx.id}`, { amount: '26000' })
      .expect(200);
    expect(edited.body).toMatchObject({ amount: '26000', categoryId: s.otherExpense.id });

    const other = await create(s, expenseBody(s, { accountId: s.card.id }));
    const refused = await as(u)
      .patch(`${base(u)}/transactions/${other.id}`, { categoryId: s.otherExpense.id })
      .expect(422);
    expect(refused.body.code).toBe('category_archived');
    await as(u)
      .patch(`${base(u)}/transactions/${other.id}`, { accountId: s.cash.id })
      .expect(422);
    await as(u)
      .patch(`${base(u)}/transactions/${edited.body.id}`, { date: tomorrow() })
      .expect(400);
  });

  it('replays an edit retried with the same key instead of correcting twice', async () => {
    const s = await setup();
    const tx = await create(s, expenseBody(s));
    const key = randomUUID();
    const first = await as(s.user)
      .patch(`${base(s.user)}/transactions/${tx.id}`, { amount: '100' }, key)
      .expect(200);
    const again = await as(s.user)
      .patch(`${base(s.user)}/transactions/${tx.id}`, { amount: '100' }, key)
      .expect(200);
    expect(again.body.id).toBe(first.body.id);
    expect(await balanceOf(s, s.cash.id)).toBe('99900');
  });
});

describe('authorization and isolation', () => {
  it('lets a viewer read transactions but not record or edit them', async () => {
    const s = await setup();
    const tx = await create(s, expenseBody(s));
    const viewer = await signIn(h);
    const { rows } = await h.database.db.execute<{ id: string }>(
      sql`select id from users where email = ${viewer.email}`,
    );
    await h.database.db
      .insert(workspaceMembers)
      .values({ workspaceId: s.user.workspaceId, userId: rows[0]!.id, role: 'viewer' });
    const v = as(viewer);
    await v.get(`${base(s.user)}/transactions`).expect(200);
    await v.get(`${base(s.user)}/transactions/${tx.id}`).expect(200);
    await v.post(`${base(s.user)}/transactions`, expenseBody(s)).expect(403);
    await v.patch(`${base(s.user)}/transactions/${tx.id}`, { description: 'x' }).expect(403);
  });

  it('never leaks transactions or lets another workspace use its accounts, categories, payees or tags', async () => {
    const a = await setup();
    const b = await setup();
    const payee = (
      await as(a.user)
        .post(`${base(a.user)}/payees`, { name: 'Secret' }, null)
        .expect(201)
    ).body;
    const tagA = (
      await as(a.user)
        .get(`${base(a.user)}/tags`)
        .expect(200)
    ).body.tags[0];
    const tx = await create(a, expenseBody(a, { description: 'Secret purchase' }));
    const asB = as(b.user);

    // Through A's workspace id: B is not a member.
    await asB.get(`${base(a.user)}/transactions`).expect(404);
    await asB.get(`${base(a.user)}/transactions/${tx.id}`).expect(404);
    await asB.post(`${base(a.user)}/transactions`, expenseBody(a)).expect(404);
    await asB.patch(`${base(a.user)}/transactions/${tx.id}`, { description: 'x' }).expect(404);

    // Through B's own workspace with A's ids.
    await asB.get(`${base(b.user)}/transactions/${tx.id}`).expect(404);
    await asB.patch(`${base(b.user)}/transactions/${tx.id}`, { amount: '1' }).expect(404);
    for (const extra of [
      { accountId: a.cash.id },
      { categoryId: a.expense.id },
      { payeeId: payee.id },
      { tagIds: [tagA.id] },
    ]) {
      await create(b, expenseBody(b, extra), 404);
    }
    const own = await create(b, expenseBody(b));
    await asB
      .patch(`${base(b.user)}/transactions/${own.id}`, { categoryId: a.expense.id })
      .expect(404);
    await asB.patch(`${base(b.user)}/transactions/${own.id}`, { payeeId: payee.id }).expect(404);
    await asB.patch(`${base(b.user)}/transactions/${own.id}`, { tagIds: [tagA.id] }).expect(404);

    const bList = (await asB.get(`${base(b.user)}/transactions`).expect(200)).body.transactions;
    expect(bList.map((t: { id: string }) => t.id)).toEqual([own.id]);
    expect(await balanceOf(a, a.cash.id)).toBe('74950');
  });

  it('rejects writes without a trusted Origin (CSRF)', async () => {
    const s = await setup();
    await h.http
      .post(`${base(s.user)}/transactions`)
      .set('Cookie', s.user.cookie)
      .set('Idempotency-Key', randomUUID())
      .send(expenseBody(s))
      .expect(403);
  });
});

describe('transfers and card payments', () => {
  const account = async (s: Setup, name: string, type: string, openingBalance = '0') =>
    (
      await as(s.user)
        .post(`${base(s.user)}/accounts`, { name, type, openingBalance })
        .expect(201)
    ).body as { id: string };

  const movement = (s: Setup, extra: Record<string, unknown>) => ({
    kind: 'transfer',
    amount: '30000',
    date: '2025-03-10',
    accountId: s.cash.id,
    description: 'Move money',
    ...extra,
  });

  /** Lines of the workspace on income or expense accounts. */
  const incomeExpenseLines = async (workspaceId: string) => {
    const { rows } = await h.database.db.execute<{ n: number }>(sql`
      select count(*)::int as n from journal_lines l
        join ledger_accounts a on a.workspace_id = l.workspace_id and a.id = l.ledger_account_id
       where l.workspace_id = ${workspaceId} and a.class in ('income', 'expense')`);
    return rows[0]!.n;
  };

  it('moves money between two accounts without any income or expense', async () => {
    const s = await setup();
    const bkash = await account(s, 'bKash', 'bkash');
    const tx = await create(s, movement(s, { toAccountId: bkash.id, tagIds: [] }));
    expect(tx).toMatchObject({
      kind: 'transfer',
      amount: '30000',
      accountId: s.cash.id,
      toAccountId: bkash.id,
      categoryId: null,
      payeeId: null,
      edited: false,
    });
    const [to, from] = await linesOf(tx.id);
    expect(to).toMatchObject({ accountId: bkash.id, amount: 30000n });
    expect(from).toMatchObject({ accountId: s.cash.id, amount: -30000n });
    expect(await balanceOf(s, s.cash.id)).toBe('70000');
    expect(await balanceOf(s, bkash.id)).toBe('30000');
    expect(await incomeExpenseLines(s.user.workspaceId)).toBe(0);
  });

  it('pays a card down to what it owes, never more', async () => {
    const s = await setup();
    await create(s, expenseBody(s, { accountId: s.card.id, amount: '120000' }));
    const lines = await incomeExpenseLines(s.user.workspaceId);
    const pay = (amount: string, status = 201) =>
      create(s, movement(s, { kind: 'card_payment', toAccountId: s.card.id, amount }), status);

    const first = await pay('50000');
    expect(first).toMatchObject({ kind: 'card_payment', toAccountId: s.card.id });
    expect(await balanceOf(s, s.card.id)).toBe('70000');
    expect(await balanceOf(s, s.cash.id)).toBe('50000');
    expect((await pay('70001', 400)).code).toBe('exceeds_card_balance');
    await pay('70000');
    expect(await balanceOf(s, s.card.id)).toBe('0');
    expect((await pay('1', 400)).code).toBe('exceeds_card_balance');
    // A card payment is not an expense: only the purchase touched a category.
    expect(await incomeExpenseLines(s.user.workspaceId)).toBe(lines);
  });

  it('checks the accounts fit the kind', async () => {
    const s = await setup();
    const bkash = await account(s, 'bKash', 'bkash');
    const loan = await legacyOtherLiability(h, s.user);
    const codes = async (body: Record<string, unknown>, status = 400) =>
      (await create(s, movement(s, body), status)).code;

    expect(await codes({ toAccountId: s.cash.id })).toBe('same_account');
    expect(await codes({ toAccountId: s.card.id })).toBe('destination_not_asset');
    expect(await codes({ toAccountId: loan.id })).toBe('destination_not_asset');
    expect(await codes({ accountId: s.card.id, toAccountId: bkash.id })).toBe('source_not_asset');
    expect(await codes({ kind: 'card_payment', toAccountId: bkash.id })).toBe('not_a_card');
    expect(await codes({ kind: 'card_payment', toAccountId: loan.id })).toBe('not_a_card');
    // Transfers have no category or payee (rejected by the schema).
    await create(s, movement(s, { toAccountId: bkash.id, categoryId: s.expense.id }), 400);
    await create(s, movement(s, { toAccountId: bkash.id, date: tomorrow() }), 400);
    // Archived and internal accounts.
    await as(s.user).patch(`${base(s.user)}/accounts/${bkash.id}`, { archived: true }, null);
    expect(await codes({ toAccountId: bkash.id }, 422)).toBe('account_archived');
    const { rows } = await h.database.db.execute<{ id: string }>(
      sql`select id from ledger_accounts where workspace_id = ${s.user.workspaceId} and class = 'equity'`,
    );
    expect(await codes({ toAccountId: rows[0]!.id }, 404)).toBe('account_not_found');
  });

  it('edits a transfer as a correction and keeps it a transfer', async () => {
    const s = await setup();
    const bkash = await account(s, 'bKash', 'bkash');
    const savings = await account(s, 'Savings', 'savings');
    const tx = await create(s, movement(s, { toAccountId: bkash.id }));
    const path = (id: string) => `${base(s.user)}/transactions/${id}`;

    const renamed = (await as(s.user).patch(path(tx.id), { description: 'To bKash' }).expect(200))
      .body;
    expect(renamed).toMatchObject({ id: tx.id, description: 'To bKash', edited: false });

    const moved = (
      await as(s.user).patch(path(tx.id), { toAccountId: savings.id, amount: '40000' }).expect(200)
    ).body;
    expect(moved).toMatchObject({ kind: 'transfer', toAccountId: savings.id, edited: true });
    expect(moved.history).toEqual([
      expect.objectContaining({ id: tx.id, toAccountId: bkash.id, amount: '30000' }),
    ]);
    expect(await balanceOf(s, bkash.id)).toBe('0');
    expect(await balanceOf(s, savings.id)).toBe('40000');
    expect(await balanceOf(s, s.cash.id)).toBe('60000');

    const code = async (body: Record<string, unknown>) =>
      (await as(s.user).patch(path(moved.id), body).expect(400)).body.code;
    expect(await code({ kind: 'income' })).toBe('kind_change_not_allowed');
    expect(await code({ categoryId: s.expense.id })).toBe('field_not_allowed');
    expect(await code({ toAccountId: s.cash.id })).toBe('same_account');
    expect(await code({ kind: 'card_payment' })).toBe('not_a_card');

    const expense = await create(s, expenseBody(s));
    const bad = await as(s.user).patch(path(expense.id), { kind: 'transfer' }).expect(400);
    expect(bad.body.code).toBe('kind_change_not_allowed');
    const misplaced = await as(s.user)
      .patch(path(expense.id), { toAccountId: bkash.id })
      .expect(400);
    expect(misplaced.body.code).toBe('field_not_allowed');
  });

  it('counts an edited card payment’s own amount as still owed', async () => {
    const s = await setup();
    await create(s, expenseBody(s, { accountId: s.card.id, amount: '120000' }));
    const pay = await create(
      s,
      movement(s, { kind: 'card_payment', toAccountId: s.card.id, amount: '100000' }),
    );
    const path = `${base(s.user)}/transactions/${pay.id}`;
    const over = await as(s.user).patch(path, { amount: '120001' }).expect(400);
    expect(over.body.code).toBe('exceeds_card_balance');
    const full = await as(s.user).patch(path, { amount: '120000' }).expect(200);
    expect(full.body).toMatchObject({ kind: 'card_payment', amount: '120000', edited: true });
    expect(await balanceOf(s, s.card.id)).toBe('0');
    // A transfer can become a card payment (and back) when the destination fits.
    const bkash = await account(s, 'bKash', 'bkash');
    const transfer = await create(s, movement(s, { toAccountId: bkash.id, amount: '100' }));
    await create(s, expenseBody(s, { accountId: s.card.id, amount: '100' }));
    const changed = await as(s.user)
      .patch(`${base(s.user)}/transactions/${transfer.id}`, {
        kind: 'card_payment',
        toAccountId: s.card.id,
      })
      .expect(200);
    expect(changed.body).toMatchObject({ kind: 'card_payment', toAccountId: s.card.id });
  });

  it('renames a card payment that paid the card in full', async () => {
    const s = await setup();
    await create(s, expenseBody(s, { accountId: s.card.id, amount: '120000' }));
    const pay = await create(
      s,
      movement(s, { kind: 'card_payment', toAccountId: s.card.id, amount: '120000' }),
    );
    const path = `${base(s.user)}/transactions/${pay.id}`;
    // The card owes nothing now; a descriptive edit (even resending the amount) is not a new payment.
    const renamed = await as(s.user)
      .patch(path, { description: 'Card bill, December', note: 'paid early', amount: '120000' })
      .expect(200);
    expect(renamed.body).toMatchObject({
      id: pay.id,
      description: 'Card bill, December',
      edited: false,
    });
    expect(await balanceOf(s, s.card.id)).toBe('0');
    // A real change is still checked against what the card owes.
    const over = await as(s.user).patch(path, { amount: '120001' }).expect(400);
    expect(over.body.code).toBe('exceeds_card_balance');
  });

  it('lists movements on their own and alongside income and expense', async () => {
    const s = await setup();
    const bkash = await account(s, 'bKash', 'bkash');
    await create(s, expenseBody(s, { accountId: s.card.id, amount: '5000' }));
    const transfer = await create(s, movement(s, { toAccountId: bkash.id, date: '2025-03-11' }));
    const payment = await create(
      s,
      movement(s, {
        kind: 'card_payment',
        toAccountId: s.card.id,
        amount: '5000',
        date: '2025-03-12',
      }),
    );
    const ids = async (query: string) =>
      (
        await as(s.user)
          .get(`${base(s.user)}/transactions${query}`)
          .expect(200)
      ).body.transactions.map((t: { id: string }) => t.id);
    expect(await ids('?kind=transfer,card_payment')).toEqual([payment.id, transfer.id]);
    expect(await ids('?kind=transfer')).toEqual([transfer.id]);
    expect(await ids('')).toHaveLength(3);
    await as(s.user)
      .get(`${base(s.user)}/transactions?kind=opening_balance`)
      .expect(400);
  });

  it('never moves money to or from another workspace’s accounts', async () => {
    const a = await setup();
    const b = await setup();
    const own = await account(b, 'bKash', 'bkash');
    await create(b, movement(b, { toAccountId: a.cash.id }), 404);
    await create(b, movement(b, { accountId: a.cash.id, toAccountId: own.id }), 404);
    await create(b, movement(b, { kind: 'card_payment', toAccountId: a.card.id }), 404);
    const tx = await create(b, movement(b, { toAccountId: own.id }));
    await as(b.user)
      .patch(`${base(b.user)}/transactions/${tx.id}`, { toAccountId: a.cash.id })
      .expect(404);
    expect(await balanceOf(a, a.cash.id)).toBe('100000');
  });
});

describe('split expenses', () => {
  /** A setup with a third expense category, for three-way splits. */
  const splitSetup = async () => {
    const s = await setup();
    const cats: Category[] = (
      await as(s.user)
        .get(`${base(s.user)}/categories`)
        .expect(200)
    ).body.categories;
    const third = cats.filter((c) => c.kind === 'expense')[2]!;
    return { ...s, third };
  };
  type SplitSetup = Awaited<ReturnType<typeof splitSetup>>;

  const splitBody = (s: SplitSetup, extra: Record<string, unknown> = {}) => {
    const { categoryId: _category, ...rest } = expenseBody(s);
    return {
      ...rest,
      amount: '100000',
      description: 'Split bazar',
      splits: [
        { categoryId: s.expense.id, amount: '75000' },
        { categoryId: s.otherExpense.id, amount: '25000' },
      ],
      ...extra,
    };
  };

  const categoryLines = async (s: SplitSetup, entryId: string) =>
    (await linesOf(entryId)).filter((l) => l.accountId !== s.cash.id && l.accountId !== s.card.id);

  it('posts one entry with a debit per category and a single account credit', async () => {
    const s = await splitSetup();
    const tx = await create(s, splitBody(s));
    expect(tx).toMatchObject({
      kind: 'expense',
      amount: '100000',
      accountId: s.cash.id,
      categoryId: null,
      splits: [
        { categoryId: s.expense.id, amount: '75000' },
        { categoryId: s.otherExpense.id, amount: '25000' },
      ],
    });
    const lines = await linesOf(tx.id);
    expect(lines).toHaveLength(3);
    expect(lines.map((l) => l.amount)).toEqual([75000n, 25000n, -100000n]);
    expect(lines[2]!.accountId).toBe(s.cash.id);
    expect(await balanceOf(s, s.cash.id)).toBe('0');

    // An unsplit transaction reports no splits; the list shows the same breakdown.
    const single = await create(s, expenseBody(s));
    expect(single.splits).toEqual([]);
    const list = (
      await as(s.user)
        .get(`${base(s.user)}/transactions`)
        .expect(200)
    ).body.transactions;
    expect(list.find((t: { id: string }) => t.id === tx.id).splits).toHaveLength(2);

    const [audit] = await h.database.db
      .select({ metadata: auditEvents.metadata })
      .from(auditEvents)
      .where(eq(auditEvents.targetId, tx.id));
    expect(audit!.metadata).toEqual({ kind: 'expense', source: 'manual', splitLines: 2 });
  });

  it('refuses a breakdown that does not add up, repeats a category or uses the wrong kind', async () => {
    const s = await splitSetup();
    const [first, second] = splitBody(s).splits;
    const off = await create(
      s,
      splitBody(s, { splits: [first, { ...second, amount: '24999' }] }),
      400,
    );
    expect(off.issues[0].path).toBe('splits');
    await create(
      s,
      splitBody(s, { splits: [first, { ...second, categoryId: s.expense.id }] }),
      400,
    );
    await create(s, splitBody(s, { splits: [first] }), 400);
    await create(s, splitBody(s, { categoryId: s.expense.id }), 400);
    await create(s, splitBody(s, { kind: 'income' }), 400);

    const wrongKind = await create(
      s,
      splitBody(s, { splits: [first, { ...second, categoryId: s.income.id }] }),
      400,
    );
    expect(wrongKind).toMatchObject({
      code: 'category_kind_mismatch',
      issues: [{ path: 'splits.1.categoryId' }],
    });
    await as(s.user).patch(`${base(s.user)}/categories/${s.third.id}`, { archived: true }, null);
    const archived = await create(
      s,
      splitBody(s, { splits: [first, { ...second, categoryId: s.third.id }] }),
      422,
    );
    expect(archived.code).toBe('category_archived');
    // Nothing was posted by any refused request.
    expect(await balanceOf(s, s.cash.id)).toBe('100000');
  });

  it('edits the breakdown as a correction and keeps descriptive edits in place', async () => {
    const s = await splitSetup();
    const tx = await create(s, splitBody(s));
    const u = s.user;

    const renamed = await as(u)
      .patch(`${base(u)}/transactions/${tx.id}`, { description: 'Bazar' })
      .expect(200);
    expect(renamed.body).toMatchObject({ id: tx.id, edited: false });
    expect(renamed.body.splits).toHaveLength(2);

    // A new amount with the old breakdown no longer adds up.
    const mismatch = await as(u)
      .patch(`${base(u)}/transactions/${tx.id}`, { amount: '120000' })
      .expect(400);
    expect(mismatch.body.code).toBe('split_total_mismatch');

    const threeWay = [
      { categoryId: s.expense.id, amount: '60000' },
      { categoryId: s.otherExpense.id, amount: '40000' },
      { categoryId: s.third.id, amount: '20000' },
    ];
    const edited = await as(u)
      .patch(`${base(u)}/transactions/${tx.id}`, { amount: '120000', splits: threeWay })
      .expect(200);
    expect(edited.body).toMatchObject({ edited: true, amount: '120000', splits: threeWay });
    expect(edited.body.history[0]).toMatchObject({
      id: tx.id,
      amount: '100000',
      categoryId: null,
      splits: splitBody(s).splits,
    });
    expect((await categoryLines(s, edited.body.id)).map((l) => l.amount)).toEqual([
      60000n,
      40000n,
      20000n,
    ]);
    expect(await balanceOf(s, s.cash.id)).toBe('-20000');

    // Back to one category, then split again.
    const single = await as(u)
      .patch(`${base(u)}/transactions/${edited.body.id}`, { categoryId: s.third.id })
      .expect(200);
    expect(single.body).toMatchObject({ categoryId: s.third.id, splits: [], amount: '120000' });
    const resplit = await as(u)
      .patch(`${base(u)}/transactions/${single.body.id}`, {
        amount: '100000',
        splits: splitBody(s).splits,
      })
      .expect(200);
    expect(resplit.body.splits).toHaveLength(2);
    expect(resplit.body.history).toHaveLength(3);

    // Income has no splits: switching needs a category, and splits stay refused.
    const toIncome = await as(u)
      .patch(`${base(u)}/transactions/${resplit.body.id}`, { kind: 'income' })
      .expect(400);
    expect(toIncome.body.code).toBe('category_required');
    const incomeSplit = await as(u)
      .patch(`${base(u)}/transactions/${resplit.body.id}`, {
        kind: 'income',
        splits: splitBody(s).splits,
      })
      .expect(400);
    expect(incomeSplit.body.code).toBe('splits_expense_only');
    const income = await as(u)
      .patch(`${base(u)}/transactions/${resplit.body.id}`, {
        kind: 'income',
        categoryId: s.income.id,
      })
      .expect(200);
    expect(income.body).toMatchObject({ kind: 'income', splits: [], categoryId: s.income.id });
    expect(await balanceOf(s, s.cash.id)).toBe('200000');
  });

  it('lets an edit keep an archived split category it already used, but not add one', async () => {
    const s = await splitSetup();
    const tx = await create(s, splitBody(s));
    const u = s.user;
    await as(u).patch(`${base(u)}/categories/${s.otherExpense.id}`, { archived: true }, null);
    await as(u).patch(`${base(u)}/categories/${s.third.id}`, { archived: true }, null);

    const kept = await as(u)
      .patch(`${base(u)}/transactions/${tx.id}`, {
        splits: [
          { categoryId: s.expense.id, amount: '50000' },
          { categoryId: s.otherExpense.id, amount: '50000' },
        ],
      })
      .expect(200);
    expect(kept.body.splits[1]).toMatchObject({ categoryId: s.otherExpense.id, amount: '50000' });

    const added = await as(u)
      .patch(`${base(u)}/transactions/${kept.body.id}`, {
        splits: [
          { categoryId: s.expense.id, amount: '50000' },
          { categoryId: s.third.id, amount: '50000' },
        ],
      })
      .expect(422);
    expect(added.body).toMatchObject({
      code: 'category_archived',
      issues: [{ path: 'splits.1.categoryId' }],
    });
  });

  it('refuses splits on transfers', async () => {
    const s = await splitSetup();
    const savings = (
      await as(s.user)
        .post(`${base(s.user)}/accounts`, { name: 'Savings', type: 'savings' })
        .expect(201)
    ).body;
    const transfer = await create(s, {
      kind: 'transfer',
      amount: '1000',
      date: '2025-03-10',
      accountId: s.cash.id,
      toAccountId: savings.id,
      description: 'Move',
    });
    const refused = await as(s.user)
      .patch(`${base(s.user)}/transactions/${transfer.id}`, { splits: splitBody(s).splits })
      .expect(400);
    expect(refused.body).toMatchObject({ code: 'field_not_allowed', issues: [{ path: 'splits' }] });
  });

  it('never splits into another workspace’s categories', async () => {
    const a = await splitSetup();
    const b = await splitSetup();
    const [first, second] = splitBody(a).splits;
    const refused = await create(
      a,
      splitBody(a, { splits: [first, { ...second, categoryId: b.otherExpense.id }] }),
      404,
    );
    expect(refused).toMatchObject({
      code: 'category_not_found',
      issues: [{ path: 'splits.1.categoryId' }],
    });
    const tx = await create(a, splitBody(a));
    await as(b.user)
      .patch(`${base(a.user)}/transactions/${tx.id}`, { splits: splitBody(b).splits })
      .expect(404);
    const edit = await as(a.user)
      .patch(`${base(a.user)}/transactions/${tx.id}`, {
        splits: [first, { ...second, categoryId: b.third.id }],
      })
      .expect(404);
    expect(edit.body.code).toBe('category_not_found');
  });
});

describe('refunds and reversals', () => {
  const refundOf = (s: Setup, id: string, body: Record<string, unknown>, key = randomUUID()) =>
    as(s.user).post(`${base(s.user)}/transactions/${id}/refunds`, body, key);
  const reverseOf = (s: Setup, id: string, key = randomUUID()) =>
    as(s.user).post(`${base(s.user)}/transactions/${id}/reverse`, {}, key);
  const refundBody = (extra: Record<string, unknown> = {}) => ({
    amount: '5000',
    date: '2025-03-12',
    description: 'Returned fish',
    ...extra,
  });
  const detail = async (s: Setup, id: string) =>
    (
      await as(s.user)
        .get(`${base(s.user)}/transactions/${id}`)
        .expect(200)
    ).body;

  it('refunds into the expense’s account and category, linked to it', async () => {
    const s = await setup();
    const payee = (
      await as(s.user)
        .post(`${base(s.user)}/payees`, { name: 'Fish market' }, null)
        .expect(201)
    ).body;
    const expense = await create(s, expenseBody(s, { payeeId: payee.id }));
    const refund = (await refundOf(s, expense.id, refundBody({ note: 'Bad fish' })).expect(201))
      .body;
    expect(refund).toMatchObject({
      kind: 'refund',
      amount: '5000',
      date: '2025-03-12',
      accountId: s.cash.id,
      categoryId: s.expense.id,
      payeeId: payee.id,
      refundOfId: expense.id,
      status: 'posted',
      description: 'Returned fish',
      note: 'Bad fish',
    });
    const [cashLine, catLine] = await linesOf(refund.id);
    expect(cashLine).toMatchObject({ accountId: s.cash.id, amount: 5000n });
    expect(catLine!.amount).toBe(-5000n);
    // ৳1,000.00 − ৳250.50 + ৳50.00
    expect(await balanceOf(s, s.cash.id)).toBe('79950');

    const original = await detail(s, expense.id);
    expect(original).toMatchObject({ refundedAmount: '5000' });
    expect(original.refunds).toEqual([
      { id: refund.id, date: '2025-03-12', amount: '5000', description: 'Returned fish' },
    ]);
    const listed = (
      await as(s.user)
        .get(`${base(s.user)}/transactions?kind=refund`)
        .expect(200)
    ).body.transactions;
    expect(listed.map((t: { id: string }) => t.id)).toEqual([refund.id]);

    const [audit] = await h.database.db
      .select({ action: auditEvents.action, metadata: auditEvents.metadata })
      .from(auditEvents)
      .where(eq(auditEvents.targetId, refund.id));
    expect(audit).toEqual({
      action: 'transaction.refunded',
      metadata: { refundOf: expense.id, source: 'manual' },
    });
  });

  it('never lets refunds add up to more than the expense, even at the same time', async () => {
    const s = await setup();
    const expense = await create(s, expenseBody(s, { amount: '10000' }));
    const both = await Promise.all([
      refundOf(s, expense.id, refundBody({ amount: '6000' })),
      refundOf(s, expense.id, refundBody({ amount: '6000' })),
    ]);
    expect(both.map((r) => r.status).sort()).toEqual([201, 400]);
    const over = (await refundOf(s, expense.id, refundBody({ amount: '4001' })).expect(400)).body;
    expect(over).toMatchObject({ code: 'exceeds_refundable', issues: [{ path: 'amount' }] });
    await refundOf(s, expense.id, refundBody({ amount: '4000' })).expect(201);
    const full = (await refundOf(s, expense.id, refundBody({ amount: '1' })).expect(400)).body;
    expect(full.code).toBe('exceeds_refundable');
    expect((await detail(s, expense.id)).refundedAmount).toBe('10000');
  });

  it('refunds only unsplit expenses, dated between the expense and today', async () => {
    const s = await setup();
    const expense = await create(s, expenseBody(s));
    const early = (await refundOf(s, expense.id, refundBody({ date: '2025-03-09' })).expect(400))
      .body;
    expect(early).toMatchObject({ code: 'before_original', issues: [{ path: 'date' }] });
    await refundOf(s, expense.id, refundBody({ date: tomorrow() })).expect(400);
    await refundOf(s, expense.id, refundBody({ accountId: s.card.id })).expect(400);

    const income = await create(s, {
      ...expenseBody(s),
      kind: 'income',
      categoryId: s.income.id,
    });
    expect((await refundOf(s, income.id, refundBody()).expect(400)).body.code).toBe(
      'not_refundable',
    );
    const refund = (await refundOf(s, expense.id, refundBody()).expect(201)).body;
    expect((await refundOf(s, refund.id, refundBody()).expect(400)).body.code).toBe(
      'not_refundable',
    );
    const { categoryId: _c, ...noCategory } = expenseBody(s);
    const split = await create(s, {
      ...noCategory,
      amount: '10000',
      splits: [
        { categoryId: s.expense.id, amount: '6000' },
        { categoryId: s.otherExpense.id, amount: '4000' },
      ],
    });
    expect((await refundOf(s, split.id, refundBody()).expect(400)).body.code).toBe(
      'split_not_refundable',
    );
  });

  it('keeps a refunded expense’s amount, date, account and category until its refunds are reversed', async () => {
    const s = await setup();
    const expense = await create(s, expenseBody(s));
    const refund = (await refundOf(s, expense.id, refundBody()).expect(201)).body;
    const u = s.user;

    const locked = await as(u)
      .patch(`${base(u)}/transactions/${expense.id}`, { amount: '30000' })
      .expect(409);
    expect(locked.body.code).toBe('has_refunds');
    await as(u)
      .patch(`${base(u)}/transactions/${expense.id}`, { categoryId: s.otherExpense.id })
      .expect(409);
    const renamed = await as(u)
      .patch(`${base(u)}/transactions/${expense.id}`, { description: 'Fish' })
      .expect(200);
    expect(renamed.body).toMatchObject({ id: expense.id, description: 'Fish' });

    // A refund changes only its text; kinds never switch to or from refund.
    const notEditable = await as(u)
      .patch(`${base(u)}/transactions/${refund.id}`, { amount: '100' })
      .expect(400);
    expect(notEditable.body).toMatchObject({
      code: 'refund_not_editable',
      issues: [{ path: 'amount' }],
    });
    const tag = (
      await as(u)
        .get(`${base(u)}/tags`)
        .expect(200)
    ).body.tags[0];
    const textEdit = await as(u)
      .patch(`${base(u)}/transactions/${refund.id}`, {
        description: 'Fish returned',
        note: 'Smelled off',
        tagIds: [tag.id],
      })
      .expect(200);
    expect(textEdit.body).toMatchObject({
      id: refund.id,
      description: 'Fish returned',
      note: 'Smelled off',
      tagIds: [tag.id],
      amount: '5000',
    });
    const toRefund = await as(u)
      .patch(`${base(u)}/transactions/${expense.id}`, { kind: 'refund' })
      .expect(400);
    expect(toRefund.body.code).toBe('kind_change_not_allowed');

    // Reverse the refund: the expense can change again.
    await reverseOf(s, refund.id).expect(200);
    const edited = await as(u)
      .patch(`${base(u)}/transactions/${expense.id}`, { amount: '30000' })
      .expect(200);
    expect(edited.body).toMatchObject({ amount: '30000', refundedAmount: '0', refunds: [] });
  });

  it('reverses a transaction: balances restored, still listed as reversed, nothing more to do', async () => {
    const s = await setup();
    const expense = await create(s, expenseBody(s));
    expect(await balanceOf(s, s.cash.id)).toBe('74950');
    const key = randomUUID();
    const reversed = (await reverseOf(s, expense.id, key).expect(200)).body;
    expect(reversed).toMatchObject({ id: expense.id, status: 'reversed', amount: '25050' });
    expect(await balanceOf(s, s.cash.id)).toBe('100000');
    // A retry with the same key replays; it never reverses twice.
    expect((await reverseOf(s, expense.id, key).expect(200)).body.id).toBe(expense.id);

    const [reversal] = await h.database.db
      .select({ date: journalEntries.entryDate, kind: journalEntries.kind })
      .from(journalEntries)
      .where(eq(journalEntries.reversesEntryId, expense.id));
    expect(reversal).toEqual({ date: '2025-03-10', kind: 'reversal' });

    const listed = (
      await as(s.user)
        .get(`${base(s.user)}/transactions`)
        .expect(200)
    ).body.transactions;
    expect(listed).toEqual([expect.objectContaining({ id: expense.id, status: 'reversed' })]);
    expect((await detail(s, expense.id)).status).toBe('reversed');

    for (const res of [
      await reverseOf(s, expense.id),
      await as(s.user).patch(`${base(s.user)}/transactions/${expense.id}`, { description: 'x' }),
      await refundOf(s, expense.id, refundBody()),
    ]) {
      expect(res.status).toBe(409);
      expect(res.body.code).toBe('transaction_reversed');
    }

    const [audit] = await h.database.db
      .select({ metadata: auditEvents.metadata })
      .from(auditEvents)
      .where(
        sql`${auditEvents.targetId} = ${expense.id} and ${auditEvents.action} = 'transaction.reversed'`,
      );
    expect(audit!.metadata).toEqual({ kind: 'expense' });
  });

  it('refuses to reverse an expense with refunds, and reverses edited versions and card payments', async () => {
    const s = await setup();
    const expense = await create(s, expenseBody(s));
    const refund = (await refundOf(s, expense.id, refundBody()).expect(201)).body;
    expect((await reverseOf(s, expense.id).expect(409)).body.code).toBe('has_refunds');
    await reverseOf(s, refund.id).expect(200);
    expect((await detail(s, expense.id)).refundedAmount).toBe('0');

    // An edited transaction: the current version is reversed; replaced ones stay history.
    const edited = (
      await as(s.user)
        .patch(`${base(s.user)}/transactions/${expense.id}`, { amount: '1000' })
        .expect(200)
    ).body;
    expect((await reverseOf(s, expense.id).expect(409)).body.code).toBe('transaction_replaced');
    await reverseOf(s, edited.id).expect(200);
    await as(s.user)
      .get(`${base(s.user)}/transactions/${expense.id}`)
      .expect(404);
    expect(await balanceOf(s, s.cash.id)).toBe('100000');

    // A card purchase and its payment: reversing the payment means the card owes again.
    await create(s, expenseBody(s, { accountId: s.card.id, amount: '20000' }));
    const payment = await create(s, {
      kind: 'card_payment',
      amount: '20000',
      date: '2025-03-11',
      accountId: s.cash.id,
      toAccountId: s.card.id,
      description: 'Card bill',
    });
    await reverseOf(s, payment.id).expect(200);
    // The accounts API shows a card's balance as what it owes.
    expect(await balanceOf(s, s.card.id)).toBe('20000');
  });

  it('lets a viewer see refunds but not record refunds or reverse', async () => {
    const s = await setup();
    const tx = await create(s, expenseBody(s));
    const viewer = await signIn(h);
    const { rows } = await h.database.db.execute<{ id: string }>(
      sql`select id from users where email = ${viewer.email}`,
    );
    await h.database.db
      .insert(workspaceMembers)
      .values({ workspaceId: s.user.workspaceId, userId: rows[0]!.id, role: 'viewer' });
    const v = as(viewer);
    await v.post(`${base(s.user)}/transactions/${tx.id}/refunds`, refundBody()).expect(403);
    await v.post(`${base(s.user)}/transactions/${tx.id}/reverse`, {}).expect(403);
    await v.get(`${base(s.user)}/transactions?kind=expense,refund`).expect(200);
  });

  it('never refunds or reverses another workspace’s transactions', async () => {
    const a = await setup();
    const b = await setup();
    const tx = await create(a, expenseBody(a));
    const asB = as(b.user);
    await asB.post(`${base(a.user)}/transactions/${tx.id}/refunds`, refundBody()).expect(404);
    await asB.post(`${base(a.user)}/transactions/${tx.id}/reverse`, {}).expect(404);
    // Through B's own workspace, A's id looks like a missing one.
    const refund = await asB
      .post(`${base(b.user)}/transactions/${tx.id}/refunds`, refundBody())
      .expect(404);
    expect(refund.body.code).toBe('transaction_not_found');
    await asB.post(`${base(b.user)}/transactions/${tx.id}/reverse`, {}).expect(404);
    expect(await balanceOf(a, a.cash.id)).toBe('74950');
    expect((await detail(a, tx.id)).status).toBe('posted');

    // B's own refunds can't carry A's tags, when recorded or edited.
    const [tagA] = (
      await as(a.user)
        .get(`${base(a.user)}/tags`)
        .expect(200)
    ).body.tags as {
      id: string;
    }[];
    const own = await create(b, expenseBody(b));
    await asB
      .post(`${base(b.user)}/transactions/${own.id}/refunds`, refundBody({ tagIds: [tagA!.id] }))
      .expect(404);
    const ownRefund = (
      await asB.post(`${base(b.user)}/transactions/${own.id}/refunds`, refundBody()).expect(201)
    ).body as { id: string };
    await asB
      .patch(`${base(b.user)}/transactions/${ownRefund.id}`, { tagIds: [tagA!.id] })
      .expect(404);
    expect((await detail(b, ownRefund.id)).tagIds).toEqual([]);
  });

  it('requires an Idempotency-Key to refund or reverse', async () => {
    const s = await setup();
    const tx = await create(s, expenseBody(s));
    await as(s.user)
      .post(`${base(s.user)}/transactions/${tx.id}/refunds`, refundBody(), null)
      .expect(400);
    await as(s.user)
      .post(`${base(s.user)}/transactions/${tx.id}/reverse`, {}, null)
      .expect(400);
  });
});
