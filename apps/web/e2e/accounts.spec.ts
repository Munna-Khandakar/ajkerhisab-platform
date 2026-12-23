import { expect, test } from '@playwright/test';
import { completeOnboarding, signInWithEmail, uniqueEmail } from './support';

test('accounts: onboarding balances, add, details, edit, archive and groups', async ({ page }) => {
  await signInWithEmail(page, uniqueEmail('accounts'));
  await completeOnboarding(page, 'Karim Ahmed', {
    add: ['Credit card'],
    opening: { 'Opening balance · Cash': '1,250.50', 'Amount owed · Credit card': '4500' },
  });

  // Dashboard: accounts panel and checklist reflect the new accounts.
  const panel = page
    .getByRole('region', { name: 'Accounts' })
    .or(page.locator('[aria-labelledby="dash-accounts"]'));
  await expect(panel.getByText('৳1,250.50').first()).toBeVisible();

  // Accounts page: KPIs and default groups.
  await page.goto('/accounts');
  await expect(page.getByRole('heading', { name: 'Accounts & wallets' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Cash & mobile wallets' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Loans & cards' })).toBeVisible();
  const kpi = (label: string) =>
    page.locator('dl > div, dl > *').filter({ hasText: label }).first();
  await expect(kpi('Liquid balance')).toContainText('৳1,250.50');
  await expect(kpi('Liabilities')).toContainText('৳4,500.00');
  await expect(kpi('Net worth')).toContainText('−৳3,249.50');

  // Add an account with an opening balance; bad amounts are caught before sending.
  await page.getByRole('button', { name: 'Add account' }).first().click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Account name').fill('City Bank');
  // Money owed or lent is recorded in Debt & lending, not as an account type.
  const typeSelect = dialog.getByRole('combobox', { name: 'Account type' });
  await expect(typeSelect.locator('option', { hasText: 'Other liability' })).toHaveCount(0);
  await expect(typeSelect).toHaveAccessibleDescription(/Owe someone or lent money/);
  await expect(dialog.getByRole('link', { name: 'Debt & lending' })).toHaveAttribute(
    'href',
    '/debt',
  );
  // Cash needs no hint; bank, savings and other assets say where locked deposits go.
  await expect(dialog.getByText(/DPS, FDR or sanchayapatra/)).toHaveCount(0);
  await dialog.getByRole('combobox', { name: 'Account type' }).selectOption('bank');
  await expect(dialog.getByRole('combobox', { name: 'Account type' })).toHaveAccessibleDescription(
    /Record locked deposits such as DPS, FDR or sanchayapatra as “Other asset”/,
  );
  await dialog.getByLabel('Opening balance (BDT)').fill('12.345');
  await dialog.getByRole('button', { name: 'Create account' }).click();
  await expect(dialog.getByText('Enter a valid amount')).toBeVisible();
  await dialog.getByLabel('Opening balance (BDT)').fill('20,000');
  await dialog.getByRole('button', { name: 'Create account' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('heading', { name: 'Bank & savings' })).toBeVisible();
  await expect(kpi('Liquid balance')).toContainText('৳21,250.50');
  await expect(kpi('Net worth')).toContainText('৳16,750.50');

  // Details: opening balance in history, never as income.
  await page.getByRole('link', { name: 'Details: City Bank' }).click();
  await expect(page.getByRole('heading', { name: 'City Bank' })).toBeVisible();
  const history = page.getByRole('table');
  await expect(history.getByText('Opening balance')).toBeVisible();
  await expect(history.getByText('+৳20,000.00')).toBeVisible();

  // Edit and archive.
  await page.getByRole('button', { name: 'Edit' }).click();
  await page.getByRole('dialog').getByLabel('Account name').fill('City Bank salary');
  await page.getByRole('dialog').getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByRole('heading', { name: 'City Bank salary' })).toBeVisible();
  await page.getByRole('button', { name: 'Archive' }).click();
  await expect(page.getByText('Archived', { exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'All accounts' }).click();
  await expect(page.getByRole('link', { name: 'Details: City Bank salary' })).toBeHidden();
  await page.getByRole('button', { name: 'Show archived (1)' }).click();
  await expect(page.getByRole('link', { name: 'Details: City Bank salary' })).toBeVisible();
  // Archived money still counts.
  await expect(kpi('Liquid balance')).toContainText('৳21,250.50');

  // Groups: create, reject duplicates, move an account, delete.
  await page.getByRole('link', { name: 'Account groups' }).click();
  await page.getByRole('button', { name: 'Create group' }).click();
  await page.getByRole('dialog').getByLabel('Group name').fill('Family');
  await page.getByRole('dialog').getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByRole('heading', { name: 'Family' })).toBeVisible();
  await page.getByRole('button', { name: 'Create group' }).click();
  await page.getByRole('dialog').getByLabel('Group name').fill('family');
  await page.getByRole('dialog').getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByRole('dialog').getByText('already exists')).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();

  await page.getByRole('combobox', { name: 'Group: Cash' }).selectOption({ label: 'Family' });
  const family = page
    .getByRole('listitem')
    .filter({ has: page.getByRole('heading', { name: 'Family' }) });
  await expect(family.getByRole('link', { name: 'Cash' })).toBeVisible();
  await family.getByRole('button', { name: 'Delete' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
  await expect(page.getByRole('heading', { name: 'Family' })).toBeHidden();
  await expect(page.getByRole('heading', { name: 'Ungrouped' })).toBeVisible();

  // Every change is in the activity log.
  await page.goto('/activity');
  await expect(page.getByText('Account added').first()).toBeVisible();
  await expect(page.getByText('Account archived')).toBeVisible();
  await expect(page.getByText('Account group deleted')).toBeVisible();
});

test('reconcile: compare a statement, see the difference, record a match', async ({ page }) => {
  await signInWithEmail(page, uniqueEmail('reconcile'));
  await completeOnboarding(page, 'Selina Akter', {
    opening: { 'Opening balance · Cash': '1,250.50' },
  });
  await page.goto('/accounts');
  await page.getByRole('button', { name: 'Reconcile: Cash' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: 'Reconcile Cash' })).toBeVisible();

  // Bad input is caught before sending; a different balance shows the difference.
  const amount = dialog.getByLabel('Statement closing balance (BDT)');
  await amount.fill('12.345');
  await dialog.getByRole('button', { name: 'Compare' }).click();
  await expect(dialog.getByText('Enter an amount like 1,250.50.')).toBeVisible();
  await amount.fill('1,200');
  await dialog.getByRole('button', { name: 'Compare' }).click();
  await expect(
    dialog.getByText('The statement shows ৳50.50 less than your records.'),
  ).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Mark as reconciled' })).toBeHidden();

  // The matching balance can be recorded as a checkpoint.
  await amount.fill('1250.50');
  await dialog.getByRole('button', { name: 'Compare' }).click();
  await expect(dialog.getByText('Your records match the statement.')).toBeVisible();
  await dialog.getByRole('button', { name: 'Mark as reconciled' }).click();
  await expect(dialog.getByRole('status')).toContainText('Reconciled as of');
  await dialog.getByRole('button', { name: 'Close' }).click();
  await expect(dialog).toBeHidden();

  await page.getByRole('link', { name: 'Details: Cash' }).click();
  await expect(page.getByText(/^Last reconciled:/)).toBeVisible();
  const checkpoints = page.getByRole('table').filter({ hasText: 'Statement balance' });
  await expect(checkpoints.getByText('৳1,250.50')).toBeVisible();
  await expect(checkpoints.getByText('Matches')).toBeVisible();

  await page.goto('/activity');
  await expect(page.getByText('Account reconciled')).toBeVisible();
});

test('accounts page works in Bangla', async ({ page }) => {
  await signInWithEmail(page, uniqueEmail('accounts-bn'));
  await completeOnboarding(page, 'Rahima Khatun', {
    opening: { 'Opening balance · bKash': '৫০০' },
  });
  await page.goto('/settings');
  await page.getByRole('combobox', { name: 'Language' }).selectOption('bn');
  // Wait for the save to land (the page switches to Bangla) before navigating away.
  await expect(page.getByRole('combobox', { name: 'ভাষা' })).toBeVisible();
  await page.goto('/accounts');
  await expect(page.getByRole('heading', { name: 'অ্যাকাউন্ট ও ওয়ালেট' })).toBeVisible();
  await expect(page.getByText('৳৫০০.০০').first()).toBeVisible();
});
