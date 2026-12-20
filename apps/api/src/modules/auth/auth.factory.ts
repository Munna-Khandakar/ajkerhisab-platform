import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { magicLink } from 'better-auth/plugins';
import { accounts, sessions, users, verifications, type Database } from '@ajkerhisab/db';
import type { AppEnv } from '../../config/env.js';
import type { AuditService } from '../audit/audit.service.js';
import type { MailService } from '../mail/mail.service.js';

export const AUTH_BASE_PATH = '/api/auth';
export const SESSION_COOKIE_PREFIX = 'ajkerhisab';

export interface AuthDeps {
  env: AppEnv;
  db: Database;
  mail: MailService;
  audit: AuditService;
}

/**
 * Better Auth configuration (ADR-0008). Browsers reach it through the web app's same-origin
 * proxy at `${WEB_ORIGIN}/api/auth`, so session cookies are first-party to the web app.
 * Authorization (workspaces, permissions, features) stays in NestJS guards.
 */
export function createAuth({ env, db, mail, audit }: AuthDeps) {
  return betterAuth({
    appName: 'AjkerHisab',
    baseURL: `${new URL(env.WEB_ORIGIN).origin}${AUTH_BASE_PATH}`,
    basePath: AUTH_BASE_PATH,
    secret: env.BETTER_AUTH_SECRET,
    trustedOrigins: env.TRUSTED_ORIGINS,
    telemetry: { enabled: false },
    /*
     * Endpoints replaced by /v1 equivalents:
     * - session listing/revocation: Better Auth returns the raw tokens of every session to the
     *   browser; /v1/me/sessions returns ids only.
     * - update-user: profile changes go through /v1/me (validated and audited).
     */
    disabledPaths: [
      '/list-sessions',
      '/revoke-session',
      '/revoke-sessions',
      '/revoke-other-sessions',
      '/update-user',
    ],
    database: drizzleAdapter(db, {
      provider: 'pg',
      usePlural: true,
      schema: { users, sessions, accounts, verifications },
    }),
    // Passwords are not offered: Google or a one-time email link (approved prototype).
    emailAndPassword: { enabled: false },
    socialProviders: env.GOOGLE_ENABLED
      ? {
          google: {
            clientId: env.GOOGLE_CLIENT_ID ?? '',
            clientSecret: env.GOOGLE_CLIENT_SECRET ?? '',
            prompt: 'select_account',
          },
        }
      : {},
    account: {
      accountLinking: {
        enabled: true,
        // Google proves email ownership; it may link to an existing (verified) email account.
        trustedProviders: ['google'],
      },
    },
    session: {
      expiresIn: 60 * 60 * 24 * 30, // 30 days
      updateAge: 60 * 60 * 24, // refresh expiry at most daily
      freshAge: 60 * 15, // sensitive actions need a session younger than 15 minutes
    },
    rateLimit: {
      enabled: env.NODE_ENV !== 'test',
      window: 60,
      max: 60,
      storage: 'memory', // single API instance (ADR-0008); move to the database or Redis when scaling out
      customRules: {
        '/sign-in/magic-link': { window: 300, max: 5 },
        '/sign-in/social': { window: 60, max: 10 },
      },
    },
    advanced: {
      cookiePrefix: SESSION_COOKIE_PREFIX,
      // Explicit: Better Auth otherwise skips origin checks when NODE_ENV=test, and tests must
      // exercise production behaviour.
      disableOriginCheck: false,
      disableCSRFCheck: false,
      useSecureCookies: env.WEB_ORIGIN.startsWith('https://'),
      database: { generateId: 'uuid' },
      ipAddress: { ipAddressHeaders: ['x-forwarded-for'] },
      defaultCookieAttributes: { sameSite: 'lax', httpOnly: true, path: '/' },
    },
    plugins: [
      magicLink({
        expiresIn: 60 * 10,
        storeToken: 'hashed',
        sendMagicLink: async ({ email, url }, ctx) => {
          const lang = ctx?.request?.headers.get('accept-language') ?? '';
          await mail.sendMagicLink(email, url, /^bn\b/i.test(lang) ? 'bn' : 'en');
        },
      }),
    ],
    databaseHooks: {
      user: {
        create: {
          after: async (user) => {
            await audit.recordSafely({
              action: 'user.created',
              actorUserId: user.id,
              targetType: 'user',
              targetId: user.id,
            });
          },
        },
      },
      session: {
        create: {
          after: async (session) => {
            await audit.recordSafely({
              action: 'auth.signed_in',
              actorUserId: session.userId,
              targetType: 'session',
              targetId: session.id,
            });
          },
        },
        delete: {
          after: async (session) => {
            await audit.recordSafely({
              action: 'auth.session_ended',
              actorUserId: session.userId,
              targetType: 'session',
              targetId: session.id,
            });
          },
        },
      },
      account: {
        create: {
          after: async (account) => {
            await audit.recordSafely({
              action: 'auth.method_linked',
              actorUserId: account.userId,
              targetType: 'account',
              metadata: { provider: account.providerId },
            });
          },
        },
      },
    },
  });
}

export type Auth = ReturnType<typeof createAuth>;
