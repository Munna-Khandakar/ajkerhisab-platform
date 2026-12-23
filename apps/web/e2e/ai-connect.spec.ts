import { expect, test, type Page } from '@playwright/test';
import type {
  AiApplication,
  AiConnectOverview,
  AiToolCallPage,
  AiToolTestResult,
  AuditEventPage,
} from '@ajkerhisab/contracts';
import { completeOnboarding, navigate, signInWithEmail, uniqueEmail } from './support';

/*
 * AI Connect page (P6-05). The real API serves an empty page and the feature switch; the
 * grants themselves come from the OAuth flow, which runs for real in the API integration tests
 * (apps/api/test/mcp.e2e-spec.ts, "connected applications"). For the list, details and
 * Disconnect, the test answers the browser's calls and checks exactly what the page sends.
 * P6-06 adds the Activity and Tool explorer tabs, stubbed the same way.
 */

const CLIENT_ID = 'https://client.example.test/oauth/client.json';

const app = (over: Partial<AiApplication> = {}): AiApplication => ({
  grantId: '00000000-0000-4000-8000-00000000000a',
  client: {
    id: CLIENT_ID,
    name: 'Test Client',
    uri: 'https://client.example.test',
    redirectHosts: ['client.example.test'],
    verified: false,
  },
  scopes: ['accounts:read', 'transactions:read', 'transactions:write'],
  status: 'authorized',
  connectedAt: '2026-12-01T04:00:00.000Z',
  lastUsedAt: '2026-12-22T09:30:00.000Z',
  expiresAt: '2027-03-22T09:30:00.000Z',
  endedAt: null,
  endReason: null,
  ...over,
});

const old = app({
  grantId: '00000000-0000-4000-8000-00000000000b',
  client: { ...app().client, id: 'https://other.example.test/client.json', name: 'Old Helper' },
  scopes: ['summary:read'],
  status: 'revoked',
  lastUsedAt: null,
  endedAt: '2026-12-10T04:00:00.000Z',
  endReason: 'feature_disabled',
});

async function stubApplications(page: Page) {
  let current = app();
  const revoked: string[] = [];
  await page.route('**/api/v1/workspaces/*/ai-connect', (route) =>
    route.fulfill({
      json: {
        mcpUrl: 'https://api.example.test/mcp',
        enabled: true,
        applications: current.status === 'authorized' ? [current, old] : [old, current],
      } satisfies AiConnectOverview,
    }),
  );
  await page.route('**/api/v1/workspaces/*/ai-connect/applications/*/revoke', async (route) => {
    revoked.push(route.request().url().split('/').at(-2)!);
    current = {
      ...current,
      status: 'revoked',
      endedAt: '2026-12-23T05:00:00.000Z',
      endReason: 'revoked_by_user',
    };
    await route.fulfill({ json: current });
  });
  await page.route('**/api/v1/workspaces/*/activity?*', (route) => {
    const url = new URL(route.request().url());
    if (url.searchParams.get('client') !== CLIENT_ID) return route.fallback();
    return route.fulfill({
      json: {
        events: [
          {
            id: '00000000-0000-4000-8000-0000000000e1',
            occurredAt: '2026-12-22T09:30:00.000Z',
            action: 'transaction.created',
            actorType: 'client',
            byYou: false,
            targetType: 'transaction',
            target: null,
            metadata: {},
          },
        ],
        nextCursor: null,
      } satisfies AuditEventPage,
    });
  });
  return revoked;
}

test('AI Connect: empty page, turned off, then on', async ({ page }) => {
  await signInWithEmail(page, uniqueEmail('connect'));
  await completeOnboarding(page);
  await navigate(page, 'AI Connect');

  await expect(page.getByRole('heading', { name: 'AI Connect', level: 1 })).toBeVisible();
  await expect(page.getByText('AI Connect is turned off')).toBeVisible();
  await expect(page.getByLabel('Your MCP server URL')).toHaveText(/^https?:\/\/.+\/mcp$/);
  await expect(page.getByText('No applications connected yet.')).toBeVisible();
  await expect(page.getByText('It can’t edit, reverse or delete a transaction.')).toBeVisible();

  await page.getByRole('link', { name: 'Open Explore Features' }).click();
  await expect(page).toHaveURL(/\/features#ai-connect$/);
  await page.locator('#ai-connect').getByRole('button', { name: 'Turn on' }).click();
  await expect(page.locator('#ai-connect').getByRole('button', { name: 'Turn off' })).toBeVisible();

  await navigate(page, 'AI Connect');
  await expect(page.getByRole('heading', { name: 'Connected applications' })).toBeVisible();
  await expect(page.getByText('AI Connect is turned off')).toHaveCount(0);
});

test('AI Connect: see an application, its details, and disconnect it', async ({ page }) => {
  await signInWithEmail(page, uniqueEmail('connect-apps'));
  await completeOnboarding(page);
  const revoked = await stubApplications(page);
  await page.goto('/connect');

  const card = page.getByLabel('Test Client', { exact: true });
  await expect(card).toBeVisible();
  await expect(card.getByText('client.example.test · Unverified')).toBeVisible();
  await expect(card.getByText('Connected', { exact: true }).first()).toBeVisible();
  await expect(card.getByText('Record new transactions')).toBeVisible();
  const oldCard = page.getByLabel('Old Helper', { exact: true });
  await expect(oldCard.getByText('Not used yet')).toBeVisible();
  await expect(oldCard.getByText(/AI Connect was turned off/)).toBeVisible();
  await expect(oldCard.getByRole('button', { name: /Disconnect/ })).toHaveCount(0);

  // Filters
  await page.getByRole('button', { name: /^Disconnected/ }).click();
  await expect(card).toHaveCount(0);
  await expect(oldCard).toBeVisible();
  await page.getByRole('button', { name: /^Expired/ }).click();
  await expect(page.getByText('No applications here.')).toBeVisible();
  await page.getByRole('button', { name: /^All/ }).click();

  // Details
  await card.getByRole('button', { name: 'Details: Test Client' }).click();
  const details = page.getByRole('dialog');
  await expect(details.getByRole('heading', { name: 'Test Client' })).toBeVisible();
  await expect(details.getByText('Name given by the application.', { exact: false })).toBeVisible();
  await expect(details.getByText(CLIENT_ID)).toBeVisible();
  await expect(details.getByText('Notes are not shared.', { exact: false })).toBeVisible();
  await expect(details.getByText('Transaction recorded')).toBeVisible();
  await expect(details.getByText('An AI application')).toBeVisible();

  // Disconnect from the details, confirm.
  await details.getByRole('button', { name: 'Disconnect' }).click();
  const confirm = page.getByRole('dialog');
  await expect(confirm.getByRole('heading', { name: 'Disconnect Test Client?' })).toBeVisible();
  await expect(confirm.getByText('Transactions it already recorded stay')).toBeVisible();
  await confirm.getByRole('button', { name: 'Disconnect' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('status').getByText('Test Client is disconnected.')).toBeVisible();
  expect(revoked).toEqual(['00000000-0000-4000-8000-00000000000a']);
  await expect(card.getByText('Disconnected', { exact: true })).toBeVisible();
  await expect(card.getByText(/You disconnected it/)).toBeVisible();
  await expect(card.getByRole('button', { name: /Disconnect/ })).toHaveCount(0);
});

test('AI Connect: activity with results, and trying a tool', async ({ page }) => {
  await signInWithEmail(page, uniqueEmail('connect-tools'));
  await completeOnboarding(page);
  await stubApplications(page);
  const activityQueries: string[] = [];
  await page.route('**/api/v1/workspaces/*/ai-connect/activity?*', (route) => {
    const url = new URL(route.request().url());
    activityQueries.push(url.search);
    const call = (id: string, over: object) => ({
      id: `00000000-0000-4000-8000-0000000000${id}`,
      occurredAt: '2026-12-22T09:30:00.000Z',
      clientId: CLIENT_ID,
      clientName: 'Test Client',
      tool: 'list_accounts',
      result: 'succeeded',
      code: null,
      ...over,
    });
    const all = [
      call('c1', { result: 'denied', code: 'RATE_LIMITED' }),
      call('c2', { tool: 'record_transaction' }),
      call('c3', { tool: 'list_transactions', result: 'failed', code: 'VALIDATION_FAILED' }),
    ];
    const result = url.searchParams.get('result');
    return route.fulfill({
      json: {
        calls: result ? all.filter((c) => c.result === result) : all,
        nextCursor: null,
      } as AiToolCallPage,
    });
  });
  const runs: { url: string; body: unknown }[] = [];
  await page.route('**/api/v1/workspaces/*/ai-connect/applications/*/tools/*/test', (route) => {
    runs.push({ url: route.request().url(), body: route.request().postDataJSON() });
    return route.fulfill({
      json: {
        tool: 'list_accounts',
        isError: false,
        result: { accounts: [{ name: 'City Bank' }] },
      } satisfies AiToolTestResult,
    });
  });

  await page.goto('/connect');
  const tabs = page.getByRole('navigation', { name: 'AI Connect sections' });
  await expect(tabs.getByRole('link', { name: 'Overview' })).toHaveAttribute(
    'aria-current',
    'page',
  );

  // Activity: each request with its result, never its content.
  await tabs.getByRole('link', { name: 'Activity' }).click();
  await expect(page).toHaveURL(/\/connect\/activity$/);
  await expect(tabs.getByRole('link', { name: 'Activity' })).toHaveAttribute(
    'aria-current',
    'page',
  );
  await expect(page.getByText(/up to 60 requests a minute/)).toBeVisible();
  const rows = page.getByRole('listitem').filter({ hasText: 'Test Client ·' });
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(0)).toContainText('Denied');
  await expect(rows.nth(0)).toContainText('Too many requests');
  await expect(rows.nth(1)).toContainText('Record a transaction');
  await expect(rows.nth(1)).toContainText('Succeeded');
  await expect(rows.nth(2)).toContainText('The request wasn’t valid');
  await page.getByRole('combobox', { name: /^Result/ }).selectOption('failed');
  await expect(rows).toHaveCount(1);
  expect(activityQueries.at(-1)).toContain('result=failed');
  await page.getByRole('combobox', { name: /^Application/ }).selectOption('Test Client');
  await expect
    .poll(() => activityQueries.at(-1))
    .toContain(`client=${encodeURIComponent(CLIENT_ID)}`);
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await expect(rows).toHaveCount(3);

  // Tool explorer: only connected applications, only tools they may use, read tools only.
  await tabs.getByRole('link', { name: 'Tool explorer' }).click();
  await expect(page).toHaveURL(/\/connect\/tools$/);
  await expect(page.getByRole('combobox', { name: /^Application/ }).locator('option')).toHaveText([
    'Test Client',
  ]);
  const tool = page.getByRole('combobox', { name: /^Tool/ });
  await expect(tool.locator('option', { hasText: 'Budget status (not allowed)' })).toBeDisabled();
  await expect(tool.locator('option', { hasText: 'Record a transaction' })).toHaveCount(0);
  await expect(page.getByText('Can’t be tried here', { exact: false })).toBeVisible();
  await page.getByLabel('Include archived accounts').check();
  await page.getByRole('button', { name: 'Run' }).click();
  await expect(page.getByRole('heading', { name: /What the application would get/ })).toBeVisible();
  await expect(page.getByText('"City Bank"')).toBeVisible();
  expect(runs).toHaveLength(1);
  expect(runs[0]!.url).toMatch(
    /applications\/00000000-0000-4000-8000-00000000000a\/tools\/list_accounts\/test$/,
  );
  expect(runs[0]!.body).toEqual({ include_archived: true });
});
