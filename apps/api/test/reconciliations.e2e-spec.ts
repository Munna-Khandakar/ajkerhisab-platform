import { randomUUID } from 'node:crypto';
import type { Category } from '@ajkerhisab/contracts';
import {
  auditEvents,
  eq,
  journalEntries,
  ledgerAccounts,
  sql,
  workspaceMembers,
} from '@ajkerhisab/db';
import { todayInDhaka } from '../src/common/dates.js';
import { boot, onboardedUser, ORIGIN, shutdown, signIn, type Harness } from './helpers.js';

/** Account reconciliation (FR-ACC-006): statement comparison and checkpoints over real HTTP. */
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
  // Transaction edits are financial writes and need a key; account PATCH ignores it.
  patch: (path: string, body: unknown) =>
    h.http
      .patch(path)
      .set('Cookie', u.cookie)
      .set('Origin', ORIGIN)
      .set('Idempotency-Key', randomUUID())
      .send(body as object),
});

const base = (u: User) => `/v1/workspaces/${u.workspaceId}`;

async function setup() {
  const user = await onboardedUser(h);
  const bank = (
    await as(user)
      .post(`${base(user)}/accounts`, {
        name: 'Bank',
        type: 'bank',
        openingBalance: '100000',
        openingDate: '2025-01-01',
      })
      .expect(201)
  ).body;
  const card = (
    await as(user)
      .post(`${base(user)}/accounts`, {
        name: 'Card',
        type: 'credit_card',
        openingBalance: '450000',
        openingDate: '2025-01-01',
      })
      .expect(201)
  ).body;
  const cats: Category[] = (
    await as(user)
      .get(`${base(user)}/categories`)
      .expect(200)
  ).body.categories;
  const expense = cats.find((c) => c.kind === 'expense')!;
  const income = cats.find((c) => c.kind === 'income')!;
  return { user, bank, card, expense, income };
}

type Setup = Awaited<ReturnType<typeof setup>>;

async function spend(s: Setup, accountId: string, amount: string, date: string) {
  return (
    await as(s.user)
      .post(`${base(s.user)}/transactions`, {
        kind: 'expense',
        amount,
        date,
        accountId,
        categoryId: s.expense.id,
        description: 'Groceries',
      })
      .expect(201)
  ).body;
}

const compare = (s: Setup, accountId: string, statementDate: string, statementBalance: string) =>
  as(s.user).post(
    `${base(s.user)}/accounts/${accountId}/reconciliations/compare`,
    { statementDate, statementBalance },
    null,
  );

const record = (
  s: Setup,
  accountId: string,
  statementDate: string,
  statementBalance: string,
  key: string | null = randomUUID(),
) =>
  as(s.user).post(
    `${base(s.user)}/accounts/${accountId}/reconciliations`,
    { statementDate, statementBalance },
    key,
  );

const list = async (s: Setup, accountId: string) =>
  (
    await as(s.user)
      .get(`${base(s.user)}/accounts/${accountId}/reconciliations`)
      .expect(200)
  ).body.reconciliations as { id: string; statementDate: string; stillMatches: boolean }[];

const entryCount = async (workspaceId: string) =>
  (
    await h.database.db
      .select({ n: sql<number>`count(*)::int` })
      .from(journalEntries)
      .where(eq(journalEntries.workspaceId, workspaceId))
  )[0]!.n;

describe('comparing a statement', () => {
  it('uses the balance at the end of the statement date, ignoring later transactions', async () => {
    const s = await setup();
    await spend(s, s.bank.id, '25050', '2025-03-10');
    await spend(s, s.bank.id, '1000', '2025-04-02');

    const march = await compare(s, s.bank.id, '2025-03-31', '74950').expect(200);
    expect(march.body).toEqual({
      statementDate: '2025-03-31',
      statementBalance: '74950',
      recordedBalance: '74950',
      difference: '0',
      matches: true,
      last: null,
      entriesSinceLast: null,
    });
    // Same-day transactions count: the statement closes at the end of the day.
    expect((await compare(s, s.bank.id, '2025-03-10', '74950').expect(200)).body.matches).toBe(
      true,
    );
    expect((await compare(s, s.bank.id, '2025-03-09', '100000').expect(200)).body.matches).toBe(
      true,
    );
    // Before the opening balance the account held nothing.
    expect((await compare(s, s.bank.id, '2024-12-31', '0').expect(200)).body.recordedBalance).toBe(
      '0',
    );

    const off = await compare(s, s.bank.id, todayInDhaka(), '74000').expect(200);
    expect(off.body).toMatchObject({
      recordedBalance: '73950',
      difference: '50',
      matches: false,
    });
    const under = await compare(s, s.bank.id, todayInDhaka(), '73900').expect(200);
    expect(under.body.difference).toBe('-50');
  });

  it('compares a credit card by the amount owed, including an overpaid card', async () => {
    const s = await setup();
    await spend(s, s.card.id, '1000', '2025-02-01');
    const owed = await compare(s, s.card.id, '2025-02-28', '451000').expect(200);
    expect(owed.body).toMatchObject({ recordedBalance: '451000', matches: true });

    const overpaid = await compare(s, s.card.id, '2025-02-28', '-500').expect(200);
    expect(overpaid.body).toMatchObject({ difference: '-451500', matches: false });
  });

  it('never changes the ledger', async () => {
    const s = await setup();
    const before = await entryCount(s.user.workspaceId);
    await compare(s, s.bank.id, '2025-03-31', '1').expect(200);
    await record(s, s.bank.id, '2025-03-31', '1').expect(409);
    await record(s, s.bank.id, '2025-03-31', '100000').expect(201);
    expect(await entryCount(s.user.workspaceId)).toBe(before);
    const balance = (
      await as(s.user)
        .get(`${base(s.user)}/accounts/${s.bank.id}`)
        .expect(200)
    ).body.balance;
    expect(balance).toBe('100000');
  });

  it('validates the date, the amount and the fields', async () => {
    const s = await setup();
    const tomorrow = new Date(`${todayInDhaka()}T00:00:00Z`);
    tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
    const future = await compare(s, s.bank.id, tomorrow.toISOString().slice(0, 10), '0').expect(
      400,
    );
    expect(future.body).toMatchObject({
      code: 'future_date',
      issues: [{ path: 'statementDate' }],
    });
    for (const statementBalance of ['1.50', '', '١٠', '1e3', '0001', '1234567890123456', 100]) {
      await compare(s, s.bank.id, '2025-03-31', statementBalance as string).expect(400);
    }
    await compare(s, s.bank.id, '2025-02-30', '0').expect(400);
    await as(s.user)
      .post(
        `${base(s.user)}/accounts/${s.bank.id}/reconciliations/compare`,
        { statementDate: '2025-03-31', statementBalance: '0', adjust: true },
        null,
      )
      .expect(400);
    // The largest accepted statement (15 digits) compares without overflow.
    expect(
      (await compare(s, s.bank.id, '2025-03-31', '999999999999999').expect(200)).body.difference,
    ).toBe((999_999_999_999_999n - 100_000n).toString());
  });
});

describe('recording a checkpoint', () => {
  it('records only a matching statement, audits it without the amount, and lists newest first', async () => {
    const s = await setup();
    await spend(s, s.bank.id, '25050', '2025-03-10');

    const mismatch = await record(s, s.bank.id, '2025-03-31', '75000').expect(409);
    expect(mismatch.body.code).toBe('balance_mismatch');
    expect(await list(s, s.bank.id)).toEqual([]);

    const feb = await record(s, s.bank.id, '2025-02-28', '100000').expect(201);
    expect(feb.body).toMatchObject({
      statementDate: '2025-02-28',
      statementBalance: '100000',
      stillMatches: true,
    });
    const march = await record(s, s.bank.id, '2025-03-31', '74950').expect(201);
    expect((await list(s, s.bank.id)).map((r) => r.id)).toEqual([march.body.id, feb.body.id]);

    const audits = await h.database.db
      .select()
      .from(auditEvents)
      .where(eq(auditEvents.targetId, s.bank.id));
    const reconciled = audits.filter((a) => a.action === 'account.reconciled');
    expect(reconciled).toHaveLength(2);
    expect(reconciled.map((a) => a.metadata)).toContainEqual({ statementDate: '2025-03-31' });
    expect(JSON.stringify(reconciled)).not.toContain('74950');

    // The next comparison shows the last checkpoint and what was posted since.
    await spend(s, s.bank.id, '1000', '2025-04-02');
    await spend(s, s.bank.id, '2000', '2025-04-05');
    const next = await compare(s, s.bank.id, '2025-04-30', '71950').expect(200);
    expect(next.body).toMatchObject({
      matches: true,
      last: { id: march.body.id, statementDate: '2025-03-31', stillMatches: true },
      entriesSinceLast: 2,
    });
    // A statement older than the last checkpoint has no "since" count.
    expect(
      (await compare(s, s.bank.id, '2025-03-15', '74950').expect(200)).body.entriesSinceLast,
    ).toBeNull();
  });

  it('requires an Idempotency-Key and replays retries instead of recording twice', async () => {
    const s = await setup();
    await record(s, s.bank.id, '2025-02-28', '100000', null).expect(400);
    const key = randomUUID();
    const first = await record(s, s.bank.id, '2025-02-28', '100000', key).expect(201);
    const retry = await record(s, s.bank.id, '2025-02-28', '100000', key).expect(201);
    expect(retry.body.id).toBe(first.body.id);
    await record(s, s.bank.id, '2025-01-31', '100000', key).expect(422);
    expect(await list(s, s.bank.id)).toHaveLength(1);
  });

  it('flags a checkpoint that no longer matches after a back-dated change, and clears it on undo', async () => {
    const s = await setup();
    await record(s, s.bank.id, '2025-03-31', '100000').expect(201);

    const late = await spend(s, s.bank.id, '5000', '2025-03-15');
    expect((await list(s, s.bank.id))[0]!.stillMatches).toBe(false);

    // A reversal is dated on the original's date, so the checkpoint matches again.
    await as(s.user)
      .post(`${base(s.user)}/transactions/${late.id}/reverse`, {})
      .expect(200);
    expect((await list(s, s.bank.id))[0]!.stillMatches).toBe(true);

    // Editing a transaction dated on or before the checkpoint breaks it; after it doesn't.
    const after = await spend(s, s.bank.id, '700', '2025-04-10');
    // An edit replaces the entry: later requests use the replacement's id.
    const edited = (
      await as(s.user)
        .patch(`${base(s.user)}/transactions/${after.id}`, { amount: '800' })
        .expect(200)
    ).body;
    expect((await list(s, s.bank.id))[0]!.stillMatches).toBe(true);
    await as(s.user)
      .patch(`${base(s.user)}/transactions/${edited.id}`, { date: '2025-03-20' })
      .expect(200);
    const [checkpoint] = await list(s, s.bank.id);
    expect(checkpoint!.stillMatches).toBe(false);
    const compared = await compare(s, s.bank.id, '2025-04-30', '99200').expect(200);
    expect(compared.body.last.stillMatches).toBe(false);
  });

  it('refuses archived accounts but still compares them', async () => {
    const s = await setup();
    await as(s.user)
      .patch(`${base(s.user)}/accounts/${s.bank.id}`, { archived: true })
      .expect(200);
    await compare(s, s.bank.id, '2025-02-28', '100000').expect(200);
    const res = await record(s, s.bank.id, '2025-02-28', '100000').expect(422);
    expect(res.body.code).toBe('account_archived');
  });
});

describe('authorization and isolation', () => {
  it('lets a viewer compare and read checkpoints but not record them', async () => {
    const s = await setup();
    await record(s, s.bank.id, '2025-02-28', '100000').expect(201);
    const viewer = await signIn(h);
    const { rows } = await h.database.db.execute<{ id: string }>(
      sql`select id from users where email = ${viewer.email}`,
    );
    await h.database.db
      .insert(workspaceMembers)
      .values({ workspaceId: s.user.workspaceId, userId: rows[0]!.id, role: 'viewer' });
    const v = as(viewer);
    const path = `${base(s.user)}/accounts/${s.bank.id}/reconciliations`;
    await v
      .post(`${path}/compare`, { statementDate: '2025-02-28', statementBalance: '100000' }, null)
      .expect(200);
    expect((await v.get(path).expect(200)).body.reconciliations).toHaveLength(1);
    await v.post(path, { statementDate: '2025-02-28', statementBalance: '100000' }).expect(403);
  });

  it('never leaks or accepts accounts across workspaces, or internal ledger accounts', async () => {
    const a = await setup();
    const b = await setup();
    await record(a, a.bank.id, '2025-02-28', '100000').expect(201);
    const asB = as(b.user);
    const body = { statementDate: '2025-02-28', statementBalance: '100000' };

    for (const ws of [base(a.user), base(b.user)]) {
      const path = `${ws}/accounts/${a.bank.id}/reconciliations`;
      await asB.get(path).expect(404);
      await asB.post(`${path}/compare`, body, null).expect(404);
      await asB.post(path, body).expect(404);
    }
    expect(await list(a, a.bank.id)).toHaveLength(1);
    expect(await list(b, b.bank.id)).toHaveLength(0);

    // Equity and category ledger accounts are not accounts.
    const internal = await h.database.db
      .select({ id: ledgerAccounts.id })
      .from(ledgerAccounts)
      .where(
        sql`${ledgerAccounts.workspaceId} = ${a.user.workspaceId} and ${ledgerAccounts.class} in ('equity', 'expense')`,
      );
    expect(internal.length).toBeGreaterThan(0);
    for (const { id } of internal) {
      await as(a.user)
        .post(`${base(a.user)}/accounts/${id}/reconciliations/compare`, body, null)
        .expect(404);
    }
  });

  it('rejects writes without a trusted Origin (CSRF)', async () => {
    const s = await setup();
    await h.http
      .post(`${base(s.user)}/accounts/${s.bank.id}/reconciliations`)
      .set('Cookie', s.user.cookie)
      .set('Idempotency-Key', randomUUID())
      .send({ statementDate: '2025-02-28', statementBalance: '100000' })
      .expect(403);
  });
});
