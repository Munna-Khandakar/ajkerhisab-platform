import { randomUUID } from 'node:crypto';
import { expect, type Page } from '@playwright/test';

const MAILPIT = process.env.MAILPIT_URL ?? 'http://127.0.0.1:8025';

export const uniqueEmail = (label = 'e2e') => `${label}-${randomUUID().slice(0, 8)}@example.test`;

/** Newest magic link sent to `email` (Mailpit API). */
export async function magicLink(email: string): Promise<string> {
  let link: string | undefined;
  await expect
    .poll(
      async () => {
        const search = await fetch(
          `${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${email}"`)}&limit=1`,
        );
        const { messages } = (await search.json()) as { messages: { ID: string }[] };
        if (!messages[0]) return null;
        const message = (await (
          await fetch(`${MAILPIT}/api/v1/message/${messages[0].ID}`)
        ).json()) as { Text: string };
        link = /https?:\/\/\S+\/api\/auth\/magic-link\/verify\S+/.exec(message.Text)?.[0];
        return link ?? null;
      },
      { timeout: 10_000 },
    )
    .not.toBeNull();
  return link!;
}

/** Sign in through the real UI and email link. Returns once the link has been followed. */
export async function signInWithEmail(page: Page, email: string) {
  await page.goto('/sign-in');
  await page.getByLabel(/email address|ইমেইল ঠিকানা/i).fill(email);
  await page.getByRole('button', { name: /continue with email|ইমেইল দিয়ে/i }).click();
  await expect(
    page.getByRole('heading', { name: /check your email|আপনার ইমেইল দেখুন/i }),
  ).toBeVisible();
  await page.goto(await magicLink(email));
}

/**
 * Complete onboarding in English with default goals. The accounts step keeps the defaults
 * (Cash and bKash); `accounts` toggles extra choices and fills opening balances by label.
 */
export async function completeOnboarding(
  page: Page,
  name = 'Rahim Uddin',
  accounts: { add?: string[]; opening?: Record<string, string>; objectives?: string[] } = {},
) {
  await expect(page).toHaveURL(/\/onboarding$/);
  await page.getByRole('combobox', { name: 'ভাষা' }).selectOption('en');
  await page.getByLabel('Your name').fill(name);
  await page.getByLabel('Workspace name').fill('Rahim’s money');
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(
    page.getByRole('heading', { name: 'What would you like to achieve?' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Control my spending' }).click();
  // More objectives (button names) add their widgets to the default dashboard.
  for (const goal of accounts.objectives ?? [])
    await page.getByRole('button', { name: goal }).click();
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('heading', { name: 'Where do you keep your money?' })).toBeVisible();
  for (const choice of accounts.add ?? []) await page.getByRole('button', { name: choice }).click();
  for (const [label, value] of Object.entries(accounts.opening ?? {})) {
    await page.getByLabel(label).fill(value);
  }
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('heading', { name: 'Your workspace is ready.' })).toBeVisible();
  await page.getByRole('button', { name: 'Start tracking' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
}

export const isMobile = (page: Page) => (page.viewportSize()?.width ?? 1280) < 1024;

/** Navigate with the sidebar (opening the drawer on small screens). */
export async function navigate(page: Page, name: string | RegExp) {
  if (isMobile(page)) await page.getByRole('button', { name: 'Open menu' }).click();
  const nav = isMobile(page) ? page.getByRole('dialog') : page.locator('aside');
  await nav.getByRole('link', { name }).click();
}

/** YYYY-MM-DD in Asia/Dhaka, `months` calendar months from today, on `day`. */
export function dhakaDate(months: number, day: number): string {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dhaka' }).format(new Date());
  const [y, m] = today.split('-').map(Number) as [number, number];
  const d = new Date(Date.UTC(y, m - 1 + months, day));
  return d.toISOString().slice(0, 10);
}

export const monthName = (date: string) =>
  new Intl.DateTimeFormat('en', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(
    new Date(`${date.slice(0, 7)}-15T00:00:00Z`),
  );

/** Record an expense or income in Cash on a given date (the Add transaction dialog). */
export async function recordDated(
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
