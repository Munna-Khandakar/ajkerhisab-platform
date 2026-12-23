import { randomUUID } from 'node:crypto';
import {
  auditEvents,
  eq,
  journalEntries,
  journalLines,
  ledgerAccounts,
  sql,
  workspaceMembers,
} from '@ajkerhisab/db';
import { LedgerService } from '../src/modules/ledger/ledger.service.js';
import {
  boot,
  legacyOtherLiability,
  onboardedUser,
  onboardingBody,
  ORIGIN,
  shutdown,
  signIn,
  type Harness,
} from './helpers.js';

/** Accounts, opening balances, groups and onboarding accounts over real HTTP sessions. */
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
  delete: (path: string) => h.http.delete(path).set('Cookie', u.cookie).set('Origin', ORIGIN),
});

const base = (u: User) => `/v1/workspaces/${u.workspaceId}`;

async function createAccount(u: User, body: Record<string, unknown>, status = 201) {
  const res = await as(u)
    .post(`${base(u)}/accounts`, body)
    .expect(status);
  return res.body;
}

describe('onboarding with accounts', () => {
  it('creates the chosen accounts, opening balances and default groups in one go', async () => {
    const session = await signIn(h);
    await as(session)
      .post(
        '/v1/onboarding',
        {
          ...onboardingBody,
          accounts: [
            { type: 'cash', openingBalance: '125050' },
            { type: 'bkash' },
            { type: 'credit_card', openingBalance: '450000' },
          ],
        },
        null,
      )
      .expect(201)
      .then(async (res) => {
        const workspaceId = res.body.workspace.id as string;
        const list = await as(session).get(`/v1/workspaces/${workspaceId}/accounts`).expect(200);
        expect(
          list.body.accounts.map((a: { name: string; balance: string }) => [a.name, a.balance]),
        ).toEqual([
          ['নগদ টাকা', '125050'],
          ['বিকাশ', '0'],
          ['ক্রেডিট কার্ড', '450000'],
        ]);
        expect(list.body.summary).toEqual({
          liquid: '125050',
          assets: '125050',
          liabilities: '450000',
          netWorth: '-324950',
        });
        const groups = await as(session)
          .get(`/v1/workspaces/${workspaceId}/account-groups`)
          .expect(200);
        expect(groups.body.groups.map((g: { name: string }) => g.name)).toEqual([
          'নগদ ও মোবাইল ওয়ালেট',
          'ব্যাংক ও সঞ্চয়',
          'ঋণ ও কার্ড',
        ]);
        const [cashGroup, , debtGroup] = groups.body.groups as { id: string }[];
        expect(list.body.accounts[0].groupId).toBe(cashGroup!.id);
        expect(list.body.accounts[2].groupId).toBe(debtGroup!.id);

        // A repeat (e.g. double submit) creates nothing more.
        await as(session)
          .post(
            '/v1/onboarding',
            { ...onboardingBody, accounts: [{ type: 'bank', openingBalance: '1' }] },
            null,
          )
          .expect(201);
        const again = await as(session).get(`/v1/workspaces/${workspaceId}/accounts`).expect(200);
        expect(again.body.accounts).toHaveLength(3);
      });
  });

  it('rejects duplicate or unknown onboarding account types', async () => {
    const session = await signIn(h);
    for (const accounts of [[{ type: 'cash' }, { type: 'cash' }], [{ type: 'loan_payable' }]]) {
      await as(session)
        .post('/v1/onboarding', { ...onboardingBody, accounts }, null)
        .expect(400);
    }
  });
});

describe('accounts', () => {
  it('posts opening balances against equity, never as income', async () => {
    const u = await onboardedUser(h);
    const account = await createAccount(u, {
      name: 'City Bank',
      type: 'bank',
      openingBalance: '2000000',
      openingDate: '2026-12-01',
    });
    expect(account).toMatchObject({
      type: 'bank',
      class: 'asset',
      balance: '2000000',
      archived: false,
    });

    const rows = await h.database.db
      .select({
        kind: journalEntries.kind,
        date: journalEntries.entryDate,
        cls: ledgerAccounts.class,
        amount: journalLines.amount,
      })
      .from(journalLines)
      .innerJoin(journalEntries, eq(journalEntries.id, journalLines.entryId))
      .innerJoin(ledgerAccounts, eq(ledgerAccounts.id, journalLines.ledgerAccountId))
      .where(eq(journalLines.workspaceId, u.workspaceId));
    expect(rows).toEqual(
      expect.arrayContaining([
        { kind: 'opening_balance', date: '2026-12-01', cls: 'asset', amount: 2_000_000n },
        { kind: 'opening_balance', date: '2026-12-01', cls: 'equity', amount: -2_000_000n },
      ]),
    );
    expect(rows.some((r) => r.cls === 'income' || r.cls === 'expense')).toBe(false);

    const history = await as(u)
      .get(`${base(u)}/accounts/${account.id}/entries`)
      .expect(200);
    expect(history.body.entries).toEqual([
      expect.objectContaining({
        kind: 'opening_balance',
        amount: '2000000',
        balanceAfter: '2000000',
        edited: false,
      }),
    ]);
  });

  it('creates accounts without an opening balance and with no group when asked', async () => {
    const u = await onboardedUser(h);
    const account = await createAccount(u, { name: 'Wallet', type: 'cash', groupId: null });
    expect(account).toMatchObject({ balance: '0', groupId: null });
    const history = await as(u)
      .get(`${base(u)}/accounts/${account.id}/entries`)
      .expect(200);
    expect(history.body).toEqual({ entries: [], nextCursor: null });
  });

  it('validates input: amounts, future dates, types and extra fields', async () => {
    const u = await onboardedUser(h);
    const bad = [
      { name: 'x', type: 'bank', openingBalance: '-1' },
      { name: 'x', type: 'bank', openingBalance: '12.50' },
      { name: 'x', type: 'bank', openingBalance: '1000000000000001' },
      { name: '', type: 'bank' },
      { name: 'x', type: 'loan_payable' },
      { name: 'x', type: 'bank', balance: '5' },
    ];
    for (const body of bad) await createAccount(u, body, 400);
    const future = await createAccount(
      u,
      { name: 'x', type: 'bank', openingDate: '2999-01-01' },
      400,
    );
    expect(future.code).toBe('future_date');
  });

  it('requires an Idempotency-Key and replays retries instead of creating twice', async () => {
    const u = await onboardedUser(h);
    const missing = await as(u)
      .post(`${base(u)}/accounts`, { name: 'Cash', type: 'cash' }, null)
      .expect(400);
    expect(missing.body.code).toBe('idempotency_key_required');

    const key = randomUUID();
    const body = { name: 'Nagad', type: 'nagad', openingBalance: '50000' };
    const first = await as(u)
      .post(`${base(u)}/accounts`, body, key)
      .expect(201);
    const retry = await as(u)
      .post(`${base(u)}/accounts`, body, key)
      .expect(201);
    expect(retry.body).toEqual(first.body);
    const reused = await as(u)
      .post(`${base(u)}/accounts`, { ...body, openingBalance: '1' }, key)
      .expect(422);
    expect(reused.body.code).toBe('idempotency_key_reused');

    const list = await as(u)
      .get(`${base(u)}/accounts`)
      .expect(200);
    expect(list.body.accounts.filter((a: { type: string }) => a.type === 'nagad')).toHaveLength(1);
  });

  it('renames, regroups, archives and restores, and audits each change', async () => {
    const u = await onboardedUser(h);
    const account = await createAccount(u, {
      name: 'bKash',
      type: 'bkash',
      openingBalance: '10000',
    });
    const group = (
      await as(u)
        .post(`${base(u)}/account-groups`, { name: 'Daily' }, null)
        .expect(201)
    ).body;

    const renamed = await as(u)
      .patch(`${base(u)}/accounts/${account.id}`, { name: 'bKash personal', groupId: group.id })
      .expect(200);
    expect(renamed.body).toMatchObject({
      name: 'bKash personal',
      groupId: group.id,
      balance: '10000',
    });

    await as(u)
      .patch(`${base(u)}/accounts/${account.id}`, { archived: true })
      .expect(200);
    const visible = await as(u)
      .get(`${base(u)}/accounts?includeArchived=false`)
      .expect(200);
    expect(visible.body.accounts.find((a: { id: string }) => a.id === account.id)).toBeUndefined();
    // Archived money still counts in the totals.
    expect(visible.body.summary.liquid).toBe('10000');

    const restored = await as(u)
      .patch(`${base(u)}/accounts/${account.id}`, { archived: false })
      .expect(200);
    expect(restored.body.archived).toBe(false);

    const actions = (
      await h.database.db
        .select({ action: auditEvents.action })
        .from(auditEvents)
        .where(eq(auditEvents.targetId, account.id))
    ).map((r) => r.action);
    expect(actions).toEqual(
      expect.arrayContaining([
        'account.created',
        'account.updated',
        'account.archived',
        'account.restored',
      ]),
    );
  });

  it('pages history with a running balance, hiding reversed pairs and marking edits', async () => {
    const u = await onboardedUser(h);
    const cash = await createAccount(u, {
      name: 'Cash',
      type: 'cash',
      openingBalance: '100000',
      openingDate: '2026-12-01',
    });
    const [groceries] = await h.database.db
      .insert(ledgerAccounts)
      .values({
        workspaceId: u.workspaceId,
        class: 'expense',
        subtype: 'expense_category',
        name: 'Groceries',
      })
      .returning();
    const ledger = h.app.get(LedgerService);
    const expense = (date: string, amount: bigint) => ({
      workspaceId: u.workspaceId,
      actorUserId: null,
      entryDate: date,
      kind: 'expense' as const,
      currency: 'BDT',
      lines: [
        { accountId: groceries!.id, amount },
        { accountId: cash.id, amount: -amount },
      ],
    });
    const db = h.database.db;
    await db.transaction((tx) => ledger.post(tx, expense('2026-12-02', 10_000n)));
    const wrong = await db.transaction((tx) => ledger.post(tx, expense('2026-12-03', 99_999n)));
    await db.transaction((tx) =>
      ledger.correct(tx, wrong.entry.id, expense('2026-12-03', 20_000n)),
    );
    const mistake = await db.transaction((tx) => ledger.post(tx, expense('2026-12-04', 5_000n)));
    await db.transaction((tx) =>
      ledger.reverse(tx, {
        workspaceId: u.workspaceId,
        entryId: mistake.entry.id,
        actorUserId: null,
      }),
    );

    const page1 = await as(u)
      .get(`${base(u)}/accounts/${cash.id}/entries?limit=2`)
      .expect(200);
    expect(page1.body.entries).toEqual([
      expect.objectContaining({
        date: '2026-12-03',
        amount: '-20000',
        balanceAfter: '70000',
        edited: true,
      }),
      expect.objectContaining({
        date: '2026-12-02',
        amount: '-10000',
        balanceAfter: '90000',
        edited: false,
      }),
    ]);
    expect(page1.body.nextCursor).toEqual(expect.any(String));
    const page2 = await as(u)
      .get(`${base(u)}/accounts/${cash.id}/entries?limit=2&cursor=${page1.body.nextCursor}`)
      .expect(200);
    expect(page2.body).toEqual({
      entries: [expect.objectContaining({ kind: 'opening_balance', balanceAfter: '100000' })],
      nextCursor: null,
    });
    const detail = await as(u)
      .get(`${base(u)}/accounts/${cash.id}`)
      .expect(200);
    expect(detail.body.balance).toBe('70000');
    await as(u)
      .get(`${base(u)}/accounts/${cash.id}/entries?cursor=bogus`)
      .expect(400);
  });

  it('never exposes internal ledger accounts (equity, categories) as accounts', async () => {
    const u = await onboardedUser(h);
    await createAccount(u, { name: 'Cash', type: 'cash', openingBalance: '100' });
    const [equity] = await h.database.db
      .select({ id: ledgerAccounts.id })
      .from(ledgerAccounts)
      .where(
        sql`${ledgerAccounts.workspaceId} = ${u.workspaceId} and ${ledgerAccounts.subtype} = 'opening_equity'`,
      );
    await as(u)
      .get(`${base(u)}/accounts/${equity!.id}`)
      .expect(404);
    await as(u)
      .patch(`${base(u)}/accounts/${equity!.id}`, { archived: true })
      .expect(404);
    const list = await as(u)
      .get(`${base(u)}/accounts`)
      .expect(200);
    expect(list.body.accounts).toHaveLength(1);
  });

  it('no longer creates Other liability accounts; existing ones keep working', async () => {
    const u = await onboardedUser(h);
    const refused = await createAccount(u, { name: 'Family loan', type: 'other_liability' }, 400);
    expect(JSON.stringify(refused)).toMatch(/Debt & lending/);

    const legacy = await legacyOtherLiability(h, u, 'Old loan');
    const listed = (
      await as(u)
        .get(`${base(u)}/accounts`)
        .expect(200)
    ).body.accounts as {
      id: string;
      type: string;
    }[];
    expect(listed).toContainEqual(
      expect.objectContaining({ id: legacy.id, type: 'other_liability' }),
    );
    const path = `${base(u)}/accounts/${legacy.id}`;
    await as(u).get(path).expect(200);
    await as(u).patch(path, { name: 'Loan from uncle' }).expect(200);
    const archived = await as(u).patch(path, { archived: true }).expect(200);
    expect(archived.body).toMatchObject({ name: 'Loan from uncle', archived: true });
    await as(u).patch(path, { archived: false }).expect(200);
  });
});

describe('account groups', () => {
  it('creates, renames and deletes groups; deleting ungroups accounts without touching money', async () => {
    const u = await onboardedUser(h);
    const g = (
      await as(u)
        .post(`${base(u)}/account-groups`, { name: 'Family' }, null)
        .expect(201)
    ).body;
    const dup = await as(u)
      .post(`${base(u)}/account-groups`, { name: 'FAMILY' }, null)
      .expect(409);
    expect(dup.body.code).toBe('duplicate_name');
    const account = await createAccount(u, {
      name: 'Joint',
      type: 'bank',
      openingBalance: '5000',
      groupId: g.id,
    });

    await as(u)
      .patch(`${base(u)}/account-groups/${g.id}`, { name: 'Household' })
      .expect(200);
    await as(u)
      .delete(`${base(u)}/account-groups/${g.id}`)
      .expect(204);
    const after = await as(u)
      .get(`${base(u)}/accounts/${account.id}`)
      .expect(200);
    expect(after.body).toMatchObject({ groupId: null, balance: '5000' });
  });

  it('does not recreate default groups once the user has accounts', async () => {
    const u = await onboardedUser(h); // onboarded without accounts
    await createAccount(u, { name: 'Cash', type: 'cash' });
    const groups = (
      await as(u)
        .get(`${base(u)}/account-groups`)
        .expect(200)
    ).body.groups as { id: string }[];
    expect(groups).toHaveLength(3);
    for (const group of groups)
      await as(u)
        .delete(`${base(u)}/account-groups/${group.id}`)
        .expect(204);
    await createAccount(u, { name: 'Bank', type: 'bank' });
    expect(
      (
        await as(u)
          .get(`${base(u)}/account-groups`)
          .expect(200)
      ).body.groups,
    ).toEqual([]);
  });
});

describe('authorization and isolation', () => {
  it('lets a viewer read accounts but not change them', async () => {
    const owner = await onboardedUser(h);
    const account = await createAccount(owner, {
      name: 'Cash',
      type: 'cash',
      openingBalance: '100',
    });
    const viewer = await signIn(h);
    const { rows } = await h.database.db.execute<{ id: string }>(
      sql`select id from users where email = ${viewer.email}`,
    );
    await h.database.db
      .insert(workspaceMembers)
      .values({ workspaceId: owner.workspaceId, userId: rows[0]!.id, role: 'viewer' });
    const v = as(viewer);
    await v.get(`${base(owner)}/accounts`).expect(200);
    await v.get(`${base(owner)}/accounts/${account.id}/entries`).expect(200);
    await v.post(`${base(owner)}/accounts`, { name: 'x', type: 'cash' }).expect(403);
    await v.patch(`${base(owner)}/accounts/${account.id}`, { name: 'x' }).expect(403);
    await v.post(`${base(owner)}/account-groups`, { name: 'x' }, null).expect(403);
    const [group] = (await v.get(`${base(owner)}/account-groups`).expect(200)).body.groups as {
      id: string;
    }[];
    await v.patch(`${base(owner)}/account-groups/${group!.id}`, { name: 'x' }).expect(403);
    await v.delete(`${base(owner)}/account-groups/${group!.id}`).expect(403);
  });

  it('never leaks accounts or groups across workspaces', async () => {
    const a = await onboardedUser(h);
    const b = await onboardedUser(h);
    const account = await createAccount(a, { name: 'Secret', type: 'bank', openingBalance: '999' });
    const group = (
      await as(a)
        .post(`${base(a)}/account-groups`, { name: 'Private' }, null)
        .expect(201)
    ).body;
    const asB = as(b);

    // Through A's workspace id: B is not a member → 404 everywhere.
    for (const path of [
      '/accounts',
      `/accounts/${account.id}`,
      `/accounts/${account.id}/entries`,
      '/account-groups',
    ]) {
      await asB.get(`${base(a)}${path}`).expect(404);
    }
    await asB.post(`${base(a)}/accounts`, { name: 'x', type: 'cash' }).expect(404);
    await asB.post(`${base(a)}/account-groups`, { name: 'x' }, null).expect(404);
    await asB.patch(`${base(a)}/accounts/${account.id}`, { name: 'x' }).expect(404);
    await asB.delete(`${base(a)}/account-groups/${group.id}`).expect(404);

    // Through B's own workspace id with A's ids → still 404.
    await asB.get(`${base(b)}/accounts/${account.id}`).expect(404);
    await asB.get(`${base(b)}/accounts/${account.id}/entries`).expect(404);
    await asB.patch(`${base(b)}/accounts/${account.id}`, { archived: true }).expect(404);
    await asB.patch(`${base(b)}/account-groups/${group.id}`, { name: 'x' }).expect(404);
    await asB.delete(`${base(b)}/account-groups/${group.id}`).expect(404);
    await createAccount(b, { name: 'Mine', type: 'cash', groupId: group.id }, 404);
    const ownCash = await createAccount(b, { name: 'Mine', type: 'cash' });
    await asB.patch(`${base(b)}/accounts/${ownCash.id}`, { groupId: group.id }).expect(404);
    // B's own lists hold only B's accounts and groups.
    const listed = (await asB.get(`${base(b)}/accounts`).expect(200)).body.accounts as {
      id: string;
    }[];
    expect(listed.map((x) => x.id)).toEqual([ownCash.id]);
    const groups = (await asB.get(`${base(b)}/account-groups`).expect(200)).body.groups as {
      id: string;
    }[];
    expect(groups.map((g) => g.id)).not.toContain(group.id);

    const still = await as(a)
      .get(`${base(a)}/accounts/${account.id}`)
      .expect(200);
    expect(still.body).toMatchObject({ name: 'Secret', balance: '999', archived: false });
  });

  it('rejects writes without a trusted Origin (CSRF)', async () => {
    const u = await onboardedUser(h);
    await h.http
      .post(`${base(u)}/accounts`)
      .set('Cookie', u.cookie)
      .set('Idempotency-Key', randomUUID())
      .send({ name: 'x', type: 'cash' })
      .expect(403);
  });
});
