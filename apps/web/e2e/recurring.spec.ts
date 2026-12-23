import { expect, test } from '@playwright/test';
import { completeOnboarding, signInWithEmail, uniqueEmail } from './support';

test('recurring: create, record with a changed amount, history, skip, pause, resume, delete', async ({
  page,
}) => {
  await signInWithEmail(page, uniqueEmail('recurring'));
  await completeOnboarding(page, 'Rahim Uddin', {
    opening: { 'Opening balance · Cash': '10,000' },
    objectives: ['Manage bills & subscriptions'],
  });

  await page.goto('/transactions/recurring');
  await expect(
    page.getByRole('heading', { name: 'Recurring transactions', level: 1 }),
  ).toBeVisible();
  await expect(page.getByText('No recurring transactions yet.')).toBeVisible();

  // An income template starting today is due at once; bad input is caught first.
  await page.getByRole('button', { name: 'New template' }).first().click();
  let dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Save template' }).click();
  await expect(dialog.getByText('Enter a description.')).toBeVisible();
  await dialog.getByLabel('Description').fill('Monthly salary');
  await dialog.getByRole('combobox', { name: 'Type' }).selectOption('income');
  await dialog.getByLabel('Amount (BDT)').fill('55,000');
  await dialog.getByRole('combobox', { name: 'Account' }).selectOption({ label: 'Cash' });
  await dialog.getByRole('combobox', { name: 'Category' }).selectOption({ label: 'Salary' });
  await dialog.getByRole('button', { name: 'Save template' }).click();
  await expect(dialog).toBeHidden();
  const due = page.getByRole('listitem', { name: 'Monthly salary' });
  await expect(due).toContainText('Due');
  await expect(due).toContainText('+৳55,000.00');

  // Record it with a different amount for this occurrence only.
  await page.getByRole('button', { name: 'Record: Monthly salary' }).click();
  dialog = page.getByRole('dialog');
  await expect(dialog.getByLabel('Amount (BDT)')).toHaveValue(/55,?000/);
  await dialog.getByLabel('Amount (BDT)').fill('56,000');
  await dialog.getByRole('button', { name: 'Record transaction' }).click();
  await expect(dialog).toBeHidden();
  await expect(due).toBeHidden();
  const row = page.getByRole('row').filter({ hasText: 'Monthly salary' });
  await expect(row).toContainText('Monthly');
  await expect(row).toContainText('Active');
  await expect(row).toContainText('+৳55,000.00');

  // History shows the recorded occurrence with its amount.
  await page.getByRole('button', { name: 'History: Monthly salary' }).click();
  dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('row')).toHaveCount(2);
  await expect(dialog.getByRole('row').nth(1)).toContainText('Recorded');
  await expect(dialog.getByRole('row').nth(1)).toContainText('৳56,000.00');
  await dialog.getByRole('button', { name: 'Close' }).last().click();
  await expect(dialog).toBeHidden();

  // The transaction is in the list like any other.
  await page.goto('/transactions');
  await expect(page.getByText('Monthly salary').first()).toBeVisible();
  await expect(page.getByText('৳56,000.00').first()).toBeVisible();

  // A weekly expense: skip today's, pause and resume, then delete.
  await page.goto('/transactions/recurring');
  await page.getByRole('button', { name: 'New template' }).first().click();
  dialog = page.getByRole('dialog');
  await dialog.getByLabel('Description').fill('Internet');
  await dialog.getByLabel('Amount (BDT)').fill('1,200');
  await dialog.getByRole('combobox', { name: 'Account' }).selectOption({ label: 'Cash' });
  await dialog.getByRole('combobox', { name: 'Category' }).selectOption({ index: 1 });
  await dialog.getByRole('combobox', { name: 'Repeats' }).selectOption('weekly');
  await dialog.getByRole('button', { name: 'Save template' }).click();
  await expect(dialog).toBeHidden();
  await page.getByRole('button', { name: 'Skip: Internet' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Skip' }).click();
  await expect(page.getByRole('listitem', { name: 'Internet' })).toBeHidden();
  const internet = page.getByRole('row').filter({ hasText: 'Internet' });
  await expect(internet).toContainText('Weekly');
  await page.getByRole('button', { name: 'Pause: Internet' }).click();
  await expect(internet).toContainText('Paused');
  await page.getByRole('button', { name: 'Resume: Internet' }).click();
  await expect(internet).toContainText('Active');
  await page.getByRole('button', { name: 'Delete: Internet' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
  await expect(internet).toBeHidden();

  // The dashboard lists what's scheduled.
  await page.goto('/dashboard');
  await expect(
    page.locator('[aria-labelledby="dash-recurring"]').getByText('Monthly salary'),
  ).toBeVisible();

  await page.goto('/activity');
  await expect(page.getByText('Scheduled transaction recorded')).toBeVisible();
  await expect(page.getByText('Scheduled transaction skipped')).toBeVisible();
  await expect(page.getByText('Recurring template deleted')).toBeVisible();
});
