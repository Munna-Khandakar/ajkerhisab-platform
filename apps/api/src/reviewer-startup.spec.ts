import { randomUUID } from 'node:crypto';
import { Logger, type INestApplicationContext } from '@nestjs/common';
import { provisionReviewer } from './modules/auth/provision-reviewer.js';
import { provisionAtStartup } from './reviewer-startup.js';

vi.mock('./modules/auth/provision-reviewer.js', () => ({ provisionReviewer: vi.fn() }));
const app = {} as INestApplicationContext;
const prod = { NODE_ENV: 'production', REVIEWER_LOGIN_ENABLED: 'true' };
const secret = randomUUID();
describe('reviewer startup', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.clearAllMocks();
  });
  it('skips absent secrets and disabled login', async () => {
    await provisionAtStartup(app, { ...prod }, true);
    const env = { ...prod, REVIEWER_LOGIN_ENABLED: 'false', REVIEWER_PASSWORD: secret };
    await provisionAtStartup(app, env, true);
    expect(env.REVIEWER_PASSWORD).toBeUndefined();
    expect(provisionReviewer).not.toHaveBeenCalled();
  });
  it('refuses invalid secrets, production outside Docker, production CI and remote dev databases', async () => {
    const error = vi.spyOn(Logger, 'error').mockImplementation(() => {});
    await provisionAtStartup(app, { ...prod, REVIEWER_PASSWORD: 'short' }, true);
    await provisionAtStartup(app, { ...prod, REVIEWER_PASSWORD: secret }, false);
    await provisionAtStartup(app, { ...prod, CI: 'true', REVIEWER_PASSWORD: secret }, true);
    await provisionAtStartup(
      app,
      {
        ...prod,
        NODE_ENV: 'development',
        DATABASE_URL: 'postgres://remote/db',
        REVIEWER_PASSWORD: secret,
      },
      true,
    );
    expect(error).toHaveBeenCalledTimes(4);
    expect(provisionReviewer).not.toHaveBeenCalled();
  });
  it('allows production container setup without CLI flags and sanitizes failures', async () => {
    const error = vi.spyOn(Logger, 'error').mockImplementation(() => {});
    vi.mocked(provisionReviewer).mockRejectedValueOnce(new Error(secret));
    const env = { ...prod, REVIEWER_PASSWORD: secret };
    await expect(provisionAtStartup(app, env, true)).resolves.toBeUndefined();
    expect(env.REVIEWER_PASSWORD).toBeUndefined();
    expect(provisionReviewer).toHaveBeenCalledWith(app, secret, { rotatePassword: 'if-different' });
    expect(error).toHaveBeenCalledOnce();
    expect(JSON.stringify(error.mock.calls)).not.toContain(secret);
  });
});
