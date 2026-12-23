import { expect, test } from '@playwright/test';
import { completeOnboarding, signInWithEmail, uniqueEmail } from './support';

test('the language choice persists; digits in and out follow it (FR-L10N-001/002/003)', async ({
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
  // Amounts may be typed in Bangla digits, with the currency written after them.
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Amount (BDT)').fill('৫০০ টাকা');
  await dialog.getByLabel('Description').fill('Tea stall');
  await dialog.getByRole('combobox', { name: 'Account' }).selectOption({ label: 'Cash' });
  await dialog.getByRole('combobox', { name: 'Category' }).selectOption({ label: 'Groceries' });
  await dialog.getByRole('button', { name: 'Record transaction' }).click();
  await expect(dialog).toBeHidden();
  // An expense is shown with the minus sign (U+2212), not a hyphen (FR-L10N-003).
  await expect(page.getByRole('button', { name: 'Details: Tea stall' })).toContainText('−৳500.00');

  await page.getByRole('banner').getByRole('button', { name: 'Language: বাংলা' }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'bn');

  // Saved to the profile, so it survives a reload.
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('lang', 'bn');
  // Output digits follow the language.
  await expect(page.getByRole('button', { name: 'বিস্তারিত: Tea stall' })).toContainText('−৳৫০০.০০');
  await page.getByRole('button', { name: 'লেনদেন যোগ করুন' }).last().click();
  await expect(page.getByRole('dialog').getByLabel('পরিমাণ (টাকা)')).toHaveAttribute(
    'placeholder',
    '০.০০',
  );
  await page.keyboard.press('Escape');

  // The calculators in Bangla: the tab title, typed Bangla digits, results in Bangla digits.
  await page.goto('/tools');
  await expect(page).toHaveTitle('সব ক্যালকুলেটর · AjkerHisab');
  await page.goto('/tools/loan');
  await expect(page).toHaveTitle('ঋণ ক্যালকুলেটর · AjkerHisab');
  await page.getByLabel('ঋণের পরিমাণ (টাকা)').fill('১,০০,০০০');
  await page.getByLabel('বার্ষিক সুদের হার (%)').fill('১২');
  await page.getByLabel('মেয়াদ (মাস)').fill('১২');
  await expect(page.getByTestId('loan-monthly')).toHaveText('৳৮,৮৮৪.৮৮');
  await page.goto('/tools/tax');
  await expect(page).toHaveTitle('আয়কর ক্যালকুলেটর · AjkerHisab');
  await expect(page.getByTestId('tax-advice')).toContainText('আইনজীবী');

  // The slogan in the footer is marked as Bangla for screen readers.
  await page.goto('/transactions');
  await page.getByRole('banner').getByRole('button', { name: 'ভাষা: English' }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.locator('footer span[lang="bn"]')).toHaveText('আজকের হিসাব, আগামীর সঞ্চয়।');
});
