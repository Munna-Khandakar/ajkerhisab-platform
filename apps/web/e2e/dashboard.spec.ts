import { expect, test, type Page } from '@playwright/test';
import { completeOnboarding, signInWithEmail, uniqueEmail } from './support';

/** Widget titles in the order they appear on the dashboard. */
async function widgetTitles(page: Page) {
  return page
    .locator('[aria-labelledby^="dash-"]')
    .evaluateAll((cards) =>
      cards.map((c) => document.getElementById(c.getAttribute('aria-labelledby')!)?.textContent),
    );
}

test('dashboard: insights, and widgets chosen and ordered per member', async ({ page }) => {
  await signInWithEmail(page, uniqueEmail('dashboard'));
  await completeOnboarding(page, 'Rahim Uddin', {
    opening: { 'Opening balance · Cash': '10,000' },
  });

  // The onboarding objectives (track, save, control spending) choose the default widgets;
  // nothing needs attention yet.
  const insights = page.locator('[aria-labelledby="dash-insights"]');
  await expect(insights).toContainText('Nothing needs your attention this month.');
  expect(await widgetTitles(page)).toEqual([
    'Insights',
    'Income & expenses',
    'Spending breakdown',
    'Monthly budgets',
    'Spending pace',
    'Accounts',
    'Recent transactions',
    'Savings goals',
  ]);
  await expect(page.locator('[aria-labelledby="dash-pace"]')).toContainText(
    'Set an overall monthly budget',
  );

  // Spend ৳1,200 against a ৳1,000 budget: an insight, and the pace widget fills up.
  await page.goto('/transactions');
  await page.getByRole('button', { name: 'Add transaction' }).last().click();
  let dialog = page.getByRole('dialog');
  await dialog.getByText('Expense', { exact: true }).click();
  await dialog.getByLabel('Amount (BDT)').fill('1,200');
  await dialog.getByLabel('Description').fill('Weekly bazar');
  await dialog.getByRole('combobox', { name: 'Account' }).selectOption({ label: 'Cash' });
  await dialog.getByRole('combobox', { name: 'Category' }).selectOption({ label: 'Groceries' });
  await dialog.getByRole('button', { name: 'Record transaction' }).click();
  await expect(dialog).toBeHidden();
  await page.goto('/budgets');
  await page.getByRole('button', { name: 'Set budget' }).first().click();
  dialog = page.getByRole('dialog');
  await dialog.getByLabel('Monthly limit (BDT)').fill('1,000');
  await dialog.getByRole('button', { name: 'Save budget' }).click();
  await expect(dialog).toBeHidden();
  await page.goto('/dashboard');
  await expect(insights.getByRole('link')).toHaveText(
    'Needs attention: You’ve spent ৳1,200.00 this month, over your ৳1,000.00 budget.',
  );
  await expect(insights.getByRole('link')).toHaveAttribute('href', '/budgets');
  await expect(page.locator('[aria-labelledby="dash-recent"]')).toContainText('Weekly bazar');
  await expect(page.locator('[aria-labelledby="dash-pace"]')).toContainText('Budget used120%');

  // Customise: hide Recent transactions, show Top payees and bring it to the top with the keyboard.
  await page.getByRole('button', { name: 'Customise' }).click();
  dialog = page.getByRole('dialog', { name: 'Customise dashboard' });
  await dialog.getByRole('checkbox', { name: 'Recent transactions' }).uncheck();
  await dialog.getByRole('checkbox', { name: 'Top payees' }).check();
  const up = dialog.getByRole('button', { name: 'Move up: Top payees' });
  await up.focus();
  for (let i = 0; i < 11; i += 1) await page.keyboard.press('Enter');
  await expect(up).toBeFocused();
  await expect(dialog.getByRole('status')).toHaveText('Top payees moved to position 1 of 12');
  await page.keyboard.press('Enter'); // already first: nothing happens
  await dialog.getByRole('button', { name: 'Save dashboard' }).click();
  await expect(dialog).toBeHidden();

  const customised = await widgetTitles(page);
  expect(customised.slice(0, 2)).toEqual(['Top payees', 'Insights']);
  expect(customised).not.toContain('Recent transactions');
  await page.reload();
  await expect(page.locator('[aria-labelledby="dash-payees"]')).toBeVisible();
  expect(await widgetTitles(page)).toEqual(customised);

  // Back to the default.
  await page.getByRole('button', { name: 'Customise' }).click();
  dialog = page.getByRole('dialog', { name: 'Customise dashboard' });
  await dialog.getByRole('button', { name: 'Reset to default' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.locator('[aria-labelledby="dash-recent"]')).toBeVisible();
  expect((await widgetTitles(page))[0]).toBe('Insights');
});
