// Checks the hardware-only web pages (app.html and hardware.html) at phone, tablet, laptop and desktop sizes, in Dutch
// and English, and that toolkit.html still has the full toolkit. Run `npm run build` first.
import { createRequire } from 'node:module';
import { readFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const here = dirname(fileURLToPath(import.meta.url));
const dist = join(here, '..', 'dist');
const shots = join(here, 'screenshots', 'hardware-page');
mkdirSync(shots, { recursive: true });
const HOST = 'https://toolkit.test/itsm/';
const L = {
  nl: { title: 'Soort formulier', settings: 'Instellingen', back: 'Terug naar het hardwareformulier', paste: 'Plakken uit ServiceNow', pasted: 'Geplakte ServiceNow-gegevens', fill: 'Invullen', lang: 'English', pdf: 'PDF maken' },
  en: { title: 'Form type', settings: 'Settings', back: 'Back to the hardware form', paste: 'Paste from ServiceNow', pasted: 'Pasted ServiceNow data', fill: 'Fill in', lang: 'Nederlands', pdf: 'Generate PDF' },
};
const PASTE = 'Requested Item\nNumber\nRITM0012345\nRequested for\nPeter Janse\nE-mail\npeter.janse@odido.nl\nShort description\nVervanging laptop\nState\nIn Progress';
const SIZES = [['android-360', 360, 780], ['iphone-402', 402, 874], ['tablet-768', 768, 1024], ['laptop-1366', 1366, 768], ['desktop-1920', 1920, 1080]];

const problems = [];
let checks = 0;
const check = (name, ok, info = '') => {
  checks++;
  if (!ok) problems.push(`${name}${info ? ` (${info})` : ''}`);
};
const browser = await chromium.launch();

async function overflow(page) {
  return page.evaluate(() => {
    const vw = window.innerWidth;
    const out = [];
    if (document.documentElement.scrollWidth > vw + 1) out.push('page scrolls horizontally');
    for (const el of document.querySelectorAll('#root header *, #root > * > * > div:first-child *')) {
      const r = el.getBoundingClientRect();
      if (r.width && (r.right > vw + 1 || r.left < -1)) out.push(`outside screen: ${el.tagName} "${(el.textContent || '').trim().slice(0, 30)}"`);
    }
    return [...new Set(out)].slice(0, 5);
  });
}

const RUNS = [];
for (const pg of ['hardware.html', 'app.html'])
  for (const lang of ['nl', 'en'])
    for (const size of SIZES) if (pg === 'hardware.html' || ['android-360', 'laptop-1366'].includes(size[0])) RUNS.push([pg, lang, size]);
{
  for (const [pg, lang, [name, w, h]] of RUNS) {
    const T = L[lang];
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, hasTouch: w < 1024, locale: lang === 'nl' ? 'nl-NL' : 'en-GB' });
    await ctx.route('https://toolkit.test/**', async (route) => {
      const p = new URL(route.request().url()).pathname.replace('/itsm/', '');
      const types = { html: 'text/html', css: 'text/css', js: 'text/javascript', woff2: 'font/woff2', woff: 'font/woff', json: 'application/json' };
      try {
        await route.fulfill({ body: readFileSync(join(dist, p)), contentType: types[p.split('.').pop()] || 'application/octet-stream' });
      } catch {
        await route.fulfill({ status: 404, body: '' });
      }
    });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => problems.push(`${lang} ${name}: page error ${e.message}`));
    await page.goto(`${HOST}app.html`);
    await page.evaluate((l) => localStorage.setItem('itsmtk.v1.settings', JSON.stringify({ uiLanguage: l, technicianName: 'Umut Bagdatli' })), lang);
    await page.goto(`${HOST}${pg}`);
    const app = page.locator('#root');
    const id = `${pg} ${lang} ${name}`;
    await app.getByRole('radiogroup', { name: T.title }).waitFor({ timeout: 10000 });
    check(`${id}: opens on the hardware form`, true);
    check(`${id}: no section menu or bottom bar`, (await app.locator('nav').count()) === 0, `${await app.locator('nav').count()} nav`);
    check(`${id}: language switch in the header`, await app.getByRole('radiogroup', { name: lang === 'nl' ? 'Taal van de toolkit' : 'Toolkit language' }).isVisible());
    check(`${id}: settings button in the header`, await app.getByRole('button', { name: T.settings, exact: true }).isVisible());
    check(`${id}: no page title or explanation text`, !(await app.textContent()).match(/Paste a user or ticket|Plak een gebruiker of ticket|Hardwareformulieren|Hardware Forms|Manual entry|Handmatig invullen/));
    const clearBtns = app.getByRole('button', { name: lang === 'nl' ? 'Formulier leegmaken' : 'Clear form', exact: true });
    check(`${id}: "clear form" shown once, as text`, (await clearBtns.count()) === 1 && (await clearBtns.first().innerText()).trim() === (lang === 'nl' ? 'Formulier leegmaken' : 'Clear form'), `${await clearBtns.count()} buttons`);
    const pasteBtns = await app.getByRole('button', { name: T.paste, exact: true }).count();
    check(`${id}: "paste" shown once`, pasteBtns === 1, `${pasteBtns} buttons`);
    check(`${id}: ticket sections are gone`, !(await app.textContent()).match(/Contact User|Contact opnemen|AI Assistant|AI-assistent|Sjablonen|Templates/));
    (await overflow(page)).forEach((i) => problems.push(`${id}: ${i}`));
    await page.screenshot({ path: join(shots, `${pg.replace('.html', '')}-${lang}-${name}.png`) });
    // Typography: Inter everywhere, only 400/500/600, sizes from the type scale
    const typo = await page.evaluate(async () => {
      await document.fonts.ready;
      const fams = new Set(), weights = new Set(), sizes = new Set();
      for (const el of document.querySelectorAll('#root *')) {
        if (!el.childNodes.length || ![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) && !/INPUT|TEXTAREA|BUTTON/.test(el.tagName)) continue;
        const st = getComputedStyle(el);
        fams.add(st.fontFamily.split(',')[0].replace(/"/g, '').trim());
        weights.add(st.fontWeight);
        sizes.add(parseFloat(st.fontSize));
      }
      return { fams: [...fams], weights: [...weights], sizes: [...sizes].sort((a, b) => a - b), loaded: document.fonts.check('500 14px Inter') };
    });
    check(`${id}: Inter is the only UI font`, typo.fams.every((f) => /Inter/.test(f)), typo.fams.join(', '));
    check(`${id}: font weights only 400/500/600`, typo.weights.every((w) => ['400', '500', '600'].includes(w)), typo.weights.join(', '));
    check(`${id}: text sizes from the type scale`, typo.sizes.every((x) => [12, 12.5, 14, 15, 16, 19, 24].includes(x)), typo.sizes.join(', '));

    // Dark mode toggle in the header
    const toDark = app.getByRole('button', { name: lang === 'nl' ? 'Donkere modus' : 'Switch to dark mode' });
    check(`${id}: dark mode button in the header`, await toDark.isVisible());
    await toDark.click();
    await page.waitForTimeout(200);
    check(`${id}: switches to dark`, await page.evaluate(() => document.documentElement.classList.contains('tk-dark')));
    (await overflow(page)).forEach((i) => problems.push(`${id} / dark: ${i}`));
    await page.screenshot({ path: join(shots, `${pg.replace('.html', '')}-${lang}-${name}-dark.png`) });
    await app.getByRole('button', { name: lang === 'nl' ? 'Lichte modus' : 'Switch to light mode' }).click();
    await page.waitForTimeout(200);
    check(`${id}: and back to light`, !(await page.evaluate(() => document.documentElement.classList.contains('tk-dark'))));

    // Settings and back
    await app.getByRole('button', { name: T.settings, exact: true }).click();
    await app.getByRole('heading', { name: T.settings }).first().waitFor();
    const tabs = await app.getByRole('tab').allTextContents();
    check(`${id}: settings without AI and history`, !tabs.some((x) => /AI|Geschiedenis|History/.test(x)), tabs.join(','));
    (await overflow(page)).forEach((i) => problems.push(`${id} / settings: ${i}`));
    await page.screenshot({ path: join(shots, `${pg.replace('.html', '')}-${lang}-${name}-settings.png`) });
    await app.getByRole('button', { name: T.back }).first().click();
    await app.getByRole('radiogroup', { name: T.title }).waitFor();

    // Paste fills the form; generating the PDF works
    await app.getByRole('button', { name: T.paste }).first().click();
    await app.getByRole('textbox', { name: T.pasted }).fill(PASTE);
    await app.getByRole('button', { name: T.fill, exact: true }).click();
    await page.waitForTimeout(300);
    const v = await app.locator('input').evaluateAll((els) => els.map((e) => e.value));
    check(`${id}: paste fills the form`, v.includes('Peter Janse') && v.includes('RITM0012345'));

    // Computer: "Generate PDF" asks where to save (browser "Save as" window), with the file name filled in
    if (w >= 1024) {
      await page.evaluate(() => {
        window.__picked = null;
        window.__saved = 0;
        window.showSaveFilePicker = async (o) => {
          window.__picked = o.suggestedName;
          if (window.__cancel) throw new DOMException('cancelled', 'AbortError');
          return { createWritable: async () => { const parts = []; return { write: async (b) => parts.push(b), close: async () => { window.__saved = (await new Blob(parts).arrayBuffer()).byteLength; } }; } };
        };
      });
      await app.getByRole('radio', { name: /^Joiner/ }).click();
      let downloaded = false;
      page.on('download', () => (downloaded = true));
      await app.getByRole('button', { name: T.pdf, exact: true }).first().click();
      await page.waitForFunction(() => window.__saved > 0, null, { timeout: 5000 }).catch(() => {});
      const r = await page.evaluate(() => ({ picked: window.__picked, saved: window.__saved }));
      check(`${id}: asks where to save, name filled in`, r.picked === 'Peter Janse.pdf', String(r.picked));
      check(`${id}: PDF written to the chosen place (no download)`, r.saved > 5000 && !downloaded, `${r.saved} bytes`);
      await page.evaluate(() => { window.__cancel = true; window.__saved = 0; });
      await app.getByRole('button', { name: T.pdf, exact: true }).first().click();
      await page.waitForTimeout(600);
      check(`${id}: cancelling "Save as" saves nothing`, (await page.evaluate(() => window.__saved)) === 0 && !downloaded);
    }

    // Switch language from the header
    await app.getByRole('radio', { name: T.lang, exact: true }).click();
    const other = L[lang === 'nl' ? 'en' : 'nl'];
    check(`${id}: language switches from the header`, await app.getByRole('radiogroup', { name: other.title }).isVisible());
    await ctx.close();
  }
}

// toolkit.html keeps the full toolkit
{
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 }, locale: 'en-GB' });
  await ctx.route('https://toolkit.test/**', async (route) => {
    const p = new URL(route.request().url()).pathname.replace('/itsm/', '');
    const types = { html: 'text/html', css: 'text/css', js: 'text/javascript', woff2: 'font/woff2', json: 'application/json' };
    try {
      await route.fulfill({ body: readFileSync(join(dist, p)), contentType: types[p.split('.').pop()] || 'application/octet-stream' });
    } catch {
      await route.fulfill({ status: 404, body: '' });
    }
  });
  const page = await ctx.newPage();
  await page.goto(`${HOST}hardware.html`);
  await page.evaluate(() => localStorage.setItem('itsmtk.v1.settings', JSON.stringify({ uiLanguage: 'en' })));
  await page.goto(`${HOST}toolkit.html`);
  const app = page.locator('#root');
  await app.locator('nav').first().waitFor({ timeout: 10000 });
  for (const s of ['Ticket', 'Contact User', 'Update Ticket', 'Templates', 'AI Assistant', 'Hardware Forms', 'Settings'])
    check(`toolkit.html still has "${s}"`, await app.getByRole('button', { name: s, exact: true }).isVisible());
  await ctx.close();
}

await browser.close();
if (problems.length) {
  console.log(`✗ ${problems.length} problem(s):`);
  problems.forEach((p) => console.log('  - ' + p));
  process.exit(1);
}
console.log(`${checks}/${checks} hardware-page checks passed.`);
