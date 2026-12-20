import { expect, test, type Page } from '@playwright/test';

/**
 * Astro islands are server-rendered first and hydrate later; interacting before hydration
 * loses input. Wait until the island containing `selector` has hydrated (no `ssr` attribute).
 */
async function hydrated(page: Page, label: string) {
  const island = page
    .locator('astro-island')
    .filter({ has: page.getByLabel(label).or(page.getByRole('button', { name: label })) });
  await island.scrollIntoViewIfNeeded();
  await expect(island).not.toHaveAttribute('ssr', /.*/);
}

test('renders the landing page', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveTitle(/AjkerHisab/);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', /\/$/);
});

test('public savings calculator works without signing in', async ({ page }) => {
  await page.goto('/');
  await hydrated(page, 'Target (৳)');
  await page.getByLabel('Target (৳)').fill('১,২০,০০০');
  await page.getByLabel('Months').fill('12');
  await page.getByRole('button', { name: 'Calculate' }).click();
  await expect(page.getByTestId('savings-result')).toContainText('৳10,000.00');
});

test('reports invalid calculator input accessibly', async ({ page }) => {
  await page.goto('/');
  await hydrated(page, 'Target (৳)');
  await page.getByRole('button', { name: 'Calculate' }).click();
  await expect(page.getByRole('alert')).toContainText('target amount');
});

test('theme toggle switches to dark mode', async ({ page }) => {
  await page.goto('/');
  await hydrated(page, 'Toggle theme');
  const html = page.locator('html');
  const before = await html.getAttribute('data-theme');
  await page.getByRole('button', { name: 'Toggle theme' }).click();
  await expect(html).toHaveAttribute('data-theme', before === 'dark' ? 'light' : 'dark');
});
