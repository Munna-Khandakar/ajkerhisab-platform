import { randomUUID } from 'node:crypto';
import type { INestApplicationContext } from '@nestjs/common';
import {
  REVIEWER_EMAIL,
  reviewerPasswordSchema,
  reviewerSeedMarkerSchema,
} from '@ajkerhisab/contracts';
import {
  accounts,
  aiGrants,
  and,
  auditEvents,
  eq,
  sessions,
  sql,
  users,
  type DatabaseHandle,
} from '@ajkerhisab/db';
import { addDays, todayInDhaka } from '../../common/dates.js';
import { APP_ENV } from '../../config/config.module.js';
import type { AppEnv } from '../../config/env.js';
import { AccountsService } from '../accounts/accounts.service.js';
import { endGrants } from '../ai-connect/grant-lifecycle.js';
import { AuditService } from '../audit/audit.service.js';
import { BillsService } from '../bills/bills.service.js';
import { BudgetsService } from '../budgets/budgets.service.js';
import { DATABASE } from '../database/database.module.js';
import { FeaturesService } from '../features/features.service.js';
import { GoalsService } from '../goals/goals.service.js';
import { IdempotencyService } from '../ledger/idempotency.service.js';
import { CategoriesService } from '../organize/categories.service.js';
import { OrganizeDefaultsService } from '../organize/organize-defaults.service.js';
import { TransactionsService } from '../transactions/transactions.service.js';
import { WorkspacesService } from '../workspaces/workspaces.service.js';
import type { Auth } from './auth.factory.js';
import { AUTH } from './auth.tokens.js';

/** Trusted operator operation; deliberately has no HTTP endpoint. Never resets posted history. */
export async function provisionReviewer(
  app: INestApplicationContext,
  password: string,
  options: { rotatePassword?: boolean | 'if-different' } = {},
) {
  reviewerPasswordSchema.parse(password);
  if (!app.get<AppEnv>(APP_ENV).REVIEWER_LOGIN_ENABLED) {
    throw new Error('Reviewer login must be enabled before provisioning.');
  }
  const get = <T>(token: new (...args: never[]) => T): T => app.get(token, { strict: false });
  const db = app.get<DatabaseHandle>(DATABASE).db;
  const auth = app.get<Auth>(AUTH);
  const authContext = await auth.$context;
  const audit = get(AuditService);
  const requestId = randomUUID();
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('ajkerhisab:reviewer:v1'))`);
    const [existing] = await tx
      .select()
      .from(users)
      .where(eq(users.email, REVIEWER_EMAIL))
      .for('update');
    if (existing) {
      const [marker] = await tx
        .select()
        .from(auditEvents)
        .where(
          and(
            eq(auditEvents.action, 'reviewer.provisioned'),
            eq(auditEvents.actorUserId, existing.id),
          ),
        )
        .limit(1);
      if (!marker?.workspaceId)
        throw new Error('Refusing to take over an existing unprovisioned account.');
      const markerData = reviewerSeedMarkerSchema.parse(marker.metadata);
      const [credential] = await tx
        .select()
        .from(accounts)
        .where(
          and(
            eq(accounts.userId, existing.id),
            eq(accounts.providerId, 'credential'),
            eq(accounts.accountId, existing.id),
          ),
        );
      if (!credential?.password)
        throw new Error('Reviewer credential is missing; operator investigation required.');
      // Compare under the same transaction lock so concurrent starts rotate only once.
      const rotate =
        options.rotatePassword === true ||
        !(await authContext.password.verify({ password, hash: credential.password }));
      if (rotate && !options.rotatePassword)
        throw new Error('Existing reviewer password differs; use explicit password rotation.');
      if (rotate) {
        await tx
          .update(accounts)
          .set({ password: await authContext.password.hash(password) })
          .where(eq(accounts.id, credential.id));
        await tx.delete(sessions).where(eq(sessions.userId, existing.id));
        const grants = await tx
          .select()
          .from(aiGrants)
          .where(eq(aiGrants.userId, existing.id))
          .for('update');
        for (const grant of await endGrants(tx, grants, 'revoked', 'revoked_by_user')) {
          await audit.record(
            {
              action: 'ai_grant.revoked',
              actorType: 'system',
              workspaceId: grant.workspaceId,
              targetType: 'ai_grant',
              targetId: grant.id,
              requestId,
            },
            tx,
          );
        }
        await audit.record(
          {
            action: 'auth.reviewer_password_rotated',
            actorType: 'system',
            workspaceId: marker.workspaceId,
            requestId,
          },
          tx,
        );
      }
      return {
        status: rotate ? ('rotated' as const) : ('exists' as const),
        workspaceId: marker.workspaceId,
        month: markerData.month,
      };
    }
    const [user] = await tx
      .insert(users)
      .values({ email: REVIEWER_EMAIL, name: 'AjkerHisab Demo', emailVerified: true, locale: 'en' })
      .returning();
    if (!user) throw new Error('Reviewer identity creation failed.');
    await tx.insert(accounts).values({
      userId: user.id,
      providerId: 'credential',
      accountId: user.id,
      password: await authContext.password.hash(password),
    });
    await audit.record(
      {
        action: 'user.created',
        actorType: 'system',
        actorUserId: user.id,
        targetType: 'user',
        targetId: user.id,
        requestId,
      },
      tx,
    );
    await audit.record(
      {
        action: 'auth.method_linked',
        actorType: 'system',
        actorUserId: user.id,
        targetType: 'account',
        metadata: { provider: 'credential' },
        requestId,
      },
      tx,
    );
    const { workspace } = await get(WorkspacesService).completeOnboarding(
      tx,
      user.id,
      {
        name: 'AjkerHisab Demo',
        locale: 'en',
        theme: 'system',
        workspaceName: 'AjkerHisab Demo — fictional data',
        objectives: ['track', 'save'],
        accounts: [],
      },
      requestId,
    );
    const ws = workspace.id;
    await get(OrganizeDefaultsService).ensure(tx, ws, 'en');
    await get(FeaturesService).setEnabled(ws, 'ai-connect', true, user.id, requestId, tx);
    const today = todayInDhaka();
    const month = today.slice(0, 7);
    const date = `${month}-01`;
    const idempotency = get(IdempotencyService);
    const seedAccount = async (name: string, type: 'cash' | 'bank', openingBalance: string) => {
      const input = { name, type, openingBalance, openingDate: addDays(date, -1) };
      const { result } = await idempotency.run(
        { workspaceId: ws, actorUserId: user.id, key: `reviewer:v1:${type}` },
        'reviewer.account',
        input,
        (inner) =>
          get(AccountsService).create(
            inner,
            ws,
            user.id,
            { ...input, openingBalance: BigInt(openingBalance) },
            requestId,
            'en',
          ),
        tx,
      );
      return result;
    };
    const cash = await seedAccount('Plugin Review Cash', 'cash', '1000000');
    const bank = await seedAccount('Plugin Review Bank', 'bank', '5000000');
    const category = (name: string, kind: 'income' | 'expense') =>
      get(CategoriesService).create(ws, user.id, { name, kind }, requestId, tx);
    const salary = await category('Plugin Review Salary', 'income');
    const groceries = await category('Plugin Review Groceries', 'expense');
    const transport = await category('Plugin Review Transport', 'expense');
    const entries = [
      {
        kind: 'income' as const,
        amount: '2000000',
        accountId: bank.id,
        categoryId: salary.id,
        description: 'Plugin review salary',
      },
      {
        kind: 'expense' as const,
        amount: '50000',
        accountId: cash.id,
        categoryId: groceries.id,
        description: 'Plugin review shop',
      },
      {
        kind: 'expense' as const,
        amount: '20000',
        accountId: cash.id,
        categoryId: transport.id,
        description: 'Plugin review bus',
      },
      {
        kind: 'transfer' as const,
        amount: '100000',
        accountId: bank.id,
        toAccountId: cash.id,
        description: 'Plugin review cash allocation',
      },
    ];
    for (const [index, entry] of entries.entries()) {
      const input = { ...entry, date };
      await idempotency.run(
        { workspaceId: ws, actorUserId: user.id, key: `reviewer:v1:entry:${index}` },
        'reviewer.transaction',
        input,
        (inner) =>
          get(TransactionsService).create(
            inner,
            ws,
            user.id,
            { ...input, amount: BigInt(input.amount) },
            requestId,
          ),
        tx,
      );
    }
    await get(BudgetsService).create(
      ws,
      user.id,
      { month, categoryId: groceries.id, limit: '200000' },
      requestId,
      tx,
    );
    await get(GoalsService).create(
      tx,
      ws,
      user.id,
      { name: 'Plugin Review Emergency Fund', target: '1000000' },
      requestId,
    );
    for (const bill of [
      { name: 'Plugin Review Overdue', amount: '50000', days: -1 },
      { name: 'Plugin Review Internet', amount: '120000', days: 5 },
      { name: 'Plugin Review Later', amount: '250000', days: 50 },
    ]) {
      await get(BillsService).create(
        ws,
        user.id,
        {
          name: bill.name,
          amount: bill.amount,
          dueDate: addDays(today, bill.days),
          categoryId: groceries.id,
          frequency: 'one_time',
        },
        requestId,
        tx,
      );
    }
    await audit.record(
      {
        action: 'reviewer.provisioned',
        actorType: 'system',
        actorUserId: user.id,
        workspaceId: ws,
        metadata: { month, version: 1 },
        requestId,
      },
      tx,
    );
    return { status: 'created' as const, workspaceId: ws, month };
  });
}
