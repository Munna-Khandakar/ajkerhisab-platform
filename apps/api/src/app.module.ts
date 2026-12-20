import { Module } from '@nestjs/common';
import { AppConfigModule } from './config/config.module.js';
import { DatabaseModule } from './modules/database/database.module.js';
import { HealthModule } from './modules/health/health.module.js';

/**
 * Root module of the modular monolith. Business domains (auth, workspaces, ledger, …) are
 * added under src/modules/<domain> as each phase lands — see docs/architecture/ARCHITECTURE.md.
 */
@Module({
  imports: [AppConfigModule, DatabaseModule, HealthModule],
})
export class AppModule {}
