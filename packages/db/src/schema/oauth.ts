import { sql } from 'drizzle-orm';
import {
  boolean,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { sessions, users } from './auth.js';
import { workspaces } from './workspaces.js';

/*
 * AI Connect authorization server (ADR-0010): tables owned by Better Auth's `jwt`, `mcp`
 * (OAuth provider) and `cimd` plugins. Column property names must match Better Auth's field
 * names; the adapter reads and writes these tables, AjkerHisab code only deletes consents and
 * revokes tokens when an AI grant ends (apps/api/src/modules/ai-connect).
 *
 * Better Auth stores refresh tokens hashed (`storeTokens` default) and access tokens are
 * signed JWTs (rows exist for revocation bookkeeping only).
 */

/** Signing keys for access tokens. Private keys are encrypted with BETTER_AUTH_SECRET. */
export const oauthJwks = pgTable('oauth_jwks', {
  id: uuid().primaryKey().defaultRandom(),
  publicKey: text().notNull(),
  privateKey: text().notNull(),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  expiresAt: timestamp({ withTimezone: true }),
  alg: text(),
  crv: text(),
});

/**
 * OAuth clients. AI applications register through Client ID Metadata Documents: `clientId`
 * is the HTTPS URL of the client's metadata, and name/uri/icon are what the client says about
 * itself (unverified).
 */
export const oauthClients = pgTable(
  'oauth_clients',
  {
    id: uuid().primaryKey().defaultRandom(),
    clientId: text().notNull().unique(),
    clientSecret: text(),
    clientDiscoveryId: text(),
    disabled: boolean(),
    skipConsent: boolean(),
    enableEndSession: boolean(),
    subjectType: text(),
    scopes: text().array(),
    clientCredentialsScopes: text().array(),
    userId: uuid().references(() => users.id, { onDelete: 'cascade' }),
    createdAt: timestamp({ withTimezone: true }),
    updatedAt: timestamp({ withTimezone: true }),
    name: text(),
    uri: text(),
    icon: text(),
    contacts: text().array(),
    tos: text(),
    policy: text(),
    softwareId: text(),
    softwareVersion: text(),
    softwareStatement: text(),
    redirectUris: text().array().notNull(),
    postLogoutRedirectUris: text().array(),
    backchannelLogoutUri: text(),
    backchannelLogoutSessionRequired: boolean(),
    tokenEndpointAuthMethod: text(),
    applicationType: text(),
    jwks: text(),
    jwksUri: text(),
    grantTypes: text().array(),
    responseTypes: text().array(),
    requirePKCE: boolean(),
    dpopBoundAccessTokens: boolean(),
    referenceId: text(),
    metadata: jsonb(),
  },
  (t) => [index('oauth_clients_user_id_idx').on(t.userId)],
);

/** Protected resources (the MCP endpoint), seeded by the `mcp` plugin at startup. */
export const oauthResources = pgTable('oauth_resources', {
  id: uuid().primaryKey().defaultRandom(),
  identifier: text().notNull().unique(),
  name: text().notNull(),
  accessTokenTtl: integer(),
  refreshTokenTtl: integer(),
  signingAlgorithm: text(),
  signingKeyId: text(),
  allowedScopes: text().array(),
  customClaims: jsonb(),
  dpopBoundAccessTokensRequired: boolean(),
  disabled: boolean(),
  createdAt: timestamp({ withTimezone: true }),
  updatedAt: timestamp({ withTimezone: true }),
  policyVersion: integer(),
  metadata: jsonb(),
});

export const oauthClientResources = pgTable(
  'oauth_client_resources',
  {
    id: uuid().primaryKey().defaultRandom(),
    clientId: text()
      .notNull()
      .references(() => oauthClients.clientId, { onDelete: 'cascade' }),
    resourceId: text()
      .notNull()
      .references(() => oauthResources.identifier, { onDelete: 'cascade' }),
    metadata: jsonb(),
    createdAt: timestamp({ withTimezone: true }),
  },
  (t) => [
    index('oauth_client_resources_client_id_idx').on(t.clientId),
    index('oauth_client_resources_resource_id_idx').on(t.resourceId),
  ],
);

/** Fresh builders per table: Drizzle column builders must not be shared. */
const tokenColumns = () => ({
  clientId: text()
    .notNull()
    .references(() => oauthClients.clientId, { onDelete: 'cascade' }),
  sessionId: uuid().references(() => sessions.id, { onDelete: 'set null' }),
  /** Consent reference: the AjkerHisab workspace the grant is for. */
  referenceId: text(),
  authorizationCodeId: text(),
  resources: text().array(),
  requestedUserInfoClaims: text().array(),
  expiresAt: timestamp({ withTimezone: true }),
  createdAt: timestamp({ withTimezone: true }),
  revoked: timestamp({ withTimezone: true }),
  confirmation: jsonb(),
  scopes: text().array().notNull(),
});

export const oauthRefreshTokens = pgTable(
  'oauth_refresh_tokens',
  {
    id: uuid().primaryKey().defaultRandom(),
    token: text().notNull().unique(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    ...tokenColumns(),
    rotatedAt: timestamp({ withTimezone: true }),
    rotationReplayResponse: text(),
    rotationReplayExpiresAt: timestamp({ withTimezone: true }),
    authTime: timestamp({ withTimezone: true }),
  },
  (t) => [
    index('oauth_refresh_tokens_client_id_idx').on(t.clientId),
    index('oauth_refresh_tokens_session_id_idx').on(t.sessionId),
    index('oauth_refresh_tokens_user_id_idx').on(t.userId),
    index('oauth_refresh_tokens_authorization_code_id_idx').on(t.authorizationCodeId),
  ],
);

export const oauthAccessTokens = pgTable(
  'oauth_access_tokens',
  {
    id: uuid().primaryKey().defaultRandom(),
    token: text().unique(),
    userId: uuid().references(() => users.id, { onDelete: 'cascade' }),
    ...tokenColumns(),
    refreshId: uuid().references(() => oauthRefreshTokens.id, { onDelete: 'cascade' }),
  },
  (t) => [
    index('oauth_access_tokens_client_id_idx').on(t.clientId),
    index('oauth_access_tokens_session_id_idx').on(t.sessionId),
    index('oauth_access_tokens_user_id_idx').on(t.userId),
    index('oauth_access_tokens_refresh_id_idx').on(t.refreshId),
    index('oauth_access_tokens_authorization_code_id_idx').on(t.authorizationCodeId),
  ],
);

/** Remembered consent per (user, client, workspace). Deleted when the AI grant ends. */
export const oauthConsents = pgTable(
  'oauth_consents',
  {
    id: uuid().primaryKey().defaultRandom(),
    clientId: text()
      .notNull()
      .references(() => oauthClients.clientId, { onDelete: 'cascade' }),
    userId: uuid().references(() => users.id, { onDelete: 'cascade' }),
    referenceId: text(),
    resources: text().array(),
    requestedUserInfoClaims: text().array(),
    scopes: text().array().notNull(),
    createdAt: timestamp({ withTimezone: true }),
    updatedAt: timestamp({ withTimezone: true }),
  },
  (t) => [
    index('oauth_consents_client_id_idx').on(t.clientId),
    index('oauth_consents_user_id_idx').on(t.userId),
  ],
);

/** Replay protection for private_key_jwt client assertions (unused by public AI clients). */
export const oauthClientAssertions = pgTable('oauth_client_assertions', {
  id: uuid().primaryKey(),
  expiresAt: timestamp({ withTimezone: true }).notNull(),
});

export const aiGrantStatus = pgEnum('ai_grant_status', ['authorized', 'revoked', 'expired']);

/**
 * An AjkerHisab AI Connect grant (MCP.md §4, FR-AI-006): what a user allowed one AI
 * application to do in one workspace. Checked on every MCP request, so revocation and
 * expiry take effect immediately. Created only from the consent screen; never from login.
 */
export const aiGrants = pgTable(
  'ai_grants',
  {
    id: uuid().primaryKey().defaultRandom(),
    workspaceId: uuid()
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    clientId: text()
      .notNull()
      .references(() => oauthClients.clientId, { onDelete: 'cascade' }),
    /** What the client called itself at consent time (unverified), for display. */
    clientName: text(),
    scopes: text().array().notNull(),
    status: aiGrantStatus().notNull().default('authorized'),
    /** Slides forward with use: the grant expires after a period without successful use. */
    expiresAt: timestamp({ withTimezone: true }).notNull(),
    lastUsedAt: timestamp({ withTimezone: true }),
    /** Set when status leaves `authorized`. */
    endedAt: timestamp({ withTimezone: true }),
    /** revoked_by_user | feature_disabled | idle | account_deleted */
    endReason: text(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    // At most one active grant per user, client and workspace; a new consent updates it.
    uniqueIndex('ai_grants_one_active')
      .on(t.workspaceId, t.userId, t.clientId)
      .where(sql`${t.status} = 'authorized'`),
    index('ai_grants_workspace_status_idx').on(t.workspaceId, t.status),
    index('ai_grants_user_client_idx').on(t.userId, t.clientId),
  ],
);

export type AiGrantRow = typeof aiGrants.$inferSelect;
