import { generateRefreshToken, openAiDiscovery } from './openai-cimd.js';
import { mcp } from '@better-auth/mcp';
import type { ClientMetadataResourceFetch } from '@better-auth/oauth-provider';
import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { createAuthMiddleware, getSessionFromCtx } from 'better-auth/api';
import { jwt, magicLink } from 'better-auth/plugins';
import { AI_ACCESS_TOKEN_SECONDS, AI_GRANT_IDLE_DAYS, aiScopes } from '@ajkerhisab/contracts';
import {
  accounts,
  oauthAccessTokens,
  oauthClientAssertions,
  oauthClientResources,
  oauthClients,
  oauthConsents,
  oauthJwks,
  oauthRefreshTokens,
  oauthResources,
  sessions,
  users,
  verifications,
  type Database,
} from '@ajkerhisab/db';
import { noteOAuthError, noteTokenRequest } from '../../common/mcp-diagnostics.js';
import type { AppEnv } from '../../config/env.js';
import { expireIdleGrants, personalWorkspaceId } from '../ai-connect/grant-lifecycle.js';
import { REVIEWER_DISABLED_PATHS, validateReviewerSignIn } from './reviewer-auth.js';
import type { AuditService } from '../audit/audit.service.js';
import type { MailService } from '../mail/mail.service.js';

export const AUTH_BASE_PATH = '/api/auth';
export const SESSION_COOKIE_PREFIX = 'ajkerhisab';

export interface AuthDeps {
  env: AppEnv;
  db: Database;
  mail: MailService;
  audit: AuditService;
  /**
   * Fetches AI applications' Client ID Metadata Documents. Production uses Better Auth's
   * SSRF-safe fetcher (public addresses only, pinned DNS, no redirects); tests pass a fake.
   */
  cimdFetch: ClientMetadataResourceFetch;
}

/** The MCP endpoint: AI applications' access tokens are bound to this resource (ADR-0010). */
export const mcpResource = (env: Pick<AppEnv, 'API_PUBLIC_URL'>) =>
  `${new URL(env.API_PUBLIC_URL).origin}/mcp`;

/** OAuth issuer: Better Auth on the web origin, where browsers reach it (ADR-0008, ADR-0010). */
export const oauthIssuer = (env: Pick<AppEnv, 'WEB_ORIGIN'>) =>
  `${new URL(env.WEB_ORIGIN).origin}${AUTH_BASE_PATH}`;

/*
 * Better Auth endpoints browsers must not reach (404). Session JWTs, client management and
 * consent management would bypass AjkerHisab's grant record; consent goes through
 * POST /v1/workspaces/:workspaceId/ai-connect/consent, which calls the consent endpoint
 * server-side (disabled paths only block HTTP requests). DCR, UserInfo and RP-initiated
 * logout are not offered. Server-only admin endpoints are unreachable over HTTP already.
 */
const DISABLED_OAUTH_PATHS = [
  '/token',
  '/oauth2/consent',
  '/oauth2/continue',
  '/oauth2/register',
  '/oauth2/create-client',
  '/oauth2/get-client',
  '/oauth2/get-clients',
  '/oauth2/update-client',
  '/oauth2/delete-client',
  '/oauth2/client/rotate-secret',
  '/oauth2/client/rotate-keys',
  '/oauth2/public-client',
  '/oauth2/public-client-prelogin',
  '/oauth2/get-consent',
  '/oauth2/get-consents',
  '/oauth2/update-consent',
  '/oauth2/delete-consent',
  '/oauth2/userinfo',
  '/oauth2/end-session',
  '/oauth2/end-session/confirm',
];

/**
 * Better Auth configuration (ADR-0008). Browsers reach it through the web app's same-origin
 * proxy at `${WEB_ORIGIN}/api/auth`, so session cookies are first-party to the web app.
 * Authorization (workspaces, permissions, features) stays in NestJS guards.
 */
export function createAuth({ env, db, mail, audit, cimdFetch }: AuthDeps) {
  const webOrigin = new URL(env.WEB_ORIGIN).origin;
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
      ...REVIEWER_DISABLED_PATHS,
      ...DISABLED_OAUTH_PATHS,
    ],
    database: drizzleAdapter(db, {
      provider: 'pg',
      usePlural: true,
      // Keys are Better Auth's pluralized model names ("jwks" becomes "jwkss").
      schema: {
        users,
        sessions,
        accounts,
        verifications,
        jwkss: oauthJwks,
        oauthClients,
        oauthResources,
        oauthClientResources,
        oauthRefreshTokens,
        oauthAccessTokens,
        oauthConsents,
        oauthClientAssertions,
      },
    }),
    // ADR-0011: optional pre-provisioned reviewer only; the before hook enforces the identity.
    emailAndPassword: {
      enabled: env.REVIEWER_LOGIN_ENABLED,
      disableSignUp: true,
      requireEmailVerification: true,
      minPasswordLength: 16,
      maxPasswordLength: 128,
    },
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
        '/sign-in/email': { window: 300, max: 5 },
        '/sign-in/social': { window: 60, max: 10 },
        '/oauth2/authorize': { window: 60, max: 20 },
        '/oauth2/token': { window: 60, max: 30 },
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
      // AI Connect authorization server (ADR-0010). Signs access tokens; the session JWT
      // header and /token stay off.
      jwt({ disableSettingJwtHeader: true }),
      mcp({
        resource: mcpResource(env),
        extensions: [{ clientDiscovery: openAiDiscovery(cimdFetch, mcpResource(env)) }],
        generateRefreshToken,
        loginPage: `${webOrigin}/sign-in`,
        consentPage: `${webOrigin}/connect/consent`,
        scopes: [...aiScopes, 'offline_access'],
        // No machine-to-machine clients: every token acts for a signed-in user.
        grantTypes: ['authorization_code', 'refresh_token'],
        accessTokenExpiresIn: AI_ACCESS_TOKEN_SECONDS,
        // Refresh tokens rotate on use; an unused one lasts as long as an idle grant.
        refreshTokenExpiresIn: AI_GRANT_IDLE_DAYS * 24 * 60 * 60,
        postLogin: {
          page: `${webOrigin}/connect/consent`,
          shouldRedirect: () => false,
          // Consent and tokens are tied to the workspace the grant is for.
          consentReferenceId: async ({ user }) =>
            (await personalWorkspaceId(db, user.id)) ?? undefined,
        },
      }),
    ],
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        if (ctx.path === '/oauth2/token')
          noteTokenRequest(ctx.body?.grant_type, ctx.body?.resource);
        if (ctx.path === '/sign-in/email') {
          ctx.body = validateReviewerSignIn(env.REVIEWER_LOGIN_ENABLED, ctx.body);
          return;
        }
        // Expire idle grants before Better Auth looks for remembered consent, so an expired
        // grant leads to the consent screen rather than a token the API would refuse.
        if (ctx.path !== '/oauth2/authorize') return;
        const session = await getSessionFromCtx(ctx);
        if (session) await expireIdleGrants(db, session.user.id, (e, tx) => audit.record(e, tx));
      }),
      after: createAuthMiddleware(async (ctx) => {
        if (ctx.path === '/oauth2/token' || ctx.path === '/oauth2/authorize') {
          noteOAuthError(ctx.context.returned, Boolean(ctx.body?.client_assertion));
          return;
        }
        if (ctx.path !== '/sign-in/email') return;
        const result: unknown = ctx.context.returned;
        if (result && typeof result === 'object' && 'token' in result) {
          // The session is delivered in the HttpOnly cookie, never in browser-readable JSON.
          return ctx.json({
            redirect: 'redirect' in result ? result.redirect : false,
            url: 'url' in result ? result.url : null,
          });
        }
      }),
    },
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
