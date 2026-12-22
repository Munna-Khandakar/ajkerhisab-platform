import { expect, test, type Page } from '@playwright/test';
import { completeOnboarding, navigate, signInWithEmail, uniqueEmail } from './support';

async function recordExpense(page: Page, amount: string, description: string, category: string) {
  await page.goto('/transactions');
  await page.getByRole('button', { name: 'Add transaction' }).last().click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Amount (BDT)').fill(amount);
  await dialog.getByLabel('Description').fill(description);
  await dialog.getByRole('combobox', { name: 'Account' }).selectOption({ label: 'Cash' });
  await dialog.getByRole('combobox', { name: 'Category' }).selectOption({ label: category });
  await dialog.getByRole('button', { name: 'Record transaction' }).click();
  await expect(dialog).toBeHidden();
}

test('budgets: set, track, edit, remove, copy to next month, past months view-only', async ({
  page,
}) => {
  await signInWithEmail(page, uniqueEmail('budgets'));
  await completeOnboarding(page);
  await recordExpense(page, '1,250.50', 'Weekly groceries', 'Groceries');

  await navigate(page, 'Budgets');
  await expect(page.getByRole('heading', { name: 'Budgets', level: 1 })).toBeVisible();
  await expect(page.getByText('No budgets for this month.')).toBeVisible();

  // Overall budget; bad limits are caught before sending.
  await page.getByRole('button', { name: 'Set budget' }).first().click();
  let dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('combobox', { name: 'Category' })).toHaveValue('overall');
  await dialog.getByLabel('Monthly limit (BDT)').fill('0');
  await dialog.getByRole('button', { name: 'Save budget' }).click();
  await expect(dialog.getByText(/Enter an amount above zero/)).toBeVisible();
  await dialog.getByLabel('Monthly limit (BDT)').fill('30,000');
  await dialog.getByRole('button', { name: 'Save budget' }).click();
  await expect(dialog).toBeHidden();
  const overall = page.getByRole('listitem').filter({ hasText: 'Overall spending' });
  await expect(overall).toContainText('4% used');
  await expect(overall).toContainText('৳1,250.50 of ৳30,000.00');
  await expect(overall).toContainText('৳28,749.50 left');

  // A category budget that's already exceeded.
  await page.getByRole('button', { name: 'Set budget' }).first().click();
  dialog = page.getByRole('dialog');
  await dialog.getByRole('combobox', { name: 'Category' }).selectOption({ label: 'Groceries' });
  await dialog.getByLabel('Monthly limit (BDT)').fill('1000');
  await dialog.getByRole('button', { name: 'Save budget' }).click();
  await expect(dialog).toBeHidden();
  const groceries = page.getByRole('listitem').filter({ hasText: 'Groceries' });
  await expect(groceries).toContainText('125% used');
  await expect(groceries).toContainText('৳250.50 over');

  // Edit the limit; remove the overall budget.
  await page.getByRole('button', { name: 'Edit: Groceries' }).click();
  dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('combobox', { name: 'Category' })).toBeDisabled();
  await dialog.getByLabel('Monthly limit (BDT)').fill('2000');
  await dialog.getByRole('button', { name: 'Save budget' }).click();
  await expect(dialog).toBeHidden();
  await expect(groceries).toContainText('62% used');
  await page.getByRole('button', { name: 'Remove: Overall spending' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Remove' }).click();
  await expect(overall).toBeHidden();

  // The dashboard shows plan vs actual.
  await page.goto('/dashboard');
  const panel = page.locator('[aria-labelledby="dash-budgets"]');
  await expect(panel.getByText('Groceries')).toBeVisible();
  await expect(panel.getByText('62% used')).toBeVisible();

  // Next month starts empty and can copy this month's budgets. Wait for the page: the previous
  // one stays mounted (hidden) for a moment, with its own month buttons.
  await navigate(page, 'Budgets');
  await expect(page.getByRole('heading', { name: 'Budgets', level: 1 })).toBeVisible();
  await page.getByRole('button', { name: 'Next month' }).click();
  await expect(page.getByText('No budgets for this month.')).toBeVisible();
  await page.getByRole('button', { name: /^Copy .* budgets \(1\)$/ }).click();
  await expect(page.getByText(/^Budgets copied from .*: 1\.$/)).toBeVisible();
  await expect(page.getByRole('listitem').filter({ hasText: 'Groceries' })).toContainText(
    '0% used',
  );

  // Last month is view-only.
  await page.getByRole('button', { name: 'Previous month' }).click();
  await page.getByRole('button', { name: 'Previous month' }).click();
  await expect(page.getByText(/Past months are view-only/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Set budget' })).toHaveCount(0);

  await page.goto('/activity');
  await expect(page.getByText('Budget set').first()).toBeVisible();
  await expect(page.getByText('Budget removed')).toBeVisible();
  await expect(page.getByText('Budgets copied from last month')).toBeVisible();
});
