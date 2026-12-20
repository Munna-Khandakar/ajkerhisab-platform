import { ConsoleLogger, type LogLevel } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { toNodeHandler } from 'better-auth/node';
import helmet from 'helmet';
import { AppModule } from './app.module.js';
import { HttpExceptionFilter } from './common/http-exception.filter.js';
import { requestIdMiddleware } from './common/request-id.middleware.js';
import { createValidationPipe } from './common/validation.js';
import { APP_ENV } from './config/config.module.js';
import type { AppEnv } from './config/env.js';
import { AUTH_BASE_PATH, type Auth } from './modules/auth/auth.factory.js';
import { AUTH } from './modules/auth/auth.tokens.js';

const LEVELS: LogLevel[] = ['fatal', 'error', 'warn', 'log', 'debug', 'verbose'];

/** Create and configure the Nest application (shared by main.ts and integration tests). */
export async function createApp(): Promise<{ app: NestExpressApplication; env: AppEnv }> {
  const production = process.env.NODE_ENV === 'production';
  // Structured JSON logs in production; readable logs locally.
  const logger = new ConsoleLogger({
    json: production,
    colors: !production,
    prefix: 'ajkerhisab-api',
  });
  // Body parsing is registered manually below: Better Auth must read the raw request first.
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    logger,
    bufferLogs: true,
    bodyParser: false,
  });
  const env = app.get<AppEnv>(APP_ENV);
  logger.setLogLevels(LEVELS.slice(0, LEVELS.indexOf(env.LOG_LEVEL) + 1));
  app.useLogger(logger);

  app.set('trust proxy', env.TRUST_PROXY);
  app.disable('x-powered-by');
  app.use(helmet());
  app.use(requestIdMiddleware);
  app.enableCors({
    origin: env.TRUSTED_ORIGINS,
    credentials: true,
    methods: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE'],
  });

  // Better Auth (sign-in, sessions, OAuth callbacks) — ADR-0008.
  const auth = app.get<Auth>(AUTH);
  app.getHttpAdapter().getInstance().all(`${AUTH_BASE_PATH}/*splat`, toNodeHandler(auth));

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
  return { app, env };
}
