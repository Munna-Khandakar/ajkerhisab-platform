import { eq, auditEvents, users } from '@ajkerhisab/db';
import {
  boot,
  magicLinkFor,
  ORIGIN,
  shutdown,
  signIn,
  uniqueEmail,
  type Harness,
} from './helpers.js';

let h: Harness;
beforeAll(async () => {
  // A developer may have opted into reviewer login in the local API environment.
  vi.stubEnv('REVIEWER_LOGIN_ENABLED', undefined);
  h = await boot();
});
afterAll(() => {
  vi.unstubAllEnvs();
  return shutdown(h);
});

describe('authentication (Better Auth, magic link)', () => {
  it('reports the enabled sign-in methods publicly', async () => {
    const res = await h.http.get('/v1/auth/providers').expect(200);
    expect(res.body).toEqual({ google: expect.any(Boolean), email: true, reviewerPassword: false });
  });

  it('keeps reviewer password access closed by default', async () => {
    await h.http
      .post('/api/auth/sign-in/email')
      .set('Origin', ORIGIN)
      .send({ email: 'demo@ajkerhisab.com', password: 'not-a-real-password' })
      .expect(404);
  });

  it('rejects protected endpoints without a session', async () => {
    const res = await h.http.get('/v1/me').expect(401);
    expect(res.body).toMatchObject({ statusCode: 401, requestId: expect.any(String) });
  });

  it('signs a new user in with an emailed one-time link and audits it', async () => {
    const { cookie, email } = await signIn(h);
    const me = await h.http.get('/v1/me').set('Cookie', cookie).expect(200);
    expect(me.headers['cache-control']).toContain('no-store');
    expect(me.body.user).toMatchObject({
      email,
      emailVerified: true,
      onboarded: false,
      locale: 'bn',
    });
    expect(me.body.workspaces).toEqual([]);

    const [user] = await h.database.db.select().from(users).where(eq(users.email, email));
    const events = await h.database.db
      .select()
      .from(auditEvents)
      .where(eq(auditEvents.actorUserId, user!.id));
    expect(events.map((e) => e.action)).toEqual(
      expect.arrayContaining(['user.created', 'auth.signed_in']),
    );
  });

  it('accepts each link only once', async () => {
    const email = uniqueEmail();
    await h.http
      .post('/api/auth/sign-in/magic-link')
      .set('Origin', ORIGIN)
      .send({ email })
      .expect(200);
    const link = await magicLinkFor(email);
    await h.http.get(`${link.pathname}${link.search}`).expect(302);
    const replay = await h.http.get(`${link.pathname}${link.search}`);
    expect(([] as string[]).concat(replay.headers['set-cookie'] ?? []).join(';')).not.toContain(
      'ajkerhisab.session_token=ey',
    );
    expect(replay.headers.location ?? '').toContain('error');
  });

  it('rejects sign-in requests from untrusted origins', async () => {
    const res = await h.http
      .post('/api/auth/sign-in/magic-link')
      .set('Origin', 'https://evil.example')
      .set('Cookie', 'ajkerhisab.session_token=x')
      .send({ email: uniqueEmail() });
    expect(res.status).toBe(403);
  });

  it('lists sessions without tokens, revokes one, and signs out', async () => {
    const email = uniqueEmail();
    const first = await signIn(h, email);
    const second = await signIn(h, email);

    const list = await h.http.get('/v1/me/sessions').set('Cookie', first.cookie).expect(200);
    expect(list.body.sessions).toHaveLength(2);
    expect(JSON.stringify(list.body)).not.toMatch(/token|ipAddress/i);
    const other = list.body.sessions.find((s: { current: boolean }) => !s.current);

    await h.http
      .delete(`/v1/me/sessions/${other.id}`)
      .set('Cookie', first.cookie)
      .set('Origin', ORIGIN)
      .expect(204);
    await h.http.get('/v1/me').set('Cookie', second.cookie).expect(401);
    await h.http.get('/v1/me').set('Cookie', first.cookie).expect(200);

    await h.http
      .post('/api/auth/sign-out')
      .set('Cookie', first.cookie)
      .set('Origin', ORIGIN)
      .send({})
      .expect(200);
    await h.http.get('/v1/me').set('Cookie', first.cookie).expect(401);
  });

  it('cannot revoke another user’s session (404) and signs out other devices', async () => {
    const alice = await signIn(h);
    const bob = await signIn(h);
    const bobSessions = await h.http.get('/v1/me/sessions').set('Cookie', bob.cookie).expect(200);
    await h.http
      .delete(`/v1/me/sessions/${bobSessions.body.sessions[0].id}`)
      .set('Cookie', alice.cookie)
      .set('Origin', ORIGIN)
      .expect(404);
    await h.http.get('/v1/me').set('Cookie', bob.cookie).expect(200);

    const aliceAgain = await signIn(h, alice.email);
    const res = await h.http
      .delete('/v1/me/sessions')
      .set('Cookie', aliceAgain.cookie)
      .set('Origin', ORIGIN)
      .expect(200);
    expect(res.body.revoked).toBe(1);
    await h.http.get('/v1/me').set('Cookie', alice.cookie).expect(401);
    await h.http.get('/v1/me').set('Cookie', aliceAgain.cookie).expect(200);
  });

  it('disables Better Auth endpoints that expose session tokens', async () => {
    const { cookie } = await signIn(h);
    const res = await h.http.get('/api/auth/list-sessions').set('Cookie', cookie);
    expect(res.status).toBe(404);
  });
});
