import { ConsoleLogger, type LogLevel } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { oauthProviderAuthServerMetadata } from '@better-auth/oauth-provider';
import { toNodeHandler } from 'better-auth/node';
import helmet from 'helmet';
import { AppModule } from './app.module.js';
import { HttpExceptionFilter } from './common/http-exception.filter.js';
import { mcpDiagnostics } from './common/mcp-diagnostics.js';
import { requestIdMiddleware } from './common/request-id.middleware.js';
import { createValidationPipe } from './common/validation.js';
import { APP_ENV } from './config/config.module.js';
import type { AppEnv } from './config/env.js';
import { AUTH_BASE_PATH, type Auth } from './modules/auth/auth.factory.js';
import { runTokenExchange } from './modules/auth/openai-cimd.js';
import { AUTH } from './modules/auth/auth.tokens.js';

/** Where AI applications discover the authorization server (RFC 8414 §3.1). */
export const AS_METADATA_PATH = `/.well-known/oauth-authorization-server${AUTH_BASE_PATH}`;

const LEVELS: LogLevel[] = ['fatal', 'error', 'warn', 'log', 'debug', 'verbose'];

function createLogger() {
  const production = process.env.NODE_ENV === 'production';
  // Structured JSON logs in production; readable logs locally.
  return new ConsoleLogger({ json: production, colors: !production, prefix: 'ajkerhisab-api' });
}

/** Create and configure the Nest application (shared by main.ts and integration tests). */
export async function createApp(): Promise<{ app: NestExpressApplication; env: AppEnv }> {
  const logger = createLogger();
  // Body parsing is registered manually below: Better Auth must read the raw request first.
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    logger,
    bufferLogs: true,
    bodyParser: false,
  });
  return { app, env: configureApp(app, logger) };
}

/**
 * Middleware, auth mount, pipes and docs. Integration tests that override a provider build
 * the app with Nest's testing module and call this directly (create it with bodyParser: false).
 */
export function configureApp(
  app: NestExpressApplication,
  logger: ConsoleLogger = createLogger(),
): AppEnv {
  const env = app.get<AppEnv>(APP_ENV);
  logger.setLogLevels(LEVELS.slice(0, LEVELS.indexOf(env.LOG_LEVEL) + 1));
  app.useLogger(logger);

  app.set('trust proxy', env.TRUST_PROXY);
  app.disable('x-powered-by');
  app.use(helmet());
  app.use(requestIdMiddleware);
  app.use(mcpDiagnostics);
  app.enableCors({
    origin: env.TRUSTED_ORIGINS,
    credentials: true,
    methods: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE'],
  });

  // Better Auth (sign-in, sessions, OAuth callbacks) — ADR-0008.
  const auth = app.get<Auth>(AUTH);
  const express = app.getHttpAdapter().getInstance();
  const handleAuth = toNodeHandler(auth);
  express.post(`${AUTH_BASE_PATH}/oauth2/token`, (req, res) =>
    runTokenExchange(() => handleAuth(req, res)),
  );
  express.all(`${AUTH_BASE_PATH}/*splat`, handleAuth);
  // AI Connect: RFC 8414 metadata for an issuer with a path (`<web origin>/api/auth`). The web
  // app proxies this same path from its origin, where AI applications look for it (ADR-0010).
  const asMetadata = oauthProviderAuthServerMetadata(auth);
  express.get(AS_METADATA_PATH, async (req, res, next) => {
    try {
      const response = await asMetadata(new Request(new URL(req.originalUrl, env.WEB_ORIGIN)));
      res.status(response.status);
      response.headers.forEach((value, key) => res.setHeader(key, value));
      res.send(Buffer.from(await response.arrayBuffer()));
    } catch (e) {
      next(e);
    }
  });

  app.useBodyParser('json', { limit: '100kb' });
  app.useGlobalPipes(createValidationPipe());
  app.useGlobalFilters(new HttpExceptionFilter());
  app.enableShutdownHooks();

  if (env.OPENAPI_ENABLED) {
    const config = new DocumentBuilder()
      .setTitle('AjkerHisab API')
      .setDescription(
        'Authoritative REST API for AjkerHisab. Money is an integer string of minor units (poisha). ' +
          'Authenticate with the session cookie issued by /api/auth (Better Auth).',
      )
      .setVersion(env.APP_VERSION)
      .addCookieAuth('ajkerhisab.session_token')
      .build();
    SwaggerModule.setup('docs', app, () => SwaggerModule.createDocument(app, config), {
      jsonDocumentUrl: 'docs/openapi.json',
    });
  }
  return env;
}
