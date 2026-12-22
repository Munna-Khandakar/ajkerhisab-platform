import { expect, test, type Page } from '@playwright/test';
import { completeOnboarding, navigate, signInWithEmail, uniqueEmail } from './support';

async function record(
  page: Page,
  kind: 'Expense' | 'Income',
  amount: string,
  description: string,
  category: string,
) {
  await page.getByRole('button', { name: 'Add transaction' }).last().click();
  const dialog = page.getByRole('dialog');
  await dialog.getByText(kind, { exact: true }).click();
  await expect(dialog.getByRole('radio', { name: kind })).toBeChecked();
  await dialog.getByLabel('Amount (BDT)').fill(amount);
  await dialog.getByLabel('Description').fill(description);
  await dialog.getByRole('combobox', { name: 'Account' }).selectOption({ label: 'Cash' });
  await dialog.getByRole('combobox', { name: 'Category' }).selectOption({ label: category });
  await dialog.getByRole('button', { name: 'Record transaction' }).click();
  await expect(dialog).toBeHidden();
}

test('reports: overview, cash flow, spending and net worth reconcile; export CSV', async ({
  page,
}) => {
  await signInWithEmail(page, uniqueEmail('reports'));
  await completeOnboarding(page, 'Rahim Uddin', {
    opening: { 'Opening balance · Cash': '10,000' },
  });
  await page.goto('/transactions');
  await record(page, 'Income', '5,000', 'Salary', 'Salary');
  await record(page, 'Expense', '1,200', 'Weekly bazar', 'Groceries');
  await record(page, 'Expense', '300', 'Dinner', 'Dining out');

  // Overview: this month's figures, the trend chart and top spending.
  await page.goto('/reports');
  await expect(page.getByRole('heading', { name: 'Reports', level: 1 })).toBeVisible();
  const kpis = page.locator('dl').first();
  await expect(kpis).toContainText('৳5,000.00');
  await expect(kpis).toContainText('৳1,500.00');
  await expect(kpis).toContainText('৳13,500.00'); // net worth: 10,000 + 5,000 − 1,500
  await expect(page.getByRole('img', { name: /Income vs expenses/ })).toBeVisible();
  await expect(page.getByRole('row', { name: 'Groceries' })).toContainText('৳1,200.00');
  await expect(page.getByRole('row', { name: 'Groceries' })).toContainText('80.0%');

  // Cash flow: the last 12 months by default, then a fiscal year.
  await page.goto('/reports/cashflow');
  await expect(page.getByRole('heading', { name: 'Cash flow', level: 1 })).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'Period' })).toHaveValue('last12');
  const total = page.locator('tfoot tr');
  await expect(total).toContainText('৳5,000.00');
  await expect(total).toContainText('৳1,500.00');
  await expect(total).toContainText('৳3,500.00');
  await expect(page.locator('tbody tr')).toHaveCount(12);
  await page.getByRole('combobox', { name: 'Period' }).selectOption('year');
  await page.getByRole('combobox', { name: 'Year type' }).selectOption('fiscal');
  await expect(page.getByRole('combobox', { name: 'Year', exact: true })).toContainText(
    /FY \d{4}–\d{2}/,
  );
  await expect(total).toContainText('৳3,500.00');

  // Export CSV downloads the report for the chosen period.
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export CSV' }).click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/^ajkerhisab-cashflow-\d{4}-07-to-\d{4}-\d{2}\.csv$/);

  // Spending keeps the chosen period; income by source too.
  await navigate(page, 'Spending');
  await expect(page.getByRole('heading', { name: 'Spending', level: 1 })).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'Period' })).toHaveValue('year');
  await expect(page.getByRole('row', { name: 'Groceries' })).toContainText('৳1,200.00');
  await expect(page.getByRole('row', { name: 'Dining out' })).toContainText('20.0%');
  await page.getByRole('combobox', { name: 'Show' }).selectOption('income');
  await expect(page.getByRole('row', { name: 'Salary' })).toContainText('100.0%');

  // Net worth: balances on today, debts and all.
  await page.goto('/reports/networth');
  await expect(page.getByRole('heading', { name: 'Net worth', level: 1 })).toBeVisible();
  await expect(page.locator('dl').first()).toContainText('৳13,500.00');
  await expect(page.getByRole('img', { name: /Net worth over time/ })).toBeVisible();
  await expect(page.getByRole('row', { name: 'Cash' })).toContainText('৳13,500.00');

  await page.goto('/activity');
  await expect(page.getByText('Report exported')).toBeVisible();
});

test('reports: an empty workspace explains itself', async ({ page }) => {
  await signInWithEmail(page, uniqueEmail('reports-empty'));
  await completeOnboarding(page);
  await page.goto('/reports/cashflow');
  await expect(page.getByRole('heading', { name: 'Cash flow', level: 1 })).toBeVisible();
  await expect(page.getByText('Nothing recorded in this period.')).toBeVisible();
  await page.goto('/reports/spending');
  await expect(page.getByText('Nothing recorded in this period.')).toBeVisible();
});

test('reports: budgets, savings and debt for a period', async ({ page }) => {
  await signInWithEmail(page, uniqueEmail('reports-planning'));
  await completeOnboarding(page, 'Rahim Uddin', {
    opening: { 'Opening balance · Cash': '10,000' },
  });
  await page.goto('/transactions');
  await record(page, 'Expense', '1,200', 'Weekly bazar', 'Groceries');

  // An overall budget of ৳1,000 this month: overspent.
  await page.goto('/budgets');
  await page.getByRole('button', { name: 'Set budget' }).first().click();
  let dialog = page.getByRole('dialog');
  await dialog.getByLabel('Monthly limit (BDT)').fill('1,000');
  await dialog.getByRole('button', { name: 'Save budget' }).click();
  await expect(dialog).toBeHidden();

  // A goal with ৳2,000 already set aside.
  await page.goto('/goals');
  await page.getByRole('button', { name: 'Create goal' }).first().click();
  dialog = page.getByRole('dialog');
  await dialog.getByLabel('Goal name').fill('Eid shopping');
  await dialog.getByLabel('Target amount (BDT)').fill('8,000');
  await dialog.getByLabel('Already set aside (BDT, optional)').fill('2,000');
  await dialog.getByRole('button', { name: 'Save goal' }).click();
  await expect(dialog).toBeHidden();

  // ৳3,000 borrowed into Cash, ৳500 repaid with ৳50 interest.
  await page.goto('/debt/borrowed');
  await page.getByRole('button', { name: 'Record borrowing' }).first().click();
  dialog = page.getByRole('dialog');
  await dialog.getByLabel('Name').fill('Loan from Karim');
  await dialog.getByLabel('Person or organization').fill('Karim');
  await dialog.getByLabel('Principal (BDT)').fill('3,000');
  await dialog.getByRole('combobox', { name: 'Received into' }).selectOption({ label: 'Cash' });
  await dialog.getByRole('button', { name: 'Record principal' }).click();
  await expect(dialog).toBeHidden();
  await page.getByRole('button', { name: 'Record repayment: Loan from Karim' }).click();
  dialog = page.getByRole('dialog');
  await dialog.getByLabel('Principal (BDT)').fill('500');
  await dialog.getByLabel('Interest (BDT, optional)').fill('50');
  await dialog.getByRole('combobox', { name: 'Paid from' }).selectOption({ label: 'Cash' });
  await dialog.getByRole('button', { name: 'Record payment' }).click();
  await expect(dialog).toBeHidden();

  // The overview sums up the month.
  await page.goto('/reports');
  await expect(page.locator('[aria-labelledby="ov-budgets"]')).toContainText(
    '1 of 1 budgets overspent',
  );
  await expect(page.locator('[aria-labelledby="ov-savings"]')).toContainText('৳2,000.00');
  await expect(page.locator('[aria-labelledby="ov-debts"]')).toContainText('৳2,500.00');

  // The full report: spending includes the interest, as the budget counts it.
  await page.goto('/reports/planning');
  await expect(
    page.getByRole('heading', { name: 'Budgets, savings & debt', level: 1 }),
  ).toBeVisible();
  const budgets = page.locator('[aria-labelledby="rep-budgets"]');
  await expect(budgets).toContainText('৳1,000.00');
  await expect(budgets).toContainText('৳1,250.00');
  await expect(page.getByRole('row', { name: 'Eid shopping' })).toContainText('25%');
  const loan = page.getByRole('row', { name: 'Loan from Karim' });
  await expect(loan).toContainText('৳2,500.00');
  await expect(loan).toContainText('৳500.00');
  await expect(loan).toContainText('৳50.00');

  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export CSV: Debt summary' }).click();
  expect((await download).suggestedFilename()).toMatch(/^ajkerhisab-debts-/);
});
