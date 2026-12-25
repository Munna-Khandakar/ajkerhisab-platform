import { getLocalJwksSource } from '@better-auth/oauth-provider/internal';
import { verifyOAuthQueryParams } from '@better-auth/oauth-provider';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { verifyBearerToken, verifyJwsAccessToken } from 'better-auth/oauth2';
import {
  AI_GRANT_IDLE_DAYS,
  MAX_LISTED_AI_APPLICATIONS,
  aiReadTools,
  aiScopes,
  aiToolCallCodes,
  aiWriteTools,
  type AiActivityQuery,
  type AiApplication,
  type AiConnectOverview,
  type AiConsentClient,
  type AiConsentContext,
  type AiGrantEndReason,
  type AiConsentResult,
  type AiScope,
  type AiTool,
  type AiToolCall,
  type AiToolCallCode,
  type AiToolCallPage,
} from '@ajkerhisab/contracts';
import {
  aiGrants,
  and,
  auditEvents,
  desc,
  eq,
  inArray,
  lt,
  not,
  oauthClients,
  or,
  sql,
  workspaces,
  type AiGrantRow,
  type Database,
  type DatabaseHandle,
  type SQL,
} from '@ajkerhisab/db';
import { APP_ENV } from '../../config/config.module.js';
import type { AppEnv } from '../../config/env.js';
import { AuditService, decodeCursor } from '../audit/audit.service.js';
import { mcpResource, oauthIssuer, type Auth } from '../auth/auth.factory.js';
import { AUTH } from '../auth/auth.tokens.js';
import { DATABASE } from '../database/database.module.js';
import { FeaturesService } from '../features/features.service.js';
import { endGrants, expireIdleGrants, personalWorkspaceId } from './grant-lifecycle.js';
import { rejectAccess, rejectBearer } from '../../common/mcp-diagnostics.js';
import { safeError } from '../../common/safe-error.js';

export const AI_CONNECT_FEATURE = 'ai-connect';
const DAY_MS = 24 * 60 * 60 * 1000;
const known = new Set<string>(aiScopes);
type OauthClientRow = typeof oauthClients.$inferSelect;

/** Requested AjkerHisab scopes in catalog order; OAuth-only scopes (offline_access) dropped. */
export function knownScopes(scope: string | null | undefined): AiScope[] {
  const requested = new Set((scope ?? '').split(' ').filter(Boolean));
  return aiScopes.filter((s) => requested.has(s) && known.has(s));
}

/** Who an MCP request acts for, once its access token and grant check out. */
export interface AiAccess {
  grantId: string;
  userId: string;
  workspaceId: string;
  clientId: string;
  /** Token scopes that the grant still allows (narrowing a grant takes effect at once). */
  scopes: AiScope[];
  /** Access-token expiry, epoch seconds. */
  expiresAt: number;
}

/**
 * AI Connect grants (ADR-0010, MCP.md §4): the consent screen's approve/deny, and the check
 * every MCP request goes through. Better Auth issues and signs tokens; this service decides
 * whether an application may act, from AjkerHisab's own grant record.
 */
@Injectable()
export class AiConnectService {
  private readonly logger = new Logger(AiConnectService.name);

  constructor(
    @Inject(DATABASE) private readonly database: DatabaseHandle,
    @Inject(AUTH) private readonly auth: Auth,
    @Inject(APP_ENV) private readonly env: AppEnv,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(FeaturesService) private readonly features: FeaturesService,
  ) {}

  private get db(): Database {
    return this.database.db;
  }

  /** What the consent screen shows. The client must have started an authorization already. */
  async consentContext(userId: string, clientId: string, scope: string): Promise<AiConsentContext> {
    const [client] = await this.db
      .select()
      .from(oauthClients)
      .where(eq(oauthClients.clientId, clientId))
      .limit(1);
    if (!client || client.disabled) throw new NotFoundException('Unknown application.');
    const workspaceId = await personalWorkspaceId(this.db, userId);
    const [workspace] = workspaceId
      ? await this.db
          .select({ id: workspaces.id, name: workspaces.name })
          .from(workspaces)
          .where(eq(workspaces.id, workspaceId))
      : [];
    const current = workspace ? await this.activeGrant(workspace.id, userId, clientId) : null;
    return {
      client: consentClient(client),
      requestedScopes: knownScopes(scope),
      workspace: workspace ?? null,
      aiConnectEnabled: workspace
        ? (await this.features.statusFor(workspace.id, AI_CONNECT_FEATURE)) === 'enabled'
        : false,
      currentScopes:
        current && current.expiresAt > new Date() ? (current.scopes as AiScope[]) : null,
    };
  }

  /**
   * The AI Connect page (FR-AI-006): the signed-in user's applications in this workspace.
   * Grants past their idle expiry are marked expired first, so the list shows the truth.
   */
  async overview(workspaceId: string, userId: string): Promise<AiConnectOverview> {
    await expireIdleGrants(this.db, userId, (e, tx) => this.audit.record(e, tx));
    const rows = await this.db
      .select({ grant: aiGrants, client: oauthClients })
      .from(aiGrants)
      .innerJoin(oauthClients, eq(oauthClients.clientId, aiGrants.clientId))
      .where(and(eq(aiGrants.workspaceId, workspaceId), eq(aiGrants.userId, userId)))
      .orderBy(sql`${aiGrants.status} = 'authorized' desc`, desc(aiGrants.createdAt))
      .limit(MAX_LISTED_AI_APPLICATIONS);
    return {
      mcpUrl: mcpResource(this.env),
      enabled: (await this.features.statusFor(workspaceId, AI_CONNECT_FEATURE)) === 'enabled',
      applications: rows.map((r) => application(r.grant, r.client)),
    };
  }

  /**
   * Disconnect (FR-AI-007): end the grant now. The application's next call is refused and it
   * must ask for consent again; transactions it already recorded stay. Revoking a grant that
   * has already ended changes nothing. Only your own grants, in this workspace.
   */
  async revoke(
    workspaceId: string,
    userId: string,
    grantId: string,
    requestId: string,
  ): Promise<AiApplication> {
    const find = async () => {
      const [row] = await this.db
        .select({ grant: aiGrants, client: oauthClients })
        .from(aiGrants)
        .innerJoin(oauthClients, eq(oauthClients.clientId, aiGrants.clientId))
        .where(
          and(
            eq(aiGrants.id, grantId),
            eq(aiGrants.workspaceId, workspaceId),
            eq(aiGrants.userId, userId),
          ),
        )
        .limit(1);
      if (!row) throw new NotFoundException('This application is not connected.');
      return row;
    };
    const { grant } = await find();
    if (grant.status === 'authorized') {
      await this.endGrant(grant, 'revoked', 'revoked_by_user', userId, requestId);
    }
    const row = await find();
    return application(row.grant, row.client);
  }

  /**
   * Your applications' tool calls in this workspace, newest first (FR-AI-008): the tool, its
   * result and, when refused or failed, a code. From the audit log, so never arguments,
   * amounts or results. Tool explorer runs are yours, not the application's, and are not here.
   */
  async activity(
    workspaceId: string,
    userId: string,
    query: AiActivityQuery,
  ): Promise<AiToolCallPage> {
    const clientIdOf = sql<string>`${auditEvents.metadata}->>'clientId'`;
    const conditions: SQL[] = [
      eq(auditEvents.workspaceId, workspaceId),
      eq(auditEvents.actorUserId, userId),
      eq(auditEvents.actorType, 'client'),
      or(
        sql`${auditEvents.action} like 'ai\_tool.%'`,
        eq(auditEvents.action, 'transaction.created'),
      )!,
    ];
    if (query.client) conditions.push(sql`${clientIdOf} = ${query.client}`);
    if (query.result === 'succeeded') {
      conditions.push(not(inArray(auditEvents.action, ['ai_tool.denied', 'ai_tool.failed'])));
    } else if (query.result) {
      conditions.push(eq(auditEvents.action, `ai_tool.${query.result}`));
    }
    const after = decodeCursor(query.cursor);
    if (after) {
      conditions.push(
        or(
          lt(auditEvents.occurredAt, after.at),
          and(eq(auditEvents.occurredAt, after.at), lt(auditEvents.id, after.id)),
        )!,
      );
    }
    const rows = await this.db
      .select({
        id: auditEvents.id,
        occurredAt: auditEvents.occurredAt,
        action: auditEvents.action,
        metadata: auditEvents.metadata,
        clientName: oauthClients.name,
      })
      .from(auditEvents)
      .leftJoin(oauthClients, eq(oauthClients.clientId, clientIdOf))
      .where(and(...conditions))
      .orderBy(desc(auditEvents.occurredAt), desc(auditEvents.id))
      .limit(query.limit + 1);
    const last = rows[query.limit - 1];
    return {
      calls: rows.slice(0, query.limit).flatMap((r) => {
        const call = toolCall(r.action, (r.metadata ?? {}) as Record<string, unknown>);
        return call
          ? [
              {
                id: r.id,
                occurredAt: r.occurredAt.toISOString(),
                clientId: String((r.metadata as Record<string, unknown>).clientId ?? ''),
                clientName: r.clientName ?? null,
                ...call,
              },
            ]
          : [];
      }),
      nextCursor:
        rows.length > query.limit && last ? `${last.occurredAt.toISOString()}|${last.id}` : null,
    };
  }

  /**
   * Who a tool explorer run acts as (FR-AI-010): your own grant in this workspace, still
   * authorized, with the tool's scope. A grant left idle too long is expired first, as on the
   * AI Connect page.
   */
  async explorerCaller(
    workspaceId: string,
    userId: string,
    grantId: string,
    scope: AiScope,
  ): Promise<{ grantId: string; userId: string; workspaceId: string; clientId: string }> {
    await expireIdleGrants(this.db, userId, (e, tx) => this.audit.record(e, tx));
    const [grant] = await this.db
      .select()
      .from(aiGrants)
      .where(
        and(
          eq(aiGrants.id, grantId),
          eq(aiGrants.workspaceId, workspaceId),
          eq(aiGrants.userId, userId),
        ),
      )
      .limit(1);
    if (!grant) throw new NotFoundException('This application is not connected.');
    if (grant.status !== 'authorized' || grant.expiresAt <= new Date()) {
      throw new ConflictException({
        code: 'application_disconnected',
        message: 'This application is disconnected. Connect it again to try its tools.',
      });
    }
    if ((await this.features.statusFor(workspaceId, AI_CONNECT_FEATURE)) !== 'enabled') {
      throw new ConflictException({
        code: 'ai_connect_off',
        message: 'AI Connect is turned off.',
      });
    }
    if (!grant.scopes.includes(scope)) {
      throw new ForbiddenException({
        code: 'scope_not_granted',
        message: 'You did not allow this application to use this tool.',
      });
    }
    return { grantId: grant.id, userId, workspaceId, clientId: grant.clientId };
  }

  /**
   * Approve: create or update the grant, then let Better Auth record consent and redirect with
   * an authorization code. Both happen in one transaction: if Better Auth fails, no grant.
   */
  async approve(
    workspaceId: string,
    userId: string,
    oauthQuery: string,
    scopes: AiScope[],
    headers: Headers,
    requestId: string,
  ): Promise<AiConsentResult> {
    const query = await this.verifiedQuery(oauthQuery);
    const clientId = query.get('client_id')!;
    // V1: grants are for the personal workspace, the reference Better Auth stores consent under.
    if ((await personalWorkspaceId(this.db, userId)) !== workspaceId) {
      throw new ForbiddenException('Applications can connect to your personal workspace only.');
    }
    const requested = new Set((query.get('scope') ?? '').split(' ').filter(Boolean));
    if (!scopes.every((s) => requested.has(s))) {
      throw new BadRequestException({
        code: 'scope_not_requested',
        message: 'You can only allow permissions the application asked for.',
      });
    }
    const [client] = await this.db
      .select({ name: oauthClients.name })
      .from(oauthClients)
      .where(eq(oauthClients.clientId, clientId))
      .limit(1);
    if (!client) throw new NotFoundException('Unknown application.');
    // Keep offline_access when asked for, or the application gets no refresh token.
    const granted = requested.has('offline_access') ? [...scopes, 'offline_access'] : scopes;
    const now = new Date();
    const expiresAt = new Date(now.getTime() + AI_GRANT_IDLE_DAYS * DAY_MS);

    return this.db.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(aiGrants)
        .where(activeGrantWhere(workspaceId, userId, clientId))
        .for('update');
      let grant: AiGrantRow;
      if (existing) {
        [grant] = (await tx
          .update(aiGrants)
          .set({ scopes, expiresAt, clientName: client.name })
          .where(eq(aiGrants.id, existing.id))
          .returning()) as [AiGrantRow];
      } else {
        try {
          [grant] = (await tx
            .insert(aiGrants)
            // createdAt from the API's clock, the one that signs tokens (see verifyAccessToken).
            .values({
              workspaceId,
              userId,
              clientId,
              clientName: client.name,
              scopes,
              expiresAt,
              createdAt: now,
            })
            .returning()) as [AiGrantRow];
        } catch (e) {
          if ((e as { cause?: { code?: string } }).cause?.code === '23505') {
            throw new ConflictException('This application was just connected. Try again.');
          }
          throw e;
        }
      }
      await this.audit.record(
        {
          action: existing ? 'ai_grant.updated' : 'ai_grant.created',
          actorUserId: userId,
          workspaceId,
          targetType: 'ai_grant',
          targetId: grant.id,
          metadata: { clientId, scopes },
          requestId,
        },
        tx,
      );
      const redirectUrl = await this.betterAuthConsent(headers, oauthQuery, granted, true);
      return { redirectUrl, grantId: grant.id };
    });
  }

  /** Deny: record it and send the browser back to the application with `access_denied`. */
  async deny(
    userId: string,
    oauthQuery: string,
    headers: Headers,
    requestId: string,
  ): Promise<AiConsentResult> {
    const query = await this.verifiedQuery(oauthQuery);
    await this.audit.record({
      action: 'ai_consent.denied',
      actorUserId: userId,
      workspaceId: await personalWorkspaceId(this.db, userId),
      targetType: 'oauth_client',
      metadata: { clientId: query.get('client_id') },
      requestId,
    });
    const redirectUrl = await this.betterAuthConsent(headers, oauthQuery, [], false);
    return { redirectUrl, grantId: null };
  }

  /**
   * The resource-server check for every MCP request: a valid access token (signature, issuer,
   * audience, expiry) AND an active, unexpired grant, created no later than the token was
   * issued, in a workspace where AI Connect is on.
   * Returns null when the request must get 401. Sign-out does not end AI access (decided
   * 2026-12-23), so the token's session id is ignored.
   */
  async verifyAccessToken(token: string): Promise<AiAccess | null> {
    let claims: Awaited<ReturnType<typeof verifyBearerToken>>;
    let source: ReturnType<typeof getLocalJwksSource>;
    const verifyOptions = { issuer: oauthIssuer(this.env), audience: mcpResource(this.env) };
    try {
      // In-process signing keys: no HTTP request to our own JWKS endpoint.
      const context = (await this.auth.$context) as unknown as Parameters<
        typeof getLocalJwksSource
      >[0];
      source = getLocalJwksSource(context);
      claims = await verifyBearerToken(token, { verifyOptions, ...source });
    } catch (error) {
      const local = source;
      if (!local) return rejectAccess('verification_failed');
      return rejectBearer(error, () => verifyJwsAccessToken(token, { verifyOptions, ...local }));
    }
    const userId = typeof claims.sub === 'string' ? claims.sub : null;
    const clientId =
      typeof claims.client_id === 'string'
        ? claims.client_id
        : typeof claims.azp === 'string'
          ? claims.azp
          : null;
    if (!userId || !clientId || typeof claims.exp !== 'number' || typeof claims.iat !== 'number') {
      return rejectAccess('invalid_claims');
    }
    const workspaceId = await personalWorkspaceId(this.db, userId);
    if (!workspaceId) return rejectAccess('workspace_missing');
    const grant = await this.activeGrant(workspaceId, userId, clientId);
    if (!grant) return rejectAccess('no_active_grant');
    // A token issued before this grant belongs to an earlier, ended one (disconnected, expired
    // or AI Connect switched off) even when the same application reconnected since. `iat` has
    // one-second resolution, so compare whole seconds.
    if (claims.iat < Math.floor(grant.createdAt.getTime() / 1000))
      return rejectAccess('token_predates_grant');
    if (grant.expiresAt <= new Date()) {
      await this.endGrant(grant, 'expired', 'idle', null);
      return rejectAccess('grant_expired');
    }
    if ((await this.features.statusFor(workspaceId, AI_CONNECT_FEATURE)) !== 'enabled')
      return rejectAccess('feature_disabled');
    const allowed = new Set(grant.scopes);
    const tokenScopes = typeof claims.scope === 'string' ? claims.scope.split(' ') : [];
    return {
      grantId: grant.id,
      userId,
      workspaceId,
      clientId,
      scopes: aiScopes.filter((s) => allowed.has(s) && tokenScopes.includes(s)),
      expiresAt: claims.exp,
    };
  }

  /** After a successful MCP call: record use and push the idle expiry forward. */
  async recordUse(grantId: string, now = new Date()): Promise<void> {
    await this.db
      .update(aiGrants)
      .set({ lastUsedAt: now, expiresAt: new Date(now.getTime() + AI_GRANT_IDLE_DAYS * DAY_MS) })
      .where(and(eq(aiGrants.id, grantId), eq(aiGrants.status, 'authorized')));
  }

  /** End one grant (and its consent and tokens), audited. */
  async endGrant(
    grant: AiGrantRow,
    status: 'revoked' | 'expired',
    reason: 'revoked_by_user' | 'idle',
    actorUserId: string | null,
    requestId?: string,
  ): Promise<boolean> {
    return this.db.transaction(async (tx) => {
      const [ended] = await endGrants(tx, [grant], status, reason);
      if (!ended) return false;
      await this.audit.record(
        {
          action: status === 'expired' ? 'ai_grant.expired' : 'ai_grant.revoked',
          actorType: actorUserId ? 'user' : 'system',
          actorUserId,
          workspaceId: ended.workspaceId,
          targetType: 'ai_grant',
          targetId: ended.id,
          metadata: { clientId: ended.clientId, reason },
          requestId,
        },
        tx,
      );
      return true;
    });
  }

  private async activeGrant(workspaceId: string, userId: string, clientId: string) {
    const [grant] = await this.db
      .select()
      .from(aiGrants)
      .where(activeGrantWhere(workspaceId, userId, clientId))
      .limit(1);
    return grant ?? null;
  }

  /** The consent page's query must be the one Better Auth signed (and not expired). */
  private async verifiedQuery(oauthQuery: string): Promise<URLSearchParams> {
    const valid = await verifyOAuthQueryParams(oauthQuery, this.env.BETTER_AUTH_SECRET).catch(
      () => false,
    );
    const query = new URLSearchParams(oauthQuery);
    if (!valid || !query.get('client_id')) {
      throw new BadRequestException({
        code: 'invalid_consent_request',
        message: 'This connection request has expired or is not valid. Start again from the app.',
      });
    }
    return query;
  }

  /** Better Auth's consent endpoint, called server-side (it is disabled for browsers). */
  private async betterAuthConsent(
    headers: Headers,
    oauthQuery: string,
    scopes: string[],
    accept: boolean,
  ): Promise<string> {
    let result: unknown;
    try {
      result = await this.auth.api.oauth2Consent({
        headers,
        body: { accept, oauth_query: oauthQuery, ...(accept ? { scope: scopes.join(' ') } : {}) },
      });
    } catch (e) {
      this.logger.warn(`OAuth consent failed: ${safeError(e).summary}`);
      throw new BadRequestException({
        code: 'invalid_consent_request',
        message: 'This connection request has expired or is not valid. Start again from the app.',
      });
    }
    const url = (result as { url?: unknown } | null)?.url;
    if (typeof url !== 'string') throw new Error('Better Auth consent returned no redirect');
    return url;
  }
}

function consentClient(client: OauthClientRow): AiConsentClient {
  return {
    id: client.clientId,
    name: client.name ?? null,
    uri: client.uri ?? null,
    redirectHosts: [...new Set(client.redirectUris.map((u) => safeHost(u)).filter(isString))],
    verified: false,
  };
}

function application(grant: AiGrantRow, client: OauthClientRow): AiApplication {
  const allowed = new Set(grant.scopes);
  return {
    grantId: grant.id,
    client: consentClient(client),
    scopes: aiScopes.filter((s) => allowed.has(s)),
    status: grant.status,
    connectedAt: grant.createdAt.toISOString(),
    lastUsedAt: grant.lastUsedAt?.toISOString() ?? null,
    expiresAt: grant.expiresAt.toISOString(),
    endedAt: grant.endedAt?.toISOString() ?? null,
    endReason: (grant.endReason as AiGrantEndReason | null) ?? null,
  };
}

const knownTools = new Set<string>([...aiReadTools, ...aiWriteTools]);
const knownCodes = new Set<string>(aiToolCallCodes);

/** An audited tool call as the activity view shows it; null for anything unrecognised. */
export function toolCall(
  action: string,
  metadata: Record<string, unknown>,
): Pick<AiToolCall, 'tool' | 'result' | 'code'> | null {
  if (action === 'transaction.created') {
    return { tool: 'record_transaction', result: 'succeeded', code: null };
  }
  const name = action.startsWith('ai_tool.') ? action.slice('ai_tool.'.length) : null;
  if (name === 'denied' || name === 'failed') {
    const tool = String(metadata.tool ?? '');
    const code = String(metadata.error ?? '');
    if (!knownTools.has(tool)) return null;
    return {
      tool: tool as AiTool,
      result: name,
      code: knownCodes.has(code) ? (code as AiToolCallCode) : null,
    };
  }
  return name && knownTools.has(name)
    ? { tool: name as AiTool, result: 'succeeded', code: null }
    : null;
}

function activeGrantWhere(workspaceId: string, userId: string, clientId: string) {
  return and(
    eq(aiGrants.workspaceId, workspaceId),
    eq(aiGrants.userId, userId),
    eq(aiGrants.clientId, clientId),
    eq(aiGrants.status, 'authorized'),
  );
}

function safeHost(uri: string): string | null {
  try {
    return new URL(uri).host;
  } catch {
    return null;
  }
}

const isString = (v: string | null): v is string => v !== null;
