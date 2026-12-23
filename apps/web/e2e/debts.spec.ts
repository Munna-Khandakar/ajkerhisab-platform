import { expect, test } from '@playwright/test';
import { completeOnboarding, signInWithEmail, uniqueEmail } from './support';

test('debts: borrow, repay with interest, reverse, cancel; lend and collect', async ({ page }) => {
  await signInWithEmail(page, uniqueEmail('debts'));
  await completeOnboarding(page, 'Rahim Uddin', {
    opening: { 'Opening balance · Cash': '10,000' },
  });

  await page.goto('/debt/borrowed');
  await expect(page.getByRole('heading', { name: 'Money borrowed', level: 1 })).toBeVisible();
  await expect(page.getByText('No debts recorded.')).toBeVisible();

  // Borrow 5,000 into Cash; bad input is caught first.
  await page.getByRole('button', { name: 'Record borrowing' }).first().click();
  let dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Record principal' }).click();
  await expect(dialog.getByText('Enter a name.')).toBeVisible();
  await dialog.getByLabel('Name').fill('Loan from Karim');
  await dialog.getByLabel('Person or organization').fill('Karim');
  await dialog.getByLabel('Principal (BDT)').fill('5,000');
  await dialog.getByRole('combobox', { name: 'Received into' }).selectOption({ label: 'Cash' });
  await dialog.getByRole('button', { name: 'Record principal' }).click();
  await expect(dialog).toBeHidden();
  const loan = page.getByRole('row', { name: 'Loan from Karim' });
  await expect(loan).toContainText('Karim');
  await expect(loan).toContainText('৳5,000.00');
  await expect(loan).toContainText('Open');

  // Repay 2,000 with 100 interest; more than outstanding is refused.
  await page.getByRole('button', { name: 'Record repayment: Loan from Karim' }).click();
  dialog = page.getByRole('dialog');
  await expect(dialog.getByLabel('Principal (BDT)')).toHaveValue(/5,?000/);
  await dialog.getByLabel('Principal (BDT)').fill('6,000');
  await dialog.getByRole('combobox', { name: 'Paid from' }).selectOption({ label: 'Cash' });
  await dialog.getByRole('button', { name: 'Record payment' }).click();
  await expect(dialog.getByText(/can’t be more than the ৳5,000.00 outstanding/)).toBeVisible();
  await dialog.getByLabel('Principal (BDT)').fill('2,000');
  await dialog.getByLabel('Interest (BDT, optional)').fill('100');
  await expect(dialog.getByRole('combobox', { name: 'Interest category' })).toBeVisible();
  await dialog.getByRole('button', { name: 'Record payment' }).click();
  await expect(dialog).toBeHidden();
  await expect(loan).toContainText('৳3,000.00');
  await expect(loan).toContainText('৳2,000.00 repaid');

  // History lists both; reversing the repayment makes the principal outstanding again.
  await page.getByRole('button', { name: 'History: Loan from Karim' }).click();
  dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('row')).toHaveCount(3);
  await dialog.getByRole('button', { name: /^Reverse the payment of/ }).click();
  await dialog.getByRole('button', { name: 'Reverse payment' }).click();
  await expect(dialog.getByText('Reversed')).toBeVisible();
  await dialog.getByRole('button', { name: 'Close' }).last().click();
  await expect(dialog).toBeHidden();
  await expect(loan).toContainText('৳5,000.00');
  await expect(loan).not.toContainText('repaid');

  // Cancel it (recorded by mistake): it leaves the open list and stays in history.
  await page.getByRole('button', { name: 'Cancel debt: Loan from Karim' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel debt' }).click();
  await expect(loan).toBeHidden();
  await page.getByLabel('Show settled and cancelled').check();
  await expect(loan).toContainText('Cancelled');

  // Lending already owed, collected in full with interest: settled.
  await page.goto('/debt/lent');
  await page.getByRole('button', { name: 'Record lending' }).first().click();
  dialog = page.getByRole('dialog');
  await dialog.getByLabel('Name').fill('Lent to Rina');
  await dialog.getByLabel('Person or organization').fill('Rina');
  await dialog.getByLabel('Already owed').check();
  await expect(dialog.getByRole('combobox', { name: 'Paid from' })).toHaveCount(0);
  await dialog.getByLabel('Amount still owed (BDT)').fill('3,000');
  await dialog.getByRole('button', { name: 'Record principal' }).click();
  await expect(dialog).toBeHidden();
  const lent = page.getByRole('row', { name: 'Lent to Rina' });
  await expect(lent).toContainText('৳3,000.00');
  await page.getByRole('button', { name: 'Record collection: Lent to Rina' }).click();
  dialog = page.getByRole('dialog');
  await dialog.getByLabel('Interest (BDT, optional)').fill('50');
  await dialog.getByRole('combobox', { name: 'Received into' }).selectOption({ label: 'Cash' });
  await dialog.getByRole('button', { name: 'Record payment' }).click();
  await expect(dialog).toBeHidden();
  await expect(lent).toBeHidden();
  await page.getByLabel('Show settled and cancelled').check();
  await expect(lent).toContainText('Settled');

  // Overview shows both directions.
  await page.goto('/debt');
  await expect(page.getByRole('heading', { name: 'Debt & lending', level: 1 })).toBeVisible();
  await page.getByLabel('Show settled and cancelled').check();
  await expect(page.getByRole('row', { name: 'Lent to Rina' })).toContainText('Lent');
  await expect(page.getByRole('row', { name: 'Loan from Karim' })).toContainText('Borrowed');

  await page.goto('/activity');
  await expect(page.getByText('Debt recorded').first()).toBeVisible();
  await expect(page.getByText('Debt repayment reversed')).toBeVisible();
  await expect(page.getByText('Debt cancelled')).toBeVisible();
});

test('debts: the dashboard shows what you owe', async ({ page }) => {
  await signInWithEmail(page, uniqueEmail('debts-dash'));
  await completeOnboarding(page, 'Rahim Uddin', {
    opening: { 'Opening balance · Cash': '10,000' },
    objectives: ['Manage loans & lending'],
  });
  await page.goto('/debt');
  await page.getByRole('button', { name: 'Record debt' }).first().click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Name').fill('Family loan');
  await dialog.getByLabel('Person or organization').fill('Uncle');
  await dialog.getByLabel('Already owed').check();
  await dialog.getByLabel('Amount still owed (BDT)').fill('1,000');
  await dialog.getByRole('button', { name: 'Record principal' }).click();
  await expect(dialog).toBeHidden();
  await page.goto('/dashboard');
  const panel = page.locator('[aria-labelledby="dash-debts"]');
  await expect(panel.getByText('You owe')).toBeVisible();
  await expect(panel.getByText('৳1,000.00')).toBeVisible();
});
