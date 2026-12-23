import { randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { ConsoleLogger } from '@nestjs/common';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { aiReadTools, aiWriteTools, type Category } from '@ajkerhisab/contracts';
import { aiGrants, and, auditEvents, eq, featureCatalog, sql } from '@ajkerhisab/db';
import { todayInDhaka } from '../src/common/dates.js';
import { CIMD_FETCH } from '../src/modules/auth/auth.tokens.js';
import { CLIENT_ID, connectAi, fakeCimd, setAiConnect } from './ai-client.js';
import { bootWith, onboardedUser, ORIGIN, shutdown, type Harness } from './helpers.js';

/*
 * P6-07: the MCP security tests SECURITY.md §12 asks for, against the real OAuth flow and
 * MCP endpoint: tokens (missing, wrong audience, tampered, expired, the wrong kind), grants
 * (revoked, expired, narrowed, account deleted), the tool surface (no edit, reverse or delete),
 * workspaces (no tool picks one), feature kill switches (REST and MCP) and redaction (no token,
 * note or amount in logs or the audit trail). Earlier phases' tests cover the rest: missing
 * scope, rate limits and cross-workspace reads and writes (mcp.e2e-spec.ts), consent and
 * closed Better Auth endpoints (ai-connect.e2e-spec.ts).
 */

const today = todayInDhaka();
const NOTE = 'secret-note-7f3a';
const DESCRIPTION = 'Medicine 4821';

type User = { cookie: string; email: string; workspaceId: string };

describe('MCP security (P6-07)', () => {
  let h: Harness;
  let mcpUrl: URL;
  const clients: Client[] = [];

  beforeAll(async () => {
    h = await bootWith([{ provide: CIMD_FETCH, useValue: fakeCimd }]);
    const server = h.app.getHttpServer();
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    mcpUrl = new URL(`http://127.0.0.1:${(server.address() as AddressInfo).port}/mcp`);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });
  afterAll(async () => {
    await Promise.all(clients.map((c) => c.close().catch(() => undefined)));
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

  /** A raw JSON-RPC POST, for status codes the SDK client hides. */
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

  type RpcBody = {
    error?: unknown;
    result?: { isError?: boolean; structuredContent?: Record<string, unknown> };
  };
  /** A tools/call; the answer may come as JSON or as one server-sent event. */
  const callTool = async (token: string, name: string, args: object = {}) => {
    const res = await rawPost(token, 'tools/call', { name, arguments: args });
    const text = await res.text();
    const json = text.startsWith('{')
      ? text
      : text
          .split('\n')
          .filter((l) => l.startsWith('data:'))
          .map((l) => l.slice(5).trim())
          .join('');
    return { status: res.status, body: (res.status === 200 ? JSON.parse(json) : {}) as RpcBody };
  };

  async function mcp(token: string) {
    const client = new Client({ name: 'security-test', version: '0.0.0' });
    await client.connect(
      new StreamableHTTPClientTransport(mcpUrl, {
        requestInit: { headers: { Authorization: `Bearer ${token}` } },
      }),
    );
    clients.push(client);
    return client;
  }

  /** A user with AI Connect on, a bank account and one expense with a note. */
  async function user() {
    const u: User = await onboardedUser(h);
    await setAiConnect(h, u, true);
    const bank = (
      await as(u)
        .post('/accounts', {
          name: 'City Bank',
          type: 'bank',
          openingBalance: '500000',
          openingDate: '2025-01-01',
        })
        .expect(201)
    ).body as { id: string };
    const cats = (await as(u).get('/categories').expect(200)).body.categories as Category[];
    const food = cats.find((c) => c.kind === 'expense' && !c.parentId)!;
    await as(u)
      .post('/transactions', {
        kind: 'expense',
        amount: '48210',
        date: today,
        accountId: bank.id,
        categoryId: food.id,
        description: DESCRIPTION,
        note: NOTE,
      })
      .expect(201);
    return { u, bank, food };
  }

  const transactionCount = async (workspaceId: string) => {
    const { rows } = await h.database.db.execute<{ n: string }>(
      sql`select count(*)::text as n from journal_entries where workspace_id = ${workspaceId}::uuid`,
    );
    return Number(rows[0]!.n);
  };

  /** base64url JSON part of a JWT. */
  const part = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const decode = (s: string) => JSON.parse(Buffer.from(s, 'base64url').toString()) as object;

  describe('tokens', () => {
    it('refuses a token issued for another audience', async () => {
      const { u } = await user();
      const { accessToken } = await connectAi(h, u, 'accounts:read', ['accounts:read'], {
        resource: false,
      });
      expect((await rawPost(accessToken, 'tools/list', {})).status).toBe(401);
      expect((await callTool(accessToken, 'list_accounts')).status).toBe(401);
    });

    it('refuses a token whose claims or signature were changed', async () => {
      const { u } = await user();
      const { accessToken } = await connectAi(h, u, 'accounts:read', ['accounts:read']);
      expect((await rawPost(accessToken, 'tools/list', {})).status).toBe(200);
      const [header, payload, signature] = accessToken.split('.') as [string, string, string];

      // More scope, signature kept.
      const claims = decode(payload) as Record<string, unknown>;
      const widened = part({
        ...claims,
        scope: 'accounts:read transactions:read transactions:write',
      });
      expect((await rawPost(`${header}.${widened}.${signature}`, 'tools/list', {})).status).toBe(
        401,
      );
      // Another subject, signature kept.
      const other = part({ ...claims, sub: randomUUID() });
      expect((await rawPost(`${header}.${other}.${signature}`, 'tools/list', {})).status).toBe(401);
      // No signature at all.
      const none = part({ alg: 'none', typ: 'JWT' });
      expect((await rawPost(`${none}.${payload}.`, 'tools/list', {})).status).toBe(401);
      // A broken signature. Change a character in the middle: the last base64url character
      // carries only 2 bits, so changing it can leave the decoded signature the same.
      const i = Math.floor(signature.length / 2);
      const flipped =
        signature.slice(0, i) + (signature[i] === 'A' ? 'B' : 'A') + signature.slice(i + 1);
      expect(Buffer.from(flipped, 'base64url')).not.toEqual(Buffer.from(signature, 'base64url'));
      expect((await rawPost(`${header}.${payload}.${flipped}`, 'tools/list', {})).status).toBe(401);
    });

    it('refuses an access token after its 15 minutes', async () => {
      const { u } = await user();
      const { accessToken } = await connectAi(h, u, 'accounts:read', ['accounts:read']);
      expect((await rawPost(accessToken, 'tools/list', {})).status).toBe(200);
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(Date.now() + 16 * 60_000);
      expect((await rawPost(accessToken, 'tools/list', {})).status).toBe(401);
    });

    it('accepts only an access token as the bearer', async () => {
      const { u } = await user();
      const { refreshToken } = await connectAi(h, u, 'accounts:read offline_access', [
        'accounts:read',
      ]);
      expect(refreshToken).toBeTruthy();
      expect((await rawPost(refreshToken!, 'tools/list', {})).status).toBe(401);
      // Nor a session token taken from the browser cookie.
      const session = decodeURIComponent(/ajkerhisab\.session_token=([^;]+)/.exec(u.cookie)![1]!);
      expect((await rawPost(session, 'tools/list', {})).status).toBe(401);
    });
  });

  describe('grants', () => {
    it('a disconnected application can neither call nor refresh', async () => {
      const { u } = await user();
      const { accessToken, refreshToken, grantId } = await connectAi(
        h,
        u,
        'accounts:read offline_access',
        ['accounts:read'],
      );
      await as(u).post(`/ai-connect/applications/${grantId}/revoke`, {}).expect(200);
      expect((await rawPost(accessToken, 'tools/list', {})).status).toBe(401);
      const refreshed = await h.http.post('/api/auth/oauth2/token').type('form').send({
        grant_type: 'refresh_token',
        refresh_token: refreshToken,
        client_id: CLIENT_ID,
      });
      expect(refreshed.status).toBe(400);
      expect(refreshed.body.access_token).toBeUndefined();
    });

    describe('reconnecting does not revive tokens of the ended grant', () => {
      /** Reconnect a few seconds later: token `iat` has one-second resolution. */
      const reconnectLater = async (u: User) => {
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(Date.now() + 2_000);
        return connectAi(h, u, 'accounts:read', ['accounts:read']);
      };
      const expectOnlyNewTokenWorks = async (oldToken: string, newToken: string) => {
        expect((await rawPost(oldToken, 'tools/list', {})).status).toBe(401);
        expect((await rawPost(newToken, 'tools/list', {})).status).toBe(200);
      };

      it('after a disconnect', async () => {
        const { u } = await user();
        const old = await connectAi(h, u, 'accounts:read', ['accounts:read']);
        await as(u).post(`/ai-connect/applications/${old.grantId}/revoke`, {}).expect(200);
        const again = await reconnectLater(u);
        expect(again.grantId).not.toBe(old.grantId);
        await expectOnlyNewTokenWorks(old.accessToken, again.accessToken);
      });

      it('after the grant expired unused', async () => {
        const { u } = await user();
        const old = await connectAi(h, u, 'accounts:read', ['accounts:read']);
        await h.database.db
          .update(aiGrants)
          .set({ expiresAt: sql`now() - interval '1 minute'` })
          .where(eq(aiGrants.id, old.grantId));
        expect((await rawPost(old.accessToken, 'tools/list', {})).status).toBe(401);
        const again = await reconnectLater(u);
        await expectOnlyNewTokenWorks(old.accessToken, again.accessToken);
      });

      it('after AI Connect was switched off and on', async () => {
        const { u } = await user();
        const old = await connectAi(h, u, 'accounts:read', ['accounts:read']);
        await setAiConnect(h, u, false);
        await setAiConnect(h, u, true);
        const again = await reconnectLater(u);
        await expectOnlyNewTokenWorks(old.accessToken, again.accessToken);
      });
    });

    it('an expired grant is refused at the endpoint', async () => {
      const { u } = await user();
      const { accessToken, grantId } = await connectAi(h, u, 'accounts:read', ['accounts:read']);
      await h.database.db
        .update(aiGrants)
        .set({ expiresAt: sql`now() - interval '1 minute'` })
        .where(eq(aiGrants.id, grantId));
      expect((await rawPost(accessToken, 'tools/list', {})).status).toBe(401);
      const [grant] = await h.database.db.select().from(aiGrants).where(eq(aiGrants.id, grantId));
      expect(grant).toMatchObject({ status: 'expired', endReason: 'idle' });
    });

    it('the grant record, not the token, decides the scopes', async () => {
      const { u } = await user();
      const scopes = ['accounts:read', 'transactions:read'];
      const { accessToken, grantId } = await connectAi(h, u, scopes.join(' '), scopes);
      const range = { from: today, to: today };
      expect((await callTool(accessToken, 'list_transactions', range)).status).toBe(200);
      // The grant is narrowed (as a new, smaller consent would): the same token loses the scope.
      await h.database.db
        .update(aiGrants)
        .set({ scopes: ['accounts:read'] })
        .where(eq(aiGrants.id, grantId));
      const res = await rawPost(accessToken, 'tools/call', {
        name: 'list_transactions',
        arguments: range,
      });
      expect(res.status).toBe(403);
      expect(res.headers.get('www-authenticate')).toMatch(/insufficient_scope/);
      expect((await callTool(accessToken, 'list_accounts')).status).toBe(200);
    });

    it('deleting the account ends its applications’ access', async () => {
      const { u } = await user();
      const { accessToken, refreshToken } = await connectAi(h, u, 'accounts:read offline_access', [
        'accounts:read',
      ]);
      expect((await rawPost(accessToken, 'tools/list', {})).status).toBe(200);
      await h.http
        .delete('/v1/me')
        .set('Cookie', u.cookie)
        .set('Origin', ORIGIN)
        .send({ confirmEmail: u.email })
        .expect(204);
      expect((await rawPost(accessToken, 'tools/list', {})).status).toBe(401);
      const refreshed = await h.http.post('/api/auth/oauth2/token').type('form').send({
        grant_type: 'refresh_token',
        refresh_token: refreshToken,
        client_id: CLIENT_ID,
      });
      expect(refreshed.status).toBe(400);
    });
  });

  describe('tool surface', () => {
    it('offers no tool that edits, reverses or deletes', async () => {
      const { u, bank } = await user();
      const all = ['accounts:read', 'transactions:read', 'transactions:write'];
      const { accessToken } = await connectAi(h, u, all.join(' '), all);
      const { tools } = await (await mcp(accessToken)).listTools();
      // Only the known tools; the one that writes only adds.
      const known: string[] = [...aiReadTools, ...aiWriteTools];
      const names = tools.map((t) => t.name);
      expect(
        names.every((n) => known.includes(n)),
        names.join(),
      ).toBe(true);
      expect(names).toEqual(expect.arrayContaining(['list_accounts', 'record_transaction']));
      for (const t of tools) {
        expect(t.annotations?.destructiveHint, t.name).toBe(false);
        expect(t.annotations?.readOnlyHint, t.name).toBe(t.name !== 'record_transaction');
        expect(t.inputSchema.properties ?? {}, t.name).not.toHaveProperty('workspace_id');
      }

      const before = await transactionCount(u.workspaceId);
      const [entry] = (await as(u).get(`/transactions?from=${today}&to=${today}`).expect(200)).body
        .transactions as { id: string }[];
      for (const name of [
        'update_transaction',
        'delete_transaction',
        'reverse_transaction',
        'edit_account',
        'sql',
      ]) {
        const res = await callTool(accessToken, name, { id: entry!.id, account_id: bank.id });
        const failed =
          res.status !== 200 || Boolean(res.body.error) || res.body.result?.isError === true;
        expect(failed, name).toBe(true);
      }
      expect(await transactionCount(u.workspaceId)).toBe(before);
      const still = (await as(u).get(`/transactions?from=${today}&to=${today}`).expect(200)).body
        .transactions as { id: string; status: string }[];
      expect(still.find((t) => t.id === entry!.id)?.status).toBe('posted');
    });

    it('never lets an argument choose the workspace', async () => {
      const a = await user();
      const b = await user();
      const scopes = ['accounts:read', 'transactions:write'];
      const { accessToken } = await connectAi(h, a.u, scopes.join(' '), scopes);
      const bBefore = await transactionCount(b.u.workspaceId);
      const res = await callTool(accessToken, 'record_transaction', {
        type: 'expense',
        amount: '10',
        account_id: a.bank.id,
        category_id: a.food.id,
        description: 'Which workspace',
        idempotency_key: randomUUID(),
        workspace_id: b.u.workspaceId,
        workspaceId: b.u.workspaceId,
      });
      expect(res.status).toBe(200);
      // Either refused or recorded in the grant's own workspace: never in B's.
      expect(await transactionCount(b.u.workspaceId)).toBe(bBefore);
      const inB = await as(b.u).get(`/transactions?from=${today}&to=${today}&q=Which workspace`);
      expect(inB.body.transactions).toEqual([]);
      const accounts = await callTool(accessToken, 'list_accounts', {
        workspace_id: b.u.workspaceId,
      });
      expect(JSON.stringify(accounts.body)).not.toContain(b.bank.id);
    });
  });

  describe('feature kill switches', () => {
    const setCatalog = (key: string, state: typeof featureCatalog.$inferSelect.state) =>
      h.database.db.update(featureCatalog).set({ state }).where(eq(featureCatalog.key, key));

    it('Personal Finance switched off for everyone: REST, MCP and the explorer all refuse', async () => {
      const { u, bank, food } = await user();
      const { accessToken, grantId } = await connectAi(h, u, 'accounts:read', ['accounts:read']);
      const [original] = await h.database.db
        .select({ state: featureCatalog.state })
        .from(featureCatalog)
        .where(eq(featureCatalog.key, 'personal-finance'));
      const before = await transactionCount(u.workspaceId);
      await setCatalog('personal-finance', 'disabled');
      try {
        // Every Personal Finance REST route, Phases 3 to 5 (all behind FeatureGuard), refuses alike.
        const refusal = (await as(u).get('/accounts')).status;
        expect([403, 404]).toContain(refusal);
        for (const path of [
          `/accounts/${bank.id}`,
          `/accounts/${bank.id}/entries`,
          `/accounts/${bank.id}/reconciliations`,
          '/account-groups',
          '/categories',
          '/payees',
          '/tags',
          '/transactions',
          '/transactions/export',
          `/summary?month=${today.slice(0, 7)}`,
          // Phase 4 (Financial planning) routes sit behind the same feature.
          `/budgets?month=${today.slice(0, 7)}`,
          '/goals',
          '/recurring',
          '/bills',
          '/debts',
          `/reports/cashflow?from=${today.slice(0, 7)}&to=${today.slice(0, 7)}`,
          '/dashboard/layout',
          '/dashboard/insights',
          '/notifications',
          // Phase 5: the tax estimate.
          '/tax/income?incomeYear=2026-27',
          '/tax/scenarios',
        ]) {
          expect([path, (await as(u).get(path)).status]).toEqual([path, refusal]);
        }
        const write = await as(u).post('/transactions', {
          kind: 'expense',
          amount: '100',
          date: today,
          accountId: bank.id,
          categoryId: food.id,
          description: 'While switched off',
        });
        expect(write.status).toBe(refusal);
        expect(await transactionCount(u.workspaceId)).toBe(before);
        // A tax scenario write is refused before its body is even read.
        expect((await as(u).post('/tax/scenarios', {})).status).toBe(refusal);
        const res = await callTool(accessToken, 'list_accounts');
        expect(res.body.result).toMatchObject({
          isError: true,
          structuredContent: { error: { code: 'FEATURE_UNAVAILABLE' } },
        });
        const test = await as(u)
          .post(`/ai-connect/applications/${grantId}/tools/list_accounts/test`, {})
          .expect(200);
        expect(test.body).toMatchObject({
          isError: true,
          result: { error: { code: 'FEATURE_UNAVAILABLE' } },
        });
        const denied = await h.database.db
          .select()
          .from(auditEvents)
          .where(and(eq(auditEvents.targetId, grantId), eq(auditEvents.action, 'ai_tool.denied')));
        expect(denied.map((d) => d.metadata)).toEqual([
          { clientId: CLIENT_ID, tool: 'list_accounts', error: 'FEATURE_UNAVAILABLE' },
        ]);
      } finally {
        await setCatalog('personal-finance', original!.state);
      }
      expect((await callTool(accessToken, 'list_accounts')).body.result?.isError).toBeUndefined();
    });

    it('AI Connect switched off for everyone refuses every token at once', async () => {
      const { u } = await user();
      const { accessToken } = await connectAi(h, u, 'accounts:read', ['accounts:read']);
      const [original] = await h.database.db
        .select({ state: featureCatalog.state })
        .from(featureCatalog)
        .where(eq(featureCatalog.key, 'ai-connect'));
      await setCatalog('ai-connect', 'disabled');
      try {
        expect((await rawPost(accessToken, 'tools/list', {})).status).toBe(401);
      } finally {
        await setCatalog('ai-connect', original!.state);
      }
    });
  });

  describe('redaction', () => {
    it('keeps tokens, notes and amounts out of logs, tool results and the audit trail', async () => {
      const written: string[] = [];
      const capture = (chunk: unknown) => {
        written.push(String(chunk));
        return true;
      };
      vi.spyOn(process.stdout, 'write').mockImplementation(capture);
      vi.spyOn(process.stderr, 'write').mockImplementation(capture);
      const logger = new ConsoleLogger({ json: true });
      logger.setLogLevels(['fatal', 'error', 'warn', 'log', 'debug', 'verbose']);
      h.app.useLogger(logger);
      try {
        const { u, bank, food } = await user();
        const scopes = ['accounts:read', 'transactions:read', 'transactions:write'];
        const { accessToken, refreshToken } = await connectAi(
          h,
          u,
          `${scopes.join(' ')} offline_access`,
          scopes,
        );
        const listed = await callTool(accessToken, 'list_transactions', { from: today, to: today });
        const recorded = await callTool(accessToken, 'record_transaction', {
          type: 'expense',
          amount: '7391.83',
          account_id: bank.id,
          category_id: food.id,
          description: 'Pharmacy 9931',
          note: 'ai-note-55c1',
          idempotency_key: randomUUID(),
        });
        expect(recorded.body.result?.isError, JSON.stringify(recorded.body)).toBeUndefined();
        await callTool(accessToken, 'list_transactions', { from: today, to: today, cursor: 'x' });
        await callTool(accessToken, 'record_transaction', { amount: '1.234', note: 'bad-note' });
        await rawPost(`${accessToken}tampered`, 'tools/list', {});

        // Tool results carry the description the user typed, never the note.
        expect(JSON.stringify(listed.body)).toContain(DESCRIPTION);
        expect(JSON.stringify(listed.body)).not.toContain(NOTE);

        const logs = written.join('');
        // The capture is live (signing in logs a line), so an empty log can't pass by accident.
        expect(logs).toContain('Sign-in email sent');
        const audit = JSON.stringify(
          await h.database.db
            .select()
            .from(auditEvents)
            .where(eq(auditEvents.workspaceId, u.workspaceId)),
        );
        for (const [where, text] of [
          ['logs', logs],
          ['audit', audit],
        ] as const) {
          for (const secret of [
            accessToken,
            accessToken.split('.')[2]!,
            refreshToken!,
            NOTE,
            'ai-note-55c1',
            'bad-note',
            'Pharmacy 9931',
            '739183',
            '7391.83',
            '1.234',
          ]) {
            expect(text.includes(secret), `${where} contain ${secret.slice(0, 12)}…`).toBe(false);
          }
        }
      } finally {
        vi.restoreAllMocks();
        h.app.useLogger(new ConsoleLogger({ logLevels: ['error'] }));
      }
    });
  });
});
