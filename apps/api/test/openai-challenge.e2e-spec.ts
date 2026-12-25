import { APP_ENV } from '../src/config/config.module.js';
import { parseEnv } from '../src/config/env.js';
import { bootWith, shutdown } from './helpers.js';

const endpoint = '/.well-known/openai-apps-challenge';

describe('OpenAI domain verification', () => {
  it.each([undefined, '', 'demo-AbC_123.x+='])(
    'serves only the configured proof (%#)',
    async (token) => {
      const env = parseEnv({ ...process.env, OPENAI_APPS_CHALLENGE: token });
      const h = await bootWith([{ provide: APP_ENV, useValue: env }]);
      try {
        if (!token) {
          await h.http.get(endpoint).expect(404);
          return;
        }
        await h.http
          .get(endpoint)
          .expect(200)
          .expect('Content-Type', 'text/plain; charset=utf-8')
          .expect('Cache-Control', 'no-store')
          .expect(token);
      } finally {
        await shutdown(h);
      }
    },
  );
});
