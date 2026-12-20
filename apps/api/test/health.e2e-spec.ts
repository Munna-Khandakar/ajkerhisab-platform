import request from 'supertest';
import { readinessResponseSchema } from '@ajkerhisab/contracts';
import { boot, shutdown, type Harness } from './helpers.js';

let h: Harness;
let app: Harness['app'];

beforeAll(async () => {
  h = await boot();
  app = h.app;
});

afterAll(() => shutdown(h));

describe('API (integration)', () => {
  it('GET /health/live', async () => {
    const res = await request(app.getHttpServer()).get('/health/live').expect(200);
    expect(res.body.status).toBe('ok');
  });

  it('GET /health/ready reaches PostgreSQL', async () => {
    const res = await request(app.getHttpServer()).get('/health/ready').expect(200);
    expect(readinessResponseSchema.parse(res.body).checks.database).toBe('ok');
  });

  it('sends security headers and hides the framework', async () => {
    const res = await request(app.getHttpServer()).get('/health/live');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-powered-by']).toBeUndefined();
  });

  it('rejects CORS from unknown origins', async () => {
    const res = await request(app.getHttpServer())
      .get('/health/live')
      .set('Origin', 'https://evil.example');
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('serves the OpenAPI document', async () => {
    const res = await request(app.getHttpServer()).get('/docs/openapi.json').expect(200);
    expect(res.body.paths['/health/ready']).toBeDefined();
  });
});
