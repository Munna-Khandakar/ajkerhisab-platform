import { Test } from '@nestjs/testing';
import type { DatabaseHandle } from '@ajkerhisab/db';
import { livenessResponseSchema, readinessResponseSchema } from '@ajkerhisab/contracts';
import { APP_ENV } from '../../config/config.module.js';
import { parseEnv } from '../../config/env.js';
import { DATABASE } from '../database/database.module.js';
import { HealthController } from './health.controller.js';

async function controllerWith(execute: () => Promise<unknown>) {
  const moduleRef = await Test.createTestingModule({
    controllers: [HealthController],
    providers: [
      { provide: DATABASE, useValue: { db: { execute } } as unknown as DatabaseHandle },
      {
        provide: APP_ENV,
        useValue: parseEnv({
          DATABASE_URL: 'postgres://x@localhost/db',
          BETTER_AUTH_SECRET: 'x'.repeat(32),
          SMTP_URL: 'smtp://127.0.0.1:1025',
        }),
      },
    ],
  }).compile();
  return moduleRef.get(HealthController);
}

const fakeRes = () => {
  const res = { statusCode: 200, status: vi.fn((code: number) => ((res.statusCode = code), res)) };
  return res;
};

describe('HealthController', () => {
  it('reports liveness without touching the database', async () => {
    const execute = vi.fn();
    const controller = await controllerWith(execute);
    expect(livenessResponseSchema.parse(controller.live()).status).toBe('ok');
    expect(execute).not.toHaveBeenCalled();
  });

  it('is ready when the database answers', async () => {
    const controller = await controllerWith(async () => ({ rows: [{ '?column?': 1 }] }));
    const res = fakeRes();
    const body = await controller.ready(res as never);
    expect(readinessResponseSchema.parse(body)).toEqual({
      status: 'ok',
      checks: { database: 'ok' },
    });
    expect(res.status).not.toHaveBeenCalled();
  });

  it('returns 503 when the database is unreachable', async () => {
    const controller = await controllerWith(async () => {
      throw new Error('ECONNREFUSED');
    });
    const res = fakeRes();
    const body = await controller.ready(res as never);
    expect(body).toEqual({ status: 'error', checks: { database: 'error' } });
    expect(res.status).toHaveBeenCalledWith(503);
  });
});
