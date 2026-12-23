import { randomUUID } from 'node:crypto';
import {
  and,
  auditEvents,
  eq,
  importBatches,
  importRows,
  journalEntries,
  journalLines,
  sql,
  workspaceMembers,
  workspaces,
} from '@ajkerhisab/db';
import { t } from '@ajkerhisab/i18n';
import { todayInDhaka } from '../src/common/dates.js';
import { ImportsService, MAX_OPEN_PREVIEWS } from '../src/modules/transactions/imports.service.js';
import { boot, onboardedUser, ORIGIN, shutdown, signIn, type Harness } from './helpers.js';

/** CSV import (FR-TX-012) over real HTTP: preview, row errors, duplicates, commit. */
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
  parentId: string | null;
}

const base = (u: { workspaceId: string }) => `/v1/workspaces/${u.workspaceId}`;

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
  /** Upload a file for preview. */
  upload: (
    u2: { workspaceId: string },
    accountId: string,
    body: string | Buffer,
    type = 'text/csv',
  ) =>
    h.http
      .post(`${base(u2)}/imports?accountId=${accountId}&fileName=statement.csv`)
      .set('Cookie', u.cookie)
      .set('Origin', ORIGIN)
      .set('Content-Type', type)
      .send(Buffer.isBuffer(body) ? body : Buffer.from(body, 'utf8')),
});

const tomorrow = () => {
  const d = new Date(`${todayInDhaka()}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
};

/** A user with Cash (৳1,000.00), Groceries › Fish, and Shopping archived. */
async function setup(u?: User) {
  const user = u ?? (await onboardedUser(h));
  const cash = (
    await as(user)
      .post(`${base(user)}/accounts`, { name: 'Cash', type: 'cash', openingBalance: '100000' })
      .expect(201)
  ).body;
  const cats: Category[] = (
    await as(user)
      .get(`${base(user)}/categories`)
      .expect(200)
  ).body.categories;
  // Test users sign up in Bangla, so the default categories have Bangla names.
  const named = (key: string) =>
    cats.find((c) => c.name === t('bn', `categories.default.${key}` as Parameters<typeof t>[1]))!;
  const groceries = named('groceries');
  const salary = named('salary');
  const shopping = named('shopping');
  const fish = (
    await as(user)
      .post(`${base(user)}/categories`, { name: 'Fish', kind: 'expense', parentId: groceries.id })
      .expect(201)
  ).body as Category;
  await as(user)
    .patch(`${base(user)}/categories/${shopping.id}`, { archived: true })
    .expect(200);
  return { user, cash, groceries, salary, shopping, fish };
}
type Setup = Awaited<ReturnType<typeof setup>>;

const transactionCount = async (u: User) =>
  (
    await h.database.db.execute<{ n: string }>(
      sql`select count(*)::text as n from journal_entries
         where workspace_id = ${u.workspaceId}::uuid and kind in ('income', 'expense')`,
    )
  ).rows[0]!.n;

/** The file used by most tests: one of every kind of row. */
const statement = (s: Setup) => {
  const [g, sal, shop] = [s.groceries.name, s.salary.name, s.shopping.name];
  return (
    '\uFEFF' +
    [
      'date,type,amount_bdt,category,description,note',
      `2025-03-10,expense,120,${g},tea,`, // 2: duplicate of the manual "Tea"
      `10/03/2025,Expense,"1,250.50",${g} › Fish,Fish for guests,"fresh, big"`, // 3
      `2025-03-11,income,50000,${sal},March salary,`, // 4
      `2025-03-11,income,50000,${sal},March salary,`, // 5: duplicate of row 4
      `2025-03-12,transfer,10,${g},Move,`, // 6: error
      `2025-03-12,expense,10,${shop},Old,`, // 7: archived category
      `${tomorrow()},expense,10,${g},Later,`, // 8: future
      `2025-03-13,খরচ,৳৫০০,${g},ঈদের বাজার,`, // 9
    ].join('\r\n') +
    '\r\n'
  );
};

async function withTea(s: Setup) {
  return (
    await as(s.user)
      .post(`${base(s.user)}/transactions`, {
        kind: 'expense',
        amount: '12000',
        date: '2025-03-10',
        accountId: s.cash.id,
        categoryId: s.groceries.id,
        description: 'Tea',
      })
      .expect(201)
  ).body as { id: string };
}

describe('previewing a CSV file', () => {
  it('reads each row, reports problems per row and flags duplicates, recording nothing', async () => {
    const s = await setup();
    const tea = await withTea(s);
    const before = await transactionCount(s.user);

    const res = await as(s.user).upload(s.user, s.cash.id, statement(s)).expect(201);
    const preview = res.body;
    expect(preview).toMatchObject({
      accountId: s.cash.id,
      fileName: 'statement.csv',
      previouslyImportedAt: null,
      counts: { total: 8, ready: 3, duplicates: 2, errors: 3 },
    });
    const byRow = Object.fromEntries(
      (preview.rows as { rowNo: number }[]).map((r) => [r.rowNo, r as Record<string, unknown>]),
    );
    expect(byRow[2]).toMatchObject({
      status: 'duplicate',
      duplicateOf: { transactionId: tea.id, rowNo: null },
    });
    expect(byRow[3]).toEqual({
      rowNo: 3,
      status: 'ready',
      cells: {
        date: '10/03/2025',
        type: 'Expense',
        amount_bdt: '1,250.50',
        category: `${s.groceries.name} › Fish`,
        description: 'Fish for guests',
        note: 'fresh, big',
      },
      transaction: { date: '2025-03-10', kind: 'expense', amount: '125050', categoryId: s.fish.id },
      error: null,
      duplicateOf: null,
    });
    expect(byRow[4]).toMatchObject({ status: 'ready', transaction: { kind: 'income' } });
    expect(byRow[5]).toMatchObject({
      status: 'duplicate',
      duplicateOf: { transactionId: null, rowNo: 4 },
    });
    expect(byRow[6]!.error).toMatchObject({ code: 'type_invalid', column: 'type' });
    expect(byRow[7]!.error).toMatchObject({ code: 'category_archived', column: 'category' });
    expect(byRow[8]!.error).toMatchObject({ code: 'future_date', column: 'date' });
    expect(byRow[9]).toMatchObject({
      status: 'ready',
      cells: { description: 'ঈদের বাজার' },
      transaction: { amount: '50000', categoryId: s.groceries.id },
    });

    expect(await transactionCount(s.user)).toBe(before);
    const [batch] = await h.database.db
      .select()
      .from(importBatches)
      .where(eq(importBatches.id, preview.id));
    expect(batch).toMatchObject({ status: 'previewed', rowCount: 8, committedAt: null });
    expect(batch!.fileSha256).toMatch(/^[0-9a-f]{64}$/);
  });

  it('reads semicolon files and Bangla, and checks the account', async () => {
    const s = await setup();
    const semi = `Date;Type;Amount BDT;Category;Description\n21/02/2025;আয়;"1,000.50";${s.salary.name};বেতন\n`;
    const ok = (await as(s.user).upload(s.user, s.cash.id, semi).expect(201)).body;
    expect(ok.rows[0]).toMatchObject({
      status: 'ready',
      transaction: {
        date: '2025-02-21',
        kind: 'income',
        amount: '100050',
        categoryId: s.salary.id,
      },
    });

    await as(s.user).upload(s.user, randomUUID(), semi).expect(404);
    await as(s.user)
      .patch(`${base(s.user)}/accounts/${s.cash.id}`, { archived: true })
      .expect(200);
    const archived = await as(s.user).upload(s.user, s.cash.id, semi).expect(422);
    expect(archived.body.code).toBe('account_archived');
  });

  it('refuses files it can’t read, saying why', async () => {
    const s = await setup();
    const header = 'date,type,amount_bdt,category,description';
    const code = async (body: string | Buffer, status: number, type?: string) =>
      (await as(s.user).upload(s.user, s.cash.id, body, type).expect(status)).body;

    expect((await code(`${header}\n`, 400)).code).toBe('no_rows');
    expect((await code('', 400)).code).toBe('file_empty');
    expect(await code('date,amount\n2025-01-01,1\n', 400)).toMatchObject({
      code: 'missing_columns',
      issues: ['type', 'amount_bdt', 'category', 'description'].map((path) => ({
        path,
        message: 'This column is missing.',
      })),
    });
    expect(await code(`${header}\n2025-01-01,expense,1,Groceries,"open\n`, 400)).toMatchObject({
      code: 'csv_malformed',
      issues: [{ path: 'row', message: '2' }],
    });
    const latin1 = Buffer.from([
      ...Buffer.from(`${header}\n2025-01-01,expense,1,Groceries,caf`),
      0xe9,
    ]);
    expect((await code(latin1, 400)).code).toBe('file_not_utf8');
    const many = [
      header,
      ...Array.from({ length: 1001 }, () => '2025-01-01,expense,1,Groceries,x'),
    ];
    expect((await code(many.join('\n'), 400)).code).toBe('too_many_rows');
    expect((await code('x'.repeat(1_048_577), 413)).code).toBe('file_too_large');
    expect((await code(`${header}\n`, 415, 'application/json')).code).toBe(
      'unsupported_media_type',
    );
    expect(await transactionCount(s.user)).toBe('0');
  });
});

describe('committing an import', () => {
  it('records ready rows and kept duplicates in one go, linked to their rows', async () => {
    const s = await setup();
    await withTea(s);
    const preview = (await as(s.user).upload(s.user, s.cash.id, statement(s)).expect(201)).body;
    const key = randomUUID();
    const commit = () =>
      as(s.user).post(
        `${base(s.user)}/imports/${preview.id}/commit`,
        { includeDuplicates: [5] },
        key,
      );
    const result = (await commit().expect(200)).body;
    expect(result).toMatchObject({
      id: preview.id,
      imported: 4,
      counts: { total: 8, ready: 3, duplicates: 2, errors: 3 },
    });
    // A retry with the same key returns the same result and records nothing more.
    expect((await commit().expect(200)).body).toEqual(result);
    const again = await as(s.user)
      .post(`${base(s.user)}/imports/${preview.id}/commit`, {})
      .expect(409);
    expect(again.body.code).toBe('import_already_committed');

    const rows = await h.database.db
      .select()
      .from(importRows)
      .where(eq(importRows.batchId, preview.id))
      .orderBy(importRows.rowNo);
    expect(rows.map((r) => [r.rowNo, r.status, r.entryId !== null, r.raw])).toEqual([
      [2, 'duplicate', false, null],
      [3, 'ready', true, null],
      [4, 'ready', true, null],
      [5, 'duplicate', true, null],
      [6, 'error', false, null],
      [7, 'error', false, null],
      [8, 'error', false, null],
      [9, 'ready', true, null],
    ]);

    // Each entry is a normal transaction with source "import", posted to the chosen account.
    const fishRow = rows.find((r) => r.rowNo === 3)!;
    const listed = (
      await as(s.user)
        .get(`${base(s.user)}/transactions?month=2025-03`)
        .expect(200)
    ).body.transactions as { id: string; source: string; description: string }[];
    expect(
      listed
        .filter((t) => t.source === 'import')
        .map((t) => t.description)
        .sort(),
    ).toEqual(['Fish for guests', 'March salary', 'March salary', 'ঈদের বাজার'].sort());
    const fish = (
      await as(s.user)
        .get(`${base(s.user)}/transactions/${fishRow.entryId}`)
        .expect(200)
    ).body;
    expect(fish).toMatchObject({
      kind: 'expense',
      amount: '125050',
      date: '2025-03-10',
      accountId: s.cash.id,
      categoryId: s.fish.id,
      note: 'fresh, big',
      source: 'import',
      status: 'posted',
    });
    const balance = (
      await as(s.user)
        .get(`${base(s.user)}/accounts/${s.cash.id}`)
        .expect(200)
    ).body.balance;
    // 1,000 − 120 (manual tea) − 1,250.50 + 50,000 × 2 − 500
    expect(balance).toBe(String(100000 - 12000 - 125050 + 5000000 * 2 - 50000));
    const lines = await h.database.db
      .select({ amount: journalLines.amount })
      .from(journalLines)
      .innerJoin(journalEntries, eq(journalEntries.id, journalLines.entryId))
      .where(
        and(
          eq(journalEntries.workspaceId, s.user.workspaceId),
          eq(journalEntries.source, 'import'),
        ),
      );
    expect(lines.reduce((sum, l) => sum + l.amount, 0n)).toBe(0n);

    const audit = await h.database.db
      .select()
      .from(auditEvents)
      .where(eq(auditEvents.targetId, preview.id));
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({
      action: 'transactions.imported',
      targetType: 'import_batch',
      metadata: { format: 'csv', rows: 8, imported: 4, duplicatesKept: 1, notImported: 4 },
    });
    expect(JSON.stringify(audit[0])).not.toMatch(/salary|guests|ঈদ|125050/i);

    // The same file again: noticed, and its rows now match what was imported.
    const repeat = (await as(s.user).upload(s.user, s.cash.id, statement(s)).expect(201)).body;
    expect(repeat.previouslyImportedAt).toBe(result.committedAt);
    expect(repeat.counts).toEqual({ total: 8, ready: 0, duplicates: 5, errors: 3 });
  });

  it('checks the rows again at commit', async () => {
    const s = await setup();
    const preview = (await as(s.user).upload(s.user, s.cash.id, statement(s)).expect(201)).body;
    expect(preview.counts).toMatchObject({ ready: 4, duplicates: 1 });
    // Since the preview: Fish was archived and the salary was recorded by hand.
    await as(s.user)
      .patch(`${base(s.user)}/categories/${s.fish.id}`, { archived: true })
      .expect(200);
    await as(s.user)
      .post(`${base(s.user)}/transactions`, {
        kind: 'income',
        amount: '5000000',
        date: '2025-03-11',
        accountId: s.cash.id,
        categoryId: s.salary.id,
        description: 'March  Salary',
      })
      .expect(201);
    const result = (
      await as(s.user)
        .post(`${base(s.user)}/imports/${preview.id}/commit`, {})
        .expect(200)
    ).body;
    // Rows 2 (tea) and 9 remain; Fish is now an error; both salaries are duplicates.
    expect(result).toMatchObject({
      imported: 2,
      counts: { total: 8, ready: 2, duplicates: 2, errors: 4 },
    });
  });

  it('expires old previews and refuses unknown ones', async () => {
    const s = await setup();
    const preview = (await as(s.user).upload(s.user, s.cash.id, statement(s)).expect(201)).body;
    await h.database.db
      .update(importBatches)
      .set({ createdAt: new Date(Date.now() - 25 * 60 * 60 * 1000) })
      .where(eq(importBatches.id, preview.id));
    const expired = await as(s.user)
      .post(`${base(s.user)}/imports/${preview.id}/commit`, {})
      .expect(409);
    expect(expired.body.code).toBe('import_expired');
    // The next preview clears it away.
    await as(s.user).upload(s.user, s.cash.id, statement(s)).expect(201);
    expect(
      await h.database.db.select().from(importBatches).where(eq(importBatches.id, preview.id)),
    ).toEqual([]);
    const missing = await as(s.user)
      .post(`${base(s.user)}/imports/${randomUUID()}/commit`, {})
      .expect(404);
    expect(missing.body.code).toBe('import_not_found');
    await as(s.user)
      .post(`${base(s.user)}/imports/not-a-uuid/commit`, {})
      .expect(400);
    await as(s.user)
      .post(`${base(s.user)}/imports/${randomUUID()}/commit`, {}, null)
      .expect(400);
  });

  it('sweeps expired previews in every workspace, keeping fresh and committed ones', async () => {
    const a = await setup();
    const b = await setup();
    const upload = async (s: typeof a) =>
      (await as(s.user).upload(s.user, s.cash.id, statement(s)).expect(201)).body as { id: string };
    const oldA = await upload(a);
    const oldB = await upload(b);
    const fresh = await upload(a);
    const committed = await upload(b);
    await as(b.user)
      .post(`${base(b.user)}/imports/${committed.id}/commit`, {})
      .expect(200);
    await h.database.db
      .update(importBatches)
      .set({ createdAt: new Date(Date.now() - 25 * 60 * 60 * 1000) })
      .where(
        sql`${importBatches.id} in (${oldA.id}::uuid, ${oldB.id}::uuid, ${committed.id}::uuid)`,
      );

    expect(await h.app.get(ImportsService).sweepExpiredPreviews()).toBeGreaterThanOrEqual(2);
    const left = await h.database.db
      .select({ id: importBatches.id })
      .from(importBatches)
      .where(
        sql`${importBatches.workspaceId} in (${a.user.workspaceId}::uuid, ${b.user.workspaceId}::uuid)`,
      );
    expect(left.map((r) => r.id).sort()).toEqual([fresh.id, committed.id].sort());
    expect(
      await h.database.db.select().from(importRows).where(eq(importRows.batchId, oldA.id)),
    ).toEqual([]);
  });

  it(`keeps at most ${MAX_OPEN_PREVIEWS} open previews per workspace`, async () => {
    const s = await setup();
    const ids: string[] = [];
    for (let i = 0; i <= MAX_OPEN_PREVIEWS; i++) {
      ids.push((await as(s.user).upload(s.user, s.cash.id, statement(s)).expect(201)).body.id);
    }
    const open = await h.database.db
      .select({ id: importBatches.id })
      .from(importBatches)
      .where(
        and(
          eq(importBatches.workspaceId, s.user.workspaceId),
          eq(importBatches.status, 'previewed'),
        ),
      );
    expect(open.map((r) => r.id).sort()).toEqual(ids.slice(1).sort());
    const replaced = await as(s.user)
      .post(`${base(s.user)}/imports/${ids[0]}/commit`, {})
      .expect(404);
    expect(replaced.body.code).toBe('import_not_found');
  });
});

describe('import access', () => {
  it('needs finance.write, never crosses workspaces, and needs a session', async () => {
    const a = await setup();
    const preview = (await as(a.user).upload(a.user, a.cash.id, statement(a)).expect(201)).body;

    const viewer = await signIn(h);
    const { rows } = await h.database.db.execute<{ id: string }>(
      sql`select id from users where email = ${viewer.email}`,
    );
    await h.database.db
      .insert(workspaceMembers)
      .values({ workspaceId: a.user.workspaceId, userId: rows[0]!.id, role: 'viewer' });
    await as(viewer).upload(a.user, a.cash.id, statement(a)).expect(403);
    await as(viewer)
      .post(`${base(a.user)}/imports/${preview.id}/commit`, {})
      .expect(403);

    const b = await setup();
    // B can't reach A's workspace, A's account or A's import from B's own workspace.
    await as(b.user).upload(a.user, a.cash.id, statement(a)).expect(404);
    const account = await as(b.user).upload(b.user, a.cash.id, statement(b)).expect(404);
    expect(account.body.code).toBe('account_not_found');
    await as(b.user)
      .post(`${base(b.user)}/imports/${preview.id}/commit`, {})
      .expect(404);
    await as(b.user)
      .post(`${base(a.user)}/imports/${preview.id}/commit`, {})
      .expect(404);
    expect(await transactionCount(a.user)).toBe('0');

    await h.http
      .post(`${base(a.user)}/imports?accountId=${a.cash.id}`)
      .set('Origin', ORIGIN)
      .set('Content-Type', 'text/csv')
      .send(Buffer.from(statement(a)))
      .expect(401);
  });

  it('lets a workspace with imports be deleted', async () => {
    const s = await setup();
    const preview = (await as(s.user).upload(s.user, s.cash.id, statement(s)).expect(201)).body;
    await as(s.user)
      .post(`${base(s.user)}/imports/${preview.id}/commit`, {})
      .expect(200);
    // As account deletion does it (UsersService): erasure is the only way history goes.
    await h.database.db.transaction(async (tx) => {
      await tx.execute(sql`SET LOCAL ajkerhisab.audit_erasure = 'on'`);
      await tx.execute(sql`SET LOCAL ajkerhisab.erasure = 'on'`);
      await tx.delete(workspaces).where(eq(workspaces.id, s.user.workspaceId));
    });
    expect(
      await h.database.db.select().from(importBatches).where(eq(importBatches.id, preview.id)),
    ).toEqual([]);
  });
});
