import { auditEvents, eq, sql, users, workspaces } from '@ajkerhisab/db';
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

describe('account deletion', () => {
  it('requires the account email and then erases the user and their personal workspace', async () => {
    const { cookie, email, workspaceId } = await onboardedUser(h);
    const del = (confirmEmail: string) =>
      h.http.delete('/v1/me').set('Cookie', cookie).set('Origin', ORIGIN).send({ confirmEmail });

    await del('someone-else@example.test').expect(403);
    await del(email.toUpperCase()).expect(204);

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
  });
});
