import { expect, test } from '@playwright/test';

test('renders the foundation page with shared packages', async ({ page }) => {
  await page.goto('/');
  await expect(
    page.getByRole('heading', { level: 1, name: 'Engineering foundation' }),
  ).toBeVisible();
  await expect(page.getByTestId('money-en')).toHaveText('৳12,34,567.50');
  await expect(page.getByTestId('money-bn')).toHaveText('৳১২,৩৪,৫৬৭.৫০');
  // Service status renders whether or not the API is running.
  await expect(page.getByTestId('status-api')).toBeVisible();
});

test('toggles and remembers the dark theme', async ({ page }) => {
  await page.goto('/');
  const html = page.locator('html');
  const toggle = page.getByRole('button', { name: 'Toggle theme' });
  const before = await html.getAttribute('data-theme');
  await toggle.click();
  const after = before === 'dark' ? 'light' : 'dark';
  await expect(html).toHaveAttribute('data-theme', after);
  await page.reload();
  await expect(html).toHaveAttribute('data-theme', after);
});

test('sends security headers', async ({ request }) => {
  const res = await request.get('/');
  expect(res.headers()['x-frame-options']).toBe('DENY');
  expect(res.headers()['x-powered-by']).toBeUndefined();
});
