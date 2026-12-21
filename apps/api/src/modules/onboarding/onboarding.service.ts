import { Inject, Injectable } from '@nestjs/common';
import type { CompleteOnboardingParsed, WorkspaceSummary } from '@ajkerhisab/contracts';
import type { DatabaseHandle } from '@ajkerhisab/db';
import { t } from '@ajkerhisab/i18n';
import { AccountsService } from '../accounts/accounts.service.js';
import { DATABASE } from '../database/database.module.js';
import { OrganizeDefaultsService } from '../organize/organize-defaults.service.js';
import { WorkspacesService } from '../workspaces/workspaces.service.js';

/**
 * First-time onboarding (FR-ONB-001..003): profile, preferences, the personal workspace and
 * the chosen accounts with their opening balances, and the default categories and tags — all in
 * one transaction. Idempotent per
 * user: a repeat returns the existing workspace and creates nothing.
 */
@Injectable()
export class OnboardingService {
  constructor(
    @Inject(DATABASE) private readonly database: DatabaseHandle,
    private readonly workspaces: WorkspacesService,
    private readonly accounts: AccountsService,
    private readonly organizeDefaults: OrganizeDefaultsService,
  ) {}

  async complete(
    userId: string,
    input: CompleteOnboardingParsed,
    requestId: string,
  ): Promise<WorkspaceSummary> {
    return this.database.db.transaction(async (tx) => {
      const { workspace, created } = await this.workspaces.completeOnboarding(
        tx,
        userId,
        input,
        requestId,
      );
      if (created) {
        await this.organizeDefaults.ensure(tx, workspace.id, input.locale);
        for (const account of input.accounts) {
          await this.accounts.create(
            tx,
            workspace.id,
            userId,
            {
              name: t(input.locale, `accounts.type.${account.type}`),
              type: account.type,
              openingBalance: BigInt(account.openingBalance),
            },
            requestId,
            input.locale,
          );
        }
      }
      return workspace;
    });
  }
}
