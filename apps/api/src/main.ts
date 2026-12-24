import 'reflect-metadata';
import { existsSync } from 'node:fs';
import { Logger } from '@nestjs/common';

// Local development convenience: load apps/api/.env. Real environments inject variables.
if (process.env.NODE_ENV !== 'production' && existsSync('.env')) process.loadEnvFile('.env');

const { provisionAtStartup } = await import('./reviewer-startup.js');
const { createApp } = await import('./bootstrap.js');
const { app, env } = await createApp();
await app.init();
await provisionAtStartup(app, process.env, existsSync('/.dockerenv'));
await app.listen(env.PORT, env.HOST);
Logger.log(`API listening on http://${env.HOST}:${env.PORT}`, 'Bootstrap');
