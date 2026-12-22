import { expect, test, type Page } from '@playwright/test';
import { completeOnboarding, signInWithEmail, uniqueEmail } from './support';

/** YYYY-MM-DD in Asia/Dhaka, `months` calendar months from today, on `day`. */
function dhakaDate(months: number, day: number): string {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dhaka' }).format(new Date());
  const [y, m] = today.split('-').map(Number) as [number, number];
  const d = new Date(Date.UTC(y, m - 1 + months, day));
  return d.toISOString().slice(0, 10);
}

const monthName = (date: string) =>
  new Intl.DateTimeFormat('en', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(
    new Date(`${date.slice(0, 7)}-15T00:00:00Z`),
  );

async function record(
  page: Page,
  kind: 'Expense' | 'Income',
  amount: string,
  category: string,
  date: string,
) {
  await page.getByRole('button', { name: 'Add transaction' }).last().click();
  const dialog = page.getByRole('dialog');
  await dialog.getByText(kind, { exact: true }).click();
  await dialog.getByLabel('Amount (BDT)').fill(amount);
  await dialog.getByLabel('Description').fill(`${category} ${date}`);
  await dialog.getByLabel('Date').fill(date);
  await dialog.getByRole('combobox', { name: 'Account' }).selectOption({ label: 'Cash' });
  await dialog.getByRole('combobox', { name: 'Category' }).selectOption({ label: category });
  await dialog.getByRole('button', { name: 'Record transaction' }).click();
  await expect(dialog).toBeHidden();
}

test('savings calculator: starts from your money, compares with your saving, creates a goal', async ({
  page,
}) => {
  await signInWithEmail(page, uniqueEmail('savecalc'));
  await completeOnboarding(page, 'Rahim Uddin', {
    opening: { 'Opening balance · Cash': '10,000' },
  });

  await page.goto('/transactions');
  // Last month is the only full month: ৳30,000 income, ৳12,000 expenses. An entry two months
  // ago makes last month a full one; it is outside the window.
  await record(page, 'Expense', '100', 'Groceries', dhakaDate(-2, 10));
  await record(page, 'Income', '30,000', 'Salary', dhakaDate(-1, 10));
  await record(page, 'Expense', '12,000', 'Groceries', dhakaDate(-1, 12));
  // Cash: 10,000 + 30,000 − 12,000 − 100.

  await page.goto('/tools/savings');
  await expect(page.getByRole('heading', { name: 'Savings Calculator', level: 1 })).toBeVisible();
  await expect(page.getByText('Enter a target amount and date to see your plan.')).toBeVisible();
  await expect(page.getByText('Starting amount: ৳27,900.00')).toBeVisible();

  // ৳1,00,000 by the end of the month five months from now: six months, this one included.
  const targetDate = dhakaDate(6, 0);
  await page.getByLabel('Target amount (BDT)').fill('100,000');
  await page.getByLabel('Target date').fill(targetDate);
  await expect(page.getByTestId('savings-monthly')).toHaveText('৳12,016.67');
  await expect(
    page.getByText(`6 months, ${monthName(dhakaDate(0, 1))} to ${monthName(targetDate)}`),
  ).toBeVisible();
  await expect(
    page.getByText('Still needed: ৳72,100.00, after starting from ৳27,900.00.'),
  ).toBeVisible();
  const pace = page.getByTestId('savings-pace');
  await expect(pace).toContainText('Last full month');
  await expect(pace).toContainText('your income was ৳18,000.00 a month more than your expenses');
  await expect(pace).toContainText('That covers this plan.');
  await expect(pace).toContainText(`reach the target in ${monthName(dhakaDate(4, 1))}`);

  // Start from nothing and aim higher: the plan needs more than last month's saving.
  await page.getByRole('combobox', { name: 'Start from' }).selectOption('An amount I type');
  await page.getByLabel('Target amount (BDT)').fill('200,000');
  await expect(page.getByTestId('savings-monthly')).toHaveText('৳33,333.34');
  await expect(pace).toContainText('That’s ৳15,333.34 a month short of this plan.');
  await expect(pace).toContainText(`reach the target in ${monthName(dhakaDate(11, 1))}`);
  await page.getByLabel('Already saved (BDT, optional)').fill('abc');
  await expect(page.getByText('Enter the amount saved so far, or leave it empty.')).toBeVisible();
  await page.getByLabel('Already saved (BDT, optional)').fill('');

  // A past date is refused.
  await page.getByLabel('Target date').fill(dhakaDate(-1, 1));
  await expect(page.getByText('The target date can’t be in the past.')).toBeVisible();
  await page.getByLabel('Target date').fill(targetDate);

  // Turn the plan into a goal: the form is pre-filled, nothing is saved until Save.
  await page.getByRole('combobox', { name: 'Start from' }).selectOption('One account');
  await page
    .getByRole('combobox', { name: 'Account' })
    .selectOption({ label: 'Cash · ৳27,900.00' });
  await page.getByRole('button', { name: 'Create a goal from this plan' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByLabel('Target amount (BDT)')).toHaveValue('200000');
  await expect(dialog.getByLabel('Target date (optional)')).toHaveValue(targetDate);
  await expect(dialog.getByRole('combobox', { name: 'Kept in (optional)' })).toHaveValue(/.+/);
  await expect(dialog.getByLabel('Already set aside (BDT, optional)')).toHaveValue('');
  await dialog.getByLabel('Goal name').fill('New motorbike');
  await dialog.getByRole('button', { name: 'Save goal' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('status')).toContainText('Goal “New motorbike” created.');

  // Start from that goal: its target and date fill in; no second goal is offered.
  await page.getByRole('combobox', { name: 'Start from' }).selectOption('A savings goal');
  await page
    .getByRole('combobox', { name: 'Savings goal' })
    .selectOption({ label: 'New motorbike · ৳0.00' });
  await expect(page.getByText('Starting amount: ৳0.00')).toBeVisible();
  await expect(page.getByTestId('savings-monthly')).toHaveText('৳33,333.34');
  await expect(page.getByRole('button', { name: 'Create a goal from this plan' })).toBeHidden();

  await page.goto('/goals');
  await expect(page.getByRole('listitem').filter({ hasText: 'New motorbike' })).toContainText(
    'Kept in Cash',
  );
});

test('savings calculator: no comparison before a full month of records', async ({ page }) => {
  await signInWithEmail(page, uniqueEmail('savecalc-new'));
  await completeOnboarding(page, 'Karim Ahmed', {
    opening: { 'Opening balance · Cash': '5,000' },
  });
  await page.goto('/tools/savings');
  await page.getByLabel('Target amount (BDT)').fill('5,000');
  await page.getByLabel('Target date').fill(dhakaDate(1, 0));
  await expect(page.getByText('Your starting amount already covers this target.')).toBeVisible();
  await expect(page.getByTestId('savings-monthly')).toHaveText('৳0.00');
  await expect(page.getByTestId('savings-pace')).toContainText(
    'The comparison appears after your first full month of records.',
  );
});
