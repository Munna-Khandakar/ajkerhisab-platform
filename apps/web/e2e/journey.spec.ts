import { expect, test } from '@playwright/test';
import { completeOnboarding, navigate, signInWithEmail, uniqueEmail } from './support';

test('new user: sign in, onboard, explore features, review activity and settings, sign out', async ({
  page,
}) => {
  const email = uniqueEmail('journey');
  await signInWithEmail(page, email);
  await completeOnboarding(page);

  // Dashboard
  await expect(page.getByRole('heading', { name: 'Welcome, Rahim' })).toBeVisible();
  await expect(page.getByText('Getting started')).toBeVisible();
  await expect(page.getByText('Choose your goals')).toHaveClass(/line-through/);

  // Explore Features: AI Connect can be turned on; Coming Soon features take interest.
  await navigate(page, 'Explore Features');
  await expect(page).toHaveURL(/\/features$/);
  const ai = page
    .getByRole('listitem')
    .filter({ has: page.getByRole('heading', { name: 'AI Connect' }) });
  await ai.getByRole('button', { name: 'Turn on' }).click();
  await expect(ai.getByText('On', { exact: true })).toBeVisible();
  const restaurant = page
    .getByRole('listitem')
    .filter({ has: page.getByRole('heading', { name: 'Restaurant' }) });
  await restaurant.getByRole('button', { name: 'Notify me' }).click();
  await expect(restaurant.getByText('We’ll let you know')).toBeVisible();

  // AI Connect now shows how to connect an application.
  await navigate(page, 'AI Connect');
  await expect(page.getByRole('heading', { name: 'Connect an AI application' })).toBeVisible();
  await expect(page.getByText('AI Connect is turned off')).toHaveCount(0);

  // All calculators: a card for each, and the tab title follows the page.
  await page.goto('/tools');
  await expect(page.getByRole('heading', { name: 'All calculators' })).toBeVisible();
  await expect(page.getByTestId('tools-list').getByRole('link')).toHaveCount(3);
  await expect(page).toHaveTitle('All calculators · AjkerHisab');

  // Activity log
  await navigate(page, 'Activity log');
  await expect(page.getByText('Workspace created')).toBeVisible();
  await expect(page.getByText('Feature turned on · AI Connect')).toBeVisible();

  // Settings: theme preference applies and persists across reloads
  await navigate(page, 'Settings');
  await page.getByRole('combobox', { name: 'Theme' }).selectOption('dark');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.getByText('This device')).toBeVisible();

  // Language switches the whole shell
  await page.getByRole('combobox', { name: 'Language' }).selectOption('bn');
  await expect(page.getByRole('heading', { name: 'সেটিংস' })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', 'bn');

  // Sign out ends the session
  await page.getByRole('button', { name: 'সাইন আউট' }).first().click();
  await expect(page).toHaveURL(/\/sign-in$/);
  await page.goto('/settings');
  await expect(page).toHaveURL(/\/sign-in$/);
});

test('search jumps to a page', async ({ page }) => {
  await signInWithEmail(page, uniqueEmail('search'));
  await completeOnboarding(page);
  await page.getByRole('button', { name: 'Search pages' }).first().click();
  await page.getByRole('combobox').fill('activ');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/activity$/);
});

test('data export downloads JSON and CSV', async ({ page }) => {
  await signInWithEmail(page, uniqueEmail('export'));
  await completeOnboarding(page);
  await page.goto('/settings');
  for (const [name, file] of [
    ['Download JSON', 'ajkerhisab-export.json'],
    ['Download CSV (ZIP)', 'ajkerhisab-export-csv.zip'],
  ] as const) {
    const download = page.waitForEvent('download');
    await page.getByRole('link', { name }).click();
    const done = await download;
    expect(done.suggestedFilename()).toBe(file);
    expect(await done.failure()).toBeNull();
  }
});

test('account deletion requires the email and signs the user out', async ({ page }) => {
  const email = uniqueEmail('delete');
  await signInWithEmail(page, email);
  await completeOnboarding(page);
  await page.goto('/settings');
  await page.getByRole('button', { name: 'Delete account' }).click();
  const dialog = page.getByRole('dialog');
  // A last chance to keep a copy, inside the dialog.
  await expect(dialog.getByText('Want to keep a copy?')).toBeVisible();
  await expect(dialog.getByRole('link', { name: 'Download CSV (ZIP)' })).toHaveAttribute(
    'href',
    '/api/v1/me/export/csv',
  );
  const confirm = dialog.getByRole('button', { name: 'Delete my account permanently' });
  await expect(confirm).toBeDisabled();
  await dialog.getByLabel(/Type your email address/).fill(email);
  await confirm.click();
  await expect(page).toHaveURL(/\/sign-in$/);

  // Signing in again starts from scratch.
  await signInWithEmail(page, email);
  await expect(page).toHaveURL(/\/onboarding$/);
});
