import { HttpException, Inject, Injectable } from '@nestjs/common';
import type { McpContext } from '@nestjs/mcp';
import {
  AI_TOOL_CALLS_PER_MINUTE,
  type AiTool,
  type AiToolErrorCode,
  type ToolMoney,
} from '@ajkerhisab/contracts';
import { formatMoney, money, type CurrencyCode } from '@ajkerhisab/money';
import { AuditService } from '../audit/audit.service.js';
import { AiConnectService } from '../ai-connect/ai-connect.service.js';
import { FeaturesService } from '../features/features.service.js';
import { can, type Permission } from '../workspaces/permissions.js';
import { WorkspacesService } from '../workspaces/workspaces.service.js';
import { WindowRateLimiter } from './rate-limiter.js';

export const AI_TOOL_LIMITS = Symbol('AI_TOOL_LIMITS');
export type AiToolLimits = { grant: number; user: number };
export const DEFAULT_AI_TOOL_LIMITS: AiToolLimits = { ...AI_TOOL_CALLS_PER_MINUTE };

/** Finance data the read tools return lives behind this feature, as in REST. */
const FINANCE_FEATURE = 'personal-finance';

/** Who is calling, from the verified token (`authInfo.extra`, set by the MCP verifier). */
export interface AiCaller {
  grantId: string;
  userId: string;
  workspaceId: string;
  clientId: string;
}

export interface ToolResult {
  [key: string]: unknown;
  content: { type: 'text'; text: string }[];
  structuredContent?: Record<string, unknown>;
  isError?: boolean;
}

export function callerOf(ctx: McpContext): AiCaller | null {
  const extra = ctx.authInfo?.extra;
  const pick = (k: string) => (typeof extra?.[k] === 'string' ? (extra[k] as string) : null);
  const grantId = pick('grantId');
  const userId = pick('userId');
  const workspaceId = pick('workspaceId');
  const clientId = ctx.authInfo?.clientId ?? null;
  return grantId && userId && workspaceId && clientId
    ? { grantId, userId, workspaceId, clientId }
    : null;
}

export function toolError(code: AiToolErrorCode, message: string): ToolResult {
  return {
    isError: true,
    content: [{ type: 'text', text: JSON.stringify({ error: { code, message } }) }],
    structuredContent: { error: { code, message } },
  };
}

/** An amount in a tool result: exact minor units and a display string (MCP.md §6). */
export function toolMoney(minor: string, currency: CurrencyCode = 'BDT'): ToolMoney {
  return { minor, formatted: formatMoney(money(minor, currency)) };
}

/**
 * What every MCP tool call goes through after the token check (which already required an
 * active grant and AI Connect on): rate limits, workspace membership and permission, feature
 * availability, then the tool, its audit record and the grant's last use (MCP.md §4, §9).
 * The workspace always comes from the grant; tools never take one (ADR-0009).
 */
@Injectable()
export class AiToolGate {
  private readonly limiter = new WindowRateLimiter();

  constructor(
    @Inject(AiConnectService) private readonly aiConnect: AiConnectService,
    @Inject(FeaturesService) private readonly features: FeaturesService,
    @Inject(WorkspacesService) private readonly workspaces: WorkspacesService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(AI_TOOL_LIMITS) private readonly limits: AiToolLimits,
  ) {}

  /**
   * `write` tools need `finance.write` and leave their own audit record (with the client as
   * actor) inside the write's transaction, so the gate adds none.
   */
  async run<T extends object>(
    tool: AiTool,
    ctx: McpContext,
    read: (caller: AiCaller) => Promise<T>,
    { write = false }: { write?: boolean } = {},
  ): Promise<ToolResult> {
    const permission: Permission = write ? 'finance.write' : 'finance.read';
    const caller = callerOf(ctx);
    if (!caller) return toolError('GRANT_REVOKED', 'This connection is no longer authorized.');
    const allowed = this.limiter.take([
      [`grant:${caller.grantId}`, this.limits.grant],
      [`user:${caller.userId}`, this.limits.user],
    ]);
    if (!allowed) return toolError('RATE_LIMITED', 'Too many requests. Try again in a minute.');

    const role = await this.workspaces.getRole(caller.workspaceId, caller.userId);
    if (!role || !can(role, permission)) {
      return toolError('GRANT_REVOKED', 'This connection is no longer authorized.');
    }
    if ((await this.features.statusFor(caller.workspaceId, FINANCE_FEATURE)) !== 'enabled') {
      return toolError('FEATURE_UNAVAILABLE', 'Personal Finance is turned off in AjkerHisab.');
    }

    let data: T;
    try {
      data = await read(caller);
    } catch (e) {
      if (!(e instanceof HttpException)) throw e;
      const status = e.getStatus();
      if (status === 404) return toolError('NOT_FOUND', e.message);
      if (status >= 400 && status < 500) return toolError('VALIDATION_FAILED', e.message);
      throw e;
    }

    if (!write) {
      await this.audit.record({
        action: `ai_tool.${tool}`,
        actorType: 'client',
        actorUserId: caller.userId,
        workspaceId: caller.workspaceId,
        targetType: 'ai_grant',
        targetId: caller.grantId,
        metadata: { clientId: caller.clientId },
      });
    }
    await this.aiConnect.recordUse(caller.grantId);
    return {
      content: [{ type: 'text', text: JSON.stringify(data) }],
      structuredContent: data as Record<string, unknown>,
    };
  }
}
