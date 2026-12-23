import { expect, test, type Page } from '@playwright/test';
import type { AiConsentContext } from '@ajkerhisab/contracts';
import { completeOnboarding, signInWithEmail, uniqueEmail } from './support';

/*
 * AI Connect consent screen (P6-02). The OAuth journey itself (authorize, consent, tokens,
 * grants) runs for real in the API integration tests (apps/api/test/ai-connect.e2e-spec.ts);
 * the e2e API cannot fetch a client's metadata document from the internet. Here the browser's
 * calls to the consent endpoints are answered by the test, to check every screen state and
 * exactly what the page sends.
 */

const CLIENT_ID = 'https://client.example.test/oauth/client.json';
const query = new URLSearchParams({
  response_type: 'code',
  client_id: CLIENT_ID,
  redirect_uri: 'https://client.example.test/callback',
  scope: 'accounts:read transactions:read transactions:write offline_access',
  state: 'xyz',
  code_challenge: 'c'.repeat(43),
  code_challenge_method: 'S256',
  exp: '9999999999',
  sig: 'signature',
}).toString();

const context = (over: Partial<AiConsentContext> = {}): AiConsentContext => ({
  client: {
    id: CLIENT_ID,
    name: 'Test Client',
    uri: 'https://client.example.test',
    redirectHosts: ['client.example.test'],
    verified: false,
  },
  requestedScopes: ['accounts:read', 'transactions:read', 'transactions:write'],
  workspace: { id: '00000000-0000-4000-8000-000000000001', name: 'Rahim’s money' },
  aiConnectEnabled: true,
  currentScopes: null,
  ...over,
});

/** Answer the consent endpoints; returns what the page posted. */
async function stubConsent(page: Page, ctx: AiConsentContext | 404) {
  const posted: { approve?: unknown; deny?: unknown } = {};
  await page.route('**/api/v1/ai-connect/consent?*', (route) =>
    ctx === 404
      ? route.fulfill({ status: 404, json: { statusCode: 404, message: 'Unknown application.' } })
      : route.fulfill({ json: ctx }),
  );
  // Same-origin "application" URL so the test can see where the browser went.
  await page.route('**/api/v1/workspaces/*/ai-connect/consent/approve', async (route) => {
    posted.approve = route.request().postDataJSON();
    await route.fulfill({ json: { redirectUrl: '/dashboard?approved=1', grantId: 'g' } });
  });
  await page.route('**/api/v1/ai-connect/consent/deny', async (route) => {
    posted.deny = route.request().postDataJSON();
    await route.fulfill({ json: { redirectUrl: '/dashboard?denied=1', grantId: null } });
  });
  return posted;
}

test('consent: narrow the permissions, approve, and go back to the application', async ({
  page,
}) => {
  await signInWithEmail(page, uniqueEmail('consent'));
  await completeOnboarding(page);
  const posted = await stubConsent(page, context());
  await page.goto(`/connect/consent?${query}`);

  await expect(
    page.getByRole('heading', { name: 'Test Client wants to connect to your AjkerHisab' }),
  ).toBeVisible();
  await expect(page.getByText('Unverified', { exact: true })).toBeVisible();
  await expect(page.getByText('AjkerHisab hasn’t verified this application.')).toBeVisible();
  await expect(page.getByText('Rahim’s money')).toBeVisible();
  await expect(page.getByText(CLIENT_ID)).toBeVisible();
  // offline_access is OAuth plumbing, not a permission: only the three scopes appear.
  const boxes = page.getByRole('checkbox');
  await expect(boxes).toHaveCount(3);
  for (const box of await boxes.all()) await expect(box).toBeChecked();
  await expect(page.getByText('It can’t edit, reverse or delete any transaction.')).toBeVisible();

  // Nothing ticked: Allow is unavailable (still focusable) and the page says why.
  for (const box of await boxes.all()) await box.uncheck();
  await expect(page.getByRole('button', { name: 'Allow access' })).toHaveAttribute(
    'aria-disabled',
    'true',
  );
  await expect(page.getByText('Choose at least one permission, or deny access.')).toBeVisible();
  expect(posted.approve).toBeUndefined();

  await page.getByRole('checkbox', { name: /See your accounts and balances/ }).check();
  await page.getByRole('button', { name: 'Allow access' }).click();
  await expect(page).toHaveURL(/\/dashboard\?approved=1$/);
  expect(posted.approve).toEqual({ oauthQuery: query, scopes: ['accounts:read'] });
});

test('consent: AI Connect off explains the way forward, and deny still answers', async ({
  page,
}) => {
  await signInWithEmail(page, uniqueEmail('consentoff'));
  await completeOnboarding(page);
  const posted = await stubConsent(page, context({ aiConnectEnabled: false }));
  await page.goto(`/connect/consent?${query}`);

  await expect(page.getByText('AI Connect is turned off')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Open Explore Features' })).toHaveAttribute(
    'href',
    '/features',
  );
  await expect(page.getByRole('checkbox')).toHaveCount(0);
  await page.getByRole('button', { name: 'Deny' }).click();
  await expect(page).toHaveURL(/\/dashboard\?denied=1$/);
  expect(posted.deny).toEqual({ oauthQuery: query });
});

test('consent: an unknown or expired request says to start again', async ({ page }) => {
  await signInWithEmail(page, uniqueEmail('consentbad'));
  await completeOnboarding(page);
  await stubConsent(page, 404);
  await page.goto(`/connect/consent?${query}`);
  await expect(
    page.getByRole('heading', { name: 'This connection request has expired or is not valid.' }),
  ).toBeVisible();
});

test('sign-in continues an application’s authorization afterwards', async ({ page }) => {
  let body: Record<string, string> | undefined;
  await page.route('**/api/auth/sign-in/magic-link', async (route) => {
    body = route.request().postDataJSON() as Record<string, string>;
    await route.fulfill({ json: { status: true } });
  });
  await page.goto(`/sign-in?${query}&ba_iat=1&ba_param=client_id`);
  await expect(page.getByRole('note')).toContainText('An application wants to connect');
  await page.getByLabel('Email address').fill(uniqueEmail('handoff'));
  await page.getByRole('button', { name: 'Continue with email' }).click();
  await expect(page.getByRole('heading', { name: 'Check your email' })).toBeVisible();

  const resume = new URL(body!.callbackURL!, 'http://x');
  expect(resume.pathname).toBe('/api/auth/oauth2/authorize');
  expect(resume.searchParams.get('client_id')).toBe(CLIENT_ID);
  for (const signed of ['sig', 'exp', 'ba_iat', 'ba_param']) {
    expect(resume.searchParams.has(signed)).toBe(false);
  }
  expect(body!.newUserCallbackURL).toBe(body!.callbackURL);
});
