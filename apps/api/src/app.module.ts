import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AppConfigModule, APP_ENV } from './config/config.module.js';
import type { AppEnv } from './config/env.js';
import { AccountsModule } from './modules/accounts/accounts.module.js';
import { AuditModule } from './modules/audit/audit.module.js';
import { AuthModule } from './modules/auth/auth.module.js';
import { BudgetsModule } from './modules/budgets/budgets.module.js';
import { OriginGuard } from './modules/auth/origin.guard.js';
import { SessionGuard } from './modules/auth/session.guard.js';
import { DatabaseModule } from './modules/database/database.module.js';
import { FeaturesModule } from './modules/features/features.module.js';
import { GoalsModule } from './modules/goals/goals.module.js';
import { HealthModule } from './modules/health/health.module.js';
import { RecurringModule } from './modules/recurring/recurring.module.js';
import { BillsModule } from './modules/bills/bills.module.js';
import { DebtsModule } from './modules/debts/debts.module.js';
import { TaxModule } from './modules/tax/tax.module.js';
import { AiConnectModule } from './modules/ai-connect/ai-connect.module.js';
import { McpServerModule } from './modules/mcp/mcp-server.module.js';
import { LedgerModule } from './modules/ledger/ledger.module.js';
import { MailModule } from './modules/mail/mail.module.js';
import { OnboardingModule } from './modules/onboarding/onboarding.module.js';
import { OrganizeModule } from './modules/organize/organize.module.js';
import { ReportsModule } from './modules/reports/reports.module.js';
import { DashboardModule } from './modules/dashboard/dashboard.module.js';
import { NotificationsModule } from './modules/notifications/notifications.module.js';
import { SummaryModule } from './modules/summary/summary.module.js';
import { TransactionsModule } from './modules/transactions/transactions.module.js';
import { UsersModule } from './modules/users/users.module.js';
import { WorkspacesModule } from './modules/workspaces/workspaces.module.js';

/**
 * Root module of the modular monolith. Global guards run in this order for every route:
 * rate limit → CSRF origin check → session (unless @Public). Workspace membership, permission
 * and feature checks are applied per route (WorkspaceGuard, FeatureGuard).
 */
@Module({
  imports: [
    AppConfigModule,
    DatabaseModule,
    ThrottlerModule.forRootAsync({
      inject: [APP_ENV],
      useFactory: (env: AppEnv) => ({
        throttlers: [{ ttl: 60_000, limit: env.RATE_LIMIT_PER_MINUTE }],
        skipIf: () => env.NODE_ENV === 'test',
      }),
    }),
    MailModule,
    AuditModule,
    AuthModule,
    HealthModule,
    WorkspacesModule,
    FeaturesModule,
    UsersModule,
    LedgerModule,
    AccountsModule,
    OrganizeModule,
    TransactionsModule,
    SummaryModule,
    ReportsModule,
    DashboardModule,
    NotificationsModule,
    BudgetsModule,
    GoalsModule,
    RecurringModule,
    BillsModule,
    DebtsModule,
    TaxModule,
    AiConnectModule,
    McpServerModule,
    OnboardingModule,
  ],
  providers: [
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: OriginGuard },
    { provide: APP_GUARD, useClass: SessionGuard },
  ],
})
export class AppModule {}
