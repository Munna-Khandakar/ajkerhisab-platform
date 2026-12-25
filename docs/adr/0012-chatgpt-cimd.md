# 0012: ChatGPT CIMD authentication methods

- **Status:** Accepted for implementation (2026-12-25). Hosted portal validation pending.
- Extends [ADR-0010](0010-ai-connect-mcp-stack.md).

## Context

The submission portal exchanged an authorization code without a signed assertion.
Better Auth 1.7.31 registers the singular metadata preference and drops the additional
methods. This produced `invalid_client` with `signed_client_received_none`. The
[OpenAI authentication guide](https://developers.openai.com/plugins/build/auth)
describes both signed and public PKCE exchanges for the same client ID.

## Decision

Use the exported CIMD discovery extension and existing SSRF-safe metadata fetcher.
Observe the additional methods on the same bounded response and require a validated
document with matching client ID. Limit the exception to the stable ChatGPT client
document and ChatGPT callback-specific documents. Keep the stored registration signed.
Return a request-local public client only for an eligible token exchange. Reject
incomplete or invalid assertions through the normal authentication path. Better Auth
still verifies S256 PKCE, redirect URI, authorization code, scopes and resources.

A public exchange issues a refresh token marked before hashing and persistence.
Changing the marker invalidates the lookup. The marker alone never authorizes access.
Signed and existing unmarked ChatGPT refresh tokens cannot use the unsigned exception.
The provider continues to handle rotation, the 30-second retry window and revocation.
No grant or client migration is needed. Other client registrations are unchanged.

## Default resource for ChatGPT

The [MCP authorization specification](https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization)
requires clients to send the resource on authorization and token requests. The portal
omitted it on both token POSTs. Locally, omitting it throughout the flow produced
opaque tokens that the JWT verifier rejected. [RFC 8707 §2](https://www.rfc-editor.org/rfc/rfc8707.html#section-2)
permits the authorization server to select a predefined default.

After successful ChatGPT client discovery, fill an absent authorization resource with the
configured MCP endpoint before Better Auth validates the target and signs consent.
Leave explicit targets and other clients alone. The authorization code and refresh token
inherit the resource. Keep the existing JWT audience and grant checks. Re-test this
ordering on provider upgrades.

## Operations

Deploy the API through the normal release flow. Retry Connect in the same portal draft.
Check for a successful token POST, discovery of eight tools and a successful read in the
existing custom connection. Keep sanitized diagnostics until both workflows are verified.
After verification, move routine success events to debug and retain sanitized failures.

Rolling back the API restores the singular preference. Unsigned clients may need to
reconnect after a rollback. Do not reset grants or delete financial records. Revisit this
adapter when Better Auth supports the plural field natively.
