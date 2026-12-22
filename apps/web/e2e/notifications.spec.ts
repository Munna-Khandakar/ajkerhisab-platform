import { expect, test } from '@playwright/test';
import { completeOnboarding, signInWithEmail, uniqueEmail } from './support';

test('notifications: a due bill shows in the bell until read; activity filters', async ({
  page,
}) => {
  await signInWithEmail(page, uniqueEmail('notifications'));
  await completeOnboarding(page, 'Rahim Uddin', {
    opening: { 'Opening balance · Cash': '10,000' },
  });
  await expect(
    page.getByRole('banner').getByRole('link', { name: 'Notifications', exact: true }),
  ).toBeVisible();

  // A bill due today.
  await page.goto('/bills');
  await page.getByRole('button', { name: 'New bill' }).first().click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Name').fill('Electricity bill');
  await dialog.getByLabel('Amount (BDT)').fill('2,300');
  await dialog.getByRole('combobox', { name: 'Expense category' }).selectOption({ index: 1 });
  await dialog.getByRole('combobox', { name: 'Repeats' }).selectOption('one_time');
  await dialog.getByRole('button', { name: 'Save bill' }).click();
  await expect(dialog).toBeHidden();

  const bell = page.getByRole('banner').getByRole('link', { name: 'Notifications, 1 unread' });
  await expect(bell).toBeVisible();
  await bell.click();
  await expect(page.getByRole('heading', { name: 'Notifications', level: 1 })).toBeVisible();
  const item = page.getByRole('listitem').filter({ hasText: 'Electricity bill is due soon' });
  await expect(item).toContainText('৳2,300.00 to pay');
  await expect(item).toContainText('New');

  await item.getByRole('button', { name: 'Mark read: Electricity bill is due soon' }).click();
  await expect(item).not.toContainText('New');
  await expect(
    page.getByRole('banner').getByRole('link', { name: 'Notifications', exact: true }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Mark all as read' })).toHaveCount(0);

  // Activity: filter by area, and a backwards date range is caught.
  await page.goto('/activity');
  await expect(page.getByText('Bill created')).toBeVisible();
  await page.getByRole('combobox', { name: 'Area' }).selectOption('accounts');
  await expect(page.getByText('Account added').first()).toBeVisible();
  await expect(page.getByText('Bill created')).toHaveCount(0);
  await page.getByRole('combobox', { name: 'Area' }).selectOption('security');
  await expect(page.getByText('Signed in').first()).toBeVisible();
  await expect(page.getByText('Account added')).toHaveCount(0);
  await page.getByLabel('From', { exact: true }).fill('2026-02-10');
  await page.getByLabel('To', { exact: true }).fill('2026-02-01');
  await expect(page.getByText('The end date must be on or after the start date.')).toBeVisible();
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await expect(page.getByText('Bill created')).toBeVisible();
});
