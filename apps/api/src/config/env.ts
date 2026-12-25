import { z } from 'zod';

const booleanString = z
  .enum(['true', 'false', '1', '0'])
  .transform((v) => v === 'true' || v === '1');
const httpUrl = z.url({ protocol: /^https?$/ });
const optionalSecret = z
  .string()
  .optional()
  .transform((v) => (v && v.trim() !== '' ? v.trim() : undefined));

export const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    HOST: z.string().min(1).default('0.0.0.0'),
    PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'log', 'debug', 'verbose']).default('log'),
    APP_VERSION: z.string().default('0.0.0-dev'),

    DATABASE_URL: z.string().regex(/^postgres(ql)?:\/\//, 'must be a postgres:// URL'),
    DATABASE_POOL_MAX: z.coerce.number().int().min(1).max(100).default(10),

    /** Public URL of the web app. Auth endpoints are served to browsers through it (ADR-0008). */
    WEB_ORIGIN: httpUrl.default('http://localhost:3001'),
    /**
     * Public URL of this API. AI applications reach the MCP endpoint at `${API_PUBLIC_URL}/mcp`,
     * which is also the OAuth resource their access tokens are bound to (ADR-0010).
     */
    API_PUBLIC_URL: httpUrl.default('http://localhost:4000'),
    /** Public domain proof. Reject whitespace instead of silently changing the token. */
    OPENAI_APPS_CHALLENGE: z
      .string()
      .regex(/^[!-~]*$/, 'expected a single printable ASCII token')
      .optional(),
    /** Additional browser origins allowed to call the API directly (comma-separated). */
    CORS_ORIGINS: z
      .string()
      .default('')
      .transform((v) =>
        v
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
      )
      .pipe(z.array(httpUrl)),
    /** Express "trust proxy" setting: hops in front of the API (e.g. 1 behind Traefik or the web proxy). */
    TRUST_PROXY: z.coerce.number().int().min(0).max(5).default(1),

    /** Signs session cookies and tokens. At least 32 characters; `openssl rand -base64 32`. */
    BETTER_AUTH_SECRET: z.string().min(32, 'must be at least 32 characters'),
    GOOGLE_CLIENT_ID: optionalSecret,
    GOOGLE_CLIENT_SECRET: optionalSecret,
    /** Optional password sign-in for the pre-provisioned demo account only. */
    REVIEWER_LOGIN_ENABLED: booleanString.default(false),

    /** SMTP for sign-in emails. Locally Mailpit: smtp://127.0.0.1:1025 */
    SMTP_URL: z.string().regex(/^smtps?:\/\//, 'must be an smtp:// or smtps:// URL'),
    MAIL_FROM: z.string().min(3).default('AjkerHisab <no-reply@ajkerhisab.com>'),

    /** Requests per minute per client for /v1 endpoints. */
    RATE_LIMIT_PER_MINUTE: z.coerce.number().int().min(1).default(120),

    OPENAPI_ENABLED: booleanString.optional(),
  })
  .transform((env) => ({
    ...env,
    OPENAPI_ENABLED: env.OPENAPI_ENABLED ?? env.NODE_ENV !== 'production',
    GOOGLE_ENABLED: Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET),
    /** Browser origins trusted for cookies, CSRF checks and redirects. */
    TRUSTED_ORIGINS: [
      ...new Set([
        new URL(env.WEB_ORIGIN).origin,
        ...env.CORS_ORIGINS.map((o) => new URL(o).origin),
      ]),
    ],
  }))
  .superRefine((env, ctx) => {
    if (env.NODE_ENV === 'production' && !env.WEB_ORIGIN.startsWith('https://')) {
      ctx.addIssue({
        code: 'custom',
        path: ['WEB_ORIGIN'],
        message: 'must use https in production',
      });
    }
    if (env.NODE_ENV === 'production' && !env.API_PUBLIC_URL.startsWith('https://')) {
      ctx.addIssue({
        code: 'custom',
        path: ['API_PUBLIC_URL'],
        message: 'must use https in production',
      });
    }
    if (Boolean(env.GOOGLE_CLIENT_ID) !== Boolean(env.GOOGLE_CLIENT_SECRET)) {
      ctx.addIssue({
        code: 'custom',
        path: ['GOOGLE_CLIENT_SECRET'],
        message: 'set both Google client id and secret, or neither',
      });
    }
  });

export type AppEnv = z.infer<typeof envSchema>;

/**
 * Validate process.env once at startup. Fails fast with every problem listed — the app must
 * never start half-configured. Values are never echoed back (they may be secrets).
 */
export function parseEnv(source: Record<string, string | undefined> = process.env): AppEnv {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    const problems = result.error.issues.map(
      (i) => `  - ${i.path.join('.') || '(root)'}: ${i.message}`,
    );
    throw new Error(`Invalid API environment configuration:\n${problems.join('\n')}`);
  }
  return result.data;
}
