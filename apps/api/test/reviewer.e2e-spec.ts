import { provisionAtStartup } from '../src/reviewer-startup.js';
import { randomUUID } from 'node:crypto';
import { REVIEWER_EMAIL } from '@ajkerhisab/contracts';
import {
  accounts,
  auditEvents,
  eq,
  idempotencyKeys,
  journalEntries,
  journalLines,
  sql,
  users,
} from '@ajkerhisab/db';
import { APP_ENV } from '../src/config/config.module.js';
import { parseEnv } from '../src/config/env.js';
import { todayInDhaka } from '../src/common/dates.js';
import { provisionReviewer } from '../src/modules/auth/provision-reviewer.js';
import { AUTH, CIMD_FETCH } from '../src/modules/auth/auth.tokens.js';
import type { Auth } from '../src/modules/auth/auth.factory.js';
import { BillsService } from '../src/modules/bills/bills.service.js';
import { AiConnectService } from '../src/modules/ai-connect/ai-connect.service.js';
import { connectAi, fakeCimd } from './ai-client.js';
import { bootWith, onboardedUser, ORIGIN, shutdown, type Harness } from './helpers.js';

describe('reviewer account and synthetic seed', () => {
  let h: Harness;
  const password = randomUUID();
  let workspaceId: string;
  const startup = (secret: string) =>
    provisionAtStartup(
      h.app,
      {
        ...process.env,
        REVIEWER_LOGIN_ENABLED: 'true',
        REVIEWER_PASSWORD: secret,
      },
      false,
    );
  const login = (email = REVIEWER_EMAIL, secret = password) =>
    h.http
      .post('/api/auth/sign-in/email')
      .set('Origin', ORIGIN)
      .send({ email, password: secret, callbackURL: '/dashboard' });
  const cookieOf = (headers: string[] | string | undefined) =>
    ([] as string[])
      .concat(headers ?? [])
      .map((s) => s.split(';')[0])
      .join('; ');
  const eraseDemo = async () =>
    h.database.db.transaction(async (tx) => {
      await tx.execute(sql`set local ajkerhisab.audit_erasure = 'on'`);
      await tx.execute(sql`set local ajkerhisab.erasure = 'on'`);
      // Only the fixed synthetic account in the explicitly local *_test database.
      const [u] = await tx.select().from(users).where(eq(users.email, REVIEWER_EMAIL));
      if (u) {
        const { workspaces } = await import('@ajkerhisab/db');
        await tx.delete(workspaces).where(eq(workspaces.createdByUserId, u.id));
        await tx.delete(users).where(eq(users.id, u.id));
      }
    });
  beforeAll(async () => {
    h = await bootWith([
      { provide: APP_ENV, useValue: parseEnv({ ...process.env, REVIEWER_LOGIN_ENABLED: 'true' }) },
      { provide: CIMD_FETCH, useValue: fakeCimd },
    ]);
    await eraseDemo();
  });
  afterAll(async () => {
    await eraseDemo();
    await shutdown(h);
  });

  it('refuses an existing non-provisioned identity without taking over its data', async () => {
    await h.database.db
      .insert(users)
      .values({ email: REVIEWER_EMAIL, name: 'Existing identity', emailVerified: false });
    await expect(
      provisionReviewer(h.app, password, { rotatePassword: 'if-different' }),
    ).rejects.toThrow('Refusing to take over');
    const [unchanged] = await h.database.db
      .select()
      .from(users)
      .where(eq(users.email, REVIEWER_EMAIL));
    expect(unchanged).toMatchObject({ name: 'Existing identity', emailVerified: false });
    await eraseDemo();
  });

  it('rolls the entire identity/ledger seed back on failure', async () => {
    const bills = h.app.get(BillsService, { strict: false });
    const fail = vi
      .spyOn(bills, 'create')
      .mockRejectedValueOnce(new Error('simulated seed failure'));
    await expect(provisionReviewer(h.app, password)).rejects.toThrow('simulated seed failure');
    fail.mockRestore();
    expect(
      await h.database.db.select().from(users).where(eq(users.email, REVIEWER_EMAIL)),
    ).toHaveLength(0);
  });
  it('is atomic/idempotent under concurrent provisioning and reconciles the ledger', async () => {
    const results = await Promise.all([startup(password), provisionReviewer(h.app, password)]);
    expect(results.map((r) => r?.status).sort()).toEqual(['created', 'exists']);
    workspaceId = results[0]!.workspaceId;
    expect(results[1]!.workspaceId).toBe(workspaceId);
    const posted = await h.database.db
      .select()
      .from(journalEntries)
      .where(eq(journalEntries.workspaceId, workspaceId));
    expect(posted).toHaveLength(6);
    expect(
      await h.database.db
        .select()
        .from(idempotencyKeys)
        .where(eq(idempotencyKeys.workspaceId, workspaceId)),
    ).toHaveLength(6);
    const balance = await h.database.db.execute<{ total: string }>(
      sql`select coalesce(sum(amount),0)::text as total from journal_lines where workspace_id=${workspaceId}`,
    );
    expect(balance.rows[0]?.total).toBe('0');
    const signed = await login().expect(200);
    const cookie = cookieOf(signed.headers['set-cookie']);
    const accountList = await h.http
      .get(`/v1/workspaces/${workspaceId}/accounts`)
      .set('Cookie', cookie)
      .expect(200);
    expect(accountList.body.accounts.map((a: { balance: string }) => a.balance).sort()).toEqual([
      '1030000',
      '6900000',
    ]);
    const month = todayInDhaka().slice(0, 7);
    const summary = await h.http
      .get(`/v1/workspaces/${workspaceId}/summary?month=${month}`)
      .set('Cookie', cookie)
      .expect(200);
    expect(summary.body).toMatchObject({ income: '2000000', expenses: '70000' });
    const budget = await h.http
      .get(`/v1/workspaces/${workspaceId}/budgets?month=${month}`)
      .set('Cookie', cookie)
      .expect(200);
    expect(budget.body.budgets[0]).toMatchObject({
      limit: '200000',
      spent: '50000',
      remaining: '150000',
    });
  });
  it('uses normal sessions and scoped OAuth without exposing a session token or accepting other identities', async () => {
    const signed = await login().expect(200);
    expect(signed.body).toEqual({ redirect: true, url: '/dashboard' });
    const cookie = cookieOf(signed.headers['set-cookie']);
    const me = await h.http.get('/v1/me').set('Cookie', cookie).expect(200);
    expect(me.body.user).toMatchObject({ email: REVIEWER_EMAIL, onboarded: true });
    await login(REVIEWER_EMAIL, randomUUID()).expect(401);
    const other = await onboardedUser(h);
    // Even an accidentally stored credential never enables password login for another account.
    const auth = h.app.get<Auth>(AUTH);
    const [otherUser] = await h.database.db
      .select()
      .from(users)
      .where(eq(users.email, other.email));
    await h.database.db.insert(accounts).values({
      userId: otherUser!.id,
      providerId: 'credential',
      accountId: otherUser!.id,
      password: await (await auth.$context).password.hash(password),
    });
    await login(other.email).expect(401);
    await h.http
      .get(`/v1/workspaces/${other.workspaceId}/accounts`)
      .set('Cookie', cookie)
      .expect(404);
    await h.http
      .post('/api/auth/sign-in/email')
      .set('Origin', 'https://evil.example')
      .set('Cookie', cookie)
      .send({ email: REVIEWER_EMAIL, password })
      .expect(403);
    for (const path of [
      '/sign-up/email',
      '/change-password',
      '/request-password-reset',
      '/reset-password',
    ]) {
      await h.http
        .post(`/api/auth${path}`)
        .set('Origin', ORIGIN)
        .set('Cookie', cookie)
        .send({ email: REVIEWER_EMAIL, password, newPassword: randomUUID() })
        .expect(404);
    }
    const grant = await connectAi(h, { cookie, workspaceId }, 'accounts:read offline_access', [
      'accounts:read',
    ]);
    expect(grant.accessToken).toBeTruthy();
    expect(grant.refreshToken).toBeTruthy();
    const connection = h.app.get(AiConnectService, { strict: false });
    expect((await startup(password))?.status).toBe('exists');
    await h.http.get('/v1/me').set('Cookie', cookie).expect(200);
    expect(await connection.verifyAccessToken(grant.accessToken)).toBeTruthy();
    const rotated = randomUUID();
    await expect(provisionReviewer(h.app, rotated)).rejects.toThrow('explicit password rotation');
    const starts = await Promise.all([startup(rotated), startup(rotated)]);
    expect(starts.map((r) => r?.status).sort()).toEqual(['exists', 'rotated']);
    await h.http.get('/v1/me').set('Cookie', cookie).expect(401);
    await login().expect(401);
    await login(REVIEWER_EMAIL, rotated).expect(200);
    expect(await connection.verifyAccessToken(grant.accessToken)).toBeNull();
    const events = await h.database.db
      .select()
      .from(auditEvents)
      .where(eq(auditEvents.workspaceId, workspaceId));
    expect(JSON.stringify(events)).not.toContain(password);
    expect(JSON.stringify(events)).not.toContain(rotated);
    expect(events.filter((e) => e.action === 'auth.reviewer_password_rotated')).toHaveLength(1);
    expect(
      await h.database.db
        .select()
        .from(journalEntries)
        .where(eq(journalEntries.workspaceId, workspaceId)),
    ).toHaveLength(6);
    expect(
      await h.database.db
        .select()
        .from(journalLines)
        .where(eq(journalLines.workspaceId, workspaceId)),
    ).not.toHaveLength(0);
  });
});
