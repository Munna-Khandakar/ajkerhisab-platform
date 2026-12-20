import { Global, Module } from '@nestjs/common';
import { parseEnv, type AppEnv } from './env.js';

/** Injection token for the validated environment. */
export const APP_ENV = Symbol('APP_ENV');

@Global()
@Module({
  providers: [{ provide: APP_ENV, useFactory: (): AppEnv => parseEnv() }],
  exports: [APP_ENV],
})
export class AppConfigModule {}
