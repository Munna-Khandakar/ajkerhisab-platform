import { expect, test, type Page } from '@playwright/test';

/**
 * Astro islands are server-rendered first and hydrate later; interacting before hydration
 * loses input. Wait until the island containing `selector` has hydrated (no `ssr` attribute).
 */
async function hydrated(page: Page, label: string) {
  const island = page
    .locator('astro-island')
    .filter({ has: page.getByLabel(label).or(page.getByRole('button', { name: label })) });
  await island.scrollIntoViewIfNeeded();
  await expect(island).not.toHaveAttribute('ssr', /.*/);
}

test('Bangla is the default and language navigation uses / and /en/', async ({ page, baseURL }) => {
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('lang', 'bn');
  await expect(page).toHaveTitle(/আজকের হিসাব/);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('সব টাকার হিসাব');
  await expect(page.locator('header .brand-link')).toHaveAttribute('href', '/');
  await expect(page.getByRole('link', { name: 'Read in English' })).toHaveAttribute('href', '/en/');
  const canonical = await page.locator('link[rel="canonical"]').getAttribute('href');
  expect(new URL(canonical!).pathname).toBe('/');
  await expect(page.locator('link[hreflang="bn"]')).toHaveAttribute('href', canonical!);
  await expect(page.locator('link[hreflang="x-default"]')).toHaveAttribute('href', canonical!);
  await expect(page.locator('link[hreflang="en"]')).toHaveAttribute('href', /\/en\/$/);
  await expect(page.locator('meta[property="og:locale"]')).toHaveAttribute('content', 'bn_BD');
  await page.getByRole('link', { name: 'Read in English' }).click();
  await expect(page).toHaveURL(new URL('/en/', baseURL).href);
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.locator('header .brand-link')).toHaveAttribute('href', '/en/');
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', /\/en\/$/);
  await expect(page.getByRole('link', { name: 'Read in Bangla' })).toHaveAttribute('href', '/');
  await page.getByRole('link', { name: 'Read in Bangla' }).click();
  await expect(page).toHaveURL(new URL('/', baseURL).href);
});

test('legacy Bangla links redirect and the sitemap lists only canonical pages', async ({
  page,
  request,
  baseURL,
}) => {
  await page.goto('/bn/');
  await expect(page).toHaveURL(new URL('/', baseURL).href);
  await expect(page.locator('html')).toHaveAttribute('lang', 'bn');
  const sitemap = await request.get('/sitemap-0.xml');
  expect(sitemap.ok()).toBe(true);
  const urls = [...(await sitemap.text()).matchAll(/<loc>(.*?)<\/loc>/g)].map(
    (match) => new URL(match[1]!).pathname.replace(/\/$/, '') || '/',
  );
  expect(urls.sort()).toEqual([
    '/',
    '/en',
    '/en/privacy',
    '/en/support',
    '/en/terms',
    '/privacy',
    '/support',
    '/terms',
  ]);
});

test('renders the English landing page at /en/', async ({ page }) => {
  await page.goto('/en/');
  await expect(page).toHaveTitle(/AjkerHisab/);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(
    page.getByRole('link', { name: 'Sign in', includeHidden: true }).first(),
  ).toHaveAttribute('href', /\/$/);
});

test('public savings calculator works without signing in', async ({ page }) => {
  await page.goto('/en/');
  await hydrated(page, 'Target (৳)');
  await page.getByLabel('Target (৳)').fill('১,২০,০০০');
  await page.getByLabel('Months').fill('12');
  await page.getByRole('button', { name: 'Calculate' }).click();
  await expect(page.getByTestId('savings-result')).toContainText('৳10,000.00');
  await page.getByLabel('Target (৳)').fill('240000');
  await expect(page.getByTestId('savings-result')).toHaveCount(0);
  await page.getByRole('button', { name: 'Calculate' }).click();
  await expect(page.getByTestId('savings-result')).toContainText('৳20,000.00');
});

test('reports invalid calculator input accessibly', async ({ page }) => {
  await page.goto('/en/');
  await hydrated(page, 'Target (৳)');
  await page.getByRole('button', { name: 'Calculate' }).click();
  await expect(page.getByRole('alert')).toContainText('target amount');
});

test('theme toggle switches to dark mode', async ({ page }) => {
  await page.goto('/en/');
  await hydrated(page, 'Toggle theme');
  const html = page.locator('html');
  const before = await html.getAttribute('data-theme');
  await page.getByRole('button', { name: 'Toggle theme' }).click();
  await expect(html).toHaveAttribute('data-theme', before === 'dark' ? 'light' : 'dark');
});

test('complete landing content has working section links and honest availability', async ({
  page,
}) => {
  await page.goto('/en/');
  for (const id of [
    'personal',
    'bangladesh',
    'calculators',
    'ai-connect',
    'trust',
    'upcoming',
    'faq',
  ]) {
    await expect(page.locator(`#${id}`)).toBeAttached();
  }
  await expect(page.locator('#upcoming article')).toHaveCount(6);
  await expect(page.locator('#ai-connect')).toContainText('Coming Soon');
  await expect(page.locator('#ai-connect')).toContainText('No AI connection is active');
  await expect(page.getByText('Phase 1 foundation')).toHaveCount(0);
  const broken = await page
    .locator('a[href^="#"]')
    .evaluateAll((links) =>
      links
        .map((link) => link.getAttribute('href')!)
        .filter((href) => !document.getElementById(href.slice(1))),
    );
  expect(broken).toEqual([]);
});

test('preview tabs support keyboard navigation and show sample accounts', async ({ page }) => {
  await page.goto('/en/');
  const overview = page.getByRole('tab', { name: 'Overview' });
  const island = page.locator('astro-island').filter({ has: overview });
  await island.scrollIntoViewIfNeeded();
  await expect(island).not.toHaveAttribute('ssr', /.*/);
  await overview.focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('tab', { name: 'Accounts' })).toBeFocused();
  await expect(island.getByRole('tabpanel')).toContainText('৳1,90,800');
  await expect(island.getByRole('tabpanel')).toContainText('bKash');
  await page.keyboard.press('End');
  await expect(island.getByRole('tabpanel')).toContainText('Coming Soon');
  await expect(island.getByRole('tabpanel')).toContainText('Emergency fund');
  await page.keyboard.press('Home');
  await expect(overview).toHaveAttribute('aria-selected', 'true');
});

test('language links render Bangla content, validation and calculator results', async ({
  page,
}) => {
  await page.goto('/en/');
  await page.getByRole('link', { name: 'Read in Bangla' }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'bn');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('সব টাকার হিসাব');
  await hydrated(page, 'লক্ষ্যের পরিমাণ (৳)');
  await page.getByRole('button', { name: 'হিসাব করুন' }).click();
  await expect(page.getByRole('alert')).toContainText('শূন্যের চেয়ে বেশি');
  await page.getByLabel('লক্ষ্যের পরিমাণ (৳)').fill('১০০');
  await page.getByLabel('মাস', { exact: true }).fill('৩');
  await page.getByRole('button', { name: 'হিসাব করুন' }).click();
  await expect(page.getByTestId('savings-result')).toContainText('৳৩৩.৩৪');
  await expect(page.getByTestId('savings-result')).toContainText('৩ মাস');
  await page.getByRole('link', { name: 'Read in English' }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
});

test('mobile navigation closes on selection and Escape', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'Mobile navigation is shown below 800px.');
  await page.goto('/en/');
  const menu = page.locator('.mobile-menu');
  const toggle = menu.locator('summary');
  await toggle.click();
  await expect(menu).toHaveAttribute('open', '');
  await page
    .getByRole('navigation', { name: 'Mobile navigation' })
    .getByRole('link', { name: 'Calculators' })
    .click();
  await expect(menu).not.toHaveAttribute('open', '');
  await expect(page).toHaveURL(/#calculators$/);
  await toggle.click();
  await page.keyboard.press('Escape');
  await expect(menu).not.toHaveAttribute('open', '');
  await expect(toggle).toBeFocused();
});

test('FAQ answers expand and all layouts fit without horizontal overflow', async ({ page }) => {
  for (const route of ['/', '/en/']) {
    for (const width of [320, 768, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(route);
      await page.evaluate(() => document.fonts.ready);
      const size = await page.evaluate(() => ({
        viewport: innerWidth,
        content: document.documentElement.scrollWidth,
      }));
      expect(size.content, `${route} at ${width}px`).toBeLessThanOrEqual(size.viewport);
    }
  }
  await page.goto('/en/');
  const question = page.locator('#faq details').first();
  await question.locator('summary').click();
  await expect(question.locator('p')).toBeVisible();
  await expect(question.locator('p')).toContainText('coming later');
});

test('public savings input makes no API request', async ({ page }) => {
  const apiRequests: string[] = [];
  page.on('request', (request) => {
    if (new URL(request.url()).pathname.startsWith('/api/')) apiRequests.push(request.url());
  });
  await page.goto('/en/');
  await hydrated(page, 'Target (৳)');
  await page.getByLabel('Target (৳)').fill('120000');
  await page.getByRole('button', { name: 'Calculate', exact: true }).click();
  await expect(page.getByTestId('savings-result')).toContainText('৳10,000.00');
  expect(apiRequests).toEqual([]);
});

test('theme persists across language navigation and localized metadata is present', async ({
  page,
}) => {
  await page.goto('/en/');
  await hydrated(page, 'Toggle theme');
  await page.getByRole('button', { name: 'Toggle theme' }).click();
  const theme = await page.locator('html').getAttribute('data-theme');
  await page.getByRole('link', { name: 'Read in Bangla' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', theme!);
  const canonical = await page.locator('link[rel="canonical"]').getAttribute('href');
  expect(new URL(canonical!).pathname).toBe('/');
  await expect(page.locator('link[hreflang="en"]')).toHaveCount(1);
  await expect(page.locator('meta[property="og:locale"]')).toHaveAttribute('content', 'bn_BD');
});

test('without JavaScript the page works and financial input cannot submit', async ({
  browser,
  baseURL,
}) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  try {
    const page = await context.newPage();
    await page.goto(new URL('/en/', baseURL).href);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.getByLabel('Target (৳)')).toBeDisabled();
    await expect(page.getByRole('button', { name: 'Calculate', exact: true })).toBeDisabled();
    // Playwright's text engine skips noscript content even when browser scripting is disabled.
    await expect(page.locator('noscript p')).toBeVisible();
    await expect(page.locator('noscript p')).toContainText('Enable JavaScript');
    const question = page.locator('#faq details').first();
    await question.locator('summary').click();
    await expect(question.locator('p')).toBeVisible();
    await page.getByRole('link', { name: 'Read in Bangla' }).click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'bn');
  } finally {
    await context.close();
  }
});

test('English and Bangla fonts load from the marketing origin', async ({ page, baseURL }) => {
  const fontRequests: string[] = [];
  page.on('request', (request) => {
    if (request.resourceType() === 'font') fontRequests.push(request.url());
  });
  for (const [path, family] of [
    ['/en/', 'Manrope'],
    ['/', 'Noto Sans Bengali'],
  ]) {
    await page.goto(path!);
    await page.evaluate(() => document.fonts.ready);
    const typography = await page.evaluate(() => ({
      family: getComputedStyle(document.body).fontFamily,
      loaded: [...document.fonts]
        .filter((face) => face.status === 'loaded')
        .map((face) => face.family),
    }));
    expect(typography.family).toContain(family);
    expect(typography.loaded.some((loaded) => loaded.includes(family!))).toBe(true);
  }
  expect(fontRequests.length).toBeGreaterThanOrEqual(2);
  expect(fontRequests.every((url) => new URL(url).origin === new URL(baseURL!).origin)).toBe(true);
});

test('reduced motion keeps product content visible and disables entrance animations', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/en/');
  const overview = page.getByRole('tab', { name: 'Overview' });
  const island = page.locator('astro-island').filter({ has: overview });
  await island.scrollIntoViewIfNeeded();
  await expect(island).not.toHaveAttribute('ssr', /.*/);
  await expect(island.getByRole('tabpanel')).toBeVisible();
  expect(
    await island
      .getByRole('tabpanel')
      .evaluate((element) => getComputedStyle(element).animationName),
  ).toBe('none');
  await page.locator('.accounts-story').scrollIntoViewIfNeeded();
  await expect(page.locator('.accounts-story h3')).toBeVisible();
  await expect(page.locator('[data-revealed]')).toHaveCount(0);
});
