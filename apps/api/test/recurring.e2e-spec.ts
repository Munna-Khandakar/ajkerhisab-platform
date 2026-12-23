import { randomUUID } from 'node:crypto';
import type {
  Category,
  Occurrence,
  RecordOccurrenceResult,
  RecurringList,
  RecurringTemplate,
} from '@ajkerhisab/contracts';
import { auditEvents, eq, journalEntries, sql, workspaceMembers } from '@ajkerhisab/db';
import { addDays, shiftMonth, todayInDhaka } from '../src/common/dates.js';
import { boot, onboardedUser, ORIGIN, shutdown, signIn, type Harness } from './helpers.js';

/** Recurring income and expense templates (FR-REC-*) over real HTTP. */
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
/** The 1st of the month two months ago: three monthly occurrences are due today. */
const twoMonthsAgo = `${shiftMonth(thisMonth, -2)}-01`;

async function setup() {
  const user = await onboardedUser(h);
  const account = async (body: Record<string, unknown>) =>
    (
      await as(user)
        .post(`${base(user)}/accounts`, { openingDate: '2025-01-01', ...body }, randomUUID())
        .expect(201)
    ).body as { id: string };
  const bank = await account({ name: 'Bank', type: 'bank', openingBalance: '10000000' });
  const old = await account({ name: 'Old wallet', type: 'mobile_wallet' });
  const cats: Category[] = (
    await as(user)
      .get(`${base(user)}/categories`)
      .expect(200)
  ).body.categories;
  const income = cats.find((c) => c.kind === 'income')!;
  const expense = cats.find((c) => c.kind === 'expense' && !c.parentId)!;
  return { user, bank, old, income, expense };
}

type Setup = Awaited<ReturnType<typeof setup>>;

const salary = (s: Setup, extra: Record<string, unknown> = {}) => ({
  name: 'Monthly salary',
  kind: 'income',
  amount: '5500000',
  accountId: s.bank.id,
  categoryId: s.income.id,
  frequency: 'monthly',
  startDate: twoMonthsAgo,
  ...extra,
});

const createTemplate = (s: Setup, body: Record<string, unknown>) =>
  as(s.user).post(`${base(s.user)}/recurring`, body);

const record = (
  s: Setup,
  id: string,
  body: Record<string, unknown>,
  key: string | null = randomUUID(),
) => as(s.user).post(`${base(s.user)}/recurring/${id}/record`, body, key);

const skip = (s: Setup, id: string, occurrenceDate: string) =>
  as(s.user).post(`${base(s.user)}/recurring/${id}/skip`, { occurrenceDate });

const history = async (s: Setup, id: string) =>
  (
    await as(s.user)
      .get(`${base(s.user)}/recurring/${id}/occurrences`)
      .expect(200)
  ).body.occurrences as Occurrence[];

describe('recurring templates', () => {
  it('records the oldest due occurrence as a recurring transaction and moves on', async () => {
    const s = await setup();
    const created = await createTemplate(s, salary(s)).expect(201);
    const t = created.body as RecurringTemplate;
    expect(t).toMatchObject({
      kind: 'income',
      amount: '5500000',
      frequency: 'monthly',
      interval: 1,
      nextDate: twoMonthsAgo,
      status: 'active',
      due: true,
      dueCount: 3,
    });
    expect(t.upcoming).toEqual([
      twoMonthsAgo,
      `${shiftMonth(thisMonth, -1)}-01`,
      `${thisMonth}-01`,
    ]);

    const recorded = await record(s, t.id, { occurrenceDate: twoMonthsAgo }).expect(201);
    const result = recorded.body as RecordOccurrenceResult;
    expect(result.template).toMatchObject({
      nextDate: `${shiftMonth(thisMonth, -1)}-01`,
      dueCount: 2,
    });
    const tx = (
      await as(s.user)
        .get(`${base(s.user)}/transactions/${result.transactionId}`)
        .expect(200)
    ).body;
    expect(tx).toMatchObject({
      kind: 'income',
      amount: '5500000',
      date: twoMonthsAgo,
      accountId: s.bank.id,
      categoryId: s.income.id,
      description: 'Monthly salary',
      source: 'recurring',
    });

    // The next one with a different amount, date and a note; the template keeps its amount.
    const second = await record(s, t.id, {
      occurrenceDate: `${shiftMonth(thisMonth, -1)}-01`,
      amount: '5600000',
      date: `${shiftMonth(thisMonth, -1)}-02`,
      note: 'With a raise',
    }).expect(201);
    const secondTx = (
      await as(s.user)
        .get(`${base(s.user)}/transactions/${second.body.transactionId}`)
        .expect(200)
    ).body;
    expect(secondTx).toMatchObject({
      amount: '5600000',
      date: `${shiftMonth(thisMonth, -1)}-02`,
      note: 'With a raise',
    });
    expect(second.body.template.amount).toBe('5500000');

    // Skip this month's: nothing recorded, the next date moves to next month.
    const skipped = await skip(s, t.id, `${thisMonth}-01`).expect(200);
    expect(skipped.body).toMatchObject({
      nextDate: `${shiftMonth(thisMonth, 1)}-01`,
      due: false,
      dueCount: 0,
    });

    const rows = await history(s, t.id);
    expect(rows.map((r) => [r.occurrenceDate, r.status, r.transaction?.amount ?? null])).toEqual([
      [`${thisMonth}-01`, 'skipped', null],
      [`${shiftMonth(thisMonth, -1)}-01`, 'recorded', '5600000'],
      [twoMonthsAgo, 'recorded', '5500000'],
    ]);

    // Editing a recorded transaction: history follows it to the new version.
    const edit = await as(s.user)
      .patch(
        `${base(s.user)}/transactions/${result.transactionId}`,
        { amount: '5400000' },
        randomUUID(),
      )
      .expect(200);
    const after = await history(s, t.id);
    expect(after[2]!.transaction).toMatchObject({
      id: edit.body.id,
      amount: '5400000',
      status: 'posted',
    });

    // Every journal line still balances.
    const { rows: total } = await h.database.db.execute<{ total: string }>(
      sql`select coalesce(sum(amount), 0)::text as total from journal_lines
           where workspace_id = ${s.user.workspaceId}::uuid`,
    );
    expect(total[0]!.total).toBe('0');
  });

  it('never records the same occurrence twice, with or without a key', async () => {
    const s = await setup();
    const t = (await createTemplate(s, salary(s)).expect(201)).body as RecurringTemplate;
    const key = randomUUID();
    const first = await record(s, t.id, { occurrenceDate: twoMonthsAgo }, key).expect(201);
    const retry = await record(s, t.id, { occurrenceDate: twoMonthsAgo }, key).expect(201);
    expect(retry.body.transactionId).toBe(first.body.transactionId);
    const again = await record(s, t.id, { occurrenceDate: twoMonthsAgo }).expect(409);
    expect(again.body.code).toBe('occurrence_not_next');
    await record(s, t.id, { occurrenceDate: twoMonthsAgo }, null).expect(400);
    await skip(s, t.id, twoMonthsAgo).expect(409);

    // Racing requests for the next date: exactly one wins.
    const next = `${shiftMonth(thisMonth, -1)}-01`;
    const results = await Promise.all(
      Array.from({ length: 4 }, () => record(s, t.id, { occurrenceDate: next })),
    );
    expect(results.map((r) => r.status).sort()).toEqual([201, 409, 409, 409]);
    const { rows } = await h.database.db.execute<{ n: number }>(
      sql`select count(*)::int as n from journal_entries
           where workspace_id = ${s.user.workspaceId}::uuid and source = 'recurring'`,
    );
    expect(rows[0]!.n).toBe(2);
  });

  it('only records due occurrences of active templates', async () => {
    const s = await setup();
    const future = addDays(today, 10);
    const later = (await createTemplate(s, salary(s, { startDate: future })).expect(201))
      .body as RecurringTemplate;
    expect(later).toMatchObject({ due: false, dueCount: 0, nextDate: future });
    const notDue = await record(s, later.id, { occurrenceDate: future }).expect(422);
    expect(notDue.body.code).toBe('occurrence_not_due');
    const wrong = await record(s, later.id, { occurrenceDate: today }).expect(409);
    expect(wrong.body.code).toBe('occurrence_not_next');

    const t = (await createTemplate(s, salary(s)).expect(201)).body as RecurringTemplate;
    const futureDate = await record(s, t.id, {
      occurrenceDate: twoMonthsAgo,
      date: addDays(today, 1),
    }).expect(400);
    expect(futureDate.body.code).toBe('future_date');

    // Pause: nothing due; resume jumps past what fell due while paused.
    const paused = await as(s.user)
      .patch(`${base(s.user)}/recurring/${t.id}`, { status: 'paused' })
      .expect(200);
    expect(paused.body).toMatchObject({ status: 'paused', due: false, dueCount: 0 });
    const blocked = await record(s, t.id, { occurrenceDate: twoMonthsAgo }).expect(422);
    expect(blocked.body.code).toBe('recurring_paused');
    const resumed = await as(s.user)
      .patch(`${base(s.user)}/recurring/${t.id}`, { status: 'active' })
      .expect(200);
    const expected = today.slice(8) === '01' ? today : `${shiftMonth(thisMonth, 1)}-01`;
    expect(resumed.body).toMatchObject({ status: 'active', nextDate: expected });
    expect(await history(s, t.id)).toEqual([]);

    // An archived account can't be used for a new template; recording into one fails cleanly.
    await as(s.user)
      .patch(`${base(s.user)}/accounts/${s.old.id}`, { archived: true })
      .expect(200);
    const archived = await createTemplate(s, salary(s, { accountId: s.old.id })).expect(422);
    expect(archived.body.code).toBe('account_archived');
  });

  it('validates templates and schedule edits', async () => {
    const s = await setup();
    for (const body of [
      salary(s, { name: '' }),
      salary(s, { amount: '0' }),
      salary(s, { kind: 'transfer' }),
      salary(s, { frequency: 'daily' }),
      salary(s, { interval: 13 }),
      salary(s, { extra: true }),
    ]) {
      await createTemplate(s, body).expect(400);
    }
    const kind = await createTemplate(s, salary(s, { categoryId: s.expense.id })).expect(400);
    expect(kind.body.code).toBe('category_kind_mismatch');
    const early = await createTemplate(s, salary(s, { startDate: addDays(today, -400) })).expect(
      400,
    );
    expect(early.body.code).toBe('date_too_early');
    const far = await createTemplate(
      s,
      salary(s, { startDate: `${Number(today.slice(0, 4)) + 3}-01-01` }),
    ).expect(400);
    expect(far.body.code).toBe('date_too_far');
    await createTemplate(s, salary(s, { accountId: randomUUID() })).expect(404);

    // Weekly every 2 weeks; then a new next date re-anchors the schedule.
    const t = (
      await createTemplate(
        s,
        salary(s, {
          name: 'Bazar',
          kind: 'expense',
          categoryId: s.expense.id,
          frequency: 'weekly',
          interval: 2,
          startDate: today,
          amount: '250000',
        }),
      ).expect(201)
    ).body as RecurringTemplate;
    expect(t.upcoming).toEqual([today, addDays(today, 14), addDays(today, 28)]);
    await record(s, t.id, { occurrenceDate: today }).expect(201);
    const before = await as(s.user)
      .patch(`${base(s.user)}/recurring/${t.id}`, { nextDate: today })
      .expect(400);
    expect(before.body.code).toBe('next_date_before_last');
    const moved = await as(s.user)
      .patch(`${base(s.user)}/recurring/${t.id}`, {
        nextDate: addDays(today, 3),
        frequency: 'monthly',
        interval: 1,
        amount: '300000',
        name: 'Monthly bazar',
      })
      .expect(200);
    expect(moved.body).toMatchObject({
      nextDate: addDays(today, 3),
      frequency: 'monthly',
      amount: '300000',
      name: 'Monthly bazar',
      kind: 'expense',
    });
    await as(s.user)
      .patch(`${base(s.user)}/recurring/${t.id}`, { kind: 'income' })
      .expect(400);
    await as(s.user)
      .patch(`${base(s.user)}/recurring/${t.id}`, {})
      .expect(400);
  });

  it('keeps the month-end anchor when switching between monthly and yearly', async () => {
    const s = await setup();
    // The latest past 31st followed by a 30-day month, e.g. 31 Aug → 30 Sep.
    let start = '';
    for (let d = addDays(today, -1); !start; d = addDays(d, -1)) {
      if (d.endsWith('-31') && addDays(d, 30).endsWith('-30')) start = d;
    }
    const t = (
      await createTemplate(s, salary(s, { frequency: 'monthly', startDate: start })).expect(201)
    ).body as RecurringTemplate;
    await skip(s, t.id, start).expect(200);
    const clamped = addDays(start, 30); // the 30th: the 31st clamped
    const url = `${base(s.user)}/recurring/${t.id}`;
    await as(s.user).patch(url, { frequency: 'yearly' }).expect(200);
    const back = (await as(s.user).patch(url, { frequency: 'monthly' }).expect(200))
      .body as RecurringTemplate;
    expect(back.nextDate).toBe(clamped);
    // Still anchored on the 31st: the month after next ends on the 31st again.
    expect(back.upcoming[1]).toBe(addDays(clamped, 31));
    expect(back.upcoming[1]!.endsWith('-31')).toBe(true);
  });

  it('deletes a template but keeps its transactions; lists due first; audits without amounts', async () => {
    const s = await setup();
    const later = (
      await createTemplate(s, salary(s, { name: 'Later', startDate: addDays(today, 5) })).expect(
        201,
      )
    ).body as RecurringTemplate;
    const t = (await createTemplate(s, salary(s)).expect(201)).body as RecurringTemplate;
    const list = (
      await as(s.user)
        .get(`${base(s.user)}/recurring`)
        .expect(200)
    ).body as RecurringList;
    expect(list.templates.map((x) => x.id)).toEqual([t.id, later.id]);

    const { transactionId } = (await record(s, t.id, { occurrenceDate: twoMonthsAgo }).expect(201))
      .body as RecordOccurrenceResult;
    await as(s.user)
      .delete(`${base(s.user)}/recurring/${t.id}`)
      .expect(204);
    await as(s.user)
      .get(`${base(s.user)}/recurring/${t.id}`)
      .expect(404);
    await record(s, t.id, { occurrenceDate: `${shiftMonth(thisMonth, -1)}-01` }).expect(404);
    expect(
      (
        (
          await as(s.user)
            .get(`${base(s.user)}/recurring`)
            .expect(200)
        ).body as RecurringList
      ).templates.map((x) => x.id),
    ).toEqual([later.id]);
    await as(s.user)
      .get(`${base(s.user)}/transactions/${transactionId}`)
      .expect(200);

    const audits = await h.database.db
      .select({ action: auditEvents.action, metadata: auditEvents.metadata })
      .from(auditEvents)
      .where(eq(auditEvents.targetId, t.id));
    expect(audits.map((a) => a.action).sort()).toEqual([
      'recurring.created',
      'recurring.deleted',
      'recurring.recorded',
    ]);
    expect(JSON.stringify(audits)).not.toMatch(/5500000|salary/i);

    const exported = (await as(s.user).get('/v1/me/export').expect(200)).body;
    const recurring = exported.workspaces[0].planning.recurring;
    expect(recurring).toHaveLength(2);
    const deleted = recurring.find((r: { id: string }) => r.id === t.id);
    expect(deleted.archivedAt).not.toBeNull();
    expect(deleted.occurrences).toEqual([
      expect.objectContaining({
        occurrenceDate: twoMonthsAgo,
        status: 'recorded',
        entryId: transactionId,
      }),
    ]);
    const entries = await h.database.db
      .select({ id: journalEntries.id })
      .from(journalEntries)
      .where(eq(journalEntries.id, transactionId));
    expect(entries).toHaveLength(1);
  });
});

describe('account deletion', () => {
  it('erases templates, occurrences and their transactions together', async () => {
    const s = await setup();
    const t = (await createTemplate(s, salary(s)).expect(201)).body as RecurringTemplate;
    await record(s, t.id, { occurrenceDate: twoMonthsAgo }).expect(201);
    await skip(s, t.id, `${shiftMonth(thisMonth, -1)}-01`).expect(200);
    await h.http
      .delete('/v1/me')
      .set('Cookie', s.user.cookie)
      .set('Origin', ORIGIN)
      .send({ confirmEmail: s.user.email })
      .expect(204);
    const { rows } = await h.database.db.execute<{ n: number }>(
      sql`select (select count(*) from recurring_templates where workspace_id = ${s.user.workspaceId}::uuid)
               + (select count(*) from recurring_occurrences where workspace_id = ${s.user.workspaceId}::uuid)
               + (select count(*) from journal_entries where workspace_id = ${s.user.workspaceId}::uuid) as n`,
    );
    expect(Number(rows[0]!.n)).toBe(0);
  });
});

describe('authorization and isolation', () => {
  it('lets a viewer read templates but not change or record them', async () => {
    const s = await setup();
    const t = (await createTemplate(s, salary(s)).expect(201)).body as RecurringTemplate;
    const viewer = await signIn(h);
    const { rows } = await h.database.db.execute<{ id: string }>(
      sql`select id from users where email = ${viewer.email}`,
    );
    await h.database.db
      .insert(workspaceMembers)
      .values({ workspaceId: s.user.workspaceId, userId: rows[0]!.id, role: 'viewer' });
    const v = as(viewer);
    await v.get(`${base(s.user)}/recurring`).expect(200);
    await v.get(`${base(s.user)}/recurring/${t.id}/occurrences`).expect(200);
    await v.post(`${base(s.user)}/recurring`, salary(s)).expect(403);
    await v.patch(`${base(s.user)}/recurring/${t.id}`, { name: 'x' }).expect(403);
    await v.delete(`${base(s.user)}/recurring/${t.id}`).expect(403);
    await v
      .post(
        `${base(s.user)}/recurring/${t.id}/record`,
        { occurrenceDate: twoMonthsAgo },
        randomUUID(),
      )
      .expect(403);
    await v
      .post(`${base(s.user)}/recurring/${t.id}/skip`, { occurrenceDate: twoMonthsAgo })
      .expect(403);
  });

  it('never leaks or accepts templates, accounts or categories across workspaces', async () => {
    const a = await setup();
    const b = await setup();
    const t = (await createTemplate(a, salary(a)).expect(201)).body as RecurringTemplate;
    const asB = as(b.user);
    await asB.get(`${base(a.user)}/recurring`).expect(404);
    for (const ws of [base(a.user), base(b.user)]) {
      await asB.get(`${ws}/recurring/${t.id}`).expect(404);
      await asB.get(`${ws}/recurring/${t.id}/occurrences`).expect(404);
      await asB.patch(`${ws}/recurring/${t.id}`, { name: 'x' }).expect(404);
      await asB.delete(`${ws}/recurring/${t.id}`).expect(404);
      await asB
        .post(`${ws}/recurring/${t.id}/record`, { occurrenceDate: twoMonthsAgo }, randomUUID())
        .expect(404);
      await asB.post(`${ws}/recurring/${t.id}/skip`, { occurrenceDate: twoMonthsAgo }).expect(404);
    }
    await asB.post(`${base(a.user)}/recurring`, salary(a)).expect(404);
    await asB.post(`${base(b.user)}/recurring`, salary(b, { accountId: a.bank.id })).expect(404);
    await asB.post(`${base(b.user)}/recurring`, salary(b, { categoryId: a.income.id })).expect(404);
    const own = (await createTemplate(b, salary(b)).expect(201)).body as RecurringTemplate;
    await asB.patch(`${base(b.user)}/recurring/${own.id}`, { accountId: a.bank.id }).expect(404);
    await asB.patch(`${base(b.user)}/recurring/${own.id}`, { categoryId: a.income.id }).expect(404);
    expect(
      (
        (await asB.get(`${base(b.user)}/recurring`).expect(200)).body.templates as { id: string }[]
      ).map((x) => x.id),
    ).toEqual([own.id]);
    expect(
      (
        await as(a.user)
          .get(`${base(a.user)}/recurring/${t.id}`)
          .expect(200)
      ).body.dueCount,
    ).toBe(3);
  });

  it('rejects writes without a trusted Origin (CSRF)', async () => {
    const s = await setup();
    await h.http
      .post(`${base(s.user)}/recurring`)
      .set('Cookie', s.user.cookie)
      .send(salary(s))
      .expect(403);
  });
});
