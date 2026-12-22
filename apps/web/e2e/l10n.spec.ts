import { expect, test } from '@playwright/test';
import { completeOnboarding, signInWithEmail, uniqueEmail } from './support';

test('the language choice persists, and number examples follow it (FR-L10N-001/002)', async ({
  page,
}) => {
  await signInWithEmail(page, uniqueEmail('l10n'));
  await completeOnboarding(page, 'Rahim Uddin', {
    opening: { 'Opening balance · Cash': '10,000' },
  });
  await page.goto('/transactions');
  await page.getByRole('button', { name: 'Add transaction' }).last().click();
  await expect(page.getByRole('dialog').getByLabel('Amount (BDT)')).toHaveAttribute(
    'placeholder',
    '0.00',
  );
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeHidden();

  await page.getByRole('banner').getByRole('button', { name: 'Language: বাংলা' }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'bn');

  // Saved to the profile, so it survives a reload.
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('lang', 'bn');
  await page.getByRole('button', { name: 'লেনদেন যোগ করুন' }).last().click();
  await expect(page.getByRole('dialog').getByLabel('পরিমাণ (টাকা)')).toHaveAttribute(
    'placeholder',
    '০.০০',
  );
  // The slogan in the footer is marked as Bangla for screen readers.
  await page.keyboard.press('Escape');
  await page.getByRole('banner').getByRole('button', { name: 'ভাষা: English' }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.locator('footer span[lang="bn"]')).toHaveText('আজকের হিসাব, আগামীর সঞ্চয়।');
});
