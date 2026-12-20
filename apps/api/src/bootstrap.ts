import { ConsoleLogger, type INestApplication, type LogLevel } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import { AppModule } from './app.module.js';
import { APP_ENV } from './config/config.module.js';
import type { AppEnv } from './config/env.js';

const LEVELS: LogLevel[] = ['fatal', 'error', 'warn', 'log', 'debug', 'verbose'];

/** Create and configure the Nest application (shared by main.ts and integration tests). */
export async function createApp(): Promise<{ app: INestApplication; env: AppEnv }> {
  const production = process.env.NODE_ENV === 'production';
  // Structured JSON logs in production; readable logs locally.
  const logger = new ConsoleLogger({
    json: production,
    colors: !production,
    prefix: 'ajkerhisab-api',
  });
  const app = await NestFactory.create(AppModule, { logger, bufferLogs: true });
  const env = app.get<AppEnv>(APP_ENV);
  logger.setLogLevels(LEVELS.slice(0, LEVELS.indexOf(env.LOG_LEVEL) + 1));
  app.useLogger(logger);

  app.use(helmet());
  app.enableCors({
    origin: env.CORS_ORIGINS,
    credentials: true,
    methods: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE'],
  });
  app.enableShutdownHooks();
  const http = app.getHttpAdapter().getInstance() as { disable?: (name: string) => void };
  http.disable?.('x-powered-by');

  if (env.OPENAPI_ENABLED) {
    const config = new DocumentBuilder()
      .setTitle('AjkerHisab API')
      .setDescription(
        'Authoritative REST API for AjkerHisab. Money is an integer string of minor units (poisha).',
      )
      .setVersion(env.APP_VERSION)
      .build();
    SwaggerModule.setup('docs', app, () => SwaggerModule.createDocument(app, config), {
      jsonDocumentUrl: 'docs/openapi.json',
    });
  }
  return { app, env };
}
