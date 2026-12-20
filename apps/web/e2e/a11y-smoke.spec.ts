import { expect, test } from '@playwright/test';
import { completeOnboarding, signInWithEmail, uniqueEmail } from './support';

test('the app shell is keyboard reachable and labelled', async ({ page, isMobile }) => {
  test.skip(isMobile, 'desktop keyboard navigation');
  await signInWithEmail(page, uniqueEmail('a11y'));
  await completeOnboarding(page);
  await page.goto('/dashboard');
  await expect(page.getByRole('heading', { name: 'Welcome, Rahim' })).toBeVisible();
  await page.locator('body').focus();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Skip to content' })).toBeFocused();
  await expect(page.getByRole('navigation', { name: 'Main menu' })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Breadcrumb' })).toContainText('Dashboard');
  // Branches expand with the keyboard.
  const reports = page.getByRole('button', { name: 'Reports' });
  await reports.focus();
  await page.keyboard.press('Enter');
  await expect(reports).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByRole('link', { name: 'Cash flow' })).toBeVisible();
});
