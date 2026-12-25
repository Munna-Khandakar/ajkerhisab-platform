import { z } from 'zod';

/**
 * AI Connect (Phase 6, MCP.md §4–5, FR-AI-002): the scopes an AI application can request
 * and the consent screen's requests. External AI applications connect over MCP with OAuth;
 * a grant is created only when the user approves on the consent screen.
 */

/** Granular scopes (MCP.md §5). Every MCP tool requires exactly one of them. */
export const aiScopes = [
  'accounts:read',
  'transactions:read',
  'summary:read',
  'budgets:read',
  'goals:read',
  'bills:read',
  'transactions:write',
] as const;
export const aiScopeSchema = z.enum(aiScopes);
export type AiScope = z.infer<typeof aiScopeSchema>;

/**
 * Lifetimes (decided 2026-12-23): access tokens are short and refreshed automatically by the
 * client; a grant expires after this long without successful use.
 */
export const AI_ACCESS_TOKEN_SECONDS = 15 * 60;
export const AI_GRANT_IDLE_DAYS = 90;

/** The consent page's query, as the authorization server redirected it. */
export const aiConsentContextQuerySchema = z.object({
  client_id: z.string().min(1).max(2048),
  scope: z.string().max(1000).default(''),
});
export type AiConsentContextQuery = z.infer<typeof aiConsentContextQuerySchema>;

export interface AiConsentClient {
  /** For Client ID Metadata Documents, the HTTPS URL of the client's metadata. */
  id: string;
  /** What the client calls itself. Not verified by AjkerHisab. */
  name: string | null;
  uri: string | null;
  /** Hosts the authorization result can be sent to. */
  redirectHosts: string[];
  /** Always false in V1: AjkerHisab verifies no AI application's identity. */
  verified: boolean;
}

/** Everything the consent screen shows (GET /v1/ai-connect/consent). */
export interface AiConsentContext {
  client: AiConsentClient;
  /** Requested scopes AjkerHisab knows, in catalog order. */
  requestedScopes: AiScope[];
  /** Workspace the grant would be for (V1: your personal workspace), or null before onboarding. */
  workspace: { id: string; name: string } | null;
  /** AI Connect must be turned on in that workspace before an application can connect. */
  aiConnectEnabled: boolean;
  /** Scopes of the application's current active grant there, if any. */
  currentScopes: AiScope[] | null;
}

const oauthQuerySchema = z.string().min(1).max(8192);

/** Approve (POST /v1/workspaces/:workspaceId/ai-connect/consent/approve). */
export const aiConsentApproveSchema = z.object({
  /** The consent page's signed query string, unchanged. */
  oauthQuery: oauthQuerySchema,
  /** The permissions the user kept: at least one, each once. */
  scopes: z
    .array(aiScopeSchema)
    .min(1, 'Choose at least one permission, or deny access.')
    .max(aiScopes.length)
    .refine((v) => new Set(v).size === v.length, 'Each permission can be chosen once.'),
});
export type AiConsentApprove = z.infer<typeof aiConsentApproveSchema>;

/** Deny (POST /v1/ai-connect/consent/deny). Works whether or not AI Connect is on. */
export const aiConsentDenySchema = z.object({ oauthQuery: oauthQuerySchema });
export type AiConsentDeny = z.infer<typeof aiConsentDenySchema>;

export interface AiConsentResult {
  /** Where the browser goes next: back to the application, with a code or `access_denied`. */
  redirectUrl: string;
  /** The grant created or updated by an approval. */
  grantId: string | null;
}

/** A grant's state (FR-AI-006). Authorization status, not whether the application is online. */
export const aiGrantStatuses = ['authorized', 'revoked', 'expired'] as const;
export type AiGrantStatus = (typeof aiGrantStatuses)[number];

/** Why a grant stopped working. */
export const aiGrantEndReasons = [
  'revoked_by_user',
  'feature_disabled',
  'idle',
  'account_deleted',
] as const;
export type AiGrantEndReason = (typeof aiGrantEndReasons)[number];

/** One connected application: a grant you approved, with the client it was approved for. */
export interface AiApplication {
  grantId: string;
  client: AiConsentClient;
  /** What you allowed, in catalog order. Changing them takes a new consent from the application. */
  scopes: AiScope[];
  status: AiGrantStatus;
  connectedAt: string;
  /** Last successful tool call. Not an "online" indicator. */
  lastUsedAt: string | null;
  /** When an authorized grant stops working unless used again (it slides forward with use). */
  expiresAt: string;
  endedAt: string | null;
  endReason: AiGrantEndReason | null;
}

/** The AI Connect page (GET /v1/workspaces/:workspaceId/ai-connect). */
export interface AiConnectOverview {
  /** The URL to add in an AI application. */
  mcpUrl: string;
  /** AI Connect must be on for applications to connect or work. */
  enabled: boolean;
  /** Your applications in this workspace: authorized first, then newest first. */
  applications: AiApplication[];
}

/** Most applications listed (ended grants are kept as history). */
export const MAX_LISTED_AI_APPLICATIONS = 100;

/** Additional CIMD field stripped by the current Better Auth metadata parser. */
export const cimdMethodsSchema = z.object({
  token_endpoint_auth_methods_supported: z.array(z.string().min(1)),
});
