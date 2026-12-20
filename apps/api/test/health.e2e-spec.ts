import { existsSync } from 'node:fs';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { readinessResponseSchema } from '@ajkerhisab/contracts';

// Boots the real application against the test database.
if (existsSync('.env')) process.loadEnvFile('.env');
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL;
process.env.OPENAPI_ENABLED = 'true';

let app: INestApplication;

beforeAll(async () => {
  const { createApp } = await import('../src/bootstrap.js');
  ({ app } = await createApp());
  await app.init();
});

afterAll(async () => {
  await app?.close();
});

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
