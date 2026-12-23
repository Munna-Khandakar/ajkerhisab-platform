import { expect, test } from '@playwright/test';
import { completeOnboarding, recordDated, signInWithEmail, uniqueEmail } from './support';

// The July–June income year containing today. The tax rule covers 2025-26 and 2026-27; when the
// next Finance Act adds a year, this test follows it (the yearly review).
const thisDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dhaka' }).format(new Date());
const startYear = Number(thisDay.slice(0, 4)) - (Number(thisDay.slice(5, 7)) < 7 ? 1 : 0);
const incomeYear = `${startYear}-${String((startYear + 1) % 100).padStart(2, '0')}`;
const dayBeforeYear = `${startYear}-06-30`;

test.skip(
  !['2025-26', '2026-27'].includes(incomeYear),
  'The tax rule does not cover this income year yet',
);

test('tax estimate: recorded income, verified exemptions, scenarios', async ({ page }) => {
  await signInWithEmail(page, uniqueEmail('taxcalc'));
  await completeOnboarding(page, 'Rahim Uddin', {
    opening: { 'Opening balance · Cash': '10,000' },
  });
  // ৳6,00,000 salary and ৳50,000 freelancing this income year; ৳1,000 the day before it began.
  await page.goto('/transactions');
  await recordDated(page, 'Income', '600,000', 'Salary', thisDay);
  await recordDated(page, 'Income', '50,000', 'Freelancing', thisDay);
  await recordDated(page, 'Income', '1,000', 'Salary', dayBeforeYear);

  await page.goto('/tools/tax');
  await expect(
    page.getByRole('heading', { name: 'Income Tax Calculator', level: 1 }),
  ).toBeVisible();
  await expect(page.getByTestId('tax-advice')).toContainText('consult a qualified tax lawyer');

  // Salary and Freelancing are counted by default; the earlier ৳1,000 is outside the year.
  const table = page.getByTestId('tax-income-table');
  await expect(table.getByRole('row', { name: /^Salary/ })).toContainText('৳6,00,000.00');
  await expect(table.getByRole('row', { name: /^Freelancing/ })).toContainText('৳50,000.00');
  await expect(page.getByTestId('tax-gross')).toHaveText('৳6,50,000.00');

  // Less ৳1,50,000 verified exemptions → ৳5,00,000 taxable: ৳1,00,000 above ৳4,00,000 at 10%.
  await page.getByLabel('Less: exemptions and deductions, verified').fill('150,000');
  await expect(page.getByTestId('tax-taxable')).toHaveText('৳5,00,000.00');
  await expect(page.getByText('confirm your circumstances below')).toBeVisible();
  await expect(page.getByTestId('tax-liability')).toBeHidden();
  await page.getByLabel(/I am a resident individual/).check();
  await expect(page.getByTestId('tax-liability')).toHaveText('৳10,000.00');

  // "Save for this tax" opens the goal form filled in: the tax, by 30 June. Nothing saved yet.
  await page.getByRole('button', { name: 'Save for this tax' }).click();
  const goalDialog = page.getByRole('dialog');
  await expect(goalDialog.getByLabel('Target amount (BDT)')).toHaveValue('10000');
  await expect(goalDialog.getByLabel('Target date (optional)')).toHaveValue(
    `${startYear + 1}-06-30`,
  );
  await page.keyboard.press('Escape');
  await expect(goalDialog).toBeHidden();

  // Leave out Freelancing: ৳4,50,000 taxable → ৳5,000.
  await page.getByTestId('tax-categories').getByLabel('Freelancing').uncheck();
  await expect(page.getByTestId('tax-gross')).toHaveText('৳6,00,000.00');
  await expect(page.getByTestId('tax-liability')).toHaveText('৳5,000.00');
  await page.getByTestId('tax-categories').getByLabel('Freelancing').check();

  // Exemptions above gross income are refused.
  await page.getByLabel('Less: exemptions and deductions, verified').fill('700,000');
  await expect(page.getByText('Exemptions can’t be more than gross income.')).toBeVisible();
  await page.getByLabel('Less: exemptions and deductions, verified').fill('150,000');

  // Save, reload, open again.
  await page.getByLabel('Scenario name').fill('Bonus year');
  await page.getByRole('button', { name: 'Save scenario' }).click();
  await expect(page.getByText('“Bonus year” saved.')).toBeVisible();
  const list = page.getByTestId('tax-scenario-list');
  await expect(list).toContainText('Bonus year');
  await expect(list).toContainText(incomeYear);

  await page.reload();
  await expect(page.getByLabel('Less: exemptions and deductions, verified')).toHaveValue('');
  await list.getByRole('button', { name: 'Open' }).click();
  await expect(page.getByLabel('Less: exemptions and deductions, verified')).toHaveValue('150000');
  await expect(page.getByText('Opened “Bonus year”.')).toBeVisible();
  await page.getByLabel(/I am a resident individual/).check();
  await expect(page.getByTestId('tax-liability')).toHaveText('৳10,000.00');

  // A typed gross income instead: ৳7,00,000 − ৳1,50,000 = ৳5,50,000 → ৳15,000.
  await page.getByLabel('Income from').selectOption({ label: 'An amount I type' });
  await page.getByLabel('Gross income for the year').fill('700,000');
  await expect(page.getByTestId('tax-liability')).toHaveText('৳15,000.00');
  await page.getByRole('button', { name: 'Update “Bonus year”' }).click();
  await expect(page.getByText('“Bonus year” saved.')).toBeVisible();

  // Delete it.
  await list.getByRole('button', { name: 'Delete: Bonus year' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('Your transactions are not affected.');
  await dialog.getByRole('button', { name: 'Delete' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText('No saved scenarios yet.')).toBeVisible();
});
