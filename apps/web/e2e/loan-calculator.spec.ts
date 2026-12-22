import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import {
  completeOnboarding,
  dhakaDate,
  monthName,
  recordDated,
  signInWithEmail,
  uniqueEmail,
} from './support';

test('loan calculator: EMI, fit with your saving, extra payments, schedule, record as a debt', async ({
  page,
}) => {
  await signInWithEmail(page, uniqueEmail('loancalc'));
  await completeOnboarding(page, 'Rahim Uddin', {
    opening: { 'Opening balance · Cash': '10,000' },
  });
  // Last month is the only full month: ৳30,000 income, ৳12,000 expenses.
  await page.goto('/transactions');
  await recordDated(page, 'Expense', '100', 'Groceries', dhakaDate(-2, 10));
  await recordDated(page, 'Income', '30,000', 'Salary', dhakaDate(-1, 10));
  await recordDated(page, 'Expense', '12,000', 'Groceries', dhakaDate(-1, 12));

  await page.goto('/tools/loan');
  await expect(page.getByRole('heading', { name: 'Loan Calculator', level: 1 })).toBeVisible();
  await expect(
    page.getByText('Enter the amount, rate and term to see the monthly payment.'),
  ).toBeVisible();

  // ৳1,00,000 at 12% over 12 months: EMI 8,884.8788… rounded up.
  await page.getByLabel('Loan amount (BDT)').fill('100,000');
  await page.getByLabel('Annual interest rate (%)').fill('101');
  await expect(
    page.getByText('Enter an annual rate from 0 to 100%, with up to two decimal places.'),
  ).toBeVisible();
  await page.getByLabel('Annual interest rate (%)').fill('12');
  await page.getByLabel('Term (months)').fill('12');
  await expect(page.getByTestId('loan-monthly')).toHaveText('৳8,884.88');
  await expect(
    page.getByText(`12 payments, ${monthName(dhakaDate(1, 1))} to ${monthName(dhakaDate(12, 1))}`),
  ).toBeVisible();
  const fit = page.getByTestId('loan-fit');
  await expect(fit).toContainText('Last full month');
  await expect(fit).toContainText(
    'After paying ৳8,884.88 a month you’d still have ৳9,115.12 a month left.',
  );

  // The schedule: real months, the first payment next month, cleared at the end.
  await expect(
    page.getByRole('row', { name: new RegExp(`^${monthName(dhakaDate(1, 1))}`) }),
  ).toHaveText(new RegExp('৳8,884.88.*৳7,884.88.*৳1,000.00.*৳92,115.12'));
  await expect(
    page.getByRole('row', { name: new RegExp(`^${monthName(dhakaDate(12, 1))}`) }),
  ).toContainText('৳0.00');

  // Download the schedule as CSV.
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Export CSV' }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/^ajkerhisab-loan-schedule-\d{4}-\d{2}-\d{2}\.csv$/);
  const csv = readFileSync((await download.path())!, 'utf8');
  expect(csv.split('\r\n')[0]).toBe('\uFEFFpayment_month,payment,principal,interest,balance');
  expect(csv.split('\r\n')[1]).toBe(
    `${dhakaDate(1, 1).slice(0, 7)},8884.88,7884.88,1000.00,92115.12`,
  );
  expect(csv.trimEnd().split('\r\n')).toHaveLength(13);

  // Pay ৳2,000 extra each month: it ends sooner and the fit check includes the extra.
  await page.getByLabel('Extra each month (BDT, optional)').fill('2,000');
  await expect(page.getByTestId('loan-extra')).toContainText(
    /Paying ৳2,000\.00 extra each month ends it \d+ months? sooner and saves ৳[\d,]+\.\d\d in interest\./,
  );
  await expect(fit).toContainText('After paying ৳10,884.88 a month you’d still have ৳7,115.12');
  await page.getByLabel('Extra each month (BDT, optional)').fill('');

  // A longer term: the first 12 months until "Show all"; more than you save is flagged.
  await page.getByLabel('Term (months)').fill('400');
  await expect(page.getByText('Enter a whole number of months from 1 to 360.')).toBeVisible();
  await page.getByLabel('Term (months)').fill('24');
  await page.getByLabel('Loan amount (BDT)').fill('500,000');
  await expect(fit).toContainText(/a month more than you’ve been saving\./);
  const lastRow = page.getByRole('row', { name: new RegExp(`^${monthName(dhakaDate(24, 1))}`) });
  await expect(lastRow).toBeHidden();
  await page.getByRole('button', { name: 'Show all 24 months' }).click();
  await expect(lastRow).toBeVisible();
  await expect(lastRow).toContainText('৳0.00');

  // Record it as a debt: the form is pre-filled; nothing is recorded until saved.
  await page.getByRole('button', { name: 'Record as a debt' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByLabel('Principal (BDT)')).toHaveValue('500000');
  await expect(dialog.getByLabel('Due date (optional)')).toHaveValue(dhakaDate(25, 0));
  await dialog.getByLabel('Name').fill('Bike loan');
  await dialog.getByLabel('Person or organization').fill('City Bank');
  await dialog.getByRole('combobox', { name: 'Received into' }).selectOption({ label: 'Cash' });
  await dialog.getByRole('button', { name: 'Record principal' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('status')).toContainText('Debt “Bike loan” recorded.');

  await page.goto('/debt/borrowed');
  await expect(page.getByRole('row', { name: 'Bike loan' })).toContainText('৳5,00,000.00');
});

test('loan calculator: starts from a debt you owe or a credit card balance', async ({ page }) => {
  await signInWithEmail(page, uniqueEmail('loancalc-src'));
  await completeOnboarding(page, 'Karim Ahmed', {
    add: ['Credit card'],
    opening: { 'Opening balance · Cash': '10,000', 'Amount owed · Credit card': '4,500' },
  });

  await page.goto('/tools/loan');
  await page.getByRole('combobox', { name: 'Start from' }).selectOption('A debt you owe');
  await expect(page.getByText('You have no open debts you owe.')).toBeVisible();

  // Borrow ৳60,000, due at the end of the month a year from now.
  await page.goto('/debt/borrowed');
  await page.getByRole('button', { name: 'Record borrowing' }).first().click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Name').fill('Loan from Karim');
  await dialog.getByLabel('Person or organization').fill('Karim');
  await dialog.getByLabel('Principal (BDT)').fill('60,000');
  await dialog.getByRole('combobox', { name: 'Received into' }).selectOption({ label: 'Cash' });
  await dialog.getByLabel('Due date (optional)').fill(dhakaDate(13, 0));
  await dialog.getByRole('button', { name: 'Record principal' }).click();
  await expect(dialog).toBeHidden();

  await page.goto('/tools/loan');
  await page.getByRole('combobox', { name: 'Start from' }).selectOption('A debt you owe');
  await page
    .getByRole('combobox', { name: 'Debt' })
    .selectOption({ label: 'Loan from Karim · ৳60,000.00' });
  await expect(page.getByLabel('Loan amount (BDT)')).toHaveValue('60000');
  await expect(page.getByLabel('Term (months)')).toHaveValue('12');
  await page.getByLabel('Annual interest rate (%)').fill('0');
  await expect(page.getByTestId('loan-monthly')).toHaveText('৳5,000.00');
  // Already a debt: nothing to record. A new user has no full month to compare with.
  await expect(page.getByRole('button', { name: 'Record as a debt' })).toBeHidden();
  await expect(page.getByTestId('loan-fit')).toContainText(
    'The comparison appears after your first full month of records.',
  );

  await page.getByRole('combobox', { name: 'Start from' }).selectOption('A credit card balance');
  await page
    .getByRole('combobox', { name: 'Credit card' })
    .selectOption({ label: 'Credit card · ৳4,500.00' });
  await expect(page.getByLabel('Loan amount (BDT)')).toHaveValue('4500');
  await page.getByLabel('Annual interest rate (%)').fill('24');
  await page.getByLabel('Term (months)').fill('6');
  await expect(page.getByTestId('loan-monthly')).toHaveText('৳803.37');
  await expect(page.getByRole('button', { name: 'Record as a debt' })).toBeHidden();
});
