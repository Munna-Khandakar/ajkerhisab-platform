import { openAiClient, publicExchange, supportsBoth } from './openai-cimd.js';

const id = 'https://chatgpt.com/oauth/client.json';
const body = { client_id: id, grant_type: 'authorization_code', code_verifier: 'a'.repeat(43) };
describe('ChatGPT CIMD method selection', () => {
  it('restricts eligible metadata to the two documented URL formats', () => {
    expect(openAiClient(id)).toBe(true);
    expect(openAiClient('https://chatgpt.com/oauth/callback-123_abc/client.json')).toBe(true);
    for (const other of [
      id + '?method=none',
      id + '#foo',
      id.replace('https:', 'http:'),
      id.replace('.com', '.com.example.org'),
      id.replace('oauth', 'other'),
    ])
      expect(openAiClient(other)).toBe(false);
  });
  it('requires validated matching metadata and both methods', () => {
    const doc = {
      client_id: id,
      client_name: 'ChatGPT',
      redirect_uris: ['https://chatgpt.com/connector_platform_oauth_redirect'],
      jwks_uri: 'https://chatgpt.com/oauth/jwks.json',
      token_endpoint_auth_method: 'private_key_jwt',
      token_endpoint_auth_methods_supported: ['private_key_jwt', 'none'],
    };
    expect(supportsBoth(id, doc)).toBe(true);
    expect(supportsBoth(id, { ...doc, client_id: 'https://example.org/client.json' })).toBe(false);
    for (const methods of [
      undefined,
      [],
      ['private_key_jwt'],
      ['none'],
      ['none', 'private_key_jwt', 1],
    ])
      expect(supportsBoth(id, { ...doc, token_endpoint_auth_methods_supported: methods })).toBe(
        false,
      );
  });
  it('never retries supplied authentication material as public PKCE', () => {
    expect(publicExchange(body, id)).toBe(true);
    for (const key of ['client_secret', 'client_assertion', 'client_assertion_type'])
      expect(publicExchange({ ...body, [key]: '' }, id)).toBe(false);
    expect(publicExchange({ ...body, code_verifier: 'too-short' }, id)).toBe(false);
    expect(publicExchange({ ...body, grant_type: 'client_credentials' }, id)).toBe(false);
    expect(publicExchange(body, 'another')).toBe(false);
  });
});
