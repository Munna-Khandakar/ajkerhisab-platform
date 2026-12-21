import { expect, test } from '@playwright/test';
import { completeOnboarding, navigate, signInWithEmail, uniqueEmail } from './support';

test('savings goals: create, add and withdraw, history, complete, reopen, archive, restore', async ({
  page,
}) => {
  await signInWithEmail(page, uniqueEmail('goals'));
  await completeOnboarding(page, 'Rahim Uddin', {
    opening: { 'Opening balance · Cash': '10,000' },
  });

  await navigate(page, 'Savings goals');
  await expect(page.getByRole('heading', { name: 'Savings goals', level: 1 })).toBeVisible();
  await expect(page.getByText('Create your first savings goal.')).toBeVisible();

  // Create a goal kept in Cash, with an amount already set aside; bad input is caught first.
  await page.getByRole('button', { name: 'Create goal' }).first().click();
  let dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Save goal' }).click();
  await expect(dialog.getByText('Enter a name.')).toBeVisible();
  await dialog.getByLabel('Goal name').fill('Emergency fund');
  await dialog.getByLabel('Target amount (BDT)').fill('10,000');
  await dialog
    .getByRole('combobox', { name: 'Kept in (optional)' })
    .selectOption({ label: 'Cash' });
  await dialog.getByLabel('Already set aside (BDT, optional)').fill('8,000');
  await dialog.getByRole('button', { name: 'Save goal' }).click();
  await expect(dialog).toBeHidden();
  const card = page.getByRole('listitem').filter({ hasText: 'Emergency fund' });
  await expect(card).toContainText('In progress');
  await expect(card).toContainText('৳8,000.00');
  await expect(card).toContainText('of ৳10,000.00');
  await expect(card).toContainText('80% saved');
  await expect(card).toContainText('Kept in Cash');

  // Withdrawing more than is saved is refused; a valid withdrawal goes through.
  await page.getByRole('button', { name: 'Withdraw: Emergency fund' }).click();
  dialog = page.getByRole('dialog');
  await dialog.getByLabel('Amount (BDT)').fill('9,000');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(dialog.getByText('You can’t withdraw more than this goal has saved.')).toBeVisible();
  await dialog.getByLabel('Amount (BDT)').fill('500');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(dialog).toBeHidden();
  await expect(card).toContainText('75% saved');

  // Add enough to pass the target and the Cash balance: reached, with a shortfall warning.
  await page.getByRole('button', { name: 'Add savings: Emergency fund' }).click();
  dialog = page.getByRole('dialog');
  await dialog.getByLabel('Amount (BDT)').fill('4,500');
  await dialog.getByLabel('Note (optional)').fill('Bonus');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(dialog).toBeHidden();
  await expect(card).toContainText('Target reached');
  await expect(card).toContainText('120% saved');
  await expect(card).toContainText(/add up to ৳2,000\.00 more than it holds/);

  // History: newest first, read-only.
  await page.getByRole('button', { name: 'History: Emergency fund' }).click();
  dialog = page.getByRole('dialog');
  const rows = dialog.getByRole('row');
  await expect(rows).toHaveCount(4);
  await expect(rows.nth(1)).toContainText('Bonus');
  await expect(rows.nth(1)).toContainText('+৳4,500.00');
  await expect(rows.nth(1)).toContainText('৳12,000.00');
  await expect(rows.nth(2)).toContainText('−৳500.00');
  await dialog.getByRole('button', { name: 'Close' }).last().click();
  await expect(dialog).toBeHidden();

  // The user marks it completed: no more savings until reopened.
  await page.getByRole('button', { name: 'Mark completed: Emergency fund' }).click();
  await expect(card).toContainText('Completed');
  await expect(page.getByRole('button', { name: 'Add savings: Emergency fund' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Reopen: Emergency fund' }).click();
  await expect(card).toContainText('Target reached');

  // The dashboard shows progress on active goals.
  await page.goto('/dashboard');
  const panel = page.locator('[aria-labelledby="dash-goals"]');
  await expect(panel.getByText('Emergency fund')).toBeVisible();

  // Archive hides it; restore brings it back.
  await navigate(page, 'Savings goals');
  await page.getByRole('button', { name: 'Archive: Emergency fund' }).click();
  await expect(page.getByText('Create your first savings goal.')).toBeVisible();
  await page.getByRole('button', { name: 'Show archived (1)' }).click();
  await expect(card).toContainText('Archived');
  await page.getByRole('button', { name: 'Restore: Emergency fund' }).click();
  await expect(card).toContainText('Target reached');

  await page.goto('/activity');
  await expect(page.getByText('Savings goal created')).toBeVisible();
  await expect(page.getByText('Savings withdrawn from a goal')).toBeVisible();
  await expect(page.getByText('Savings goal completed')).toBeVisible();
});
