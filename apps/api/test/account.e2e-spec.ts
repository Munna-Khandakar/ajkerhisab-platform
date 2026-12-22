import {
  and,
  auditEvents,
  eq,
  notificationReads,
  or,
  sql,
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
});

describe('account deletion', () => {
  it('requires the account email and then erases the user and their personal workspace', async () => {
    const { cookie, email, workspaceId } = await onboardedUser(h);
    const userId = await userIdOf(cookie);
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
});
