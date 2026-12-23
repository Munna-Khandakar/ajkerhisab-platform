import { BadRequestException, NotFoundException } from '@nestjs/common';
import type { McpContext } from '@nestjs/mcp';
import { describe, expect, it, vi } from 'vitest';
import type { AuditService } from '../audit/audit.service.js';
import type { AiConnectService } from '../ai-connect/ai-connect.service.js';
import type { FeaturesService } from '../features/features.service.js';
import type { WorkspacesService } from '../workspaces/workspaces.service.js';
import { AiToolGate, callerOf, toolMoney } from './ai-tool-gate.js';

const caller = { grantId: 'g1', userId: 'u1', workspaceId: 'w1' };
const ctx = (extra: Record<string, unknown> | null = caller, clientId = 'https://c.test') =>
  ({
    authInfo: extra && { token: 't', clientId, scopes: [], expiresAt: 0, extra },
  }) as unknown as McpContext;

function gate(over: { role?: string | null; feature?: string | null; limit?: number } = {}) {
  const deps = {
    aiConnect: { recordUse: vi.fn().mockResolvedValue(undefined) },
    features: {
      statusFor: vi.fn().mockResolvedValue('feature' in over ? over.feature : 'enabled'),
    },
    workspaces: { getRole: vi.fn().mockResolvedValue('role' in over ? over.role : 'owner') },
    audit: { record: vi.fn().mockResolvedValue(undefined) },
  };
  const g = new AiToolGate(
    deps.aiConnect as unknown as AiConnectService,
    deps.features as unknown as FeaturesService,
    deps.workspaces as unknown as WorkspacesService,
    deps.audit as unknown as AuditService,
    { grant: over.limit ?? 60, user: 120 },
  );
  return { g, deps };
}

const refusal = (result: 'denied' | 'failed', code: string, tool = 'list_accounts') => ({
  action: `ai_tool.${result}`,
  actorType: 'client',
  actorUserId: 'u1',
  workspaceId: 'w1',
  targetType: 'ai_grant',
  targetId: 'g1',
  metadata: { clientId: 'https://c.test', tool, error: code },
});

const errorCode = (r: { structuredContent?: Record<string, unknown> }) =>
  (r.structuredContent?.error as { code: string } | undefined)?.code;

describe('AiToolGate', () => {
  it('runs the read in the grant’s workspace, audits it as the client and records use', async () => {
    const { g, deps } = gate();
    const read = vi.fn().mockResolvedValue({ ok: true });
    const res = await g.run('list_accounts', ctx(), read);
    expect(read).toHaveBeenCalledWith({ ...caller, clientId: 'https://c.test' });
    expect(res).toEqual({
      content: [{ type: 'text', text: '{"ok":true}' }],
      structuredContent: { ok: true },
    });
    expect(deps.features.statusFor).toHaveBeenCalledWith('w1', 'personal-finance');
    expect(deps.audit.record).toHaveBeenCalledWith({
      action: 'ai_tool.list_accounts',
      actorType: 'client',
      actorUserId: 'u1',
      workspaceId: 'w1',
      targetType: 'ai_grant',
      targetId: 'g1',
      metadata: { clientId: 'https://c.test' },
    });
    expect(deps.aiConnect.recordUse).toHaveBeenCalledWith('g1');
  });

  it('refuses without a verified caller (not audited: no grant), without membership or permission', async () => {
    const read = vi.fn();
    const none = gate();
    expect(errorCode(await none.g.run('list_accounts', ctx(null), read))).toBe('GRANT_REVOKED');
    expect(none.deps.audit.record).not.toHaveBeenCalled();
    const { g, deps } = gate({ role: null });
    expect(errorCode(await g.run('list_accounts', ctx(), read))).toBe('GRANT_REVOKED');
    expect(read).not.toHaveBeenCalled();
    expect(deps.audit.record).toHaveBeenCalledWith(refusal('denied', 'GRANT_REVOKED'));
    expect(deps.aiConnect.recordUse).not.toHaveBeenCalled();
  });

  it('refuses when Personal Finance is not enabled, and audits the refusal', async () => {
    const { g, deps } = gate({ feature: 'available' });
    const res = await g.run('list_accounts', ctx(), vi.fn());
    expect(res.isError).toBe(true);
    expect(errorCode(res)).toBe('FEATURE_UNAVAILABLE');
    expect(deps.audit.record).toHaveBeenCalledTimes(1);
    expect(deps.audit.record).toHaveBeenCalledWith(refusal('denied', 'FEATURE_UNAVAILABLE'));
  });

  it('maps client errors to stable codes and audits them as failed, without the message', async () => {
    const { g, deps } = gate();
    expect(
      errorCode(
        await g.run('list_transactions', ctx(), () =>
          Promise.reject(new BadRequestException('amount: 12.345')),
        ),
      ),
    ).toBe('VALIDATION_FAILED');
    expect(
      errorCode(
        await g.run('get_goal_status', ctx(), () => Promise.reject(new NotFoundException())),
      ),
    ).toBe('NOT_FOUND');
    expect(deps.audit.record.mock.calls.map(([e]) => e)).toEqual([
      refusal('failed', 'VALIDATION_FAILED', 'list_transactions'),
      refusal('failed', 'NOT_FOUND', 'get_goal_status'),
    ]);
    expect(deps.aiConnect.recordUse).not.toHaveBeenCalled();
  });

  it('audits an unexpected error as a server error and rethrows it', async () => {
    const { g, deps } = gate();
    await expect(
      g.run('get_goal_status', ctx(), () => Promise.reject(new Error('db down'))),
    ).rejects.toThrow('db down');
    expect(deps.audit.record).toHaveBeenCalledWith(
      refusal('failed', 'SERVER_ERROR', 'get_goal_status'),
    );
  });

  it('a failure to audit a refusal does not change the answer', async () => {
    const { g, deps } = gate({ feature: 'available' });
    deps.audit.record.mockRejectedValue(new Error('audit down'));
    expect(errorCode(await g.run('list_accounts', ctx(), vi.fn()))).toBe('FEATURE_UNAVAILABLE');
  });

  it('rate-limits per grant before touching the database, auditing it once a minute', async () => {
    vi.useFakeTimers();
    try {
      const { g, deps } = gate({ limit: 1 });
      await g.run('list_accounts', ctx(), () => Promise.resolve({}));
      for (let i = 0; i < 5; i++) {
        expect(errorCode(await g.run('list_accounts', ctx(), () => Promise.resolve({})))).toBe(
          'RATE_LIMITED',
        );
      }
      expect(deps.workspaces.getRole).toHaveBeenCalledTimes(1);
      const denied = () =>
        deps.audit.record.mock.calls.filter(([e]) => e.action === 'ai_tool.denied');
      expect(denied().map(([e]) => e)).toEqual([refusal('denied', 'RATE_LIMITED')]);
      vi.advanceTimersByTime(60_000);
      await g.run('list_accounts', ctx(), () => Promise.resolve({}));
      await g.run('list_accounts', ctx(), () => Promise.resolve({}));
      expect(denied()).toHaveLength(2);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('AiToolGate write tools', () => {
  it('need finance.write; a new recording audits itself, a retry is audited by the gate', async () => {
    const { g, deps } = gate({ role: 'owner' });
    const audited = (d: { recorded: boolean }) => d.recorded;
    const res = await g.run(
      'record_transaction',
      ctx(),
      () => Promise.resolve({ recorded: true }),
      { write: true, audited },
    );
    expect(res.isError).toBeUndefined();
    expect(deps.audit.record).not.toHaveBeenCalled();
    expect(deps.aiConnect.recordUse).toHaveBeenCalledWith('g1');
    await g.run('record_transaction', ctx(), () => Promise.resolve({ recorded: false }), {
      write: true,
      audited,
    });
    expect(deps.audit.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'ai_tool.record_transaction', actorType: 'client' }),
    );
  });

  it('refuses a role without finance.write', async () => {
    const { g, deps } = gate({ role: 'viewer' });
    const res = await g.run('record_transaction', ctx(), () => Promise.resolve({}), {
      write: true,
    });
    expect(errorCode(res)).toBe('GRANT_REVOKED');
    expect(deps.audit.record).toHaveBeenCalledWith(
      refusal('denied', 'GRANT_REVOKED', 'record_transaction'),
    );
  });
});

describe('AiToolGate.test (tool explorer)', () => {
  const asCaller = { ...caller, clientId: 'https://c.test' };

  it('runs the read as the user: audited as ai_tool.tested, not the grant’s use or limit', async () => {
    const { g, deps } = gate({ limit: 1 });
    const read = vi.fn().mockResolvedValue({ ok: true });
    for (let i = 0; i < 3; i++) {
      expect((await g.test('list_accounts', asCaller, read)).structuredContent).toEqual({
        ok: true,
      });
    }
    expect(read).toHaveBeenCalledWith(asCaller);
    expect(deps.audit.record).toHaveBeenCalledWith({
      action: 'ai_tool.tested',
      actorType: 'user',
      actorUserId: 'u1',
      workspaceId: 'w1',
      targetType: 'ai_grant',
      targetId: 'g1',
      metadata: { clientId: 'https://c.test', tool: 'list_accounts', result: 'succeeded' },
    });
    expect(deps.aiConnect.recordUse).not.toHaveBeenCalled();
    // The grant's own calls are not limited by the explorer's runs.
    expect((await g.run('list_accounts', ctx(), read)).isError).toBeUndefined();
  });

  it('applies the same permission and feature checks', async () => {
    const { g, deps } = gate({ feature: 'disabled' });
    const res = await g.test('get_goal_status', asCaller, vi.fn());
    expect(errorCode(res)).toBe('FEATURE_UNAVAILABLE');
    expect(deps.audit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'ai_tool.tested',
        metadata: {
          clientId: 'https://c.test',
          tool: 'get_goal_status',
          result: 'denied',
          error: 'FEATURE_UNAVAILABLE',
        },
      }),
    );
  });
});

describe('callerOf', () => {
  it('needs grant, user, workspace and client', () => {
    expect(callerOf(ctx())).toEqual({ ...caller, clientId: 'https://c.test' });
    expect(callerOf(ctx({ ...caller, grantId: 7 }))).toBeNull();
    expect(callerOf(ctx(caller, ''))).toBeNull();
  });
});

describe('toolMoney', () => {
  it('keeps exact minor units and formats for display', () => {
    expect(toolMoney('12345678')).toEqual({ minor: '12345678', formatted: '৳1,23,456.78' });
    expect(toolMoney('-5')).toEqual({ minor: '-5', formatted: '−৳0.05' });
  });
});
