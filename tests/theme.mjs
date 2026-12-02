// Light / Dark / System theme check of the web version (run `npm run build` first):
// applied colours, persistence after refresh, System following the device, text contrast, screenshots.
import { createRequire } from 'node:module';
import { readFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const here = dirname(fileURLToPath(import.meta.url));
const dist = join(here, '..', 'dist');
const shots = join(here, 'screenshots', 'theme');
mkdirSync(shots, { recursive: true });
const HOST = 'https://toolkit.test/itsm/';
const LANG = process.env.TK_LANG === 'en' ? 'en' : 'nl';
const L = {
  nl: { paste: 'Plakken uit ServiceNow', pasted: 'Geplakte ServiceNow-gegevens', fill: 'Invullen', skip: 'Overslaan', more: 'Meer', dark: 'Donker', sections: ['Ticket', 'Contact opnemen', 'Ticket bijwerken', 'Sjablonen', 'AI-assistent', 'Hardwareformulieren', 'Instellingen'], moreSections: ['Sjablonen', 'AI-assistent', 'Instellingen'] },
  en: { paste: 'Paste from ServiceNow', pasted: 'Pasted ServiceNow data', fill: 'Fill in', skip: 'Skip', more: 'More', dark: 'Dark', sections: ['Ticket', 'Contact User', 'Update Ticket', 'Templates', 'AI Assistant', 'Hardware Forms', 'Settings'], moreSections: ['Templates', 'AI Assistant', 'Settings'] },
}[LANG];
const problems = [];
const results = [];
const check = (name, ok, info = '') => {
  results.push(ok);
  if (!ok) problems.push(`${name}${info ? ` — ${info}` : ''}`);
  console.log(`${ok ? '✓' : '✗'} ${name}${info ? ` — ${info}` : ''}`);
};

const PASTE = 'Requested Item\nNumber\nRITM0012345\nRequested for\nPeter Janse\nE-mail\npeter.janse@odido.nl\nShort description\nLaptop scherm defect\nState\nIn Progress';
const SECTIONS_NL = L.sections;

const browser = await chromium.launch();
async function open(w, h, scheme = 'light') {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: scheme, locale: LANG === 'nl' ? 'nl-NL' : 'en-GB', hasTouch: w < 768 });
  await ctx.route('https://toolkit.test/**', (r) => {
    const p = new URL(r.request().url()).pathname.replace('/itsm/', '');
    const ty = { html: 'text/html', css: 'text/css', js: 'text/javascript', woff2: 'font/woff2', woff: 'font/woff' };
    try {
      return r.fulfill({ body: readFileSync(join(dist, p)), contentType: ty[p.split('.').pop()] || 'application/octet-stream' });
    } catch {
      return r.fulfill({ status: 404, body: '' });
    }
  });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => problems.push(`page error: ${e.message}`));
  return { ctx, page };
}
const setTheme = (page, theme) => page.evaluate(([t, l]) => localStorage.setItem('itsmtk.v1.settings', JSON.stringify({ uiLanguage: l, theme: t })), [theme, LANG]);
const bg = (page, sel) => page.evaluate((s) => getComputedStyle(document.querySelector(s)).backgroundColor, sel);

// Text contrast: every visible text node against the first opaque background behind it
async function contrastIssues(page) {
  return page.evaluate(() => {
    const parse = (c) => (c.match(/[\d.]+/g) || []).map(Number);
    const lum = ([r, g, b]) => {
      const f = (v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
      return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
    };
    const ratio = (a, b) => {
      const [l1, l2] = [lum(a), lum(b)].sort((x, y) => y - x);
      return (l1 + 0.05) / (l2 + 0.05);
    };
    const bgOf = (el) => {
      for (let e = el; e; e = e.parentElement) {
        const c = parse(getComputedStyle(e).backgroundColor);
        if (c.length >= 3 && (c[3] === undefined || c[3] > 0.85)) return c;
      }
      return parse(getComputedStyle(document.documentElement).backgroundColor);
    };
    const out = [];
    for (const el of document.querySelectorAll('#root *')) {
      if (![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) continue;
      const st = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      if (!r.width || st.visibility === 'hidden' || +st.opacity < 0.9 || r.bottom < 0 || r.top > innerHeight) continue;
      if (el.closest('[aria-hidden="true"], [disabled], .opacity-60, .opacity-70, [role="tooltip"]')) continue;
      const fg = parse(st.color);
      const cr = ratio(fg, bgOf(el));
      const large = parseFloat(st.fontSize) >= 18.5 || (parseFloat(st.fontSize) >= 14 && +st.fontWeight >= 700);
      if (cr < (large ? 3 : 4.0)) out.push(`"${el.textContent.trim().slice(0, 30)}" ${cr.toFixed(2)}:1`);
    }
    return [...new Set(out)].slice(0, 6);
  });
}

for (const [theme, w, h] of [['light', 375, 812], ['dark', 375, 812], ['light', 1366, 860], ['dark', 1366, 860]]) {
  const { ctx, page } = await open(w, h);
  await page.goto(`${HOST}toolkit.html`);
  await setTheme(page, theme);
  await page.reload();
  const app = page.locator('#root');
  await app.getByRole('button', { name: L.paste }).first().click();
  await app.getByRole('textbox', { name: L.pasted }).fill(PASTE);
  await app.getByRole('button', { name: L.fill, exact: true }).click();
  await page.waitForTimeout(300);
  if (await app.getByRole('button', { name: L.skip }).isVisible().catch(() => false)) await app.getByRole('button', { name: L.skip }).click();
  await page.evaluate(() => document.querySelectorAll('[role="status"],[role="alert"]').forEach(() => {}));
  for (const label of SECTIONS_NL) {
    if (w < 768 && L.moreSections.includes(label)) {
      await app.getByRole('button', { name: L.more, exact: true }).click();
      await app.getByRole('button', { name: label, exact: true }).click();
    } else await app.getByRole('button', { name: label, exact: true }).click();
    await page.waitForTimeout(5200 * 0 + 350);
    const issues = await contrastIssues(page);
    check(`${theme} ${w}px ${label}: text contrast`, issues.length === 0, issues.join(', '));
    await page.screenshot({ path: join(shots, `${LANG}-${theme}-${w}-${label.replace(/\W+/g, '-')}.png`) });
  }
  if (w < 768) {
    await app.getByRole('button', { name: L.more, exact: true }).click();
    await page.waitForTimeout(300);
    await page.screenshot({ path: join(shots, `${LANG}-${theme}-${w}-more.png`) });
  }
  const main = await bg(page, 'main');
  check(`${theme} ${w}px: background colour`, main === (theme === 'dark' ? 'rgb(21, 21, 21)' : 'rgb(246, 246, 245)'), main);
  await ctx.close();
}

// Persistence + no flash: the saved theme is applied before the app script runs
{
  const { ctx, page } = await open(402, 874);
  await page.goto(`${HOST}toolkit.html`);
  const app = page.locator('#root');
  await app.getByRole('button', { name: /Meer|More/ }).click();
  await app.getByRole('radio', { name: /^(Donker|Dark)$/ }).click();
  await page.waitForTimeout(200);
  check('theme switch in the mobile "Meer" sheet applies dark immediately', (await bg(page, 'main')) === 'rgb(21, 21, 21)');
  await ctx.route('**/assets/app-*.js', (r) => r.abort()); // block the app script: only the inline head script runs
  await page.reload({ waitUntil: 'domcontentloaded' });
  const early = await page.evaluate(() => ({ dark: document.documentElement.classList.contains('tk-dark'), bg: getComputedStyle(document.documentElement).backgroundColor }));
  check('dark theme remembered and applied before the app loads (no flash)', early.dark && early.bg === 'rgb(21, 21, 21)', JSON.stringify(early));
  await ctx.close();
}
// System follows the device
for (const scheme of ['dark', 'light']) {
  const { ctx, page } = await open(1366, 860, scheme);
  await page.goto(`${HOST}toolkit.html`);
  await setTheme(page, 'system');
  await page.reload();
  await page.locator('#root main').waitFor();
  const v = await bg(page, 'main');
  check(`System theme follows a ${scheme} device`, v === (scheme === 'dark' ? 'rgb(21, 21, 21)' : 'rgb(246, 246, 245)'), v);
  await page.emulateMedia({ colorScheme: scheme === 'dark' ? 'light' : 'dark' });
  await page.waitForTimeout(200);
  const v2 = await bg(page, 'main');
  check(`System theme switches live when the device changes (${scheme} → other)`, v2 !== v, v2);
  await ctx.close();
}
await browser.close();
console.log(`\n${results.filter(Boolean).length}/${results.length} theme checks passed.`);
if (problems.length) process.exit(1);
