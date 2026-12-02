// Loads the built Edge extension (dist-extension/) into Chromium and checks it on a mock ServiceNow page.
// Run `npm run build && npm run build:extension` first.
// Automation cannot "click" the toolbar button, so this test grants the mock ServiceNow host up front
// (the real extension gets the same one-tab access from the click via activeTab) and calls the same launch().
import { createRequire } from 'node:module';
import { cpSync, mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const here = dirname(fileURLToPath(import.meta.url));
const built = join(here, '..', 'dist-extension');
const SN = 'https://dev-test.service-now.com';

let passed = 0;
const failed = [];
const check = (name, ok, info = '') => {
  if (ok) passed++;
  else failed.push(`${name}${info ? ` (${info})` : ''}`);
  console.log(`${ok ? '✓' : '✗'} ${name}${info ? ` — ${info}` : ''}`);
};

const manifest = JSON.parse(readFileSync(join(built, 'manifest.json'), 'utf8'));
check('manifest: Manifest V3', manifest.manifest_version === 3);
check('manifest: only activeTab, scripting and contextMenus', JSON.stringify([...manifest.permissions].sort()) === JSON.stringify(['activeTab', 'contextMenus', 'scripting']), manifest.permissions.join(', '));
check('manifest: no host permissions and no content scripts (no access until you click)', !manifest.host_permissions && !manifest.content_scripts && !manifest.optional_host_permissions);
const bg = readFileSync(join(built, 'background.js'), 'utf8');
check('no remote code: toolkit bundled in the extension', readFileSync(join(built, 'toolkit.js')).length > 500000 && !/https?:\/\/[^'"\s]*\.js/.test(bg));

// Test copy: grant the mock ServiceNow host (stands in for the click's activeTab grant).
const dir = mkdtempSync(join(tmpdir(), 'itsmtk-ext-'));
cpSync(built, dir, { recursive: true });
writeFileSync(join(dir, 'manifest.json'), JSON.stringify({ ...manifest, host_permissions: [`${SN}/*`, 'https://servicenow.odido.nl/*', 'https://example.org/*'] }));

const profile = mkdtempSync(join(tmpdir(), 'itsmtk-profile-'));
const ctx = await chromium.launchPersistentContext(profile, {
  channel: 'chromium',
  headless: true,
  args: [`--disable-extensions-except=${dir}`, `--load-extension=${dir}`],
  viewport: { width: 1500, height: 950 },
});
const external = [];
ctx.on('request', (r) => {
  const u = r.url();
  if (!u.startsWith(SN) && !u.startsWith('https://servicenow.odido.nl') && !u.startsWith('https://example.org') && !u.startsWith('chrome-extension://') && !u.startsWith('data:')) external.push(u);
});
// Mock ServiceNow incident with a strict Content-Security-Policy (like real instances): page scripts from
// other origins would be blocked, so this proves the extension does not depend on loading anything.
const mockSN = (route) =>
  route.fulfill({
    status: 200,
    contentType: 'text/html',
    headers: { 'content-security-policy': "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:" },
    body: `<!doctype html><html><head><title>INC0012345 | Incident | ServiceNow</title></head><body>
      <script>window.NOW = { user_name: 'umut.tester' };</script>
      <h1>INC0012345</h1><input id="incident.number" value="INC0012345"><input id="incident.short_description" value="Laptop scherm flikkert">
    </body></html>`,
  });
await ctx.route(`${SN}/**`, mockSN);
await ctx.route('https://servicenow.odido.nl/**', mockSN);
await ctx.route('https://example.org/**', (r) => r.fulfill({ status: 200, contentType: 'text/html', body: '<h1>Not ServiceNow</h1>' }));

let [sw] = ctx.serviceWorkers();
if (!sw) sw = await ctx.waitForEvent('serviceworker', { timeout: 10000 });
check('extension loads in Chromium/Edge', !!sw);

const page = await ctx.newPage();
const launch = (urlPart, open) =>
  sw.evaluate(async ([part, open]) => {
    const [tab] = await chrome.tabs.query({ url: `*://*/${part}*` });
    return self.launch(tab, open);
  }, [urlPart, open]);

// Not ServiceNow → does nothing
await page.goto('https://example.org/page');
check('other websites: does nothing', (await launch('page')) === 'not-servicenow');
check('other websites: nothing injected', (await page.evaluate(() => !!window.__SNTK)) === false);

// ServiceNow → opens the toolkit
await page.goto(`${SN}/incident.do?sys_id=1`);
check('ServiceNow: toolkit opens on click', (await launch('incident.do')) === 'opened');
await page.waitForFunction(() => !!window.__SNTK, null, { timeout: 10000 }).catch(() => {});
const host = await page.evaluate(() => {
  const h = document.querySelector('[data-version]');
  return h ? { version: h.getAttribute('data-version'), text: h.shadowRoot?.textContent || '' } : null;
});
check('unknown ServiceNow address: asks once before reading anything', host?.text.includes('Use the toolkit on this ServiceNow site?'));
await page.evaluate(() => {
  const b = [...document.querySelector('[data-version]').shadowRoot.querySelectorAll('button')].find((x) => x.textContent.startsWith('Yes, allow'));
  b && b.click();
});
check('toolkit window is shown (despite the page CSP)', !!host && host.text.includes('ITSM Toolkit'), host ? host.version : 'no host');
check('runs as the extension (updates via Edge)', (await page.evaluate(() => window.__SNTK_BOOT && window.__SNTK_BOOT.extension)) === manifest.version);
await page.screenshot({ path: join(here, 'screenshots', 'extension-servicenow.png') });

// Clicking again toggles; the right-click "Open Hardware Forms" opens that section
check('second click hides/shows (no second copy)', (await launch('incident.do')) === 'toggled' && (await page.evaluate(() => document.querySelectorAll('[data-version]').length)) === 1);
check('"Open Hardware Forms" opens Hardware Forms', (await launch('incident.do', 'hardware')) === 'toggled');
await page.waitForTimeout(600);
const hwText = await page.evaluate(() => document.querySelector('[data-version]')?.shadowRoot?.textContent || '');
check('Hardware Forms visible', /Form type|Soort formulier/.test(hwText));
await page.screenshot({ path: join(here, 'screenshots', 'extension-hardware.png') });

// Odido's own ServiceNow is pre-approved: opens straight away, no question
const page2 = await ctx.newPage();
await page2.goto('https://servicenow.odido.nl/now/nav/ui/classic/params/target/incident.do');
check('Odido ServiceNow: opens on click', (await launch('now/nav/ui')) === 'opened');
await page2.waitForTimeout(800);
const t2 = await page2.evaluate(() => document.querySelector('[data-version]')?.shadowRoot?.textContent || '');
check('Odido ServiceNow: no permission question (pre-approved)', t2.includes('ITSM Toolkit') && !t2.includes('Use the toolkit on this ServiceNow site?'));
await page2.screenshot({ path: join(here, 'screenshots', 'extension-odido.png') });

check('nothing downloaded from outside ServiceNow', external.length === 0, external.slice(0, 3).join(', '));

await ctx.close();
rmSync(dir, { recursive: true, force: true });
rmSync(profile, { recursive: true, force: true });
if (failed.length) {
  console.log(`\n✗ ${failed.length} extension check(s) failed`);
  process.exit(1);
}
console.log(`\n${passed}/${passed} extension checks passed.`);
