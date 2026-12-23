import { Inject, Injectable } from '@nestjs/common';
import { Tool, type McpContext } from '@nestjs/mcp';
import { SkipThrottle } from '@nestjs/throttler';
import {
  aiReadToolInputSchemas,
  aiToolScopes,
  transactionListQuerySchema,
  type AiReadTool,
  type AiReadToolInput,
  type Category,
} from '@ajkerhisab/contracts';
import { addDays, todayInDhaka } from '../../common/dates.js';
import { BearerOnly } from '../../common/decorators.js';
import { AccountsService } from '../accounts/accounts.service.js';
import { BillsService } from '../bills/bills.service.js';
import { BudgetsService } from '../budgets/budgets.service.js';
import { GoalsService } from '../goals/goals.service.js';
import { CategoriesService } from '../organize/categories.service.js';
import { PayeesService } from '../organize/payees.service.js';
import { SummaryService } from '../summary/summary.service.js';
import { TransactionsService } from '../transactions/transactions.service.js';
import { AiToolGate, toolMoney, type AiCaller } from './ai-tool-gate.js';

export const READ_ONLY = {
  readOnlyHint: true,
  destructiveHint: false,
  openWorldHint: false,
} as const;

/** "Food › Groceries" for a subcategory, the name for a main category. */
export function categoryNames(categories: Category[]): Map<string, string> {
  const byId = new Map(categories.map((c) => [c.id, c]));
  return new Map(
    categories.map((c) => {
      const parent = c.parentId ? byId.get(c.parentId) : undefined;
      return [c.id, parent ? `${parent.name} › ${c.name}` : c.name];
    }),
  );
}

/**
 * Read tools for AI applications (P6-03, MCP.md §6). Each needs its scope (a token without it
 * gets 403 `insufficient_scope`, so the client can ask the user for more) and runs through
 * AiToolGate. They call the same domain services as REST, in the grant's workspace, and
 * return only the fields MCP.md §6 lists: no notes, no internal ids beyond the record's own.
 *
 * Nest runs tool calls through the global guards with context type 'mcp': BearerOnly lets the
 * session guard pass them (the endpoint verified the token), and per-grant limits in the gate
 * replace the per-IP throttler, which still applies to the HTTP request itself.
 */
@Injectable()
@BearerOnly()
@SkipThrottle()
export class AiReadTools {
  constructor(
    @Inject(AiToolGate) private readonly gate: AiToolGate,
    @Inject(AccountsService) private readonly accounts: AccountsService,
    @Inject(TransactionsService) private readonly transactions: TransactionsService,
    @Inject(SummaryService) private readonly summary: SummaryService,
    @Inject(BudgetsService) private readonly budgets: BudgetsService,
    @Inject(GoalsService) private readonly goals: GoalsService,
    @Inject(BillsService) private readonly bills: BillsService,
    @Inject(CategoriesService) private readonly categories: CategoriesService,
    @Inject(PayeesService) private readonly payees: PayeesService,
  ) {}

  @Tool({
    title: 'List accounts',
    description:
      'Cash, bank, mobile wallet, credit card and loan accounts with their current balances, ' +
      'plus liquid money, assets, liabilities and net worth. A liability balance is what is owed.',
    scopes: [aiToolScopes.list_accounts],
    inputSchema: aiReadToolInputSchemas.list_accounts,
    annotations: READ_ONLY,
  })
  list_accounts(input: AiReadToolInput<'list_accounts'>, ctx: McpContext) {
    return this.gate.run('list_accounts', ctx, (caller) =>
      this.readers.list_accounts(input, caller),
    );
  }

  @Tool({
    title: 'List transactions',
    description:
      'Posted income, expenses, transfers and refunds between two dates (at most 366 days), ' +
      'newest first, a page at a time. Pass next_cursor to get the next page. Notes are not included.',
    scopes: [aiToolScopes.list_transactions],
    inputSchema: aiReadToolInputSchemas.list_transactions,
    annotations: READ_ONLY,
  })
  list_transactions(input: AiReadToolInput<'list_transactions'>, ctx: McpContext) {
    return this.gate.run('list_transactions', ctx, (caller) =>
      this.readers.list_transactions(input, caller),
    );
  }

  @Tool({
    title: 'Financial summary',
    description:
      "A month's income and expenses, its net cash flow (the change in cash, bank and mobile " +
      'wallet balances, so a card purchase counts when the card is paid), and liquid money and ' +
      "net worth at the month's end (or today for the current month). Transfers, card payments " +
      'and savings are never counted as income or expense.',
    scopes: [aiToolScopes.get_financial_summary],
    inputSchema: aiReadToolInputSchemas.get_financial_summary,
    annotations: READ_ONLY,
  })
  get_financial_summary(input: AiReadToolInput<'get_financial_summary'>, ctx: McpContext) {
    return this.gate.run('get_financial_summary', ctx, (caller) =>
      this.readers.get_financial_summary(input, caller),
    );
  }

  @Tool({
    title: 'Budget status',
    description:
      "A month's budgets: the overall budget (category null) and each category budget, with " +
      'limit, spent (net of refunds), remaining and whether it is over.',
    scopes: [aiToolScopes.get_budget_status],
    inputSchema: aiReadToolInputSchemas.get_budget_status,
    annotations: READ_ONLY,
  })
  get_budget_status(input: AiReadToolInput<'get_budget_status'>, ctx: McpContext) {
    return this.gate.run('get_budget_status', ctx, (caller) =>
      this.readers.get_budget_status(input, caller),
    );
  }

  @Tool({
    title: 'Goal status',
    description:
      'Active savings goals: target, saved so far, percent, target date and the month the ' +
      'target is reached at the recent saving pace.',
    scopes: [aiToolScopes.get_goal_status],
    inputSchema: aiReadToolInputSchemas.get_goal_status,
    annotations: READ_ONLY,
  })
  get_goal_status(input: AiReadToolInput<'get_goal_status'>, ctx: McpContext) {
    return this.gate.run('get_goal_status', ctx, (caller) =>
      this.readers.get_goal_status(input, caller),
    );
  }

  @Tool({
    title: 'Upcoming bills',
    description:
      'Open bills due from today up to days_ahead days (at most 60), plus any overdue ones, ' +
      'by due date, with the amount still to pay.',
    scopes: [aiToolScopes.list_upcoming_bills],
    inputSchema: aiReadToolInputSchemas.list_upcoming_bills,
    annotations: READ_ONLY,
  })
  list_upcoming_bills(input: AiReadToolInput<'list_upcoming_bills'>, ctx: McpContext) {
    return this.gate.run('list_upcoming_bills', ctx, (caller) =>
      this.readers.list_upcoming_bills(input, caller),
    );
  }

  @Tool({
    title: 'Categories and payees',
    description:
      'Active income and expense categories and payees, with the ids record_transaction needs. ' +
      'Subcategories show as "Main › Sub".',
    scopes: [aiToolScopes.list_categories_and_payees],
    inputSchema: aiReadToolInputSchemas.list_categories_and_payees,
    annotations: READ_ONLY,
  })
  list_categories_and_payees(
    input: AiReadToolInput<'list_categories_and_payees'>,
    ctx: McpContext,
  ) {
    return this.gate.run('list_categories_and_payees', ctx, (caller) =>
      this.readers.list_categories_and_payees(input, caller),
    );
  }

  /**
   * Each tool's read: its parsed input and the caller, in the grant's workspace. The MCP tools
   * run it through the gate; the tool explorer runs it through `AiToolGate.test` (P6-06).
   * The services are read when a tool runs, not when the class is built.
   */
  readonly readers: {
    [T in AiReadTool]: (input: AiReadToolInput<T>, caller: AiCaller) => Promise<object>;
  } = {
    list_accounts: async (input, { workspaceId }) => {
      const { accounts, summary } = await this.accounts.list(workspaceId, input.include_archived);
      return {
        accounts: accounts.map((a) => ({
          id: a.id,
          name: a.name,
          type: a.type,
          class: a.class,
          currency: a.currency,
          archived: a.archived,
          balance: toolMoney(a.balance, a.currency),
        })),
        totals: {
          liquid: toolMoney(summary.liquid),
          assets: toolMoney(summary.assets),
          liabilities: toolMoney(summary.liabilities),
          net_worth: toolMoney(summary.netWorth),
        },
      };
    },
    list_transactions: async (input, { workspaceId, userId }) => {
      const query = transactionListQuerySchema.parse({
        from: input.from,
        to: input.to,
        kind: input.type === 'transfer' ? 'transfer,card_payment' : input.type,
        accountId: input.account_id,
        categoryId: input.category_id,
        cursor: input.cursor,
        limit: input.limit,
      });
      const [page, accounts, categories, payees] = await Promise.all([
        this.transactions.list(workspaceId, query),
        this.accounts.list(workspaceId, true),
        this.categories.list(workspaceId, userId, true),
        this.payees.list(workspaceId, true),
      ]);
      const account = new Map(accounts.accounts.map((a) => [a.id, a.name]));
      const category = categoryNames(categories);
      const payee = new Map(payees.map((p) => [p.id, p.name]));
      return {
        transactions: page.transactions.map((t) => ({
          id: t.id,
          date: t.date,
          type: t.kind,
          status: t.status,
          amount: toolMoney(t.amount),
          description: t.description,
          account: account.get(t.accountId) ?? null,
          to_account: t.toAccountId ? (account.get(t.toAccountId) ?? null) : null,
          category: t.categoryId ? (category.get(t.categoryId) ?? null) : null,
          splits: t.splits.map((s) => ({
            category: category.get(s.categoryId) ?? null,
            amount: toolMoney(s.amount),
          })),
          payee: t.payeeId ? (payee.get(t.payeeId) ?? null) : null,
        })),
        next_cursor: page.nextCursor,
      };
    },
    get_financial_summary: async (input, { workspaceId }) => {
      const s = await this.summary.get(workspaceId, input.month);
      return {
        month: s.month,
        as_of: s.asOf,
        income: toolMoney(s.income),
        expenses: toolMoney(s.expenses),
        net_cash_flow: toolMoney(s.netCashFlow),
        liquid: toolMoney(s.balances.liquid),
        net_worth: toolMoney(s.balances.netWorth),
      };
    },
    get_budget_status: async (input, { workspaceId, userId }) => {
      const [list, categories] = await Promise.all([
        this.budgets.list(workspaceId, input.month),
        this.categories.list(workspaceId, userId, true),
      ]);
      const category = categoryNames(categories);
      return {
        month: list.month,
        budgets: list.budgets.map((b) => ({
          category: b.categoryId ? (category.get(b.categoryId) ?? null) : null,
          limit: toolMoney(b.limit),
          spent: toolMoney(b.spent),
          remaining: toolMoney(b.remaining),
          percent_used: b.percentUsed,
          over: b.over,
        })),
      };
    },
    get_goal_status: async (_input, { workspaceId }) => {
      const { goals } = await this.goals.list(workspaceId, false);
      return {
        goals: goals
          .filter((g) => g.status === 'active')
          .map((g) => ({
            id: g.id,
            name: g.name,
            target: toolMoney(g.target),
            saved: toolMoney(g.saved),
            remaining: toolMoney(g.remaining),
            percent: g.percent,
            reached: g.reached,
            target_date: g.targetDate,
            overdue: g.overdue,
            estimated_month: g.estimatedMonth,
            needed_per_month: g.neededPerMonth ? toolMoney(g.neededPerMonth) : null,
          })),
      };
    },
    list_upcoming_bills: async (input, { workspaceId }) => {
      const today = todayInDhaka();
      const until = addDays(today, input.days_ahead);
      const { bills } = await this.bills.list(workspaceId, 'open');
      return {
        today,
        until,
        bills: bills
          .filter((b) => b.dueDate <= until)
          .map((b) => ({
            id: b.id,
            name: b.name,
            due_date: b.dueDate,
            status: b.status,
            amount: toolMoney(b.amount),
            outstanding: toolMoney(b.outstanding),
          })),
      };
    },
    list_categories_and_payees: async (_input, { workspaceId, userId }) => {
      const [categories, payees] = await Promise.all([
        this.categories.list(workspaceId, userId, false),
        this.payees.list(workspaceId, false),
      ]);
      const name = categoryNames(categories);
      return {
        categories: categories.map((c) => ({ id: c.id, name: name.get(c.id)!, kind: c.kind })),
        payees: payees.map((p) => ({ id: p.id, name: p.name })),
      };
    },
  };
}
