import { randomUUID } from 'node:crypto';
import { and, auditEvents, eq, sql, workspaceMembers, workspaces } from '@ajkerhisab/db';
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

describe('onboarding', () => {
  it('creates exactly one personal workspace, idempotently, with the user as owner', async () => {
    const { cookie } = await signIn(h);
    const send = () =>
      h.http
        .post('/v1/onboarding')
        .set('Cookie', cookie)
        .set('Origin', ORIGIN)
        .send(onboardingBody);
    const results = await Promise.all([send(), send(), send()]);
    for (const r of results) expect(r.status).toBe(201);
    const ids = new Set(results.map((r) => r.body.workspace.id));
    expect(ids.size).toBe(1);

    const me = await h.http.get('/v1/me').set('Cookie', cookie).expect(200);
    expect(me.body.user).toMatchObject({ name: 'Test User', locale: 'bn', onboarded: true });
    expect(me.body.workspaces).toEqual([
      expect.objectContaining({
        type: 'personal',
        role: 'owner',
        baseCurrency: 'BDT',
        timeZone: 'Asia/Dhaka',
      }),
    ]);

    const detail = await h.http
      .get(`/v1/workspaces/${[...ids][0]}`)
      .set('Cookie', cookie)
      .expect(200);
    // Objectives are kept; the dashboard derives its default widgets from them.
    expect(detail.body.settings.objectives).toEqual(['track', 'save']);
    expect(detail.body.settings.widgets).toEqual([]);
  });

  it('validates input and reports field issues', async () => {
    const { cookie } = await signIn(h);
    const res = await h.http
      .post('/v1/onboarding')
      .set('Cookie', cookie)
      .set('Origin', ORIGIN)
      .send({ ...onboardingBody, objectives: [], extra: true })
      .expect(400);
    expect(res.body.issues.map((i: { path: string }) => i.path)).toEqual(
      expect.arrayContaining(['objectives']),
    );
  });

  it('blocks state-changing requests without a trusted Origin (CSRF)', async () => {
    const { cookie } = await signIn(h);
    await h.http.post('/v1/onboarding').set('Cookie', cookie).send(onboardingBody).expect(403);
    await h.http
      .post('/v1/onboarding')
      .set('Cookie', cookie)
      .set('Origin', 'https://evil.example')
      .send(onboardingBody)
      .expect(403);
    await h.http
      .post('/v1/onboarding')
      .set('Cookie', cookie)
      .set('Origin', ORIGIN)
      .set('Sec-Fetch-Site', 'cross-site')
      .send(onboardingBody)
      .expect(403);
  });
});

describe('workspace isolation (cross-workspace leakage)', () => {
  it('returns 404 for every workspace endpoint when the caller is not a member', async () => {
    const alice = await onboardedUser(h);
    const bob = await onboardedUser(h);
    const as = (req: ReturnType<typeof h.http.get>) =>
      req.set('Cookie', bob.cookie).set('Origin', ORIGIN);

    for (const id of [alice.workspaceId, randomUUID(), 'not-a-uuid']) {
      await as(h.http.get(`/v1/workspaces/${id}`)).expect(404);
      await as(h.http.patch(`/v1/workspaces/${id}`).send({ name: 'Hijacked' })).expect(404);
      await as(h.http.get(`/v1/workspaces/${id}/features`)).expect(404);
      await as(
        h.http.put(`/v1/workspaces/${id}/features/ai-connect`).send({ enabled: true }),
      ).expect(404);
      await as(h.http.get(`/v1/workspaces/${id}/activity`)).expect(404);
    }
    const list = await h.http.get('/v1/workspaces').set('Cookie', bob.cookie).expect(200);
    expect(list.body.workspaces.map((w: { id: string }) => w.id)).toEqual([bob.workspaceId]);

    const [w] = await h.database.db
      .select()
      .from(workspaces)
      .where(eq(workspaces.id, alice.workspaceId));
    expect(w!.name).toBe(onboardingBody.workspaceName);
  });

  it('does not show another user’s account activity in a shared workspace', async () => {
    const alice = await onboardedUser(h);
    const bob = await signIn(h);
    const [bobRow] = await h.database.db
      .execute<{ id: string }>(sql`select id from users where email = ${bob.email}`)
      .then((r) => r.rows);
    await h.database.db
      .insert(workspaceMembers)
      .values({ workspaceId: alice.workspaceId, userId: bobRow!.id, role: 'member' });
    const res = await h.http
      .get(`/v1/workspaces/${alice.workspaceId}/activity?limit=100`)
      .set('Cookie', bob.cookie)
      .expect(200);
    const actions = res.body.events.map((e: { action: string }) => e.action);
    expect(actions).toContain('workspace.created');
    // Alice's sign-ins are account-level events: never visible to other members.
    expect(
      res.body.events.filter(
        (e: { action: string; byYou: boolean }) => e.action === 'auth.signed_in' && !e.byYou,
      ),
    ).toEqual([]);
  });
});

describe('roles and permissions', () => {
  it('lets a viewer read but not manage', async () => {
    const owner = await onboardedUser(h);
    const viewer = await signIn(h);
    const { rows } = await h.database.db.execute<{ id: string }>(
      sql`select id from users where email = ${viewer.email}`,
    );
    await h.database.db
      .insert(workspaceMembers)
      .values({ workspaceId: owner.workspaceId, userId: rows[0]!.id, role: 'viewer' });

    const as = (req: ReturnType<typeof h.http.get>) =>
      req.set('Cookie', viewer.cookie).set('Origin', ORIGIN);
    const detail = await as(h.http.get(`/v1/workspaces/${owner.workspaceId}`)).expect(200);
    expect(detail.body.role).toBe('viewer');
    expect(detail.body.permissions).not.toContain('features.manage');
    await as(h.http.get(`/v1/workspaces/${owner.workspaceId}/features`)).expect(200);
    await as(
      h.http.put(`/v1/workspaces/${owner.workspaceId}/features/ai-connect`).send({ enabled: true }),
    ).expect(403);
    await as(h.http.patch(`/v1/workspaces/${owner.workspaceId}`).send({ name: 'x' })).expect(403);
    await as(h.http.get(`/v1/workspaces/${owner.workspaceId}/activity`)).expect(403);
  });

  it('lets the owner rename the workspace and audits it', async () => {
    const owner = await onboardedUser(h);
    const res = await h.http
      .patch(`/v1/workspaces/${owner.workspaceId}`)
      .set('Cookie', owner.cookie)
      .set('Origin', ORIGIN)
      .send({ name: 'আমার হিসাব', checklistDismissed: true })
      .expect(200);
    expect(res.body).toMatchObject({ name: 'আমার হিসাব', settings: { checklistDismissed: true } });
    const events = await h.database.db
      .select()
      .from(auditEvents)
      .where(
        and(
          eq(auditEvents.workspaceId, owner.workspaceId),
          eq(auditEvents.action, 'workspace.updated'),
        ),
      );
    expect(events).toHaveLength(1);
  });
});
