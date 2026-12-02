// Responsive check of the web version (full version, toolkit.html) at phone, tablet, laptop and desktop sizes.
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
const LANG = process.env.TK_LANG === 'en' ? 'en' : 'nl';
const L = {
  nl: { hide: 'Menu verbergen', show: 'Menu tonen', paste: 'Plakken uit ServiceNow', pasted: 'Geplakte ServiceNow-gegevens', fill: 'Invullen', skip: 'Overslaan', load: 'Laptoplijst laden', more: 'Meer', cancel: 'Annuleren', pdf: 'PDF maken',
        sections: { Ticket: 'Ticket', 'Contact User': 'Contact opnemen', 'Update Ticket': 'Ticket bijwerken', Templates: 'Sjablonen', 'AI Assistant': 'AI-assistent', 'Hardware Forms': 'Hardwareformulieren', Settings: 'Instellingen' } },
  en: { hide: 'Hide menu', show: 'Show menu', paste: 'Paste from ServiceNow', pasted: 'Pasted ServiceNow data', fill: 'Fill in', skip: 'Skip', load: 'Load laptop list', more: 'More', cancel: 'Cancel', pdf: 'Generate PDF',
        sections: { Ticket: 'Ticket', 'Contact User': 'Contact User', 'Update Ticket': 'Update Ticket', Templates: 'Templates', 'AI Assistant': 'AI Assistant', 'Hardware Forms': 'Hardware Forms', Settings: 'Settings' } },
}[LANG];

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
  const iphone = name.startsWith('iphone');
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, hasTouch: touch, locale: LANG === 'nl' ? 'nl-NL' : 'en-GB',
    ...(iphone ? { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1' } : {}) });
  await ctx.addInitScript(() => { window.showSaveFilePicker = undefined; }); // test the normal download here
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
  await page.goto(`${HOST}toolkit.html`);
  await page.evaluate((l) => localStorage.setItem('itsmtk.v1.settings', JSON.stringify({ uiLanguage: l, technicianName: 'Umut Bagdatli' })), LANG);
  await page.reload();
  const app = page.locator('#root');
  const mobile = w < 768;
  const t = (en, nl) => (nl ? new RegExp(`^(${en}|${nl})$`) : en);
  const NL = L.sections;
  const go = async (label) => {
    if (mobile && ['Templates', 'AI Assistant', 'Settings'].includes(label)) {
      await app.getByRole('button', { name: L.more, exact: true }).click();
      await app.getByRole('button', { name: NL[label], exact: true }).click();
    } else await app.getByRole('button', { name: NL[label], exact: true }).click();
    await page.waitForTimeout(350);
  };

  // data: paste a ticket, load the laptop list
  await app.getByRole('button', { name: L.paste }).first().click();
  await app.getByRole('textbox', { name: L.pasted }).fill(PASTE);
  await app.getByRole('button', { name: L.fill, exact: true }).click();
  await page.waitForTimeout(300);
  if (await app.getByRole('button', { name: L.skip }).isVisible().catch(() => false)) await app.getByRole('button', { name: L.skip }).click();
  await go('Hardware Forms');
  await app.locator(`input[type=file][aria-label="${L.load}"]`).setInputFiles({ name: 'CMDB-Laptops.csv', mimeType: 'text/csv', buffer: Buffer.from(CSV) });
  await page.waitForTimeout(300);

  for (const [label, id] of SECTIONS) {
    await go(label);
    const issues = await overflowReport(page);
    issues.forEach((i) => problems.push(`${name} / ${label}: ${i}`));
    await page.screenshot({ path: join(shots, `${LANG}-${name}-${id}.png`), fullPage: false });
  }
  // "More" sheet: everything in it (incl. Appearance and Language) must sit above the bottom bar, also on a short screen
  if (mobile && w < 768) {
    for (const hh of [h, 560]) {
      await page.setViewportSize({ width: w, height: hh });
      await app.getByRole('button', { name: L.more, exact: true }).click();
      await page.waitForTimeout(400);
      const r = await page.evaluate(() => {
        const host = document.querySelector('#root');
        const nav = host.querySelector('nav[aria-label]');
        const groups = [...host.querySelectorAll('[role=radiogroup]')].filter((g) => g.closest('.overflow-y-auto') && !g.closest('main'));
        const last = groups[groups.length - 1];
        const sheet = last && last.closest('.overflow-y-auto');
        if (sheet) sheet.scrollTop = sheet.scrollHeight;
        return { navTop: nav.getBoundingClientRect().top, bottom: last ? last.getBoundingClientRect().bottom : null, top: sheet ? sheet.getBoundingClientRect().top : null };
      });
      if (r.bottom == null || r.bottom > r.navTop + 1) problems.push(`${name} (${hh}px high) / More sheet: language switch hidden behind the bottom bar`);
      if (r.top != null && r.top < 0) problems.push(`${name} (${hh}px high) / More sheet runs off the top of the screen`);
      if (hh === h) await page.screenshot({ path: join(shots, `${LANG}-${name}-more.png`) });
      await app.getByRole('button', { name: L.more, exact: true }).click();
      await page.waitForTimeout(250);
    }
    await page.setViewportSize({ width: w, height: h });
  }
  // Wide screens: the preview is locked on the right and shows the whole page; "Generate PDF" stays in view bottom left
  if (w >= 1366) {
    await go('Hardware Forms');
    for (const pos of ['top', 'middle', 'bottom']) {
      const r = await page.evaluate((pos) => {
        const main = document.querySelector('#root main');
        main.scrollTop = pos === 'top' ? 0 : pos === 'middle' ? main.scrollHeight / 2 : main.scrollHeight;
        return new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(() => {
          const c = document.querySelector('#root canvas[aria-label="Preview"]').getBoundingClientRect();
          const btns = [...document.querySelectorAll('#root main button')].filter((b) => /PDF/.test(b.textContent));
          const b = btns[0].getBoundingClientRect();
          const m = main.getBoundingClientRect();
          res({ c: [c.top, c.bottom, c.left], b: [b.top, b.bottom, b.left, b.right], m: [m.top, m.bottom, m.left, m.right] });
        })));
      }, pos);
      const [ct, cb, cl] = r.c, [bt, bb, bl, br] = r.b, [mt, mb, ml, mr] = r.m;
      if (ct < mt - 1 || cb > mb + 1) problems.push(`${name} / hardware (${pos}): preview not fully visible (${Math.round(ct)}–${Math.round(cb)} in ${Math.round(mt)}–${Math.round(mb)})`);
      if (bt < mt || bb > mb + 1) problems.push(`${name} / hardware (${pos}): Generate PDF not visible`);
      if (br > ml + (mr - ml) * 0.62 || cl < ml + (mr - ml) * 0.4) problems.push(`${name} / hardware (${pos}): button should be left, preview right`);
      if (pos === 'middle') await page.screenshot({ path: join(shots, `${LANG}-${name}-hardware-scrolled.png`) });
    }
  }
  // Desktop/tablet: the section menu on the left can be hidden and brought back; the choice survives a reload
  if (w >= 768) {
    const navCount = () => app.locator('nav[aria-label]').count();
    await app.getByRole('button', { name: L.hide }).click();
    await page.waitForTimeout(250);
    if ((await navCount()) !== 0) problems.push(`${name}: menu still visible after "${L.hide}"`);
    (await overflowReport(page)).forEach((i) => problems.push(`${name} / menu hidden: ${i}`));
    await page.screenshot({ path: join(shots, `${LANG}-${name}-menu-hidden.png`) });
    await page.reload();
    await app.getByRole('button', { name: L.show }).waitFor();
    if ((await navCount()) !== 0) problems.push(`${name}: hidden menu came back after reload`);
    await app.getByRole('button', { name: L.show }).click();
    await page.waitForTimeout(250);
    if ((await navCount()) !== 1) problems.push(`${name}: menu did not come back after "${L.show}"`);
    await go('Hardware Forms');
  }
  // Paste dialog + enlarged preview
  await go('Hardware Forms');
  await app.getByRole('radio', { name: /Swap Defect/ }).click();
  await app.getByRole('button', { name: L.paste }).first().click();
  await page.waitForTimeout(300);
  (await overflowReport(page)).forEach((i) => problems.push(`${name} / paste dialog: ${i}`));
  await page.screenshot({ path: join(shots, `${LANG}-${name}-paste-dialog.png`) });
  await app.getByRole('button', { name: L.cancel }).click();
  await app.locator('canvas[aria-label="Preview"]').first().click();
  await page.waitForTimeout(400);
  (await overflowReport(page)).forEach((i) => problems.push(`${name} / preview: ${i}`));
  await page.screenshot({ path: join(shots, `${LANG}-${name}-preview.png`) });
  // Generate PDF still works and stays A4
  const [dl] = await Promise.all([page.waitForEvent('download'), app.getByRole('button', { name: L.pdf }).last().click()]);
  const pdf = readFileSync(await dl.path()).toString('latin1');
  if (!dl.suggestedFilename().endsWith('.pdf')) problems.push(`${name}: PDF saved without .pdf name (${dl.suggestedFilename()})`);
  if (!pdf.includes('/MediaBox [0 0 595.28 841.89]')) problems.push(`${name}: PDF is not A4`);
  console.log(`✓ [${LANG}] ${name} (${w}×${h}) checked — ${dl.suggestedFilename()}`);
  await ctx.close();
}
await browser.close();
if (problems.length) {
  console.log(`\n✗ ${problems.length} responsive problem(s):`);
  problems.forEach((p) => console.log('  - ' + p));
  process.exit(1);
}
console.log('\nAll sizes OK: no horizontal scrolling, nothing outside the screen, no overflowing text.');
