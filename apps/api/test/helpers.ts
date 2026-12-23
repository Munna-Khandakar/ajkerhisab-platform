import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import {
  createDatabase,
  eq,
  ledgerAccounts,
  runMigrations,
  type DatabaseHandle,
} from '@ajkerhisab/db';

/**
 * Integration-test harness: the real Nest app (Better Auth included) against the test
 * database and the local Mailpit SMTP server (pnpm dev:infra / CI services).
 */
if (existsSync('.env')) process.loadEnvFile('.env');
// Tests never touch the development database: they require a separate *_test database.
const testDatabaseUrl = process.env.TEST_DATABASE_URL;
if (!testDatabaseUrl || !new URL(testDatabaseUrl).pathname.endsWith('_test')) {
  throw new Error(
    'TEST_DATABASE_URL must point at a database whose name ends in _test (see apps/api/.env.example).',
  );
}
process.env.DATABASE_URL = testDatabaseUrl;
process.env.OPENAPI_ENABLED = 'true';
process.env.BETTER_AUTH_SECRET ??= 'integration-test-secret-'.padEnd(40, 'x');
process.env.SMTP_URL ??= 'smtp://127.0.0.1:1025';
process.env.WEB_ORIGIN = 'http://localhost:3001';

export const ORIGIN = 'http://localhost:3001';
const MAILPIT = process.env.MAILPIT_URL ?? 'http://127.0.0.1:8025';

export interface Harness {
  app: NestExpressApplication;
  http: ReturnType<typeof request>;
  database: DatabaseHandle;
}

export async function boot(): Promise<Harness> {
  // Same path as production: migrations (with reference data) under an advisory lock.
  await runMigrations(testDatabaseUrl!);
  const database = createDatabase({ connectionString: testDatabaseUrl!, max: 2 });
  const { createApp } = await import('../src/bootstrap.js');
  const { app } = await createApp();
  await app.init();
  return { app, http: request(app.getHttpServer()), database };
}

/**
 * Like boot(), with some providers replaced (e.g. the AI client-metadata fetcher, which must
 * not reach the network in tests). Same configuration as production via configureApp().
 */
export async function bootWith(
  overrides: { provide: string | symbol; useValue: unknown }[],
): Promise<Harness> {
  await runMigrations(testDatabaseUrl!);
  const database = createDatabase({ connectionString: testDatabaseUrl!, max: 2 });
  const { Test } = await import('@nestjs/testing');
  const { AppModule } = await import('../src/app.module.js');
  const { configureApp } = await import('../src/bootstrap.js');
  let builder = Test.createTestingModule({ imports: [AppModule] });
  for (const o of overrides) builder = builder.overrideProvider(o.provide).useValue(o.useValue);
  const moduleRef = await builder.compile();
  const app = moduleRef.createNestApplication<NestExpressApplication>({ bodyParser: false });
  configureApp(app);
  await app.init();
  return { app, http: request(app.getHttpServer()), database };
}

export async function shutdown(h: Harness | undefined): Promise<void> {
  await h?.app.close();
  await h?.database.close();
}

export const uniqueEmail = (label = 'user') => `${label}-${randomUUID().slice(0, 8)}@example.test`;

/** Wait for the newest Mailpit message to an address and return the magic-link URL in it. */
export async function magicLinkFor(email: string, timeoutMs = 5000): Promise<URL> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const search = await fetch(
      `${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${email}"`)}&limit=1`,
    );
    const { messages } = (await search.json()) as { messages: { ID: string }[] };
    if (messages[0]) {
      const message = (await (
        await fetch(`${MAILPIT}/api/v1/message/${messages[0].ID}`)
      ).json()) as { Text: string };
      const link = /https?:\/\/\S+\/api\/auth\/magic-link\/verify\S+/.exec(message.Text)?.[0];
      if (link) return new URL(link);
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`No sign-in email for ${email}`);
}

const cookieHeader = (setCookie: string[] | string | undefined) =>
  ([] as string[])
    .concat(setCookie ?? [])
    .map((c) => c.split(';')[0] ?? '')
    .filter((c) => c.includes('=') && !c.endsWith('='))
    .join('; ');

/** Sign in through the real magic-link flow; returns the session cookie header. */
export async function signIn(
  h: Harness,
  email = uniqueEmail(),
): Promise<{ cookie: string; email: string }> {
  await h.http
    .post('/api/auth/sign-in/magic-link')
    .set('Origin', ORIGIN)
    .send({ email, callbackURL: '/dashboard' })
    .expect(200);
  const link = await magicLinkFor(email);
  const res = await h.http.get(`${link.pathname}${link.search}`).expect(302);
  const cookie = cookieHeader(res.headers['set-cookie']);
  if (!cookie.includes('ajkerhisab.session_token=')) throw new Error('No session cookie issued');
  return { cookie, email };
}

export const onboardingBody = {
  name: 'Test User',
  locale: 'bn',
  theme: 'system',
  workspaceName: 'My Personal Workspace',
  objectives: ['track', 'save'],
} as const;

/** Signed-in user with a personal workspace. */
export async function onboardedUser(h: Harness, email?: string) {
  const session = await signIn(h, email);
  const res = await h.http
    .post('/v1/onboarding')
    .set('Cookie', session.cookie)
    .set('Origin', ORIGIN)
    .send(onboardingBody)
    .expect(201);
  return { ...session, workspaceId: res.body.workspace.id as string };
}

/**
 * An Other liability account as created before 2026-12-23, when the type stopped being offered:
 * created as an empty credit card, then changed in the database (allowed while it has no lines).
 */
export async function legacyOtherLiability(
  h: Harness,
  u: { cookie: string; workspaceId: string },
  name = 'Family loan',
): Promise<{ id: string }> {
  const res = await h.http
    .post(`/v1/workspaces/${u.workspaceId}/accounts`)
    .set('Cookie', u.cookie)
    .set('Origin', ORIGIN)
    .set('Idempotency-Key', randomUUID())
    .send({ name, type: 'credit_card' })
    .expect(201);
  const id = res.body.id as string;
  await h.database.db
    .update(ledgerAccounts)
    .set({ subtype: 'other_liability' })
    .where(eq(ledgerAccounts.id, id));
  return { id };
}
