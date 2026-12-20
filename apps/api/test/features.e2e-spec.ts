import { boot, onboardedUser, ORIGIN, shutdown, type Harness } from './helpers.js';

let h: Harness;
beforeAll(async () => {
  h = await boot();
});
afterAll(() => shutdown(h));

type F = { key: string; status: string; toggleable: boolean; interested: boolean };
const byKey = (features: F[], key: string) => features.find((f) => f.key === key)!;

describe('feature availability', () => {
  it('lists the catalog with each feature’s effective status', async () => {
    const { cookie, workspaceId } = await onboardedUser(h);
    const res = await h.http
      .get(`/v1/workspaces/${workspaceId}/features`)
      .set('Cookie', cookie)
      .expect(200);
    expect(res.body.features).toHaveLength(13);
    expect(byKey(res.body.features, 'personal-finance')).toMatchObject({
      status: 'enabled',
      toggleable: false,
    });
    expect(byKey(res.body.features, 'ai-connect')).toMatchObject({
      status: 'available',
      toggleable: true,
    });
    expect(byKey(res.body.features, 'restaurant')).toMatchObject({
      status: 'coming_soon',
      toggleable: false,
    });
  });

  it('enables and disables an available feature, enforced on the server', async () => {
    const { cookie, workspaceId } = await onboardedUser(h);
    const put = (key: string, enabled: boolean) =>
      h.http
        .put(`/v1/workspaces/${workspaceId}/features/${key}`)
        .set('Cookie', cookie)
        .set('Origin', ORIGIN)
        .send({ enabled });

    const on = await put('ai-connect', true).expect(200);
    expect(byKey(on.body.features, 'ai-connect').status).toBe('enabled');
    const off = await put('ai-connect', false).expect(200);
    expect(byKey(off.body.features, 'ai-connect').status).toBe('available');

    await put('restaurant', true).expect(409);
    await put('personal-finance', false).expect(409);
    await put('does-not-exist', true).expect(404);
    await put('Bad Key!', true).expect(400);
  });

  it('records “Notify me” interest only for Coming Soon features, idempotently', async () => {
    const { cookie, workspaceId } = await onboardedUser(h);
    const interest = (key: string) =>
      h.http.put(`/v1/features/${key}/interest`).set('Cookie', cookie).set('Origin', ORIGIN);
    await interest('restaurant').expect(204);
    await interest('restaurant').expect(204);
    await interest('personal-finance').expect(400);

    let list = await h.http
      .get(`/v1/workspaces/${workspaceId}/features`)
      .set('Cookie', cookie)
      .expect(200);
    expect(byKey(list.body.features, 'restaurant').interested).toBe(true);

    await h.http
      .delete('/v1/features/restaurant/interest')
      .set('Cookie', cookie)
      .set('Origin', ORIGIN)
      .expect(204);
    list = await h.http
      .get(`/v1/workspaces/${workspaceId}/features`)
      .set('Cookie', cookie)
      .expect(200);
    expect(byKey(list.body.features, 'restaurant').interested).toBe(false);
  });
});
