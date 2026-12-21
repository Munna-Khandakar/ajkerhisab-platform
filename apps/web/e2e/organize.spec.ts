import { expect, test } from '@playwright/test';
import { completeOnboarding, signInWithEmail, uniqueEmail } from './support';

test('organize: default categories, subcategories, archive/restore, payees and tags', async ({
  page,
}) => {
  await signInWithEmail(page, uniqueEmail('organize'));
  await completeOnboarding(page);

  // Categories: seeded defaults in the user's language, income and expense side by side.
  await page.goto('/categories');
  await expect(page.getByRole('heading', { name: 'Categories', level: 1 })).toBeVisible();
  const income = page.locator('[aria-labelledby="kind-income"]');
  const expense = page.locator('[aria-labelledby="kind-expense"]');
  await expect(income.getByText('Salary')).toBeVisible();
  await expect(expense.getByText('Zakat & charity')).toBeVisible();

  // Add a subcategory from its main category's row; the kind and parent are prefilled.
  await page.getByRole('button', { name: 'Add subcategory: Groceries' }).click();
  let dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Save changes' }).click();
  await expect(dialog.getByText('Enter a name.')).toBeVisible();
  await dialog.getByLabel('Name').fill('Fish & meat');
  await expect(dialog.getByRole('combobox', { name: 'Subcategory of' })).toHaveValue(/.+/);
  await dialog.getByRole('button', { name: 'Save changes' }).click();
  await expect(dialog).toBeHidden();
  await expect(expense.getByText('Fish & meat')).toBeVisible();
  await expect(expense.getByText('Subcategories: 1')).toBeVisible();

  // Duplicate names are explained, not silently dropped.
  await page.getByRole('button', { name: 'Add category' }).click();
  dialog = page.getByRole('dialog');
  await dialog.getByLabel('Name').fill('groceries');
  await dialog.getByRole('button', { name: 'Save changes' }).click();
  await expect(dialog.getByText('This name is already in use.')).toBeVisible();
  await dialog.getByRole('button', { name: 'Cancel' }).click();

  // The kind can't change once created.
  await page.getByRole('button', { name: 'Edit: Fish & meat' }).click();
  dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('combobox', { name: 'Kind' })).toBeDisabled();
  await dialog.getByRole('button', { name: 'Cancel' }).click();

  // Archiving a main category archives its subcategory; both come back on request.
  await page.getByRole('button', { name: 'Archive: Groceries' }).click();
  await expect(expense.getByText('Groceries')).toBeHidden();
  await expect(expense.getByText('Fish & meat')).toBeHidden();
  await page.getByRole('button', { name: 'Show archived (2)' }).click();
  await page.getByRole('button', { name: 'Restore: Groceries' }).click();
  // The main category must be active again before its subcategory can be restored.
  await expect(page.getByRole('button', { name: 'Archive: Groceries' })).toBeVisible();
  await page.getByRole('button', { name: 'Restore: Fish & meat' }).click();
  await expect(page.getByRole('button', { name: 'Archive: Fish & meat' })).toBeVisible();
  // Nothing is archived any more, so the archived toggle goes away.
  await expect(page.getByRole('button', { name: /archived/i })).toHaveCount(0);
  await expect(expense.getByText('Fish & meat')).toBeVisible();

  // Payees: empty state, add, edit, archive.
  await page.goto('/payees');
  await expect(page.getByText('No payees yet.', { exact: false })).toBeVisible();
  await page.getByRole('button', { name: 'Add payee' }).first().click();
  dialog = page.getByRole('dialog');
  await dialog.getByLabel('Name').fill('Apartment landlord');
  await dialog.getByRole('button', { name: 'Save changes' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText('Apartment landlord')).toBeVisible();
  await expect(page.getByText('Payee (you pay them)')).toBeVisible();
  await page.getByRole('button', { name: 'Edit: Apartment landlord' }).click();
  dialog = page.getByRole('dialog');
  await dialog.getByRole('combobox', { name: 'Type' }).selectOption('both');
  await dialog.getByRole('button', { name: 'Save changes' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText('Both', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Archive: Apartment landlord' }).click();
  await expect(page.getByRole('button', { name: 'Show archived (1)' })).toBeVisible();

  // Tags: defaults plus a new one.
  await page.goto('/tags');
  await expect(page.getByText('Essential', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Add tag' }).click();
  dialog = page.getByRole('dialog');
  await dialog.getByLabel('Name').fill('Wedding');
  await dialog.getByRole('button', { name: 'Save changes' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText('Wedding', { exact: true })).toBeVisible();

  // Every change is in the activity log.
  await page.goto('/activity');
  await expect(page.getByText('Category archived').first()).toBeVisible();
  await expect(page.getByText('Payee added').first()).toBeVisible();
  await expect(page.getByText('Tag created').first()).toBeVisible();
});
