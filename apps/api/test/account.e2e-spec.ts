import {
  and,
  auditEvents,
  eq,
  notificationReads,
  or,
  sessions,
  sql,
  taxScenarios,
  users,
  workspaceMembers,
  workspaces,
} from '@ajkerhisab/db';
import { unzipSync } from 'fflate';
import { parseCsv } from '../src/modules/transactions/csv.js';
import {
  boot,
  onboardedUser,
  onboardingBody,
  ORIGIN,
  shutdown,
  signIn,
  type Harness,
} from './helpers.js';

let h: Harness;
beforeAll(async () => {
  h = await boot();
});
afterAll(() => shutdown(h));

const userIdOf = async (cookie: string) =>
  (await h.http.get('/v1/me').set('Cookie', cookie).expect(200)).body.user.id as string;

describe('profile and preferences', () => {
  it('updates name, language and theme and validates input', async () => {
    const { cookie } = await onboardedUser(h);
    const res = await h.http
      .patch('/v1/me')
      .set('Cookie', cookie)
      .set('Origin', ORIGIN)
      .send({ name: 'রহিম উদ্দিন', locale: 'en', theme: 'dark' })
      .expect(200);
    expect(res.body).toMatchObject({ name: 'রহিম উদ্দিন', locale: 'en', theme: 'dark' });
    await h.http
      .patch('/v1/me')
      .set('Cookie', cookie)
      .set('Origin', ORIGIN)
      .send({ theme: 'neon' })
      .expect(400);
    await h.http.patch('/v1/me').set('Cookie', cookie).set('Origin', ORIGIN).send({}).expect(400);
    await h.http
      .patch('/v1/me')
      .set('Cookie', cookie)
      .set('Origin', ORIGIN)
      .send({ email: 'x@y.z' })
      .expect(400);
  });
});

describe('audit log', () => {
  it('is append-only in the database', async () => {
    const { workspaceId } = await onboardedUser(h);
    await expect(
      h.database.db.execute(
        sql`update audit_events set action = 'tampered' where workspace_id = ${workspaceId}`,
      ),
    ).rejects.toThrow();
    await expect(
      h.database.db.execute(sql`delete from audit_events where workspace_id = ${workspaceId}`),
    ).rejects.toThrow();
    await expect(h.database.db.execute(sql`truncate audit_events`)).rejects.toThrow();
  });

  it('pages through workspace activity with a cursor', async () => {
    const { cookie, workspaceId } = await onboardedUser(h);
    const first = await h.http
      .get(`/v1/workspaces/${workspaceId}/activity?limit=1`)
      .set('Cookie', cookie)
      .expect(200);
    expect(first.body.events).toHaveLength(1);
    expect(first.body.nextCursor).toEqual(expect.any(String));
    const second = await h.http
      .get(`/v1/workspaces/${workspaceId}/activity`)
      .query({ limit: 1, cursor: first.body.nextCursor })
      .set('Cookie', cookie)
      .expect(200);
    expect(second.body.events[0].id).not.toBe(first.body.events[0].id);
  });
});

describe('data export', () => {
  it('exports the user’s data without credentials or tokens', async () => {
    const { cookie, email } = await onboardedUser(h);
    const res = await h.http.get('/v1/me/export').set('Cookie', cookie).expect(200);
    expect(res.headers['content-disposition']).toContain('attachment');
    expect(res.body).toMatchObject({ format: 'ajkerhisab-export', version: 1, profile: { email } });
    expect(res.body.workspaces).toHaveLength(1);
    expect(JSON.stringify(res.body)).not.toMatch(/token|password|secret|ipAddress/i);
  });

  it('includes the complete ledger with exact amounts that balance', async () => {
    const session = await signIn(h);
    await h.http
      .post('/v1/onboarding')
      .set('Cookie', session.cookie)
      .set('Origin', ORIGIN)
      .send({ ...onboardingBody, accounts: [{ type: 'cash', openingBalance: '123456789012345' }] })
      .expect(201);
    const res = await h.http.get('/v1/me/export').set('Cookie', session.cookie).expect(200);
    const ledger = res.body.workspaces[0].ledger;
    const subtypes = ledger.accounts.map((a: { subtype: string }) => a.subtype) as string[];
    expect(subtypes.filter((t) => !t.endsWith('_category')).sort()).toEqual([
      'cash',
      'opening_equity',
    ]);
    // Every default category is exported with the ledger account behind it.
    expect(ledger.categories).toHaveLength(17);
    expect(subtypes.filter((t) => t.endsWith('_category'))).toHaveLength(17);
    const accountIds = new Set(ledger.accounts.map((a: { id: string }) => a.id));
    expect(
      ledger.categories.every((c: { ledgerAccountId: string }) =>
        accountIds.has(c.ledgerAccountId),
      ),
    ).toBe(true);
    expect(ledger.tags).toHaveLength(5);
    expect(ledger.payees).toEqual([]);
    expect(ledger.groups).toHaveLength(3);
    expect(ledger.entries).toHaveLength(1);
    const lines = ledger.entries[0].lines as { amount: string }[];
    // Exported as exact strings in minor units, never as rounded numbers.
    expect(lines.map((l) => l.amount)).toEqual(['123456789012345', '-123456789012345']);
    expect(lines.reduce((sum, l) => sum + BigInt(l.amount), 0n)).toBe(0n);
  });
});

describe('data export (FR-AUTH-006)', () => {
  it('includes the member’s dashboard layout and notification read marks', async () => {
    const { cookie, workspaceId } = await onboardedUser(h);
    const userId = await userIdOf(cookie);
    const layout = { customized: true, widgets: [{ id: 'trend', visible: true }] };
    await h.database.db
      .update(workspaceMembers)
      .set({ dashboardLayout: layout })
      .where(eq(workspaceMembers.userId, userId));
    await h.database.db.insert(notificationReads).values({
      workspaceId,
      userId,
      key: 'budget_over:00000000-0000-4000-8000-000000000001:2026-12-01',
    });
    const res = await h.http.get('/v1/me/export').set('Cookie', cookie).expect(200);
    expect(res.body.workspaces[0]).toMatchObject({
      dashboardLayout: layout,
      notificationReads: [{ key: 'budget_over:00000000-0000-4000-8000-000000000001:2026-12-01' }],
    });
  });

  it('downloads the same data as a ZIP of CSV files, and audits each format', async () => {
    const session = await signIn(h);
    await h.http
      .post('/v1/onboarding')
      .set('Cookie', session.cookie)
      .set('Origin', ORIGIN)
      .send({ ...onboardingBody, accounts: [{ type: 'cash', openingBalance: '123456789012345' }] })
      .expect(201);
    const json = (await h.http.get('/v1/me/export').set('Cookie', session.cookie).expect(200)).body;
    const res = await h.http
      .get('/v1/me/export/csv')
      .set('Cookie', session.cookie)
      .buffer(true)
      .parse((r, done) => {
        const chunks: Buffer[] = [];
        r.on('data', (c: Buffer) => chunks.push(c));
        r.on('end', () => done(null, Buffer.concat(chunks)));
      })
      .expect(200);
    expect(res.headers['content-type']).toBe('application/zip');
    expect(res.headers['content-disposition']).toContain('attachment');
    expect(res.headers['cache-control']).toContain('no-store');

    const files = unzipSync(new Uint8Array(res.body as Buffer));
    expect(Object.keys(files)).toEqual(
      expect.arrayContaining(['README.txt', 'transactions.csv', 'transaction_lines.csv']),
    );
    const text = (name: string) => new TextDecoder().decode(files[name]);
    expect(text('profile.csv')).toContain(json.profile.email);
    // The CSV journal is the JSON journal: same lines, exact amounts, balanced.
    const [header, ...rows] = parseCsv(text('transaction_lines.csv')).map((r) => r.cells);
    const minor = header!.indexOf('amount_minor');
    expect(rows.map((r) => r[minor])).toEqual(
      json.workspaces[0].ledger.entries.flatMap((e: { lines: { amount: string }[] }) =>
        e.lines.map((l) => l.amount),
      ),
    );
    expect(rows.map((r) => r[header!.indexOf('amount')])).toEqual([
      '1234567890123.45',
      '-1234567890123.45',
    ]);
    // README.txt says tokens and passwords are never exported; the data files must not hold any.
    const dataFiles = Object.keys(files).filter((name) => name.endsWith('.csv'));
    expect(dataFiles.filter((name) => /token|password|ipAddress/i.test(text(name)))).toEqual([]);

    const audits = await h.database.db
      .select({ metadata: auditEvents.metadata })
      .from(auditEvents)
      .where(
        and(
          eq(auditEvents.actorUserId, await userIdOf(session.cookie)),
          eq(auditEvents.action, 'user.data_exported'),
        ),
      )
      .orderBy(auditEvents.occurredAt);
    expect(audits.map((a) => a.metadata)).toEqual([{ format: 'json' }, { format: 'csv' }]);
  });

  it('needs a session', async () => {
    await h.http.get('/v1/me/export/csv').expect(401);
  });

  it('includes financial data only for workspaces the user owns', async () => {
    const owner = await onboardedUser(h);
    await addAccount(owner, 'Owner Secret Bank');
    const member = await onboardedUser(h);
    await addMember(owner.workspaceId, member.cookie, 'viewer');
    await addScenario(owner.workspaceId, 'Owner Secret Plan');
    await addScenario(member.workspaceId, 'Member Plan');

    const res = await h.http.get('/v1/me/export').set('Cookie', member.cookie).expect(200);
    const byId = new Map(
      (res.body.workspaces as { id: string; role: string; ledger: unknown }[]).map((w) => [
        w.id,
        w,
      ]),
    );
    expect(byId.get(member.workspaceId)).toMatchObject({ role: 'owner' });
    expect(byId.get(member.workspaceId)!.ledger).not.toBeNull();
    // Saved tax scenarios come with the planning records of owned workspaces only.
    const ownPlanning = (
      byId.get(member.workspaceId) as unknown as {
        planning: { taxScenarios: { name: string }[] };
      }
    ).planning;
    expect(ownPlanning.taxScenarios.map((t) => t.name)).toEqual(['Member Plan']);
    expect(byId.get(owner.workspaceId)).toMatchObject({
      role: 'viewer',
      ledger: null,
      planning: null,
    });
    expect(JSON.stringify(res.body)).not.toContain('Owner Secret Bank');
    expect(JSON.stringify(res.body)).not.toContain('Owner Secret Plan');

    const zip = unzipSync(
      (
        await h.http
          .get('/v1/me/export/csv')
          .set('Cookie', member.cookie)
          .buffer(true)
          .parse((r, cb) => {
            const chunks: Buffer[] = [];
            r.on('data', (c: Buffer) => chunks.push(c));
            r.on('end', () => cb(null, Buffer.concat(chunks)));
          })
          .expect(200)
      ).body as Uint8Array,
    );
    expect(new TextDecoder().decode(zip['accounts.csv'])).not.toContain('Owner Secret Bank');
    const scenarios = new TextDecoder().decode(zip['tax_scenarios.csv']);
    expect(scenarios).toContain('Member Plan');
    expect(scenarios).not.toContain('Owner Secret Plan');
  });
});

/** A saved tax scenario, inserted directly (its API is covered in tax.e2e-spec.ts). */
async function addScenario(workspaceId: string, name: string) {
  await h.database.db.insert(taxScenarios).values({
    workspaceId,
    name,
    incomeYear: '2026-27',
    ruleVersion: 'bd-individual-finance-act-2026-v1',
    inputs: { source: 'typed', typedIncome: '100000000' },
  });
}

/** Add a second member to a workspace (there is no invite flow yet). */
const addMember = async (workspaceId: string, cookie: string, role: 'owner' | 'viewer') =>
  h.database.db
    .insert(workspaceMembers)
    .values({ workspaceId, userId: await userIdOf(cookie), role });

/** Create an account with an opening balance (a journal entry) in a workspace. */
const addAccount = (u: { cookie: string; workspaceId: string }, name: string) =>
  h.http
    .post(`/v1/workspaces/${u.workspaceId}/accounts`)
    .set('Cookie', u.cookie)
    .set('Origin', ORIGIN)
    .set('Idempotency-Key', crypto.randomUUID())
    .send({ name, type: 'bank', openingBalance: '150000' })
    .expect(201);

describe('account deletion', () => {
  it('requires the account email and then erases the user and their personal workspace', async () => {
    const { cookie, email, workspaceId } = await onboardedUser(h);
    const userId = await userIdOf(cookie);
    await addScenario(workspaceId, 'Plan to erase');
    const del = (confirmEmail: string) =>
      h.http.delete('/v1/me').set('Cookie', cookie).set('Origin', ORIGIN).send({ confirmEmail });

    await del('someone-else@example.test').expect(403);
    const deleted = await del(email.toUpperCase()).expect(204);

    await h.http.get('/v1/me').set('Cookie', cookie).expect(401);
    expect(await h.database.db.select().from(users).where(eq(users.email, email))).toEqual([]);
    expect(
      await h.database.db.select().from(workspaces).where(eq(workspaces.id, workspaceId)),
    ).toEqual([]);
    expect(
      await h.database.db
        .select()
        .from(taxScenarios)
        .where(eq(taxScenarios.workspaceId, workspaceId)),
    ).toEqual([]);
    expect(
      await h.database.db
        .select()
        .from(auditEvents)
        .where(eq(auditEvents.workspaceId, workspaceId)),
    ).toEqual([]);

    // FR-AUTH-007: one anonymous entry remains, which can't be traced back to the person.
    const requestId = deleted.headers['x-request-id'] as string;
    const left = await h.database.db
      .select()
      .from(auditEvents)
      .where(eq(auditEvents.requestId, requestId));
    expect(left).toHaveLength(1);
    expect(left[0]).toMatchObject({
      action: 'user.deleted',
      actorType: 'system',
      actorUserId: null,
      workspaceId: null,
      targetType: null,
      targetId: null,
    });
    expect(JSON.stringify(left[0])).not.toContain(email.split('@')[0]);
    const linked = await h.database.db
      .select()
      .from(auditEvents)
      .where(or(eq(auditEvents.actorUserId, userId), eq(auditEvents.targetId, userId)));
    expect(linked).toEqual([]);
  });

  it('keeps a workspace shared with another owner, with its history', async () => {
    const creator = await onboardedUser(h);
    await addAccount(creator, 'Family Bank');
    const coOwner = await onboardedUser(h);
    await addMember(creator.workspaceId, coOwner.cookie, 'owner');
    const entriesBefore = await h.database.db.execute<{ n: string }>(
      sql`select count(*)::text as n from journal_entries where workspace_id = ${creator.workspaceId}::uuid`,
    );

    await h.http
      .delete('/v1/me')
      .set('Cookie', creator.cookie)
      .set('Origin', ORIGIN)
      .send({ confirmEmail: creator.email })
      .expect(204);

    const [kept] = await h.database.db
      .select()
      .from(workspaces)
      .where(eq(workspaces.id, creator.workspaceId));
    expect(kept).toMatchObject({ id: creator.workspaceId, createdByUserId: null });
    const entriesAfter = await h.database.db.execute<{ n: string }>(
      sql`select count(*)::text as n from journal_entries where workspace_id = ${creator.workspaceId}::uuid`,
    );
    expect(entriesAfter.rows[0]!.n).toBe(entriesBefore.rows[0]!.n);
    const accounts = await h.http
      .get(`/v1/workspaces/${creator.workspaceId}/accounts`)
      .set('Cookie', coOwner.cookie)
      .expect(200);
    expect(accounts.body.accounts.map((a: { name: string }) => a.name)).toContain('Family Bank');
  });

  it('needs a recent sign-in and a trusted Origin', async () => {
    const { cookie, email } = await onboardedUser(h);
    const userId = await userIdOf(cookie);
    await h.http.delete('/v1/me').set('Cookie', cookie).send({ confirmEmail: email }).expect(403);
    await h.database.db
      .update(sessions)
      .set({ createdAt: sql`now() - interval '16 minutes'` })
      .where(eq(sessions.userId, userId));
    const stale = await h.http
      .delete('/v1/me')
      .set('Cookie', cookie)
      .set('Origin', ORIGIN)
      .send({ confirmEmail: email })
      .expect(403);
    expect(stale.body.error).toBe('Reauthentication Required');
    expect(await h.database.db.select().from(users).where(eq(users.id, userId))).toHaveLength(1);
  });
});
