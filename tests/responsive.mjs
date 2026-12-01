// Responsive check of the web version (app.html) at phone, tablet, laptop and desktop sizes.
// For every section: no horizontal scrolling, nothing outside the screen, no text overflowing its box.
// Run `npm run build` first.
import { createRequire } from 'node:module';
import { readFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const here = dirname(fileURLToPath(import.meta.url));
const dist = join(here, '..', 'dist');
const shots = join(here, 'screenshots', 'responsive');
mkdirSync(shots, { recursive: true });
const HOST = 'https://toolkit.test/itsm/';

const SIZES = [
  ['android-360', 360, 780, true],
  ['iphone-se-375', 375, 667, true],
  ['iphone-16-pro-402', 402, 874, true],
  ['iphone-16-pro-max-440', 440, 956, true],
  ['tablet-768', 768, 1024, true],
  ['laptop-1366', 1366, 768, false],
  ['desktop-1920', 1920, 1080, false],
];
const SECTIONS = [
  ['Ticket', 'ticket'],
  ['Contact User', 'contact'],
  ['Update Ticket', 'update'],
  ['Templates', 'templates'],
  ['AI Assistant', 'assistant'],
  ['Hardware Forms', 'hardware'],
  ['Settings', 'settings'],
];
const CSV = 'Title,State,Location,Assignee to,ID,E-mail\r\nOLT-753X362,In use,The Hague,Peter Janse,ID090403,peter.janse@odido.nl\r\nOLT-7HPP374,In stock,The Hague,,,\r\n';
const PASTE =
  'Requested Item\nNumber\nRITM0012345\nRequested for\nPeter Janse\nE-mail\npeter.janse@odido.nl\nShort description\nVervanging laptop scherm defect, beeld flikkert bij openen\nState\nIn Progress\nPriority\n3 - Moderate';

const problems = [];
const browser = await chromium.launch();

async function overflowReport(page) {
  return page.evaluate(() => {
    const vw = window.innerWidth;
    const out = [];
    if (document.documentElement.scrollWidth > vw + 1) out.push(`page scrolls horizontally (${document.documentElement.scrollWidth} > ${vw})`);
    const clipped = (el) => {
      for (let a = el.parentElement; a; a = a.parentElement) {
        const st = getComputedStyle(a);
        if (/(hidden|auto|scroll|clip)/.test(st.overflowX)) {
          const r = a.getBoundingClientRect();
          if (r.right <= vw + 1 && r.left >= -1) return true;
        }
      }
      return false;
    };
    const label = (el) => `${el.tagName.toLowerCase()}${el.getAttribute('aria-label') ? `[${el.getAttribute('aria-label')}]` : ''} "${(el.textContent || '').trim().slice(0, 40)}"`;
    for (const el of document.querySelectorAll('#root *')) {
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height) continue;
      const st = getComputedStyle(el);
      if (st.visibility === 'hidden' || st.position === 'fixed') continue;
      if ((r.right > vw + 1 || r.left < -1) && !clipped(el)) out.push(`outside screen: ${label(el)} (${Math.round(r.left)}→${Math.round(r.right)})`);
      // text running out of its own box
      if (st.overflowX === 'visible' && el.children.length === 0 && el.textContent.trim() && el.scrollWidth > el.clientWidth + 2 && !/INPUT|TEXTAREA|svg|path/i.test(el.tagName) && el.clientWidth > 0)
        out.push(`text overflows its box: ${label(el)}`);
    }
    return [...new Set(out)].slice(0, 8);
  });
}

for (const [name, w, h, touch] of SIZES) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, hasTouch: touch, locale: 'nl-NL' });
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
  page.on('pageerror', (e) => problems.push(`${name}: page error ${e.message}`));
  await page.goto(`${HOST}app.html`);
  await page.evaluate(() => localStorage.setItem('itsmtk.v1.settings', JSON.stringify({ uiLanguage: 'nl', technicianName: 'Umut Bagdatli' })));
  await page.reload();
  const app = page.locator('#root');
  const mobile = w < 768;
  const t = (en, nl) => (nl ? new RegExp(`^(${en}|${nl})$`) : en);
  const NL = { Ticket: 'Ticket', 'Contact User': 'Contact opnemen', 'Update Ticket': 'Ticket bijwerken', Templates: 'Sjablonen', 'AI Assistant': 'AI-assistent', 'Hardware Forms': 'Hardwareformulieren', Settings: 'Instellingen' };
  const go = async (label) => {
    if (mobile && ['Templates', 'AI Assistant', 'Settings'].includes(label)) {
      await app.getByRole('button', { name: 'Meer', exact: true }).click();
      await app.getByRole('button', { name: NL[label], exact: true }).click();
    } else await app.getByRole('button', { name: NL[label], exact: true }).click();
    await page.waitForTimeout(350);
  };

  // data: paste a ticket, load the laptop list
  await app.getByRole('button', { name: 'Plakken uit ServiceNow' }).first().click();
  await app.getByRole('textbox', { name: 'Geplakte ServiceNow-gegevens' }).fill(PASTE);
  await app.getByRole('button', { name: 'Invullen', exact: true }).click();
  await page.waitForTimeout(300);
  if (await app.getByRole('button', { name: 'Overslaan' }).isVisible().catch(() => false)) await app.getByRole('button', { name: 'Overslaan' }).click();
  await go('Hardware Forms');
  await app.locator('input[type=file][aria-label="Laptoplijst laden"]').setInputFiles({ name: 'CMDB-Laptops.csv', mimeType: 'text/csv', buffer: Buffer.from(CSV) });
  await page.waitForTimeout(300);

  for (const [label, id] of SECTIONS) {
    await go(label);
    const issues = await overflowReport(page);
    issues.forEach((i) => problems.push(`${name} / ${label}: ${i}`));
    await page.screenshot({ path: join(shots, `${name}-${id}.png`), fullPage: false });
  }
  // Paste dialog + enlarged preview
  await go('Hardware Forms');
  await app.getByRole('radio', { name: /Swap Defect/ }).click();
  await app.getByRole('button', { name: 'Plakken uit ServiceNow' }).first().click();
  await page.waitForTimeout(300);
  (await overflowReport(page)).forEach((i) => problems.push(`${name} / paste dialog: ${i}`));
  await page.screenshot({ path: join(shots, `${name}-paste-dialog.png`) });
  await app.getByRole('button', { name: 'Annuleren' }).click();
  await app.locator('canvas[aria-label="Preview"]').first().click();
  await page.waitForTimeout(400);
  (await overflowReport(page)).forEach((i) => problems.push(`${name} / preview: ${i}`));
  await page.screenshot({ path: join(shots, `${name}-preview.png`) });
  // Generate PDF still works and stays A4
  const [dl] = await Promise.all([page.waitForEvent('download'), app.getByRole('button', { name: 'PDF maken' }).last().click()]);
  const pdf = readFileSync(await dl.path()).toString('latin1');
  if (!pdf.includes('/MediaBox [0 0 595.28 841.89]')) problems.push(`${name}: PDF is not A4`);
  console.log(`✓ ${name} (${w}×${h}) checked — ${dl.suggestedFilename()}`);
  await ctx.close();
}
await browser.close();
if (problems.length) {
  console.log(`\n✗ ${problems.length} responsive problem(s):`);
  problems.forEach((p) => console.log('  - ' + p));
  process.exit(1);
}
console.log('\nAll sizes OK: no horizontal scrolling, nothing outside the screen, no overflowing text.');
