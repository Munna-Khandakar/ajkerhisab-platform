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

  it('refuses without a verified caller, without membership or permission', async () => {
    const read = vi.fn();
    expect(errorCode(await gate().g.run('list_accounts', ctx(null), read))).toBe('GRANT_REVOKED');
    expect(errorCode(await gate({ role: null }).g.run('list_accounts', ctx(), read))).toBe(
      'GRANT_REVOKED',
    );
    expect(read).not.toHaveBeenCalled();
  });

  it('refuses when Personal Finance is not enabled', async () => {
    const { g, deps } = gate({ feature: 'available' });
    const res = await g.run('list_accounts', ctx(), vi.fn());
    expect(res.isError).toBe(true);
    expect(errorCode(res)).toBe('FEATURE_UNAVAILABLE');
    expect(deps.audit.record).not.toHaveBeenCalled();
  });

  it('maps client errors to stable codes and does not audit them', async () => {
    const { g, deps } = gate();
    expect(
      errorCode(
        await g.run('list_transactions', ctx(), () => Promise.reject(new BadRequestException())),
      ),
    ).toBe('VALIDATION_FAILED');
    expect(
      errorCode(
        await g.run('get_goal_status', ctx(), () => Promise.reject(new NotFoundException())),
      ),
    ).toBe('NOT_FOUND');
    await expect(
      g.run('get_goal_status', ctx(), () => Promise.reject(new Error('db down'))),
    ).rejects.toThrow('db down');
    expect(deps.audit.record).not.toHaveBeenCalled();
    expect(deps.aiConnect.recordUse).not.toHaveBeenCalled();
  });

  it('rate-limits per grant before touching the database', async () => {
    const { g, deps } = gate({ limit: 1 });
    await g.run('list_accounts', ctx(), () => Promise.resolve({}));
    const res = await g.run('list_accounts', ctx(), () => Promise.resolve({}));
    expect(errorCode(res)).toBe('RATE_LIMITED');
    expect(deps.workspaces.getRole).toHaveBeenCalledTimes(1);
  });
});

describe('AiToolGate write tools', () => {
  it('need finance.write and leave the audit record to the write itself', async () => {
    const { g, deps } = gate({ role: 'owner' });
    const res = await g.run('record_transaction', ctx(), () => Promise.resolve({ ok: 1 }), {
      write: true,
    });
    expect(res.isError).toBeUndefined();
    expect(deps.audit.record).not.toHaveBeenCalled();
    expect(deps.aiConnect.recordUse).toHaveBeenCalledWith('g1');
  });

  it('refuses a role without finance.write', async () => {
    const { g } = gate({ role: 'viewer' });
    const res = await g.run('record_transaction', ctx(), () => Promise.resolve({}), {
      write: true,
    });
    expect(errorCode(res)).toBe('GRANT_REVOKED');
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
