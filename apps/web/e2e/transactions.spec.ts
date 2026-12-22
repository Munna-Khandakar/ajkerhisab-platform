import { readFileSync } from 'node:fs';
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
  // The dashboard offers guided actions instead of a row of ৳0 figures.
  await page.goto('/dashboard');
  await expect(page.getByText('No financial records yet')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Summary for the month' })).toHaveCount(0);
});

test('transfers and card payments move money without touching income or expense', async ({
  page,
}) => {
  await signInWithEmail(page, uniqueEmail('tx-move'));
  await completeOnboarding(page, 'Rahim Uddin', {
    add: ['Credit card'],
    opening: { 'Opening balance · Cash': '10,000', 'Amount owed · Credit card': '4500' },
  });

  await page.goto('/accounts/transfers');
  await expect(page.getByRole('heading', { name: 'Account transfers', level: 1 })).toBeVisible();
  await expect(page.getByText('No transactions in this period.')).toBeVisible();

  // Transfer Cash → bKash.
  await page.getByRole('button', { name: 'New transfer' }).first().click();
  let dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('radio', { name: 'Transfer' })).toBeChecked();
  await expect(dialog.getByText(/never income or expense/)).toBeVisible();
  await dialog.getByLabel('Amount (BDT)').fill('২০০০');
  await dialog.getByRole('combobox', { name: 'From account' }).selectOption({ label: 'Cash' });
  await dialog.getByRole('combobox', { name: 'To account' }).selectOption({ label: 'bKash' });
  await dialog.getByLabel('Description').fill('Top up bKash');
  await dialog.getByRole('button', { name: 'Record transaction' }).click();
  await expect(dialog).toBeHidden();
  const transfer = page.getByRole('button', { name: 'Details: Top up bKash' });
  await expect(transfer).toContainText('Cash → bKash');
  await expect(transfer).toContainText('৳2,000.00');

  // Card payment: never more than the card owes.
  await page.getByRole('button', { name: 'New transfer' }).first().click();
  dialog = page.getByRole('dialog');
  await dialog.getByText('Card payment', { exact: true }).click();
  await dialog.getByRole('combobox', { name: 'From account' }).selectOption({ label: 'Cash' });
  await dialog
    .getByRole('combobox', { name: 'Credit card' })
    .selectOption({ label: 'Credit card' });
  await expect(dialog.getByText('Owes ৳4,500.00')).toBeVisible();
  await dialog.getByLabel('Amount (BDT)').fill('5000');
  await dialog.getByLabel('Description').fill('Card bill');
  await dialog.getByRole('button', { name: 'Record transaction' }).click();
  await expect(dialog.getByText('A card payment can’t be more than the card owes.')).toBeVisible();
  await dialog.getByLabel('Amount (BDT)').fill('4500');
  await dialog.getByRole('button', { name: 'Record transaction' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('button', { name: 'Details: Card bill' })).toContainText(
    'Card payment · Cash → Credit card',
  );

  // Details show both accounts; Transfers lists transfers only.
  await page.getByRole('button', { name: 'Details: Top up bKash' }).click();
  dialog = page.getByRole('dialog');
  await expect(dialog.getByText('To account')).toBeVisible();
  await dialog.getByRole('button', { name: 'Close' }).click();
  await page.goto('/transactions/transfer');
  await expect(page.getByRole('button', { name: 'Details: Top up bKash' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Details: Card bill' })).toHaveCount(0);

  // Balances: Cash ৳10,000 − ৳2,000 − ৳4,500; bKash ৳2,000; the card owes nothing.
  await page.goto('/accounts');
  const card = (name: string) =>
    page
      .getByRole('listitem')
      .filter({ has: page.getByRole('heading', { name, level: 3, exact: true }) });
  await expect(card('Cash')).toContainText('৳3,500.00');
  await expect(card('bKash')).toContainText('৳2,000.00');
  await expect(card('Credit card')).toContainText('৳0.00');
  // Liquid ৳5,500.00 = ৳10,000 − ৳4,500 paid to the card; transfers don't change it.
  const kpi = (label: string) =>
    page.locator('dl > div, dl > *').filter({ hasText: label }).first();
  await expect(kpi('Liquid balance')).toContainText('৳5,500.00');
  await expect(kpi('Liabilities')).toContainText('৳0.00');
});

test('a split expense breaks one payment down by category and must add up', async ({ page }) => {
  await signInWithEmail(page, uniqueEmail('tx-split'));
  await completeOnboarding(page, 'Rahim Uddin', {
    opening: { 'Opening balance · Cash': '10,000' },
  });

  await page.goto('/transactions/expense');
  await page.getByRole('button', { name: 'Split expense' }).last().click();
  let dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('radio', { name: 'Expense' })).toBeChecked();
  await expect(dialog.getByRole('group', { name: 'Breakdown' })).toBeVisible();
  await dialog.getByLabel('Amount (BDT)').fill('1000');
  await dialog.getByRole('combobox', { name: 'Account' }).selectOption({ label: 'Cash' });
  await dialog.getByLabel('Description').fill('Eid bazar');
  await dialog
    .getByRole('combobox', { name: 'Category 1', exact: true })
    .selectOption({ label: 'Groceries' });
  await dialog.getByLabel('Amount 1', { exact: true }).fill('750');
  await dialog
    .getByRole('combobox', { name: 'Category 2', exact: true })
    .selectOption({ label: 'Dining out' });
  await dialog.getByLabel('Amount 2', { exact: true }).fill('200');
  await expect(dialog.getByText('৳50.00 left to assign')).toBeVisible();
  // Nothing is sent until the lines add up exactly.
  await dialog.getByRole('button', { name: 'Record transaction' }).click();
  await expect(dialog.getByText('The split amounts must add up to the total.')).toBeVisible();
  await dialog.getByLabel('Amount 2', { exact: true }).fill('২৫০');
  await expect(dialog.getByText('Adds up to the total')).toBeVisible();
  await dialog.getByRole('button', { name: 'Record transaction' }).click();
  await expect(dialog).toBeHidden();

  const row = page.getByRole('button', { name: 'Details: Eid bazar' });
  await expect(row).toContainText('Split · 2 categories · Cash');
  await expect(row).toContainText('−৳1,000.00');

  // Details list each category; editing the breakdown records a correction.
  await row.click();
  dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('listitem').filter({ hasText: 'Groceries' })).toContainText(
    '৳750.00',
  );
  await expect(dialog.getByRole('listitem').filter({ hasText: 'Dining out' })).toContainText(
    '৳250.00',
  );
  await dialog.getByRole('button', { name: 'Edit' }).click();
  await dialog.getByRole('button', { name: 'Add category' }).click();
  await dialog
    .getByRole('combobox', { name: 'Category 3', exact: true })
    .selectOption({ label: 'Shopping' });
  await dialog.getByLabel('Amount 3', { exact: true }).fill('100');
  await dialog.getByLabel('Amount 1', { exact: true }).fill('650');
  await dialog.getByRole('button', { name: 'Save changes' }).click();
  await expect(dialog.getByText('Edited')).toBeVisible();
  await expect(dialog.getByRole('listitem').filter({ hasText: 'Shopping' })).toContainText(
    '৳100.00',
  );
  await expect(dialog.getByText(/Split: Groceries, Dining out/)).toBeVisible();

  // Back to a single category.
  await dialog.getByRole('button', { name: 'Edit' }).click();
  await dialog.getByRole('button', { name: 'Use one category' }).click();
  await dialog.getByRole('combobox', { name: 'Category' }).selectOption({ label: 'Groceries' });
  await dialog.getByRole('button', { name: 'Save changes' }).click();
  await expect(dialog.getByText('Edited')).toBeVisible();
  await dialog.getByRole('button', { name: 'Close' }).click();
  await expect(page.getByRole('button', { name: 'Details: Eid bazar' })).toContainText(
    'Groceries · Cash',
  );

  // One payment left Cash, whatever the breakdown.
  await page.goto('/accounts');
  const kpi = (label: string) =>
    page.locator('dl > div, dl > *').filter({ hasText: label }).first();
  await expect(kpi('Liquid balance')).toContainText('৳9,000.00');
});

test('refund an expense, then reverse the refund and the expense', async ({ page }) => {
  await signInWithEmail(page, uniqueEmail('tx-refund'));
  await completeOnboarding(page, 'Rahim Uddin', {
    opening: { 'Opening balance · Cash': '10,000' },
  });

  await page.goto('/transactions/expense');
  await page.getByRole('button', { name: 'Add transaction' }).last().click();
  let dialog = page.getByRole('dialog');
  await dialog.getByLabel('Amount (BDT)').fill('2000');
  await dialog.getByRole('combobox', { name: 'Account' }).selectOption({ label: 'Cash' });
  await dialog.getByRole('combobox', { name: 'Category' }).selectOption({ label: 'Shopping' });
  await dialog.getByLabel('Description').fill('Shirt');
  await dialog.getByRole('button', { name: 'Record transaction' }).click();
  await expect(dialog).toBeHidden();

  // Refund part of it: never more than the expense.
  await page.getByRole('button', { name: 'Details: Shirt' }).click();
  dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Record refund' }).click();
  await expect(dialog.getByRole('heading', { name: 'Record refund' })).toBeVisible();
  await expect(dialog.getByText('Up to ৳2,000.00 can still be refunded.')).toBeVisible();
  await expect(dialog.getByLabel('Description')).toHaveValue('Refund: Shirt');
  await dialog.getByLabel('Amount (BDT)').fill('2500');
  await dialog.getByRole('button', { name: 'Record refund' }).click();
  await expect(dialog.getByText('Refunds can’t add up to more than the expense.')).toBeVisible();
  await dialog.getByLabel('Amount (BDT)').fill('৫০০');
  await dialog.getByRole('button', { name: 'Record refund' }).click();
  await expect(dialog.getByRole('heading', { name: 'Refund: Shirt' })).toBeVisible();

  // The refund links back to the expense, which shows what was refunded and stays locked.
  await dialog.getByRole('button', { name: 'Shirt', exact: true }).click();
  await expect(dialog.getByText('৳500.00 of ৳2,000.00')).toBeVisible();
  await dialog.getByRole('button', { name: 'Reverse', exact: true }).click();
  await dialog.getByRole('button', { name: 'Reverse transaction' }).click();
  await expect(dialog.getByText('This expense has refunds. Reverse them first.')).toBeVisible();
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await dialog.getByRole('button', { name: 'Edit' }).click();
  await expect(dialog.getByText(/This expense has refunds, so its type/)).toBeVisible();
  await expect(dialog.getByLabel('Amount (BDT)')).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Cancel' }).click();

  // Refunds are listed with expenses, as money back.
  const refundRow = page.getByRole('button', { name: 'Details: Refund: Shirt' });
  await expect(refundRow).toContainText('Refund · Shopping · Cash');
  await expect(refundRow).toContainText('+৳500.00');

  // Reverse the refund, then the expense: both stay listed, marked Reversed.
  await refundRow.click();
  dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Reverse', exact: true }).click();
  await expect(dialog.getByText(/cancels its effect on your balances/)).toBeVisible();
  await dialog.getByRole('button', { name: 'Reverse transaction' }).click();
  await expect(dialog.getByText(/This transaction was reversed/)).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Edit' })).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Close' }).click();
  await expect(refundRow).toContainText('Reversed');

  await page.getByRole('button', { name: 'Details: Shirt' }).click();
  dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Reverse', exact: true }).click();
  await dialog.getByRole('button', { name: 'Reverse transaction' }).click();
  await expect(dialog.getByText(/This transaction was reversed/)).toBeVisible();
  await dialog.getByRole('button', { name: 'Close' }).click();
  await expect(page.getByRole('button', { name: 'Details: Shirt' })).toContainText('Reversed');

  // Nothing reversed counts: Cash is back where it started.
  await page.goto('/accounts');
  const kpi = (label: string) =>
    page.locator('dl > div, dl > *').filter({ hasText: label }).first();
  await expect(kpi('Liquid balance')).toContainText('৳10,000.00');

  await page.goto('/activity');
  await expect(page.getByText('Refund recorded').first()).toBeVisible();
  await expect(page.getByText('Transaction reversed').first()).toBeVisible();
});

test('search and filter transactions by text, category, tag and date range', async ({ page }) => {
  await signInWithEmail(page, uniqueEmail('tx-search'));
  await completeOnboarding(page, 'Rahim Uddin', {
    opening: { 'Opening balance · Cash': '10,000' },
  });

  const record = async (
    kind: 'Expense' | 'Income',
    amount: string,
    description: string,
    category: string,
    tag?: string,
  ) => {
    await page.getByRole('button', { name: 'Add transaction' }).last().click();
    const dialog = page.getByRole('dialog');
    await dialog.getByText(kind, { exact: true }).click();
    await expect(dialog.getByRole('radio', { name: kind })).toBeChecked();
    await dialog.getByLabel('Amount (BDT)').fill(amount);
    await dialog.getByLabel('Description').fill(description);
    await dialog.getByRole('combobox', { name: 'Account' }).selectOption({ label: 'Cash' });
    await dialog.getByRole('combobox', { name: 'Category' }).selectOption({ label: category });
    if (tag) await dialog.getByRole('button', { name: tag }).click();
    await dialog.getByRole('button', { name: 'Record transaction' }).click();
    await expect(dialog).toBeHidden();
  };

  await page.goto('/transactions');
  await record('Expense', '500', 'Weekly bazar', 'Groceries', 'Essential');
  await record('Expense', '1200', 'Dinner with friends', 'Dining out');
  await record('Income', '5000', 'December salary', 'Salary');

  const row = (name: string) => page.getByRole('button', { name: `Details: ${name}` });
  const filters = page.getByRole('search', { name: 'Filters' });
  const search = filters.getByRole('searchbox', { name: 'Search transactions' });
  await expect(row('December salary')).toBeVisible();

  // Text matches descriptions and category names, ignoring case.
  await search.fill('DINNER');
  await expect(row('Weekly bazar')).toHaveCount(0);
  await expect(row('Dinner with friends')).toBeVisible();
  await search.fill('groceries');
  await expect(row('Dinner with friends')).toHaveCount(0);
  await expect(row('Weekly bazar')).toBeVisible();
  await filters.getByRole('button', { name: 'Clear filters' }).click();
  await expect(search).toHaveValue('');
  await expect(row('December salary')).toBeVisible();

  // Pickers apply at once and combine.
  await filters.getByRole('combobox', { name: 'Category' }).selectOption({ label: 'Dining out' });
  await expect(row('Weekly bazar')).toHaveCount(0);
  await expect(row('Dinner with friends')).toBeVisible();
  await filters.getByRole('combobox', { name: 'Tag' }).selectOption({ label: 'Essential' });
  await expect(page.getByText('No transactions match these filters.')).toBeVisible();
  await page.getByRole('button', { name: 'Clear filters' }).last().click();
  await filters.getByRole('combobox', { name: 'Tag' }).selectOption({ label: 'Essential' });
  await expect(row('Weekly bazar')).toBeVisible();
  await expect(row('December salary')).toHaveCount(0);
  await filters.getByRole('button', { name: 'Clear filters' }).click();

  // A custom date range: an old range is empty, this month again lists everything.
  await page.getByRole('button', { name: 'Custom range' }).click();
  await page.getByLabel('From', { exact: true }).fill('2020-01-01');
  await expect(row('December salary')).toBeVisible();
  await page.getByLabel('To', { exact: true }).fill('2020-01-31');
  await expect(page.getByText('No transactions in this period.')).toBeVisible();
  await page.getByRole('button', { name: 'This month' }).click();
  await expect(row('Weekly bazar')).toBeVisible();

  // Each list offers only the filters that fit it.
  await page.goto('/transactions/expense');
  const expenseCategories = page
    .getByRole('search', { name: 'Filters' })
    .getByRole('combobox', { name: 'Category' });
  await expect(expenseCategories.getByRole('option', { name: 'Groceries' })).toHaveCount(1);
  await expect(expenseCategories.getByRole('option', { name: 'Salary' })).toHaveCount(0);
  await page.goto('/accounts/transfers');
  const movementFilters = page.getByRole('search', { name: 'Filters' });
  await expect(movementFilters.getByRole('combobox', { name: 'Account' })).toBeVisible();
  await expect(movementFilters.getByRole('combobox', { name: 'Category' })).toHaveCount(0);
  await expect(movementFilters.getByRole('combobox', { name: 'Payee or payer' })).toHaveCount(0);
});

test('the dashboard sums the month from the ledger: balance, income, expenses, cash flow', async ({
  page,
}) => {
  await signInWithEmail(page, uniqueEmail('tx-summary'));
  await completeOnboarding(page, 'Rahim Uddin', {
    add: ['Credit card'],
    opening: { 'Opening balance · Cash': '10,000' },
  });

  const record = async (kind: string, amount: string, description: string, account: string) => {
    await page.getByRole('button', { name: 'Add transaction' }).last().click();
    const dialog = page.getByRole('dialog');
    await dialog.getByText(kind, { exact: true }).click();
    await dialog.getByLabel('Amount (BDT)').fill(amount);
    await dialog.getByLabel('Description').fill(description);
    await dialog.getByRole('combobox', { name: 'Account' }).selectOption({ label: account });
    await dialog
      .getByRole('combobox', { name: 'Category' })
      .selectOption({ label: kind === 'Income' ? 'Salary' : 'Groceries' });
    await dialog.getByRole('button', { name: 'Record transaction' }).click();
    await expect(dialog).toBeHidden();
  };
  await page.goto('/transactions');
  await record('Income', '5000', 'Salary', 'Cash');
  await record('Expense', '1500', 'Bazar', 'Cash');
  // On the card: an expense, but no cash has left yet.
  await record('Expense', '700', 'Online order', 'Credit card');

  await page.goto('/dashboard');
  const summary = page.getByRole('region', { name: 'Summary for the month' });
  const kpi = (label: string) => summary.locator('dl > *').filter({ hasText: label }).first();
  await expect(kpi('Liquid balance')).toContainText('৳13,500.00');
  await expect(kpi('Income')).toContainText('৳5,000.00');
  await expect(kpi('Expenses')).toContainText('৳2,200.00');
  await expect(kpi('Net cash flow')).toContainText('+৳3,500.00');

  // Last month: before the accounts were opened.
  await page.getByRole('button', { name: 'Previous month' }).click();
  await expect(kpi('Income')).toContainText('৳0.00');
  await expect(kpi('Liquid balance')).toContainText('৳0.00');
  await expect(kpi('Liquid balance')).toContainText('On ');
  await page.getByRole('button', { name: 'This month' }).click();
  await expect(kpi('Expenses')).toContainText('৳2,200.00');
  await expect(kpi('Liquid balance')).toContainText('Cash, bank, mobile wallets and savings');
});

test('export the filtered list as CSV', async ({ page }) => {
  await signInWithEmail(page, uniqueEmail('tx-export'));
  await completeOnboarding(page, 'Rahim Uddin', {
    opening: { 'Opening balance · Cash': '10,000' },
  });
  const record = async (amount: string, description: string, category: string) => {
    await page.getByRole('button', { name: 'Add transaction' }).last().click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Amount (BDT)').fill(amount);
    await dialog.getByLabel('Description').fill(description);
    await dialog.getByRole('combobox', { name: 'Account' }).selectOption({ label: 'Cash' });
    await dialog.getByRole('combobox', { name: 'Category' }).selectOption({ label: category });
    await dialog.getByRole('button', { name: 'Record transaction' }).click();
    await expect(dialog).toBeHidden();
  };
  await page.goto('/transactions');
  // No rows, nothing to export.
  await expect(page.getByRole('button', { name: 'Export CSV' })).toHaveCount(0);
  await record('1250.50', '=SUM(A1:A9) bazar', 'Groceries');
  await record('300', 'ঈদের কেনাকাটা', 'Shopping');

  // The file holds what the list shows: here, the Groceries filter.
  await page
    .getByRole('search', { name: 'Filters' })
    .getByRole('combobox', { name: 'Category' })
    .selectOption({ label: 'Groceries' });
  await expect(page.getByRole('button', { name: /Details: ঈদের/ })).toHaveCount(0);
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Export CSV' }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/^ajkerhisab-transactions-\d{4}-\d{2}-\d{2}\.csv$/);
  const text = readFileSync(await download.path(), 'utf8');
  expect(text.charCodeAt(0)).toBe(0xfeff);
  const lines = text.slice(1).trimEnd().split('\r\n');
  expect(lines[0]).toBe(
    'date,type,amount_bdt,account,destination,category,splits,description,note,payee,tags,source,status,id,refund_of_id',
  );
  expect(lines).toHaveLength(2);
  expect(lines[1]).toContain('"expense","1250.50","Cash","","Groceries"');
  // A formula in a description is neutralized.
  expect(lines[1]).toContain(`"'=SUM(A1:A9) bazar"`);

  // Without the filter, Bangla text comes through intact.
  await page
    .getByRole('search', { name: 'Filters' })
    .getByRole('button', { name: 'Clear filters' })
    .click();
  await expect(page.getByRole('button', { name: /Details: ঈদের/ })).toBeVisible();
  const [all] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Export CSV' }).click(),
  ]);
  const allText = readFileSync(await all.path(), 'utf8');
  expect(allText).toContain('"ঈদের কেনাকাটা"');
  expect(allText.trimEnd().split('\r\n')).toHaveLength(3);
});

test('import a CSV file: review rows, keep a duplicate, import', async ({ page }) => {
  await signInWithEmail(page, uniqueEmail('tx-import'));
  await completeOnboarding(page, 'Rahim Uddin', {
    opening: { 'Opening balance · Cash': '10,000' },
  });
  await page.goto('/transactions');
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dhaka' }).format(new Date());
  const upload = async (name: string, lines: string[]) => {
    await dialog
      .getByRole('combobox', { name: 'Record in account' })
      .selectOption({ label: 'Cash' });
    await dialog.getByLabel('CSV file').setInputFiles({
      name,
      mimeType: 'text/csv',
      buffer: Buffer.from(lines.join('\r\n'), 'utf8'),
    });
    await dialog.getByRole('button', { name: 'Review rows' }).click();
  };
  // The empty list repeats the page's actions, so there can be two.
  await page.getByRole('button', { name: 'Import CSV' }).first().click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: 'Import transactions' })).toBeVisible();

  // A file without the needed columns is refused with the reason.
  await upload('wrong.csv', ['date,amount', `${today},10`]);
  await expect(dialog.getByRole('alert')).toHaveText(
    'The file needs these columns: type, amount_bdt, category, description.',
  );

  await upload('march.csv', [
    'date,type,amount_bdt,category,description',
    `${today},expense,250,Groceries,Imported bazar`,
    `${today},income,1000,Salary,Imported salary`,
    `${today},expense,250.00,Groceries,imported BAZAR`,
    `${today},expense,abc,Groceries,Bad amount`,
    `${today},expense,10,Nope,Unknown category`,
  ]);
  await expect(dialog.getByRole('heading', { name: 'Review import' })).toBeVisible();
  const show = dialog.getByRole('group', { name: 'Show rows' });
  await expect(show.getByRole('button')).toHaveText([
    'All · 5',
    'Ready · 2',
    'Duplicates · 1',
    'Errors · 2',
  ]);
  await expect(dialog.getByText('Amount: Enter an amount above zero')).toBeVisible();
  await expect(dialog.getByText('Category: No category of this type has this name.')).toBeVisible();
  await expect(dialog.getByText('Same as row 2.')).toBeVisible();
  await show.getByRole('button', { name: 'Errors · 2' }).click();
  await expect(dialog.getByRole('listitem')).toHaveCount(2);
  await show.getByRole('button', { name: 'All · 5' }).click();

  // Nothing is recorded yet.
  await expect(page.getByRole('button', { name: /Details: Imported/ })).toHaveCount(0);

  await dialog.getByRole('checkbox', { name: 'Import anyway' }).check();
  await dialog.getByRole('button', { name: 'Import transactions (3)' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('status').filter({ hasText: 'Imported 3 of 5 rows.' })).toBeVisible();
  await expect(page.getByRole('button', { name: /Details: Imported bazar/ })).toHaveCount(1);
  await expect(page.getByRole('button', { name: /Details: imported BAZAR/ })).toHaveCount(1);
  await expect(page.getByRole('button', { name: /Details: Imported salary/ })).toHaveCount(1);
});
