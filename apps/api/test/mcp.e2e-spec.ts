import { randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { aiReadTools, type Category } from '@ajkerhisab/contracts';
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
    expect(tools.map((t) => t.name).sort()).toEqual([...aiReadTools].sort());
    expect(tools.every((t) => t.annotations?.readOnlyHint === true)).toBe(true);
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
      new Set(aiReadTools.map((t) => `ai_tool.${t}`)),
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
});
