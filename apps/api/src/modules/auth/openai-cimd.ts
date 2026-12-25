import { AsyncLocalStorage } from 'node:async_hooks';
import { createCimdClientDiscovery, validateCimdMetadata } from '@better-auth/cimd';
import type { ClientDiscovery, ClientMetadataResourceFetch } from '@better-auth/oauth-provider';
import { cimdMethodsSchema } from '@ajkerhisab/contracts';
import { generateRandomString } from 'better-auth/crypto';
import { noteResourceDefault } from '../../common/mcp-diagnostics.js';

const profile = 'mcp-2026-07-28';
const publicPrefix = 'oa_pkce_';
const exchange = new AsyncLocalStorage<{ publicClient: boolean }>();
export function runTokenExchange<T>(run: () => T): T {
  return exchange.run({ publicClient: false }, run);
}

// Include the marker BEFORE Better Auth hashes the token. Adding or removing it
// changes the lookup key. Existing unmarked signed tokens still require a signature.
export function generateRefreshToken() {
  return (
    (exchange.getStore()?.publicClient ? publicPrefix : '') + generateRandomString(32, 'A-Z', 'a-z')
  );
}

export function openAiClient(id: string) {
  return /^https:\/\/chatgpt\.com\/oauth\/(?:[A-Za-z0-9_-]+\/)?client\.json$/.test(id);
}

export function publicExchange(body: Record<string, unknown>, id: string) {
  if (
    body.client_id !== id ||
    'client_assertion' in body ||
    'client_assertion_type' in body ||
    'client_secret' in body
  )
    return false;
  if (body.grant_type === 'authorization_code')
    return (
      typeof body.code_verifier === 'string' && /^[a-zA-Z0-9._~-]{43,128}$/.test(body.code_verifier)
    );
  return (
    body.grant_type === 'refresh_token' &&
    typeof body.refresh_token === 'string' &&
    body.refresh_token.startsWith(publicPrefix)
  );
}

export function supportsBoth(id: string, doc: unknown): boolean {
  const parsed = cimdMethodsSchema.safeParse(doc);
  if (!parsed.success) return false;
  const methods = parsed.data.token_endpoint_auth_methods_supported;
  if (!methods.includes('none') || !methods.includes('private_key_jwt')) return false;
  const checked = validateCimdMetadata(id, doc, { metadataProfile: profile });
  return checked.valid && checked.metadata.token_endpoint_auth_method === 'private_key_jwt';
}

const maxMetadataBytes = 5120; // Same limit as @better-auth/cimd 1.7.31.
// Better Auth 1.7.31 strips the plural methods field. Observe the same bounded
// discovery response without changing its contents, fetch policy or registration.
export function openAiDiscovery(
  fetchResource: ClientMetadataResourceFetch,
  resource: string,
): ClientDiscovery {
  const dual = new Set<string>();
  const discovery = createCimdClientDiscovery({
    metadataProfile: profile,
    async fetchClientMetadataResource(input, init) {
      const id = String(input instanceof Request ? input.url : input);
      const res = await fetchResource(input, init);
      if (!openAiClient(id) || res.status === 304) return res;
      dual.delete(id);
      if (res.redirected || res.status !== 200 || !res.body) return res;
      const bytes: Uint8Array[] = [];
      let size = 0;
      const stream = res.body.pipeThrough(
        new TransformStream<Uint8Array, Uint8Array>({
          transform(chunk, controller) {
            size += chunk.length;
            if (size <= maxMetadataBytes) bytes.push(chunk);
            controller.enqueue(chunk);
          },
          flush() {
            if (size > maxMetadataBytes) return;
            try {
              const doc: unknown = JSON.parse(Buffer.concat(bytes).toString('utf8'));
              if (supportsBoth(id, doc)) {
                if (dual.size >= 128) dual.delete(dual.values().next().value!);
                dual.add(id);
              }
            } catch {
              /* The original resolver handles invalid documents. */
            }
          },
        }),
      );
      return new Response(stream, { headers: res.headers });
    },
  });
  return {
    ...discovery,
    async resolve(ctx, id, existing) {
      const client = await discovery.resolve(ctx, id, existing);
      // At discovery Better Auth has parsed the authorization query but has
      // not yet validated resource policy or signed the consent request.
      // RFC 8707 §2 permits a default only when the client omitted resource.
      if (
        client &&
        client.clientId === id &&
        openAiClient(id) &&
        ctx.path === '/oauth2/authorize' &&
        ctx.query?.client_id === id &&
        ctx.query.resource === undefined
      ) {
        ctx.query.resource = resource;
        noteResourceDefault();
      }
      const state = exchange.getStore();
      if (
        !state ||
        !client ||
        client.tokenEndpointAuthMethod !== 'private_key_jwt' ||
        !dual.has(id) ||
        ctx.path !== '/oauth2/token' ||
        ctx.headers?.has('authorization') ||
        !ctx.body ||
        !publicExchange(ctx.body, id)
      )
        return client;
      state.publicClient = true;
      return { ...client, tokenEndpointAuthMethod: 'none', requirePKCE: true };
    },
  };
}
