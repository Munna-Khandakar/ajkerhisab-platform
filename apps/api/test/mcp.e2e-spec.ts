import { randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { aiReadTools, aiWriteTools, type Category } from '@ajkerhisab/contracts';
import { aiGrants, and, auditEvents, eq, sql } from '@ajkerhisab/db';
import { addDays, todayInDhaka } from '../src/common/dates.js';
import { CIMD_FETCH } from '../src/modules/auth/auth.tokens.js';
import { AI_TOOL_LIMITS, type AiToolLimits } from '../src/modules/mcp/ai-tool-gate.js';
import { CLIENT_ID, connectAi, fakeCimd, ISSUER, RESOURCE, setAiConnect } from './ai-client.js';
import { bootWith, onboardedUser, ORIGIN, shutdown, type Harness } from './helpers.js';

/*
 * P6-03: the MCP endpoint and read tools (MCP.md §6, ADR-0010), driven by the official MCP
 * client SDK over Streamable HTTP with tokens from the real OAuth flow. Every tool reads the
 * grant's workspace only; a cross-workspace test covers each one.
 */

const READ_SCOPES = [
  'accounts:read',
  'transactions:read',
  'summary:read',
  'budgets:read',
  'goals:read',
  'bills:read',
];
const today = todayInDhaka();
const thisMonth = today.slice(0, 7);

type User = { cookie: string; workspaceId: string };
type Structured = Record<string, unknown>;

describe('MCP read tools (P6-03)', () => {
  let h: Harness;
  let mcpUrl: URL;
  const limits: AiToolLimits = { grant: 60, user: 120 };
  const clients: Client[] = [];

  beforeAll(async () => {
    h = await bootWith([
      { provide: CIMD_FETCH, useValue: fakeCimd },
      { provide: AI_TOOL_LIMITS, useValue: limits },
    ]);
    const server = h.app.getHttpServer();
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    mcpUrl = new URL(`http://127.0.0.1:${(server.address() as AddressInfo).port}/mcp`);
  });
  afterAll(async () => {
    await Promise.all(clients.map((c) => c.close()));
    await shutdown(h);
  });

  const as = (u: User) => ({
    get: (path: string) =>
      h.http.get(`/v1/workspaces/${u.workspaceId}${path}`).set('Cookie', u.cookie),
    post: (path: string, body: object) =>
      h.http
        .post(`/v1/workspaces/${u.workspaceId}${path}`)
        .set('Cookie', u.cookie)
        .set('Origin', ORIGIN)
        .set('Idempotency-Key', randomUUID())
        .send(body),
  });

  async function mcp(token: string) {
    const client = new Client({ name: 'test-client', version: '0.0.0' });
    await client.connect(
      new StreamableHTTPClientTransport(mcpUrl, {
        requestInit: { headers: { Authorization: `Bearer ${token}` } },
      }),
    );
    clients.push(client);
    return client;
  }

  const call = async (client: Client, name: string, args: Record<string, unknown> = {}) => {
    const res = await client.callTool({ name, arguments: args });
    return res as { isError?: boolean; structuredContent?: Structured; content: unknown[] };
  };

  /** A raw JSON-RPC POST, for status codes and challenges the SDK client hides. */
  const rawPost = (token: string | null, method: string, params: object) =>
    fetch(mcpUrl, {
      method: 'POST',
      headers: {
        ...(token ? { authorization: `Bearer ${token}` } : {}),
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
        'mcp-protocol-version': '2025-11-25',
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
    });

  /** A user with AI Connect on and a little of everything the read tools return. */
  async function seededUser() {
    const u: User = await onboardedUser(h);
    await setAiConnect(h, u, true);
    const account = async (body: object) =>
      (
        await as(u)
          .post('/accounts', { openingDate: '2025-01-01', ...body })
          .expect(201)
      ).body as {
        id: string;
      };
    const bank = await account({ name: 'City Bank', type: 'bank', openingBalance: '12345678' });
    const card = await account({ name: 'Visa card', type: 'credit_card' });
    const cats = (await as(u).get('/categories').expect(200)).body.categories as Category[];
    const [food, transport] = cats.filter((c) => c.kind === 'expense' && !c.parentId);
    const groceries = (
      await as(u)
        .post('/categories', { name: 'Groceries', kind: 'expense', parentId: food!.id })
        .expect(201)
    ).body as Category;
    const payee = (await as(u).post('/payees', { name: 'Shwapno' }).expect(201)).body as {
      id: string;
    };
    await as(u)
      .post('/transactions', {
        kind: 'expense',
        amount: '150050',
        date: today,
        accountId: bank.id,
        categoryId: groceries.id,
        payeeId: payee.id,
        description: 'Weekly shopping',
        note: 'private-note-do-not-share',
      })
      .expect(201);
    await as(u)
      .post('/transactions', {
        kind: 'expense',
        amount: '30000',
        date: today,
        accountId: card.id,
        description: 'Split',
        splits: [
          { categoryId: food!.id, amount: '10000' },
          { categoryId: transport!.id, amount: '20000' },
        ],
      })
      .expect(201);
    await as(u)
      .post('/transactions', {
        kind: 'card_payment',
        amount: '20000',
        date: today,
        accountId: bank.id,
        toAccountId: card.id,
        description: 'Card payment',
      })
      .expect(201);
    await as(u)
      .post('/budgets', { month: thisMonth, categoryId: food!.id, limit: '100000' })
      .expect(201);
    await as(u)
      .post('/goals', { name: 'Emergency fund', target: '1000000', initialAmount: '250000' })
      .expect(201);
    await as(u)
      .post('/bills', {
        name: 'Internet',
        amount: '120000',
        dueDate: addDays(today, 5),
        categoryId: transport!.id,
        frequency: 'monthly',
      })
      .expect(201);
    await as(u)
      .post('/bills', {
        name: 'Rent next quarter',
        amount: '2500000',
        dueDate: addDays(today, 50),
        categoryId: transport!.id,
        frequency: 'one_time',
      })
      .expect(201);
    return { u, bank, card, food: food!, groceries };
  }

  it('challenges a request without a token and publishes protected-resource metadata', async () => {
    const res = await rawPost(null, 'tools/list', {});
    expect(res.status).toBe(401);
    expect(res.headers.get('www-authenticate')).toContain(
      'resource_metadata="http://localhost:4000/.well-known/oauth-protected-resource/mcp"',
    );
    const prm = await h.http.get('/.well-known/oauth-protected-resource/mcp').expect(200);
    expect(prm.body).toMatchObject({
      resource: RESOURCE,
      authorization_servers: [ISSUER],
      scopes_supported: expect.arrayContaining(READ_SCOPES),
    });
  });

  it('refuses tokens that are not valid access tokens for an active grant', async () => {
    expect((await rawPost('not-a-token', 'tools/list', {})).status).toBe(401);
  });

  it('serves every read tool with exact amounts, names and no notes', async () => {
    const s = await seededUser();
    const { accessToken, grantId } = await connectAi(h, s.u, READ_SCOPES.join(' '), READ_SCOPES);
    const client = await mcp(accessToken);

    const tools = (await client.listTools()).tools;
    // Read tools and record_transaction; nothing that edits, reverses or deletes.
    expect(tools.map((t) => t.name).sort()).toEqual([...aiReadTools, ...aiWriteTools].sort());
    const readOnly = new Set<string>(aiReadTools);
    for (const t of tools) expect(t.annotations?.readOnlyHint).toBe(readOnly.has(t.name));
    // No tool lets the caller choose a workspace.
    for (const t of tools) {
      expect(Object.keys(t.inputSchema.properties ?? {}).join()).not.toMatch(/workspace/i);
    }

    const accounts = await call(client, 'list_accounts');
    expect(accounts.isError).toBeFalsy();
    expect(accounts.structuredContent).toMatchObject({
      accounts: expect.arrayContaining([
        expect.objectContaining({
          name: 'City Bank',
          type: 'bank',
          currency: 'BDT',
          balance: { minor: '12175628', formatted: '৳1,21,756.28' },
        }),
        expect.objectContaining({
          name: 'Visa card',
          class: 'liability',
          balance: { minor: '10000', formatted: '৳100.00' },
        }),
      ]),
      totals: { net_worth: { minor: '12165628', formatted: '৳1,21,656.28' } },
    });

    const txs = await call(client, 'list_transactions', { from: today, to: today, limit: 10 });
    expect(txs.isError).toBeFalsy();
    const list = txs.structuredContent!.transactions as Structured[];
    expect(list).toHaveLength(3);
    expect(list).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          type: 'expense',
          amount: { minor: '150050', formatted: '৳1,500.50' },
          description: 'Weekly shopping',
          account: 'City Bank',
          category: `${s.food.name} › Groceries`,
          payee: 'Shwapno',
          splits: [],
        }),
        expect.objectContaining({
          type: 'card_payment',
          account: 'City Bank',
          to_account: 'Visa card',
        }),
        expect.objectContaining({
          category: null,
          splits: [
            expect.objectContaining({ amount: { minor: '10000', formatted: '৳100.00' } }),
            expect.objectContaining({ amount: { minor: '20000', formatted: '৳200.00' } }),
          ],
        }),
      ]),
    );
    expect(JSON.stringify(txs)).not.toContain('private-note-do-not-share');
    expect(list[0]).not.toHaveProperty('note');

    const transfers = await call(client, 'list_transactions', {
      from: today,
      to: today,
      type: 'transfer',
    });
    // "transfer" includes card payments.
    expect((transfers.structuredContent!.transactions as Structured[]).map((t) => t.type)).toEqual([
      'card_payment',
    ]);

    const page1 = await call(client, 'list_transactions', { from: today, to: today, limit: 2 });
    const cursor = page1.structuredContent!.next_cursor as string;
    expect(cursor).toBeTruthy();
    const page2 = await call(client, 'list_transactions', {
      from: today,
      to: today,
      limit: 2,
      cursor,
    });
    expect(page2.structuredContent!.transactions).toHaveLength(1);
    expect(page2.structuredContent!.next_cursor).toBeNull();

    const summary = await call(client, 'get_financial_summary', {});
    expect(summary.structuredContent).toMatchObject({
      month: thisMonth,
      // The transfer is not an expense.
      expenses: { minor: '180050', formatted: '৳1,800.50' },
      income: { minor: '0' },
      // Cash that left liquid accounts: the bank expense and the card payment.
      net_cash_flow: { minor: '-170050', formatted: '−৳1,700.50' },
    });

    const budgets = await call(client, 'get_budget_status', { month: thisMonth });
    expect(budgets.structuredContent).toEqual({
      month: thisMonth,
      budgets: [
        {
          category: s.food.name,
          limit: { minor: '100000', formatted: '৳1,000.00' },
          spent: { minor: '160050', formatted: '৳1,600.50' },
          remaining: { minor: '-60050', formatted: '−৳600.50' },
          percent_used: 160,
          over: true,
        },
      ],
    });

    const goals = await call(client, 'get_goal_status');
    expect(goals.structuredContent).toMatchObject({
      goals: [
        {
          name: 'Emergency fund',
          target: { minor: '1000000' },
          saved: { minor: '250000', formatted: '৳2,500.00' },
          percent: 25,
          reached: false,
        },
      ],
    });

    const bills = await call(client, 'list_upcoming_bills', { days_ahead: 30 });
    expect((bills.structuredContent!.bills as Structured[]).map((b) => b.name)).toEqual([
      'Internet',
    ]);
    const later = await call(client, 'list_upcoming_bills', { days_ahead: 60 });
    expect(later.structuredContent!.bills).toMatchObject([
      { name: 'Internet', status: 'upcoming', outstanding: { minor: '120000' } },
      { name: 'Rent next quarter', amount: { minor: '2500000', formatted: '৳25,000.00' } },
    ]);

    // Every call is audited as the AI application, without amounts or tokens, and counts as use.
    const audits = await h.database.db
      .select()
      .from(auditEvents)
      .where(
        and(
          eq(auditEvents.workspaceId, s.u.workspaceId),
          sql`${auditEvents.action} like 'ai_tool.%'`,
        ),
      );
    expect(audits).toHaveLength(10);
    expect(new Set(audits.map((a) => a.action))).toEqual(
      new Set(
        aiReadTools.filter((t) => t !== 'list_categories_and_payees').map((t) => `ai_tool.${t}`),
      ),
    );
    for (const a of audits) {
      expect(a.actorType).toBe('client');
      expect(a.targetId).toBe(grantId);
      expect(a.metadata).toEqual({ clientId: CLIENT_ID });
    }
    const [grant] = await h.database.db.select().from(aiGrants).where(eq(aiGrants.id, grantId));
    expect(grant!.lastUsedAt).not.toBeNull();

    // The activity log shows them under "AI applications", done by the application.
    const activity = (await as(s.u).get('/activity?area=ai&limit=100').expect(200)).body.events as {
      action: string;
      actorType: string;
    }[];
    expect(activity.map((e) => e.action)).toContain('ai_grant.created');
    expect(activity.filter((e) => e.action.startsWith('ai_tool.'))).toHaveLength(10);
    expect(
      activity
        .filter((e) => e.action.startsWith('ai_tool.'))
        .every((e) => e.actorType === 'client'),
    ).toBe(true);
  });

  it('asks for more scope when a tool is outside the grant', async () => {
    const s = await seededUser();
    const { accessToken } = await connectAi(h, s.u, 'accounts:read', ['accounts:read']);
    const client = await mcp(accessToken);
    expect((await call(client, 'list_accounts')).isError).toBeFalsy();

    const res = await rawPost(accessToken, 'tools/call', {
      name: 'list_transactions',
      arguments: { from: today, to: today },
    });
    expect(res.status).toBe(403);
    expect(res.headers.get('www-authenticate')).toMatch(/insufficient_scope.*transactions:read/);
  });

  it('never shows one workspace to another workspace’s application', async () => {
    const a = await seededUser();
    const b = await seededUser();
    const { accessToken } = await connectAi(h, b.u, READ_SCOPES.join(' '), READ_SCOPES);
    const client = await mcp(accessToken);

    // B's own data only, even when asking with A's ids or an extra workspace argument.
    const accounts = await call(client, 'list_accounts', { workspace_id: a.u.workspaceId });
    const ids = (accounts.structuredContent!.accounts as Structured[]).map((x) => x.id);
    expect(ids).toContain(b.bank.id);
    expect(ids).not.toContain(a.bank.id);
    for (const filter of [{ account_id: a.bank.id }, { category_id: a.groceries.id }]) {
      const txs = await call(client, 'list_transactions', { from: today, to: today, ...filter });
      expect(txs.structuredContent!.transactions).toEqual([]);
    }
    const all = await call(client, 'list_transactions', { from: today, to: today });
    expect(JSON.stringify(all)).not.toContain(a.bank.id);
    for (const tool of ['get_budget_status', 'get_goal_status', 'list_upcoming_bills']) {
      const res = await call(client, tool, { workspace_id: a.u.workspaceId });
      expect(res.isError).toBeFalsy();
    }
    const goals = await call(client, 'get_goal_status');
    const goalIds = (goals.structuredContent!.goals as Structured[]).map((g) => g.id);
    const aGoals = (await as(a.u).get('/goals').expect(200)).body.goals as { id: string }[];
    expect(goalIds).not.toContain(aGoals[0]!.id);
    const bills = await call(client, 'list_upcoming_bills', { days_ahead: 60 });
    const billIds = (bills.structuredContent!.bills as Structured[]).map((x) => x.id);
    const aBills = (await as(a.u).get('/bills').expect(200)).body.bills as { id: string }[];
    for (const bill of aBills) expect(billIds).not.toContain(bill.id);
  });

  it('rejects oversized or invalid requests', async () => {
    const s = await seededUser();
    const { accessToken } = await connectAi(h, s.u, 'transactions:read', ['transactions:read']);
    const client = await mcp(accessToken);
    const tooLong = await call(client, 'list_transactions', {
      from: addDays(today, -400),
      to: today,
    });
    expect(tooLong.isError).toBe(true);
    const tooMany = await call(client, 'list_transactions', { from: today, to: today, limit: 51 });
    expect(tooMany.isError).toBe(true);
    const badCursor = await call(client, 'list_transactions', {
      from: today,
      to: today,
      cursor: 'garbage',
    });
    expect(badCursor.isError).toBe(true);
    expect(JSON.stringify(badCursor.structuredContent)).toContain('VALIDATION_FAILED');
  });

  it('limits calls per grant', async () => {
    const s = await seededUser();
    const { accessToken } = await connectAi(h, s.u, 'accounts:read', ['accounts:read']);
    const client = await mcp(accessToken);
    limits.grant = 2;
    try {
      expect((await call(client, 'list_accounts')).isError).toBeFalsy();
      expect((await call(client, 'list_accounts')).isError).toBeFalsy();
      const limited = await call(client, 'list_accounts');
      expect(limited.isError).toBe(true);
      expect(limited.structuredContent).toMatchObject({ error: { code: 'RATE_LIMITED' } });
    } finally {
      limits.grant = 60;
    }
  });

  it('stops answering at once when AI Connect is turned off', async () => {
    const s = await seededUser();
    const { accessToken } = await connectAi(h, s.u, 'accounts:read', ['accounts:read']);
    expect((await rawPost(accessToken, 'tools/list', {})).status).toBe(200);
    await setAiConnect(h, s.u, false);
    expect((await rawPost(accessToken, 'tools/list', {})).status).toBe(401);
  });

  it('does not accept a browser session in place of a token', async () => {
    const s = await seededUser();
    const res = await h.http
      .post('/mcp')
      .set('Cookie', s.u.cookie)
      .set('Origin', ORIGIN)
      .set('Accept', 'application/json, text/event-stream')
      .send({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} });
    expect(res.status).toBe(401);
  });
  describe('record_transaction (P6-04)', () => {
    const WRITE = ['accounts:read', 'transactions:read', 'transactions:write'];

    async function writer() {
      const s = await seededUser();
      const cash = (
        await as(s.u)
          .post('/accounts', {
            name: 'Wallet cash',
            type: 'cash',
            openingBalance: '500000',
            openingDate: '2025-01-01',
          })
          .expect(201)
      ).body as { id: string };
      const { accessToken, grantId } = await connectAi(h, s.u, WRITE.join(' '), WRITE);
      const client = await mcp(accessToken);
      const lists = await call(client, 'list_categories_and_payees');
      const categories = lists.structuredContent!.categories as {
        id: string;
        name: string;
        kind: string;
      }[];
      const payees = lists.structuredContent!.payees as { id: string; name: string }[];
      return { ...s, cash, client, grantId, categories, payees };
    }

    const balances = async (u: User) =>
      Object.fromEntries(
        ((await as(u).get('/accounts').expect(200)).body.accounts as Structured[]).map((a) => [
          a.name,
          a.balance,
        ]),
      );

    it('records all four kinds as the user, marked as recorded by the application', async () => {
      const w = await writer();
      const groceries = w.categories.find((c) => c.name.endsWith('› Groceries'))!;
      const salary = w.categories.find((c) => c.kind === 'income')!;
      expect(w.payees.map((p) => p.name)).toContain('Shwapno');
      const before = await balances(w.u);

      const expense = await call(w.client, 'record_transaction', {
        type: 'expense',
        amount: '1,500.50',
        account_id: w.bank.id,
        category_id: groceries.id,
        payee_id: w.payees.find((p) => p.name === 'Shwapno')!.id,
        description: 'Groceries',
        idempotency_key: randomUUID(),
      });
      expect(expense.isError).toBeFalsy();
      expect(expense.structuredContent).toMatchObject({
        recorded: true,
        already_recorded: false,
        transaction: {
          type: 'expense',
          status: 'posted',
          date: today,
          amount: { minor: '150050', formatted: '৳1,500.50' },
          account: 'City Bank',
          category: groceries.name,
          payee: 'Shwapno',
        },
        view_url: `${ORIGIN}/transactions`,
      });
      const ok = (r: { isError?: boolean; structuredContent?: Structured }) => {
        expect(r.isError, JSON.stringify(r.structuredContent)).toBeFalsy();
        return r;
      };
      ok(
        await call(w.client, 'record_transaction', {
          type: 'income',
          amount: '25000',
          account_id: w.cash.id,
          category_id: salary.id,
          description: 'Tuition fee',
          idempotency_key: randomUUID(),
        }),
      );
      ok(
        await call(w.client, 'record_transaction', {
          type: 'transfer',
          amount: '1000',
          account_id: w.bank.id,
          to_account_id: w.cash.id,
          description: 'ATM withdrawal',
          idempotency_key: randomUUID(),
        }),
      );
      ok(
        await call(w.client, 'record_transaction', {
          type: 'card_payment',
          amount: '50',
          account_id: w.bank.id,
          to_account_id: w.card.id,
          description: 'Card bill',
          idempotency_key: randomUUID(),
        }),
      );

      // Exact poisha, through the real ledger.
      const after = await balances(w.u);
      expect(BigInt(after['City Bank']!)).toBe(
        BigInt(before['City Bank']!) - 150050n - 100000n - 5000n,
      );
      expect(BigInt(after['Wallet cash']!)).toBe(
        BigInt(before['Wallet cash']!) + 2500000n + 100000n,
      );
      expect(BigInt(after['Visa card']!)).toBe(BigInt(before['Visa card']!) - 5000n);

      const id = (expense.structuredContent!.transaction as Structured).id as string;
      const detail = (await as(w.u).get(`/transactions/${id}`).expect(200)).body;
      expect(detail).toMatchObject({ source: 'ai', description: 'Groceries' });

      // The log: transaction.created by the client, without amounts or descriptions.
      const created = await h.database.db
        .select()
        .from(auditEvents)
        .where(
          and(
            eq(auditEvents.workspaceId, w.u.workspaceId),
            eq(auditEvents.action, 'transaction.created'),
            eq(auditEvents.actorType, 'client'),
          ),
        );
      expect(created).toHaveLength(4);
      expect(new Set(created.map((a) => (a.metadata as Structured).kind))).toEqual(
        new Set(['expense', 'income', 'transfer', 'card_payment']),
      );
      for (const a of created) {
        expect(a.actorUserId).not.toBeNull();
        expect(a.metadata).toEqual({
          kind: expect.any(String),
          source: 'ai',
          clientId: CLIENT_ID,
        });
      }
      const activity = (await as(w.u).get('/activity?area=ai&limit=100').expect(200)).body
        .events as { action: string; actorType: string }[];
      expect(activity.filter((e) => e.action === 'transaction.created')).toHaveLength(4);
      const [grant] = await h.database.db.select().from(aiGrants).where(eq(aiGrants.id, w.grantId));
      expect(grant!.lastUsedAt).not.toBeNull();
    });

    it('records a retried request once, and refuses a reused key for another request', async () => {
      const w = await writer();
      const expense = w.categories.find((c) => c.kind === 'expense')!;
      const input = {
        type: 'expense',
        amount: '120',
        account_id: w.bank.id,
        category_id: expense.id,
        description: 'Tea',
        idempotency_key: randomUUID(),
      };
      const first = await call(w.client, 'record_transaction', input);
      const again = await call(w.client, 'record_transaction', input);
      expect(again.structuredContent).toMatchObject({ recorded: false, already_recorded: true });
      expect((again.structuredContent!.transaction as Structured).id).toBe(
        (first.structuredContent!.transaction as Structured).id,
      );
      const teas = (await as(w.u).get(`/transactions?from=${today}&to=${today}&q=Tea`).expect(200))
        .body.transactions as unknown[];
      expect(teas).toHaveLength(1);

      const reused = await call(w.client, 'record_transaction', { ...input, amount: '130' });
      expect(reused.structuredContent).toMatchObject({ error: { code: 'VALIDATION_FAILED' } });
    });

    it('refuses amounts and fields the app would refuse, naming the tool’s fields', async () => {
      const w = await writer();
      const expense = w.categories.find((c) => c.kind === 'expense')!;
      const base = {
        type: 'expense',
        account_id: w.bank.id,
        category_id: expense.id,
        description: 'Bad',
      };
      const error = async (args: Record<string, unknown>) => {
        const r = await call(w.client, 'record_transaction', {
          ...base,
          idempotency_key: randomUUID(),
          ...args,
        });
        expect(r.isError).toBe(true);
        return JSON.stringify(r.structuredContent ?? r.content);
      };
      for (const amount of ['10.555', '-5', '0', 'ten', '']) {
        expect(await error({ amount })).toContain('amount');
      }
      expect(await error({ amount: '10', category_id: undefined })).toContain('category_id');
      expect(
        await error({
          type: 'transfer',
          amount: '10',
          to_account_id: w.cash.id,
          category_id: expense.id,
        }),
      ).toContain('category_id: not used for this type');
      await error({ amount: '10', date: addDays(today, 3) });
      const before = await as(w.u).get(`/transactions?from=${today}&to=${today}&q=Bad`);
      expect(before.body.transactions).toEqual([]);
    });

    it('needs the write permission', async () => {
      const s = await seededUser();
      const { accessToken } = await connectAi(h, s.u, 'transactions:read', ['transactions:read']);
      const res = await rawPost(accessToken, 'tools/call', {
        name: 'record_transaction',
        arguments: {
          type: 'expense',
          amount: '10',
          account_id: s.bank.id,
          category_id: s.food.id,
          description: 'No',
          idempotency_key: randomUUID(),
        },
      });
      expect(res.status).toBe(403);
      expect(res.headers.get('www-authenticate')).toMatch(/insufficient_scope.*transactions:write/);
    });

    it('cannot record into another workspace', async () => {
      const a = await seededUser();
      const w = await writer();
      const before = await balances(a.u);
      const res = await call(w.client, 'record_transaction', {
        type: 'expense',
        amount: '10',
        account_id: a.bank.id,
        category_id: a.food.id,
        description: 'Not yours',
        idempotency_key: randomUUID(),
      });
      expect(res.isError).toBe(true);
      const moved = await call(w.client, 'record_transaction', {
        type: 'transfer',
        amount: '10',
        account_id: w.bank.id,
        to_account_id: a.bank.id,
        description: 'Not yours',
        idempotency_key: randomUUID(),
      });
      expect(moved.isError).toBe(true);
      expect(await balances(a.u)).toEqual(before);
      for (const u of [a.u, w.u]) {
        const list = await as(u).get(`/transactions?from=${today}&to=${today}&q=Not yours`);
        expect(list.body.transactions).toEqual([]);
      }
    });
  });

  describe('connected applications (P6-05)', () => {
    const WRITE = ['accounts:read', 'transactions:read', 'transactions:write'];
    const grantAudits = (grantId: string) =>
      h.database.db
        .select()
        .from(auditEvents)
        .where(and(eq(auditEvents.targetType, 'ai_grant'), eq(auditEvents.targetId, grantId)));

    it('lists your applications and disconnects one at once, keeping what it recorded', async () => {
      const s = await seededUser();
      const { accessToken, grantId } = await connectAi(h, s.u, WRITE.join(' '), WRITE);
      const client = await mcp(accessToken);
      expect((await call(client, 'list_accounts')).isError).toBeFalsy();
      const recorded = await call(client, 'record_transaction', {
        type: 'expense',
        amount: '250',
        account_id: s.bank.id,
        category_id: s.food.id,
        description: 'Lunch by AI',
        idempotency_key: randomUUID(),
      });
      expect(recorded.isError).toBeFalsy();

      const overview = (await as(s.u).get('/ai-connect').expect(200)).body;
      expect(overview).toMatchObject({ mcpUrl: RESOURCE, enabled: true });
      expect(overview.applications).toHaveLength(1);
      expect(overview.applications[0]).toMatchObject({
        grantId,
        status: 'authorized',
        scopes: WRITE,
        client: { id: CLIENT_ID, verified: false },
        endedAt: null,
        endReason: null,
      });
      expect(overview.applications[0].lastUsedAt).not.toBeNull();
      expect(Date.parse(overview.applications[0].expiresAt)).toBeGreaterThan(Date.now());

      const revoked = (
        await as(s.u).post(`/ai-connect/applications/${grantId}/revoke`, {}).expect(200)
      ).body;
      expect(revoked).toMatchObject({ grantId, status: 'revoked', endReason: 'revoked_by_user' });
      expect(revoked.endedAt).not.toBeNull();

      // The very next call is refused, with the same token.
      expect((await rawPost(accessToken, 'tools/list', {})).status).toBe(401);
      // What it recorded stays.
      const list = await as(s.u).get(`/transactions?from=${today}&to=${today}&q=Lunch by AI`);
      expect(list.body.transactions).toHaveLength(1);
      expect(list.body.transactions[0]).toMatchObject({ source: 'ai', status: 'posted' });

      // Disconnecting again changes nothing and logs nothing new.
      await as(s.u).post(`/ai-connect/applications/${grantId}/revoke`, {}).expect(200);
      const audits = await grantAudits(grantId);
      const revokes = audits.filter((a) => a.action === 'ai_grant.revoked');
      expect(revokes).toHaveLength(1);
      expect(revokes[0]).toMatchObject({ actorType: 'user', actorUserId: expect.any(String) });
      expect(revokes[0]!.metadata).toEqual({ clientId: CLIENT_ID, reason: 'revoked_by_user' });

      // The application's own activity: access changes, tool calls and what it recorded.
      const activity = (
        await as(s.u)
          .get(`/activity?client=${encodeURIComponent(CLIENT_ID)}&limit=50`)
          .expect(200)
      ).body.events as { action: string; actorType: string }[];
      const actions = activity.map((e) => e.action);
      expect(actions).toEqual(
        expect.arrayContaining([
          'ai_grant.created',
          'ai_tool.list_accounts',
          'transaction.created',
          'ai_grant.revoked',
        ]),
      );
      expect(actions).not.toContain('account.created');
      expect(activity.find((e) => e.action === 'transaction.created')!.actorType).toBe('client');
    });

    it('shows a grant unused for its idle period as expired', async () => {
      const u = await onboardedUser(h);
      await setAiConnect(h, u, true);
      const { accessToken, grantId } = await connectAi(h, u, 'accounts:read', ['accounts:read']);
      await h.database.db
        .update(aiGrants)
        .set({ expiresAt: new Date(Date.now() - 1000) })
        .where(eq(aiGrants.id, grantId));
      const [app] = (await as(u).get('/ai-connect').expect(200)).body.applications;
      expect(app).toMatchObject({ grantId, status: 'expired', endReason: 'idle' });
      expect((await rawPost(accessToken, 'tools/list', {})).status).toBe(401);
      const expired = (await grantAudits(grantId)).filter((a) => a.action === 'ai_grant.expired');
      expect(expired).toHaveLength(1);
      expect(expired[0]!.actorType).toBe('system');
    });

    it('keeps the list, and disconnecting, when AI Connect is turned off', async () => {
      const u = await onboardedUser(h);
      await setAiConnect(h, u, true);
      const { grantId } = await connectAi(h, u, 'accounts:read', ['accounts:read']);
      await setAiConnect(h, u, false);
      const overview = (await as(u).get('/ai-connect').expect(200)).body;
      expect(overview.enabled).toBe(false);
      expect(overview.applications).toMatchObject([
        { grantId, status: 'revoked', endReason: 'feature_disabled' },
      ]);
      const again = await as(u).post(`/ai-connect/applications/${grantId}/revoke`, {}).expect(200);
      expect(again.body).toMatchObject({ status: 'revoked', endReason: 'feature_disabled' });
    });

    it('never shows or disconnects another workspace’s application', async () => {
      const a = await onboardedUser(h);
      await setAiConnect(h, a, true);
      const { accessToken, grantId } = await connectAi(h, a, 'accounts:read', ['accounts:read']);
      const b = await onboardedUser(h);

      expect((await as(b).get('/ai-connect').expect(200)).body.applications).toEqual([]);
      await as(b).post(`/ai-connect/applications/${grantId}/revoke`, {}).expect(404);
      // B cannot use A's workspace path at all.
      await h.http
        .get(`/v1/workspaces/${a.workspaceId}/ai-connect`)
        .set('Cookie', b.cookie)
        .expect((res) => expect([403, 404]).toContain(res.status));
      await h.http
        .post(`/v1/workspaces/${a.workspaceId}/ai-connect/applications/${grantId}/revoke`)
        .set('Cookie', b.cookie)
        .set('Origin', ORIGIN)
        .send({})
        .expect((res) => expect([403, 404]).toContain(res.status));
      // Nor read A's application activity.
      const events = (
        await as(b)
          .get(`/activity?client=${encodeURIComponent(CLIENT_ID)}`)
          .expect(200)
      ).body.events;
      expect(events).toEqual([]);
      await as(a).post('/ai-connect/applications/not-a-uuid/revoke', {}).expect(400);

      // A's application still works.
      expect((await as(a).get('/ai-connect').expect(200)).body.applications[0].status).toBe(
        'authorized',
      );
      expect((await rawPost(accessToken, 'tools/list', {})).status).toBe(200);
    });

    it('needs a signed-in member', async () => {
      const a = await onboardedUser(h);
      await h.http.get(`/v1/workspaces/${a.workspaceId}/ai-connect`).expect(401);
    });
  });

  describe('activity and tool explorer (P6-06)', () => {
    type Call = { tool: string; result: string; code: string | null; clientName: string | null };
    const calls = async (u: User, query = '') =>
      (await as(u).get(`/ai-connect/activity?limit=100${query}`).expect(200)).body as {
        calls: Call[];
        nextCursor: string | null;
      };

    it('lists every call with its result, auditing rate limits once a minute', async () => {
      const s = await seededUser();
      const scopes = ['accounts:read', 'transactions:read', 'transactions:write'];
      const { accessToken, grantId } = await connectAi(h, s.u, scopes.join(' '), scopes);
      const client = await mcp(accessToken);
      expect((await call(client, 'list_accounts')).isError).toBeFalsy();
      const bad = await call(client, 'list_transactions', {
        from: today,
        to: today,
        cursor: 'garbage',
      });
      expect(bad.isError).toBe(true);
      const key = randomUUID();
      const record = {
        type: 'expense',
        amount: '99.50',
        account_id: s.bank.id,
        category_id: s.food.id,
        description: 'Tea secret-note',
        idempotency_key: key,
      };
      expect((await call(client, 'record_transaction', record)).isError).toBeFalsy();
      expect((await call(client, 'record_transaction', record)).structuredContent).toMatchObject({
        already_recorded: true,
      });
      limits.grant = 0;
      try {
        for (let i = 0; i < 4; i++) {
          expect((await call(client, 'list_accounts')).structuredContent).toMatchObject({
            error: { code: 'RATE_LIMITED' },
          });
        }
      } finally {
        limits.grant = 60;
      }

      const page = await calls(s.u);
      expect(page.nextCursor).toBeNull();
      expect(page.calls.map(({ tool, result, code }) => [tool, result, code])).toEqual([
        ['list_accounts', 'denied', 'RATE_LIMITED'],
        ['record_transaction', 'succeeded', null],
        ['record_transaction', 'succeeded', null],
        ['list_transactions', 'failed', 'VALIDATION_FAILED'],
        ['list_accounts', 'succeeded', null],
      ]);
      expect(page.calls[0]!.clientName).toBe('Test Client');

      // Filters: by result, and by application.
      expect((await calls(s.u, '&result=denied')).calls).toHaveLength(1);
      expect((await calls(s.u, '&result=failed')).calls).toHaveLength(1);
      expect((await calls(s.u, '&result=succeeded')).calls).toHaveLength(3);
      expect(
        (await calls(s.u, `&client=${encodeURIComponent('https://other.test/c.json')}`)).calls,
      ).toEqual([]);
      // Pages.
      const first = (await as(s.u).get('/ai-connect/activity?limit=2').expect(200)).body;
      expect(first.calls).toHaveLength(2);
      const second = (
        await as(s.u)
          .get(`/ai-connect/activity?limit=2&cursor=${encodeURIComponent(first.nextCursor)}`)
          .expect(200)
      ).body;
      expect(second.calls[0].id).not.toBe(first.calls[1].id);
      await as(s.u).get('/ai-connect/activity?result=maybe').expect(400);

      // Refusals and failures are audited by the application, without arguments or amounts.
      const refusals = await h.database.db
        .select()
        .from(auditEvents)
        .where(
          and(
            eq(auditEvents.targetId, grantId),
            sql`${auditEvents.action} in ('ai_tool.denied', 'ai_tool.failed')`,
          ),
        );
      expect(refusals.map((r) => r.metadata)).toEqual(
        expect.arrayContaining([
          { clientId: CLIENT_ID, tool: 'list_accounts', error: 'RATE_LIMITED' },
          { clientId: CLIENT_ID, tool: 'list_transactions', error: 'VALIDATION_FAILED' },
        ]),
      );
      for (const r of refusals) expect(r.actorType).toBe('client');
      const all = await h.database.db
        .select()
        .from(auditEvents)
        .where(eq(auditEvents.workspaceId, s.u.workspaceId));
      expect(JSON.stringify(all)).not.toContain('secret-note');
      expect(JSON.stringify(all)).not.toContain('garbage');
      expect(JSON.stringify(all)).not.toContain(accessToken);
    });

    it('runs read tools with the application’s own permissions, as you', async () => {
      const s = await seededUser();
      const { accessToken, grantId } = await connectAi(h, s.u, 'accounts:read', ['accounts:read']);
      const client = await mcp(accessToken);
      const viaApp = await call(client, 'list_accounts');
      const [before] = await h.database.db.select().from(aiGrants).where(eq(aiGrants.id, grantId));

      const test = (tool: string, body: object = {}) =>
        as(s.u).post(`/ai-connect/applications/${grantId}/tools/${tool}/test`, body);
      const res = (await test('list_accounts').expect(200)).body;
      expect(res).toEqual({
        tool: 'list_accounts',
        isError: false,
        result: viaApp.structuredContent,
      });
      const archived = (await test('list_accounts', { include_archived: true }).expect(200)).body;
      expect(archived.isError).toBe(false);

      // Audited as you, and not the application's use.
      const tested = await h.database.db
        .select()
        .from(auditEvents)
        .where(and(eq(auditEvents.targetId, grantId), eq(auditEvents.action, 'ai_tool.tested')));
      expect(tested).toHaveLength(2);
      expect(tested[0]).toMatchObject({ actorType: 'user' });
      expect(tested[0]!.metadata).toEqual({
        clientId: CLIENT_ID,
        tool: 'list_accounts',
        result: 'succeeded',
      });
      const [after] = await h.database.db.select().from(aiGrants).where(eq(aiGrants.id, grantId));
      expect(after!.lastUsedAt).toEqual(before!.lastUsedAt);
      expect((await calls(s.u)).calls).toHaveLength(1);

      // Only tools the application may use, only read tools, only valid input.
      expect(
        (await test('list_transactions', { from: today, to: today }).expect(403)).body,
      ).toMatchObject({
        code: 'scope_not_granted',
      });
      expect((await test('record_transaction', {}).expect(400)).body).toMatchObject({
        code: 'tool_not_testable',
      });
      await test('delete_everything').expect(400);
      await test('list_accounts', { include_archived: 'yes' }).expect(400);

      // A disconnected application can't be tried.
      await as(s.u).post(`/ai-connect/applications/${grantId}/revoke`, {}).expect(200);
      expect((await test('list_accounts').expect(409)).body).toMatchObject({
        code: 'application_disconnected',
      });
    });

    it('never shows or runs another workspace’s application', async () => {
      const a = await seededUser();
      const { accessToken, grantId } = await connectAi(h, a.u, 'accounts:read', ['accounts:read']);
      expect((await call(await mcp(accessToken), 'list_accounts')).isError).toBeFalsy();
      const b = await seededUser();

      expect((await calls(b.u)).calls).toEqual([]);
      expect((await calls(b.u, `&client=${encodeURIComponent(CLIENT_ID)}`)).calls).toEqual([]);
      await as(b.u)
        .post(`/ai-connect/applications/${grantId}/tools/list_accounts/test`, {})
        .expect(404);
      await h.http
        .get(`/v1/workspaces/${a.u.workspaceId}/ai-connect/activity`)
        .set('Cookie', b.u.cookie)
        .expect((res) => expect([403, 404]).toContain(res.status));
      await h.http
        .post(
          `/v1/workspaces/${a.u.workspaceId}/ai-connect/applications/${grantId}/tools/list_accounts/test`,
        )
        .set('Cookie', b.u.cookie)
        .set('Origin', ORIGIN)
        .send({})
        .expect((res) => expect([403, 404]).toContain(res.status));
      await h.http.get(`/v1/workspaces/${a.u.workspaceId}/ai-connect/activity`).expect(401);
      await as(a.u)
        .post('/ai-connect/applications/not-a-uuid/tools/list_accounts/test', {})
        .expect(400);

      // A's own view is unaffected.
      expect((await calls(a.u)).calls).toHaveLength(1);
    });
  });
});
