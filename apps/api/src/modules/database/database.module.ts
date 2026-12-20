import { Global, Inject, Module, type OnApplicationShutdown } from '@nestjs/common';
import { createDatabase, type DatabaseHandle } from '@ajkerhisab/db';
import { APP_ENV } from '../../config/config.module.js';
import type { AppEnv } from '../../config/env.js';

/** Injection token for the pooled Drizzle handle. Inject `DATABASE` and use `.db`. */
export const DATABASE = Symbol('DATABASE');

@Global()
@Module({
  providers: [
    {
      provide: DATABASE,
      inject: [APP_ENV],
      useFactory: (env: AppEnv): DatabaseHandle =>
        createDatabase({
          connectionString: env.DATABASE_URL,
          max: env.DATABASE_POOL_MAX,
          applicationName: 'ajkerhisab-api',
        }),
    },
  ],
  exports: [DATABASE],
})
export class DatabaseModule implements OnApplicationShutdown {
  constructor(@Inject(DATABASE) private readonly database: DatabaseHandle) {}

  async onApplicationShutdown(): Promise<void> {
    await this.database.close();
  }
}
