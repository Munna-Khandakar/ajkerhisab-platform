import { expect, test } from '@playwright/test';
import { completeOnboarding, signInWithEmail, uniqueEmail } from './support';

test('bills: create, pay in part and in full, next bill, reverse to reopen, close, delete', async ({
  page,
}) => {
  await signInWithEmail(page, uniqueEmail('bills'));
  await completeOnboarding(page, 'Rahim Uddin', {
    opening: { 'Opening balance · Cash': '10,000' },
  });

  await page.goto('/bills');
  await expect(
    page.getByRole('heading', { name: 'Bills & subscriptions', level: 1 }),
  ).toBeVisible();
  await expect(page.getByText('No bills yet.')).toBeVisible();

  // A monthly bill; bad input is caught first.
  await page.getByRole('button', { name: 'New bill' }).first().click();
  let dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Save bill' }).click();
  await expect(dialog.getByText('Enter a name.')).toBeVisible();
  await dialog.getByLabel('Name').fill('Internet bill');
  await dialog.getByLabel('Amount (BDT)').fill('1,200');
  await dialog.getByRole('combobox', { name: 'Expense category' }).selectOption({ index: 1 });
  await dialog.getByRole('button', { name: 'Save bill' }).click();
  await expect(dialog).toBeHidden();
  const row = page.getByRole('row', { name: 'Internet bill' });
  await expect(row).toContainText('Monthly');
  await expect(row).toContainText('Upcoming');
  await expect(row).toContainText('Due soon');
  await expect(page.getByText('1 open bills')).toBeVisible();

  // Pay part of it: the amount starts at what is outstanding and can't exceed it.
  await page.getByRole('button', { name: 'Record payment: Internet bill' }).click();
  dialog = page.getByRole('dialog');
  await expect(dialog.getByLabel('Payment amount (BDT)')).toHaveValue(/1,?200/);
  await dialog.getByLabel('Payment amount (BDT)').fill('1,500');
  await dialog.getByRole('combobox', { name: 'Paid from' }).selectOption({ label: 'Cash' });
  await dialog.getByRole('button', { name: 'Record payment' }).click();
  await expect(dialog.getByText(/can’t be more than the ৳1,200.00 outstanding/)).toBeVisible();
  await dialog.getByLabel('Payment amount (BDT)').fill('200');
  await dialog.getByRole('button', { name: 'Record payment' }).click();
  await expect(dialog).toBeHidden();
  await expect(row).toContainText('Partly paid');
  await expect(row).toContainText('৳200.00 paid');
  await expect(row).toContainText('৳1,000.00');

  // Pay the rest: the bill is settled and next month's appears.
  await page.getByRole('button', { name: 'Record payment: Internet bill' }).click();
  dialog = page.getByRole('dialog');
  await dialog.getByRole('combobox', { name: 'Paid from' }).selectOption({ label: 'Cash' });
  await dialog.getByRole('button', { name: 'Record payment' }).click();
  await expect(dialog).toBeHidden();
  await expect(row).toContainText('Upcoming');
  await expect(row).not.toContainText('Due soon');
  await page.getByRole('button', { name: 'Paid & closed' }).click();
  await expect(row).toContainText('Paid');

  // Its payments open their transactions; reversing one reopens the bill.
  await page.getByRole('button', { name: 'Payments: Internet bill' }).click();
  dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('row')).toHaveCount(3);
  await dialog
    .getByRole('button', { name: /^View payment of/ })
    .first()
    .click();
  dialog = page.getByRole('dialog');
  await expect(dialog.getByText('This is a bill payment.')).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Record refund' })).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Reverse', exact: true }).click();
  await dialog.getByRole('button', { name: 'Reverse transaction' }).click();
  await expect(dialog.getByText(/This transaction was reversed/)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(page.getByText('No paid or closed bills yet.')).toBeVisible();
  await page.getByRole('button', { name: 'Open', exact: true }).click();
  const rows = page.getByRole('row', { name: 'Internet bill' });
  await expect(rows).toHaveCount(2);
  await expect(rows.first()).toContainText('Partly paid');

  // Close the reopened bill without paying the rest; delete next month's (no history).
  await page.getByRole('button', { name: 'Close: Internet bill' }).first().click();
  await page.getByRole('dialog').getByRole('button', { name: 'Close', exact: true }).click();
  await expect(rows).toHaveCount(1);
  await page.getByRole('button', { name: 'Delete: Internet bill' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
  await expect(page.getByText('Nothing to pay right now.')).toBeVisible();

  // The payments are expenses like any other.
  await page.goto('/transactions');
  await expect(page.getByText('Internet bill').first()).toBeVisible();

  await page.goto('/activity');
  await expect(page.getByText('Bill payment recorded').first()).toBeVisible();
  await expect(page.getByText('Bill closed')).toBeVisible();
  await expect(page.getByText('Bill deleted')).toBeVisible();
});

test('bills: the dashboard shows what is due', async ({ page }) => {
  await signInWithEmail(page, uniqueEmail('bills-dash'));
  await completeOnboarding(page, 'Rahim Uddin', {
    opening: { 'Opening balance · Cash': '10,000' },
    objectives: ['Manage bills & subscriptions'],
  });
  await page.goto('/bills');
  await page.getByRole('button', { name: 'New bill' }).first().click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Name').fill('Electricity bill');
  await dialog.getByLabel('Amount (BDT)').fill('2,300');
  await dialog.getByRole('combobox', { name: 'Expense category' }).selectOption({ index: 1 });
  await dialog.getByRole('combobox', { name: 'Repeats' }).selectOption('one_time');
  await dialog.getByRole('button', { name: 'Save bill' }).click();
  await expect(dialog).toBeHidden();
  await page.goto('/dashboard');
  const panel = page.locator('[aria-labelledby="dash-bills"]');
  await expect(panel.getByText('Electricity bill')).toBeVisible();
  await expect(panel.getByText('৳2,300.00')).toBeVisible();
});
