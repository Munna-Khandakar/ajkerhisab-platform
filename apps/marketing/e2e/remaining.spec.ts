import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

async function calculators(page: Page, path = '/en/') {
  await page.goto(path);
  const tools = page.locator('.calculator-tools');
  await tools.scrollIntoViewIfNeeded();
  await expect(page.locator('astro-island').filter({ has: tools })).not.toHaveAttribute(
    'ssr',
    /.*/,
  );
  return tools;
}

test('sharing metadata uses localized, loadable 1200×630 images and matching robots host', async ({
  page,
  request,
}) => {
  for (const [path, lang] of [
    ['/', 'bn'],
    ['/en/', 'en'],
  ]) {
    await page.goto(path!);
    const canonical = new URL((await page.locator('link[rel="canonical"]').getAttribute('href'))!);
    const og = (await page.locator('meta[property="og:image"]').getAttribute('content'))!;
    expect(new URL(og).origin).toBe(canonical.origin);
    expect(new URL(og).pathname).toBe(`/social/og-${lang}.png`);
    await expect(page.locator('meta[name="twitter:image"]')).toHaveAttribute('content', og);
    await expect(page.locator('meta[name="twitter:card"]')).toHaveAttribute(
      'content',
      'summary_large_image',
    );
    const asset = await request.get(new URL(og).pathname);
    expect(asset.ok()).toBe(true);
    expect(asset.headers()['content-type']).toContain('image/png');
    const dimensions = await page.evaluate(async (src) => {
      const image = new Image();
      image.src = src;
      await image.decode();
      return [image.naturalWidth, image.naturalHeight];
    }, new URL(og).pathname);
    expect(dimensions).toEqual([1200, 630]);
    expect(await (await request.get('/robots.txt')).text()).toContain(
      `Sitemap: ${canonical.origin}/sitemap-index.xml`,
    );
  }
});

test('legal pages are linked, localized, dated and indexable', async ({ page }) => {
  await page.goto('/en/');
  await page.getByRole('link', { name: 'Privacy', exact: true }).click();
  await expect(page).toHaveURL(/\/en\/privacy\//);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Privacy notice');
  await expect(page.locator('time')).toHaveText('Effective December 24, 2026');
  await expect(page.locator('meta[name="robots"]')).toHaveCount(0);
  await expect(page.locator('link[hreflang="bn"]')).toHaveAttribute('href', /\/privacy\/$/);
  await page.getByRole('link', { name: 'বাংলা', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('গোপনীয়তার নোটিশ');
  await expect(page.locator('time')).toHaveAttribute('datetime', '2026-12-24');
  await expect(page.locator('meta[name="robots"]')).toHaveCount(0);
  await page.getByRole('link', { name: 'ব্যবহারের শর্ত' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('ব্যবহারের শর্ত');
  await expect(page.locator('time')).toHaveAttribute('datetime', '2026-12-24');
  await expect(page.locator('meta[name="robots"]')).toHaveCount(0);
  await page.getByRole('link', { name: 'English', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Terms of use');
  await expect(page.locator('time')).toHaveAttribute('datetime', '2026-12-24');
  await expect(page.locator('meta[name="robots"]')).toHaveCount(0);
});

test('calculator tabs work by keyboard and loan totals reconcile', async ({ page }) => {
  const tools = await calculators(page);
  await tools.getByRole('tab', { name: 'Savings', exact: true }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(tools.getByRole('tab', { name: 'Loan EMI' })).toBeFocused();
  await tools.getByLabel('Loan amount (৳)').fill('100');
  await tools.getByLabel('Annual interest rate (%)').fill('0');
  await tools.getByLabel('Loan term (months)').fill('3');
  await tools.getByRole('button', { name: 'Calculate', exact: true }).click();
  await expect(tools.getByTestId('loan-result')).toContainText('৳33.34');
  await expect(tools.getByTestId('loan-result')).toContainText('৳33.32');
  await expect(tools.getByTestId('loan-result')).toContainText('৳100.00');
  await tools.getByLabel('Annual interest rate (%)').fill('9.555');
  await expect(tools.getByTestId('loan-result')).toHaveCount(0);
  await tools.getByRole('button', { name: 'Calculate', exact: true }).click();
  await expect(tools.getByRole('alert')).toContainText('two decimal places');
});

test('tax assumptions, band breakdown and local scenario export work', async ({ page }) => {
  const tools = await calculators(page);
  await tools.getByRole('tab', { name: 'Income tax', exact: true }).click();
  await expect(tools.getByTestId('tax-advice')).toHaveText(
    'This is an estimate, not tax advice. Before you file a return or make a financial decision, you must consult a qualified tax lawyer.',
  );
  await tools.getByLabel('Annual taxable income (৳)').fill('700000');
  await tools.getByRole('button', { name: 'Calculate', exact: true }).click();
  await expect(tools.getByRole('alert')).toContainText('Confirm');
  await tools.getByRole('checkbox', { name: /I am a resident/ }).check();
  await tools.getByRole('button', { name: 'Calculate', exact: true }).click();
  await expect(tools.getByTestId('tax-result')).toContainText('৳30,000.00');
  await expect(tools.getByTestId('tax-result')).toContainText('2027-28');
  await tools.getByText('View tax bands', { exact: true }).click();
  await expect(tools.getByRole('table')).toBeVisible();
  await expect(tools.getByRole('table')).toContainText('10%');
  const downloadEvent = page.waitForEvent('download');
  await tools.getByRole('button', { name: 'Download scenario' }).click();
  const download = await downloadEvent;
  expect(download.suggestedFilename()).toBe('ajkerhisab-income-tax.json');
  const scenario = JSON.parse(readFileSync((await download.path())!, 'utf8'));
  expect(scenario.result.notice).toContain('consult a qualified tax lawyer');
  await page.emulateMedia({ media: 'print' });
  await expect(tools.getByTestId('tax-advice')).toBeVisible();
  await expect(page.locator('header')).toBeHidden();
  await expect(page.locator('#personal')).toBeHidden();
  await expect(tools.getByTestId('tax-result')).toBeVisible();
});

test('new calculators localize Bangla input, validation and results at narrow widths', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 800 });
  const tools = await calculators(page, '/');
  await tools.getByRole('tab', { name: 'ঋণের EMI' }).click();
  await tools.getByLabel('ঋণের পরিমাণ (৳)').fill('১০০');
  await tools.getByLabel('বার্ষিক সুদের হার (%)').fill('০');
  await tools.getByLabel('ঋণের মেয়াদ (মাস)').fill('৩');
  await tools.getByRole('button', { name: 'হিসাব করুন', exact: true }).click();
  await expect(tools.getByTestId('loan-result')).toContainText('৳৩৩.৩৪');
  await tools.getByRole('tab', { name: 'আয়কর', exact: true }).click();
  await tools.getByLabel('বার্ষিক করযোগ্য আয় (৳)').fill('৪০০০০১');
  await tools.getByRole('checkbox', { name: /আমি নিবাসী/ }).check();
  await tools.getByRole('button', { name: 'হিসাব করুন', exact: true }).click();
  await expect(tools.getByTestId('tax-result')).toContainText('৳৫,০০০.০০');
  await expect(tools.getByTestId('tax-result')).toContainText('২০২৭-২৮');
  await expect(tools.getByTestId('tax-advice')).toContainText('যোগ্য কর আইনজীবীর পরামর্শ নিন');
  await tools.getByText('করধাপ দেখুন', { exact: true }).click();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('loan and tax values never leave the page or persist', async ({ page }) => {
  const requests: string[] = [];
  page.on('request', (r) => {
    if (r.method() !== 'GET' || r.url().includes('/api/')) requests.push(r.url());
  });
  const tools = await calculators(page);
  await tools.getByRole('tab', { name: 'Loan EMI' }).click();
  await tools.getByLabel('Loan amount (৳)').fill('123456');
  await tools.getByRole('button', { name: 'Calculate', exact: true }).click();
  await tools.getByRole('tab', { name: 'Income tax', exact: true }).click();
  await tools.getByLabel('Annual taxable income (৳)').fill('987654');
  await tools.getByRole('checkbox', { name: /I am a resident/ }).check();
  await tools.getByRole('button', { name: 'Calculate', exact: true }).click();
  expect(requests).toEqual([]);
  const storage = await page.evaluate(() =>
    JSON.stringify({ local: { ...localStorage }, session: { ...sessionStorage } }),
  );
  expect(storage).not.toContain('123456');
  expect(storage).not.toContain('987654');
  expect(page.url()).not.toContain('?');
  await page.reload();
  await tools.scrollIntoViewIfNeeded();
  await expect(page.locator('astro-island').filter({ has: tools })).not.toHaveAttribute(
    'ssr',
    /.*/,
  );
  await tools.getByRole('tab', { name: 'Income tax', exact: true }).click();
  await expect(tools.getByLabel('Annual taxable income (৳)')).toHaveValue('');
});
