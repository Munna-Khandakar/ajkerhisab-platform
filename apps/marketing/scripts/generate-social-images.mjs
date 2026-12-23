import { readFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

// Reproducible, offline artwork using the same tokens and licensed fonts as the site.
const root = new URL('../', import.meta.url);
// The brand mark, from the favicon (the same drawing as Brandmark in @ajkerhisab/ui), in its
// light-theme colours.
const mark = (await readFile(new URL('public/favicon.svg', root), 'utf8'))
  .replace(/<style>.*<\/style>/s, '')
  .replace(/class="r"/, 'stroke="#1258a2"')
  .replace(/class="d"/, 'fill="#1258a2"')
  .replace(/class="g"/, 'stroke="#2dadde"')
  .replaceAll('class="h"', 'fill="#2dadde"')
  .replace('<svg ', '<svg class="mark" ');
const tokens = await readFile(new URL('../../packages/ui/src/styles/tokens.css', root), 'utf8');
const fonts = await Promise.all(
  [
    ['Manrope', 'manrope-latin-variable.woff2'],
    ['Noto Sans Bengali', 'noto-sans-bengali-variable.woff2'],
    ['Noto Sans Bengali Latin', 'noto-sans-bengali-latin-variable.woff2'],
  ].map(
    async ([family, file]) =>
      `@font-face{font-family:'${family}';font-weight:400 800;src:url(data:font/woff2;base64,${(await readFile(new URL(`public/fonts/${file}`, root))).toString('base64')})}`,
  ),
);
await mkdir(new URL('public/social/', root), { recursive: true });
const browser = await chromium.launch();
try {
  const page = await browser.newPage({
    viewport: { width: 1200, height: 630 },
    deviceScaleFactor: 1,
  });
  for (const lang of ['bn', 'en']) {
    const bn = lang === 'bn';
    await page.setContent(`<!doctype html><html lang="${lang}"><style>${tokens}${fonts.join('')}
      *{box-sizing:border-box}body{margin:0;width:1200px;height:630px;background:var(--ah-canvas);color:var(--ah-ink);font-family:'Manrope','Noto Sans Bengali','Noto Sans Bengali Latin',sans-serif;overflow:hidden}
      .canvas{height:100%;padding:54px 66px;background:radial-gradient(ellipse at 96% 10%,var(--ah-canvas-halo-1),transparent 66%);position:relative}
      .brand{display:flex;align-items:center;gap:16px;font-size:29px;font-weight:800}.mark{width:58px;height:58px}.brand b{color:var(--ah-logo-accent)}.brand .word span{color:var(--ah-logo-ink)}
      h1{font-size:${bn ? 61 : 68}px;line-height:1.28;letter-spacing:-2px;width:695px;margin:59px 0 24px;font-weight:800}h1 em{font-style:normal;color:var(--ah-brand-accent)}p{font-size:23px;line-height:1.7;color:var(--ah-muted);max-width:650px;margin:0}.footer{position:absolute;bottom:47px;font-size:18px;font-weight:700;letter-spacing:1px;color:var(--ah-nav-ink)}
      .card{position:absolute;right:60px;top:200px;width:280px;padding:28px;background:var(--ah-brand-deep);color:var(--ah-button-fg);border-radius:25px;transform:rotate(7deg);box-shadow:var(--ah-glass-shadow)}.card small{font-size:16px;opacity:.8}.amount{font-size:35px;font-weight:800;margin:17px 0 35px;color:var(--ah-brand-bright)}.bars{height:95px;display:flex;align-items:end;gap:13px}.bars i{flex:1;border-radius:9px 9px 0 0;background:var(--ah-brand-bright)}.pill{font-size:14px;opacity:.8;margin-top:22px}
      </style><div class="canvas"><div class="brand">${mark}<span class="word">${bn ? '<span>আজকের </span><b>হিসাব</b>' : '<span>Ajker</span><b>Hisab</b>'}</span></div>
      <h1>${bn ? 'সব টাকার হিসাব,<br><em>এক জায়গায়।</em>' : 'All your money.<br><em>One clear picture.</em>'}</h1>
      <p>${bn ? 'আজকের হিসাব, আগামীর সঞ্চয়।<br>বাংলাদেশের জন্য ব্যক্তিগত অর্থ ব্যবস্থাপনা।' : 'A little clarity, every day.<br>Personal finance, made for Bangladesh.'}</p>
      <div class="card"><small>${bn ? 'আপনার টাকার চিত্র' : 'YOUR MONEY AT A GLANCE'}</small><div class="amount">${bn ? '৳১,৯০,৮০০' : '৳1,90,800'}</div><div class="bars"><i style="height:40%"></i><i style="height:62%"></i><i style="height:48%"></i><i style="height:80%"></i><i style="height:100%"></i></div><div class="pill">${bn ? 'নমুনা হিসাব · বাংলাদেশি টাকা' : 'Sample data · Bangladeshi taka'}</div></div>
      <div class="footer">ajkerhisab.com &nbsp; · &nbsp; ${bn ? 'বাংলা + English' : 'English + বাংলা'}</div></div></html>`);
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: fileURLToPath(new URL(`public/social/og-${lang}.png`, root)) });
  }
} finally {
  await browser.close();
}
