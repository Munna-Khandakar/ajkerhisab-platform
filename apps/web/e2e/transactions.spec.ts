import { expect, test } from '@playwright/test';
import { completeOnboarding, signInWithEmail, uniqueEmail } from './support';

test('transactions: record an expense and income, view details, correct an amount', async ({
  page,
}) => {
  await signInWithEmail(page, uniqueEmail('tx'));
  await completeOnboarding(page);

  await page.goto('/transactions');
  await expect(page.getByRole('heading', { name: 'Transactions', level: 1 })).toBeVisible();
  await expect(page.getByText('No transactions in this period.')).toBeVisible();

  // Record an expense; problems are caught before anything is sent.
  await page.getByRole('button', { name: 'Add transaction' }).last().click();
  let dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: 'Add transaction' })).toBeVisible();
  await dialog.getByRole('button', { name: 'Record transaction' }).click();
  await expect(dialog.getByText('Enter a description.')).toBeVisible();
  await expect(dialog.getByText('Choose a category.')).toBeVisible();
  await dialog.getByLabel('Amount (BDT)').fill('0');
  await dialog.getByLabel('Description').fill('Weekly groceries');
  await dialog.getByRole('combobox', { name: 'Account' }).selectOption({ label: 'Cash' });
  await dialog.getByRole('combobox', { name: 'Category' }).selectOption({ label: 'Groceries' });
  await dialog.getByRole('button', { name: 'Record transaction' }).click();
  await expect(dialog.getByText(/Enter an amount between 0.01/)).toBeVisible();
  // Bangla digits are fine.
  await dialog.getByLabel('Amount (BDT)').fill('১,২৫০.৫০');
  await dialog.getByRole('button', { name: 'Essential' }).click();
  await dialog.getByRole('button', { name: 'Record transaction' }).click();
  await expect(dialog).toBeHidden();
  const groceries = page.getByRole('button', { name: 'Details: Weekly groceries' });
  await expect(groceries).toContainText('−৳1,250.50');
  await expect(groceries).toContainText('Groceries · Cash');

  // Income from the Income page defaults to the income type.
  await page.goto('/transactions/income');
  await page.getByRole('button', { name: 'Add transaction' }).last().click();
  dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('radio', { name: 'Income' })).toBeChecked();
  await dialog.getByLabel('Amount (BDT)').fill('5000');
  await dialog.getByLabel('Description').fill('December salary');
  await dialog.getByRole('combobox', { name: 'Account' }).selectOption({ label: 'Cash' });
  await dialog.getByRole('combobox', { name: 'Category' }).selectOption({ label: 'Salary' });
  await dialog.getByRole('button', { name: 'Record transaction' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('button', { name: 'Details: December salary' })).toContainText(
    '+৳5,000.00',
  );
  // The Income page lists income only.
  await expect(page.getByRole('button', { name: 'Details: Weekly groceries' })).toHaveCount(0);

  // Details, then correct the amount: the list shows the new version, marked Edited.
  await page.goto('/transactions');
  await page.getByRole('button', { name: 'Details: Weekly groceries' }).click();
  dialog = page.getByRole('dialog');
  await expect(dialog.getByText('Essential')).toBeVisible();
  await dialog.getByRole('button', { name: 'Edit' }).click();
  await expect(dialog.getByText(/records a correction/)).toBeVisible();
  await dialog.getByLabel('Amount (BDT)').fill('1300');
  await dialog.getByRole('button', { name: 'Save changes' }).click();
  await expect(dialog.getByRole('heading', { name: /Weekly groceries/ })).toBeVisible();
  await expect(dialog.getByText('Edited')).toBeVisible();
  await expect(dialog.getByRole('heading', { name: 'Earlier versions' })).toBeVisible();
  await expect(dialog.getByText(/৳1,250\.50/)).toBeVisible();
  await dialog.getByRole('button', { name: 'Close' }).click();
  await expect(page.getByRole('button', { name: 'Details: Weekly groceries' })).toHaveCount(1);
  await expect(page.getByRole('button', { name: 'Details: Weekly groceries' })).toContainText(
    '−৳1,300.00',
  );

  // Balances come from the ledger: ৳5,000.00 − ৳1,300.00.
  await page.goto('/accounts');
  await expect(page.getByRole('link', { name: 'Details: Cash' })).toBeVisible();
  await expect(page.locator('dl').getByText('৳3,700.00').first()).toBeVisible();

  // The checklist and activity log reflect it.
  await page.goto('/activity');
  await expect(page.getByText('Transaction recorded').first()).toBeVisible();
  await expect(page.getByText('Transaction corrected').first()).toBeVisible();
});

test('the add-transaction dialog asks for an account first when there is none', async ({
  page,
}) => {
  await signInWithEmail(page, uniqueEmail('tx-empty'));
  // Deselect the default accounts (Cash and bKash): nothing to record against.
  await completeOnboarding(page, 'Rahim Uddin', { add: ['Cash', 'bKash'] });
  await page.goto('/transactions');
  await page.getByRole('button', { name: 'Add transaction' }).last().click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText(/Add an account first/)).toBeVisible();
  await expect(dialog.getByRole('link', { name: 'Add an account' })).toBeVisible();
});
