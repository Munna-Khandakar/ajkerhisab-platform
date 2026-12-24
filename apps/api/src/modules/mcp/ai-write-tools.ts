import { randomUUID } from 'node:crypto';
import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { Tool, type McpContext } from '@nestjs/mcp';
import { SkipThrottle } from '@nestjs/throttler';
import type { z } from 'zod';
import {
  aiToolScopes,
  createTransactionSchema,
  recordTransactionInputSchema,
  type CreateTransaction,
} from '@ajkerhisab/contracts';
import { safeParseMoney } from '@ajkerhisab/money';
import { todayInDhaka } from '../../common/dates.js';
import { BearerOnly } from '../../common/decorators.js';
import { APP_ENV } from '../../config/config.module.js';
import type { AppEnv } from '../../config/env.js';
import { AccountsService } from '../accounts/accounts.service.js';
import { IdempotencyService } from '../ledger/idempotency.service.js';
import { CategoriesService } from '../organize/categories.service.js';
import { PayeesService } from '../organize/payees.service.js';
import { TransactionsService } from '../transactions/transactions.service.js';
import { categoryNames } from './ai-read-tools.js';
import { AiToolGate, toolMoney } from './ai-tool-gate.js';

type RecordInput = z.infer<typeof recordTransactionInputSchema>;

/** Field names in errors, as the tool's input spells them. */
const INPUT_NAMES: Record<string, string> = {
  kind: 'type',
  accountId: 'account_id',
  toAccountId: 'to_account_id',
  categoryId: 'category_id',
  payeeId: 'payee_id',
};

/**
 * The tool's input as the app's own create request, checked by the same rules
 * (`createTransactionSchema`). The amount is taka as typed, converted to poisha exactly:
 * more than two decimal places is refused, never rounded.
 */
export function toCreateTransaction(input: RecordInput, today: string) {
  const parsed = safeParseMoney(input.amount);
  if (!parsed.success || parsed.data.minor <= 0n) {
    throw new BadRequestException(
      'amount: enter a positive amount in taka with at most 2 decimal places, e.g. "1500.50".',
    );
  }
  const body: Record<string, unknown> = {
    kind: input.type,
    amount: parsed.data.minor.toString(),
    date: input.date ?? today,
    accountId: input.account_id,
    description: input.description,
    ...(input.to_account_id && { toAccountId: input.to_account_id }),
    ...(input.category_id && { categoryId: input.category_id }),
    ...(input.payee_id && { payeeId: input.payee_id }),
    ...(input.note && { note: input.note }),
  };
  const result = createTransactionSchema.safeParse(body);
  if (!result.success) {
    const message = result.error.issues
      .map((i) => {
        const keys = i.code === 'unrecognized_keys' ? i.keys : i.path.map(String);
        const fields = keys.map((k) => INPUT_NAMES[k] ?? k).join(', ');
        const text = i.code === 'unrecognized_keys' ? 'not used for this type' : i.message;
        return fields ? `${fields}: ${text}` : text;
      })
      .join('; ');
    throw new BadRequestException(message);
  }
  return result.data;
}

/**
 * Write tools for AI applications (P6-04, decided 2026-12-23): they record transactions
 * directly, as the user, marked as recorded by the application. They can never edit, reverse
 * or delete one; the user corrects a mistake by reversing it in AjkerHisab. Each recording is
 * one ledger transaction with an idempotency key, and its audit record names the client.
 */
@Injectable()
@BearerOnly()
@SkipThrottle()
export class AiWriteTools {
  constructor(
    @Inject(AiToolGate) private readonly gate: AiToolGate,
    @Inject(TransactionsService) private readonly transactions: TransactionsService,
    @Inject(IdempotencyService) private readonly idempotency: IdempotencyService,
    @Inject(AccountsService) private readonly accounts: AccountsService,
    @Inject(CategoriesService) private readonly categories: CategoriesService,
    @Inject(PayeesService) private readonly payees: PayeesService,
    @Inject(APP_ENV) private readonly env: AppEnv,
  ) {}

  @Tool({
    title: 'Record a transaction',
    description:
      'Records an income, expense, transfer or credit-card payment in AjkerHisab right away. ' +
      'Bookkeeping only: it does not move money, send a bank transfer or execute a card payment. ' +
      'Get account ids from list_accounts and category or payee ids from ' +
      'list_categories_and_payees. Confirm the details with the user first: you cannot edit, ' +
      'reverse or delete it afterwards (the user can, in AjkerHisab).',
    scopes: [aiToolScopes.record_transaction],
    inputSchema: recordTransactionInputSchema,
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
  })
  record_transaction(input: RecordInput, ctx: McpContext) {
    return this.gate.run(
      'record_transaction',
      ctx,
      async ({ workspaceId, userId, clientId }) => {
        const body: CreateTransaction = toCreateTransaction(input, todayInDhaka());
        const { result: t, replayed } = await this.idempotency.run(
          { workspaceId, actorUserId: userId, key: input.idempotency_key },
          'mcp.record_transaction',
          body,
          (tx) =>
            this.transactions.create(
              tx,
              workspaceId,
              userId,
              { ...body, amount: BigInt(body.amount), source: 'ai' },
              randomUUID(),
              { clientId },
            ),
        );
        const [accounts, categories, payees] = await Promise.all([
          this.accounts.list(workspaceId, true),
          this.categories.list(workspaceId, userId, true),
          this.payees.list(workspaceId, true),
        ]);
        const account = new Map(accounts.accounts.map((a) => [a.id, a.name]));
        const category = categoryNames(categories);
        const payee = new Map(payees.map((p) => [p.id, p.name]));
        return {
          recorded: !replayed,
          already_recorded: replayed,
          transaction: {
            id: t.id,
            type: t.kind,
            status: t.status,
            date: t.date,
            amount: toolMoney(t.amount),
            description: t.description,
            account: account.get(t.accountId) ?? null,
            to_account: t.toAccountId ? (account.get(t.toAccountId) ?? null) : null,
            category: t.categoryId ? (category.get(t.categoryId) ?? null) : null,
            payee: t.payeeId ? (payee.get(t.payeeId) ?? null) : null,
          },
          view_url: `${new URL(this.env.WEB_ORIGIN).origin}/transactions`,
        };
      },
      // A new recording audits itself (transaction.created, in its transaction); a retry
      // that recorded nothing is audited by the gate as ai_tool.record_transaction.
      { write: true, audited: (d) => d.recorded },
    );
  }
}
