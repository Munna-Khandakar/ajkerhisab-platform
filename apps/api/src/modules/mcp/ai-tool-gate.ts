import { HttpException, Inject, Injectable, Logger } from '@nestjs/common';
import type { McpContext } from '@nestjs/mcp';
import {
  AI_TOOL_CALLS_PER_MINUTE,
  type AiReadTool,
  type AiTool,
  type AiToolCallCode,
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
import { safeError } from '../../common/safe-error.js';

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

type Outcome<T> =
  | { ok: true; data: T }
  | {
      ok: false;
      result: 'denied' | 'failed';
      code: AiToolCallCode;
      message: string;
      /** An unexpected error, rethrown after it is audited. */
      error?: unknown;
    };

export interface RunOptions<T> {
  /** Needs `finance.write` instead of `finance.read`. */
  write?: boolean;
  /** True when the tool audited this success itself (inside its write's transaction). */
  audited?: (data: T) => boolean;
}

/**
 * What every MCP tool call goes through after the token check (which already required an
 * active grant and AI Connect on): rate limits, workspace membership and permission, feature
 * availability, then the tool, its audit record and the grant's last use (MCP.md §4, §9).
 * The workspace always comes from the grant; tools never take one (ADR-0009).
 *
 * Every call that names its grant is audited with its result (FR-AI-008): `ai_tool.<tool>`
 * when it succeeded, `ai_tool.denied` or `ai_tool.failed` with the tool and an error code
 * (metadata `error`: the audit log redacts keys named `code`) otherwise.
 * Never arguments, amounts or results. Rate-limited calls are audited at most once a minute
 * per grant.
 */
@Injectable()
export class AiToolGate {
  private readonly logger = new Logger(AiToolGate.name);
  private readonly limiter = new WindowRateLimiter();
  /** One "rate limited" audit record per grant per minute. */
  private readonly rateLimitAudits = new WindowRateLimiter();

  constructor(
    @Inject(AiConnectService) private readonly aiConnect: AiConnectService,
    @Inject(FeaturesService) private readonly features: FeaturesService,
    @Inject(WorkspacesService) private readonly workspaces: WorkspacesService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(AI_TOOL_LIMITS) private readonly limits: AiToolLimits,
  ) {}

  async run<T extends object>(
    tool: AiTool,
    ctx: McpContext,
    read: (caller: AiCaller) => Promise<T>,
    { write = false, audited = () => false }: RunOptions<T> = {},
  ): Promise<ToolResult> {
    const caller = callerOf(ctx);
    if (!caller) return toolError('GRANT_REVOKED', 'This connection is no longer authorized.');
    const allowed = this.limiter.take([
      [`grant:${caller.grantId}`, this.limits.grant],
      [`user:${caller.userId}`, this.limits.user],
    ]);
    if (!allowed) {
      if (this.rateLimitAudits.take([[caller.grantId, 1]])) {
        await this.recordRefusal(tool, caller, 'denied', 'RATE_LIMITED');
      }
      return toolError('RATE_LIMITED', 'Too many requests. Try again in a minute.');
    }

    const outcome = await this.execute(caller, write ? 'finance.write' : 'finance.read', read);
    if (!outcome.ok) {
      await this.recordRefusal(tool, caller, outcome.result, outcome.code);
      if (outcome.error !== undefined) throw outcome.error;
      return toolError(outcome.code as AiToolErrorCode, outcome.message);
    }
    if (!audited(outcome.data)) {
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
    return success(outcome.data);
  }

  /**
   * A tool explorer run (FR-AI-010): the read tool with the grant's workspace and the same
   * permission and feature checks, run by the signed-in user. Audited as `ai_tool.tested` by
   * the user; no rate limit of the grant, and not the grant's use. The caller has already
   * checked the grant is the user's, active, and has the tool's scope.
   */
  async test<T extends object>(
    tool: AiReadTool,
    caller: AiCaller,
    read: (caller: AiCaller) => Promise<T>,
  ): Promise<ToolResult> {
    const outcome = await this.execute(caller, 'finance.read', read);
    await this.audit.record({
      action: 'ai_tool.tested',
      actorType: 'user',
      actorUserId: caller.userId,
      workspaceId: caller.workspaceId,
      targetType: 'ai_grant',
      targetId: caller.grantId,
      metadata: {
        clientId: caller.clientId,
        tool,
        result: outcome.ok ? 'succeeded' : outcome.result,
        ...(!outcome.ok && { error: outcome.code }),
      },
    });
    if (outcome.ok) return success(outcome.data);
    if (outcome.error !== undefined) throw outcome.error;
    return toolError(outcome.code as AiToolErrorCode, outcome.message);
  }

  private async execute<T>(
    caller: AiCaller,
    permission: Permission,
    read: (caller: AiCaller) => Promise<T>,
  ): Promise<Outcome<T>> {
    const role = await this.workspaces.getRole(caller.workspaceId, caller.userId);
    if (!role || !can(role, permission)) {
      return refused('denied', 'GRANT_REVOKED', 'This connection is no longer authorized.');
    }
    if ((await this.features.statusFor(caller.workspaceId, FINANCE_FEATURE)) !== 'enabled') {
      return refused(
        'denied',
        'FEATURE_UNAVAILABLE',
        'Personal Finance is turned off in AjkerHisab.',
      );
    }
    try {
      return { ok: true, data: await read(caller) };
    } catch (e) {
      const status = e instanceof HttpException ? e.getStatus() : 500;
      if (status === 404) return refused('failed', 'NOT_FOUND', (e as Error).message);
      if (status >= 400 && status < 500) {
        return refused('failed', 'VALIDATION_FAILED', (e as Error).message);
      }
      return { ok: false, result: 'failed', code: 'SERVER_ERROR', message: '', error: e };
    }
  }

  /** Audits a refused or failed call; a failure to audit never changes the answer. */
  private async recordRefusal(
    tool: AiTool,
    caller: AiCaller,
    result: 'denied' | 'failed',
    code: AiToolCallCode,
  ) {
    try {
      await this.audit.record({
        action: `ai_tool.${result}`,
        actorType: 'client',
        actorUserId: caller.userId,
        workspaceId: caller.workspaceId,
        targetType: 'ai_grant',
        targetId: caller.grantId,
        metadata: { clientId: caller.clientId, tool, error: code },
      });
    } catch (error) {
      this.logger.error(`Failed to audit ai_tool.${result}: ${safeError(error).summary}`);
    }
  }
}

function refused(
  result: 'denied' | 'failed',
  code: AiToolCallCode,
  message: string,
): Outcome<never> & { ok: false } {
  return { ok: false, result, code, message };
}

function success(data: object): ToolResult {
  return {
    content: [{ type: 'text', text: JSON.stringify(data) }],
    structuredContent: data as Record<string, unknown>,
  };
}
