// End-to-end test of the bookmarklet → loader → toolkit chain against simulated
// ServiceNow pages (classic form, Next Experience shell, Workspace) served on a
// *.service-now.com hostname via Playwright request interception.
// Run `npm run build` first.
import { createRequire } from 'node:module';
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const dist = join(root, 'dist');
const shots = join(here, 'screenshots');
mkdirSync(shots, { recursive: true });

const SN = 'https://dev-test.service-now.com';
const HOST = 'https://toolkit.test/itsm/';
const SYS_ID = 'e8caedcbc0a80164017df472f39eaed1';

// Compile the real bookmarklet generator so the test uses production code.
const out = await build({
  configFile: false,
  logLevel: 'silent',
  build: { write: false, lib: { entry: join(root, 'src/shared/bookmarklet.ts'), formats: ['es'], fileName: 'b' } },
});
const mod = await import('data:text/javascript;base64,' + Buffer.from(out[0].output[0].code).toString('base64'));
const bookmarklet = (domains) => mod.buildBookmarklet(HOST, domains).replace(/^javascript:/, '');
const hwBookmarklet = (domains) => mod.buildBookmarklet(HOST, domains, { open: 'hardware' }).replace(/^javascript:/, '');
const RITM_ID = 'aeed229047801200e0ef563dbb9a71c2';
const CHLOE_ID = '5137153cc611227c000bbd1bd8cd2005';
const TASK_ID = 'b1b2b3b4c5c6d7d8e9e0f1f2a3a4b5b6';

const da = (v, d = v) => ({ value: v, display_value: d });
const INCIDENT = {
  sys_id: da(SYS_ID), number: da('INC0012345'),
  caller_id: da('681ccaf9c0a8016400b98a06818d57c7', 'Abel Tuter'), u_affected_user: da('', ''),
  cmdb_ci: da('b0c25d1bc0a800090168be1bfcdcd759', 'LT-AMS-04521'), state: da('2', 'In Progress'),
  priority: da('2', '2 - High'), impact: da('2', '2 - Medium'), urgency: da('1', '1 - High'),
  assignment_group: da('8a4dde73c6112278017a6a4baf547aa7', 'Service Desk NL'), assigned_to: da('46d44a23a9fe19810012d100cca80666', 'Beth Anglin'),
  short_description: da('VPN keeps disconnecting when working from home'),
  description: da('Since this morning the GlobalProtect VPN drops every 10 minutes.'),
  work_notes: da('', '2026-11-20 09:12:01 - Beth Anglin (Work notes)\nUser called, VPN client 6.1 installed.'),
  comments: da('', ''),
};
const USER = { name: 'Abel Tuter', first_name: 'Abel', email: 'abel.tuter@example.com', phone: '+31 20 555 0101', mobile_phone: '+31 6 1234 5678', user_name: 'abel.tuter', department: 'Finance', location: 'Amsterdam', title: 'Controller', vip: 'false' };

const results = [];
const check = (name, ok, info = '') => {
  results.push({ name, ok });
  console.log(`${ok ? '✓' : '✗'} ${name}${info ? ` — ${info}` : ''}`);
};

const browser = await chromium.launch();

async function newPage() {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, locale: 'en-US' });
  // These checks use the normal download (phones / browsers without a "Save as" window); hardware-page.mjs covers "Save as".
  await ctx.addInitScript(() => { window.showSaveFilePicker = undefined; });
  const page = await ctx.newPage();
  const restCalls = [];
  page.on('pageerror', (e) => console.log('  [pageerror]', e.message));
  await ctx.route('https://toolkit.test/**', async (route) => {
    const p = new URL(route.request().url()).pathname.replace('/itsm/', '');
    try {
      const body = readFileSync(join(dist, p));
      const types = { json: 'application/json', html: 'text/html', css: 'text/css', woff2: 'font/woff2', woff: 'font/woff', js: 'text/javascript' };
      await route.fulfill({ body, contentType: types[p.split('.').pop()] || 'text/javascript' });
    } catch {
      await route.fulfill({ status: 404, body: 'nf' });
    }
  });
  await ctx.route(`${SN}/**`, async (route) => {
    const url = new URL(route.request().url());
    const p = url.pathname;
    if (p.endsWith('_list.do') && url.search.startsWith('?XML')) {
      const q = url.searchParams.get('sysparm_query') || '';
      const unload = (body) => route.fulfill({ status: 200, headers: { 'Content-Type': 'text/xml', 'Content-Disposition': `attachment; filename="${p.slice(1).replace('_list.do', '')}.xml"` }, body: `<?xml version="1.0" encoding="UTF-8"?><unload unload_date="2026-12-01 15:00:00">${body}</unload>` });
      if (p === '/sc_req_item_list.do' && q.includes(RITM_ID))
        return unload(`<sc_req_item action="INSERT_OR_UPDATE"><number>RITM0012345</number><requested_for display_value="Chloe Behr">${CHLOE_ID}</requested_for><short_description>Leaver – return laptop and accessories</short_description><state>1</state><priority>4</priority><sys_id>${RITM_ID}</sys_id></sc_req_item>`);
      if (p === '/sys_user_list.do' && q.includes(CHLOE_ID))
        return unload(`<sys_user action="INSERT_OR_UPDATE"><name>Chloe Behr</name><first_name>Chloe</first_name><user_name>ID080474</user_name><employee_number/><email>chloe.behr@odido.nl</email><mobile_phone/><sys_id>${CHLOE_ID}</sys_id></sys_user>`);
      if (p === '/cmdb_ci_list.do' && q.includes(`owned_by=${CHLOE_ID}`))
        return unload(`<cmdb_ci action="INSERT_OR_UPDATE"><name>OLTfg1rj64</name><sys_class_name>cmdb_ci_computer</sys_class_name><serial_number>5CG3211XYZ</serial_number><asset_tag>P000874</asset_tag><model_id display_value="HP EliteBook 840 G10">0a1b</model_id><sys_id>c0ffee00c0ffee00c0ffee00c0ffee00</sys_id></cmdb_ci>`);
      if (p === '/alm_asset_list.do' && q.includes('7f621998db2073003ef1e0a1ca961937'))
        return unload(`<alm_asset action="INSERT_OR_UPDATE"><display_name>HP EliteBook 840 G10 - 5CG4000ABC</display_name><ci display_value="OLTpj7k2m1">ab12ab12ab12ab12ab12ab12ab12ab12</ci><serial_number>5CG4000ABC</serial_number><asset_tag>P000999</asset_tag><model_category display_value="Computer">cd34</model_category><model display_value="HP EliteBook 840 G10">ef56</model></alm_asset>`);
      return route.fulfill({ status: 200, headers: { 'Content-Type': 'text/xml', 'Content-Disposition': `attachment; filename="${p.slice(1).replace('_list.do', '')}.xml"` }, body: '<xml/>' });
    }
    if (p.startsWith('/api/now/table/') && !route.request().headers()['x-usertoken'])
      // Like Odido's instance: the REST API rejects plain browser tabs
      return route.fulfill({ status: 401, contentType: 'application/xml', body: '<response><error><detail>Required to provide Auth information</detail><message>User is not authenticated</message></error><status>failure</status></response>' });
    if (p.startsWith('/api/now/table/')) {
      restCalls.push({ path: p, token: route.request().headers()['x-usertoken'] });
      const json = (result) => route.fulfill({ contentType: 'application/json', body: JSON.stringify({ result }) });
      if (p === `/api/now/table/incident/${SYS_ID}`) return json(INCIDENT);
      if (p === `/api/now/table/sys_user/${CHLOE_ID}`)
        return json(Object.fromEntries(Object.entries({ name: 'Chloe Behr', first_name: 'Chloe', user_name: 'ID080474', employee_number: '', email: 'chloe.behr@odido.nl', mobile_phone: '', phone: '' }).map(([k, v]) => [k, da(v)])));
      if (p.startsWith('/api/now/table/sys_user/')) return json(Object.fromEntries(Object.entries(USER).map(([k, v]) => [k, da(v)])));
      if (p === `/api/now/table/sc_req_item/${RITM_ID}` && url.searchParams.get('sysparm_display_value') === 'true')
        // Data link opened by the technician in the standalone flow (display values, dot-walked fields)
        return json({ number: 'RITM0012345', short_description: 'Leaver – return laptop and accessories', cat_item: 'Hardware return', requested_for: 'Chloe Behr', 'requested_for.name': 'Chloe Behr', 'requested_for.first_name': 'Chloe', 'requested_for.user_name': 'ID080474', 'requested_for.employee_number': '', 'requested_for.email': 'chloe.behr@odido.nl', 'requested_for.mobile_phone': '', state: 'Open', priority: '4 - Low' });
      if (p === `/api/now/table/sc_req_item/${RITM_ID}`)
        return json({ number: da('RITM0012345'), requested_for: da(CHLOE_ID, 'Chloe Behr'), short_description: da('Leaver – return laptop and accessories'), cat_item: da('', 'Hardware return'), description: da('') });
      if (p.startsWith('/api/now/table/sc_task/')) return route.fulfill({ status: 403, contentType: 'application/json', body: '{"error":{"message":"User Not Authorized"}}' });
      if (p === '/api/now/table/cmdb_ci_computer')
        return json(/5137153cc611227c000bbd1bd8cd2005|ID080474/.test(url.searchParams.get('sysparm_query')) ? [{ name: 'OLTfg1rj64', asset_tag: 'P000874', serial_number: '5CG3211XYZ', model_id: 'HP EliteBook 840 G10', sys_class_name: 'Computer' }] : []);
      if (p === '/api/now/table/task_sla')
        return json([{ sla: 'Resolution P2 (8h)', stage: 'In progress', has_breached: 'false', planned_end_time: '2026-11-23 17:00:00', business_percentage: '62.5', business_time_left: '3 Hours' }]);
      if (p === '/api/now/table/kb_knowledge') return json([{ sys_id: 'a'.repeat(32), number: 'KB0010042', short_description: 'Troubleshooting GlobalProtect VPN disconnects' }]);
      if (p === '/api/now/table/alm_hardware') return json([{ sys_id: 'b'.repeat(32), display_name: 'Dell Latitude 7440', asset_tag: 'P000451', serial_number: 'DL7440-XYZ', model: 'Latitude 7440', install_status: 'In use', model_category: 'Computer' }]);
      if (p === '/api/now/table/cmdb_ci_hardware') return json([]);
      if (p.startsWith('/api/now/table/cmdb_ci/')) return json({ name: 'LT-AMS-04521', sys_class_name: 'Computer', serial_number: 'DL7440-XYZ', model_id: 'Latitude 7440' });
      return route.fulfill({ status: 404, contentType: 'application/json', body: '{"error":{"message":"not mocked"}}' });
    }
    const file = p.startsWith('/incident.do')
      ? 'classic-form.html'
      : p.startsWith('/sc_req_item.do')
        ? 'ritm-form.html'
        : p.startsWith('/now/sow/record/sc_task')
          ? 'task-labels.html'
          : p.startsWith('/now/nav/ui')
            ? 'polaris.html'
            : p.startsWith('/now/sow')
              ? 'workspace.html'
              : p.startsWith('/navpage.do')
                ? 'workspace.html'
                : null;
    if (!file) return route.fulfill({ status: 404, body: 'nf' });
    return route.fulfill({ contentType: 'text/html', body: readFileSync(join(here, 'mock', file)) });
  });
  return { ctx, page, restCalls };
}

const shadowText = (page) => page.evaluate(() => document.getElementById('itsm-toolkit-host')?.shadowRoot?.textContent || '');
const tk = (page) => page.locator('#itsm-toolkit-host');

// ───────────── 1. Classic UI ─────────────
{
  const { page, restCalls, ctx } = await newPage();
  await page.goto(`${SN}/incident.do?sys_id=${SYS_ID}`);
  await page.evaluate(bookmarklet(['dev-test.service-now.com']));
  await tk(page).locator('text=ITSM Toolkit').first().waitFor({ timeout: 10000 });
  check('classic: floating window appears after clicking bookmarklet', true);
  await tk(page).locator('text=INC0012345').first().waitFor({ timeout: 10000 });
  check('classic: ticket number detected in header', true);
  await page.waitForFunction(() => document.getElementById('itsm-toolkit-host')?.shadowRoot?.textContent?.includes('Resolution P2'), null, { timeout: 10000 });
  const t = await shadowText(page);
  check('classic: SLA loaded via REST', t.includes('Resolution P2'));
  check('classic: REST used session token', restCalls.length > 0 && restCalls.every((c) => c.token === 'mock-session-token-1234567890'));
  const vals = await tk(page).locator('input').evaluateAll((els) => els.map((e) => e.value));
  check('classic: affected user falls back to caller (Abel Tuter)', vals.includes('Abel Tuter'));
  check('classic: phone resolved from user record', vals.includes('+31 6 1234 5678'), vals.slice(0, 6).join(' | '));
  check('classic: CI / state / priority read via g_form', vals.includes('LT-AMS-04521') && t.includes('In Progress') && t.includes('2 - High'));
  const font = await tk(page).locator('text=ITSM Toolkit').first().evaluate((e) => getComputedStyle(e).fontFamily);
  check('design: Inter is the UI font (host page CSS did not leak)', font.includes('Inter') && !font.includes('Comic'), font);
  const fontLoaded = await page.evaluate(async () => { await document.fonts.ready; return [...document.fonts].some((f) => f.family.replace(/"/g, '') === 'ITSMTK Inter' && f.weight === '600' && f.status === 'loaded'); });
  check('design: embedded Inter font loaded', fontLoaded);
  await page.waitForTimeout(400);
  await page.screenshot({ path: join(shots, '1-classic-ticket.png') });

  // Step 2 — contact
  await tk(page).getByRole('button', { name: 'Contact User' }).click();
  await tk(page).getByRole('radio', { name: /Microsoft Teams/ }).click();
  await tk(page).getByRole('button', { name: 'Reached the user' }).click();
  await tk(page).getByRole('button', { name: 'Next workday' }).click();
  await tk(page).getByRole('button', { name: '10:30' }).click();
  await tk(page).getByRole('button', { name: 'Why is the ticket waiting?' }).click();
  await tk(page).getByRole('option', { name: 'Monitoring / awaiting confirmation' }).click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(shots, '2-contact.png') });
  // Step 3 — update
  await tk(page).getByRole('button', { name: 'Next: what did you do?' }).click();
  await tk(page).getByRole('button', { name: 'Certificate renewed' }).click();
  // Step 4 — template card
  await tk(page).getByRole('button', { name: 'Next: choose a template' }).click();
  await tk(page).locator('text=No templates yet').waitFor({ timeout: 3000 });
  check('templates: start empty', (await tk(page).locator('article').count()) === 0);
  await page.waitForTimeout(350);
  await page.screenshot({ path: join(shots, '3a-templates-empty.png') });
  await tk(page).locator('input[type=file]').setInputFiles(join(root, 'docs', 'example-templates.json'));
  await tk(page).locator('article', { hasText: 'VPN connectivity' }).waitFor({ timeout: 3000 });
  check('templates: import from JSON file', (await tk(page).locator('article').count()) === 16);
  await tk(page).locator('article', { hasText: 'VPN connectivity' }).getByRole('button', { name: 'Use template' }).click();
  await page.waitForTimeout(400);
  await page.screenshot({ path: join(shots, '3-templates.png') });
  const wn = await tk(page).locator('aside textarea').inputValue();
  check('generator: work notes include template + contact + actions + follow-up',
    wn.includes('Troubleshot VPN connectivity with Abel Tuter') && wn.includes('Contact via Teams') && wn.includes('Certificate renewed') && wn.includes('Follow-up:'), '\n' + wn.split('\n').map((l) => '    ' + l).join('\n'));
  await tk(page).getByRole('tab', { name: 'Customer reply' }).click();
  const cm = await tk(page).locator('aside textarea').inputValue();
  check('generator: Dutch customer comment generated', cm.startsWith('Beste Abel,') && cm.includes('Met vriendelijke groet'));
  check('generator: comment excludes internal actions', !cm.includes('Certificate renewed'));

  // Step 6 — insert
  await tk(page).getByRole('button', { name: 'Insert into ServiceNow' }).click();
  await tk(page).getByRole('button', { name: 'Added to ticket' }).waitFor({ timeout: 5000 });
  const after = await page.evaluate(() => ({ wn: g_form.getValue('work_notes'), cm: g_form.getValue('comments'), vis: document.getElementById('activity-stream-work_notes-textarea').value, submits: window.__submits }));
  check('insert: work notes populated via g_form', after.wn.includes('Troubleshot VPN connectivity'));
  check('insert: additional comments populated via g_form', after.cm.startsWith('Beste Abel,'));
  check('insert: visible activity-stream textarea in sync', after.vis === after.wn);
  check('insert: ticket NOT submitted/saved', after.submits === 0);
  check('flow: all 6 steps completed', (await shadowText(page)).includes('6 of 6 done'));
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(shots, '4-inserted.png') });

  await page.evaluate(bookmarklet(['dev-test.service-now.com']));
  await page.waitForTimeout(800);
  check('bookmarklet: second click closes the window (with animation)', !(await shadowText(page)).includes('Review & insert your notes'));
  await page.evaluate(bookmarklet(['dev-test.service-now.com']));
  await tk(page).locator('text=Review & insert your notes').waitFor({ timeout: 5000 });
  check('bookmarklet: third click reopens it with state kept', (await tk(page).locator('aside textarea').inputValue()).length > 0);

  await tk(page).getByRole('button', { name: 'Minimize' }).click();
  check('window: minimize', await tk(page).getByRole('button', { name: 'Restore window' }).isVisible());
  await tk(page).getByRole('button', { name: 'Restore window' }).click();
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('itsmtk.v1.window')));
  check('window: geometry persisted', !!saved?.geom?.w);

  // Dutch interface
  await tk(page).getByRole('button', { name: 'Settings' }).click();
  await tk(page).getByRole('button', { name: 'Toolkit language' }).click();
  await tk(page).getByRole('option', { name: 'Nederlands' }).first().click();
  await tk(page).getByRole('button', { name: 'Contact opnemen' }).waitFor({ timeout: 3000 });
  check('i18n: interface switches to Dutch', (await shadowText(page)).includes('Instellingen'));
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(shots, '5-settings-nl.png') });
  await ctx.close();
}

// ───────────── 2. Next Experience (gsft_main iframe in shadow DOM) ─────────────
{
  const { page, ctx } = await newPage();
  await page.goto(`${SN}/now/nav/ui/classic/params/target/incident.do%3Fsys_id%3D${SYS_ID}`);
  await page.waitForFunction(() => {
    const f = document.querySelector('sn-polaris-layout')?.shadowRoot?.querySelector('macroponent-f51912f4c700201072b211d4d8c26010')?.shadowRoot?.querySelector('iframe');
    return f?.contentWindow?.g_form;
  });
  await page.evaluate(bookmarklet(['dev-test.service-now.com']));
  await tk(page).locator('text=INC0012345').first().waitFor({ timeout: 10000 });
  const t = await shadowText(page);
  check('next experience: ticket detected through shadow DOM + iframe (GlideForm)', t.includes('INC0012345') && t.includes('Read from the ticket form'));
  await ctx.close();
}

// ───────────── 3. Workspace (REST only, compose box in shadow DOM), Dutch browser, dark ─────────────
{
  const { page, ctx } = await newPage();
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto(`${SN}/now/sow/record/incident/${SYS_ID}`);
  await page.evaluate(() => localStorage.setItem('itsmtk.v1.settings', JSON.stringify({ theme: 'dark', uiLanguage: 'en' })));
  await page.evaluate(bookmarklet(['dev-test.service-now.com']));
  await tk(page).locator('text=INC0012345').first().waitFor({ timeout: 10000 });
  const t = await shadowText(page);
  check('workspace: ticket detected via URL + REST', t.includes('Read from ServiceNow'));
  await tk(page).getByRole('button', { name: 'Contact User' }).click();
  await tk(page).getByRole('radio', { name: /Telephone/ }).click();
  await tk(page).getByRole('button', { name: 'No answer' }).click();
  await tk(page).getByRole('button', { name: 'Insert into ServiceNow' }).click();
  await page.waitForTimeout(600);
  const model = await page.evaluate(() => window.__wsModel || {});
  check('workspace: work notes inserted into shadow-DOM textarea (framework saw input event)', (model['Work notes'] || '').includes('Contact via Telephone'));
  check('workspace: friendly guidance when the reply box shows work notes', (await shadowText(page)).includes('switch the reply box'));
  await tk(page).getByRole('button', { name: 'AI Assistant' }).click();
  await tk(page).locator('text=Troubleshooting GlobalProtect VPN disconnects').waitFor({ timeout: 5000 });
  check('assistant: local rules matched VPN + same-instance KB search', (await shadowText(page)).includes('VPN / remote access'));
  await page.waitForTimeout(400);
  await page.screenshot({ path: join(shots, '6-workspace-dark-assistant.png') });
  await tk(page).getByRole('button', { name: 'Ticket', exact: true }).click();
  await tk(page).getByRole('button', { name: /User's devices/ }).click();
  await tk(page).locator('text=Dell Latitude 7440').waitFor({ timeout: 5000 });
  check('assets: user hardware listed', true);
  await ctx.close();
}

// ───────────── 4. Security: domain allow-list ─────────────
{
  const { page, ctx } = await newPage();
  let loaderRequested = false;
  page.on('request', (r) => r.url().startsWith('https://toolkit.test') && (loaderRequested = true));
  await ctx.route('https://unrelated.example.com/**', (r) => r.fulfill({ contentType: 'text/html', body: '<h1>Unrelated</h1>' }));
  await page.goto('https://unrelated.example.com/');
  let alerted = '';
  page.once('dialog', (d) => {
    alerted = d.message();
    d.dismiss();
  });
  await page.evaluate(bookmarklet(['dev-test.service-now.com']));
  await page.waitForTimeout(500);
  check('security: refuses to run on an unrelated site', alerted.includes('not an authorized') && !loaderRequested);

  // Wildcard-only bookmarklet → explicit authorization screen first, no scan
  const { page: p2, ctx: c2, restCalls } = await newPage();
  await p2.goto(`${SN}/incident.do?sys_id=${SYS_ID}`);
  await p2.evaluate(bookmarklet(['*.service-now.com']));
  await tk(p2).locator('text=Use the toolkit on this ServiceNow site?').waitFor({ timeout: 10000 });
  check('security: wildcard install asks for one-time authorization before reading', restCalls.length === 0);
  await p2.screenshot({ path: join(shots, '7-authorize.png') });
  await tk(p2).getByRole('button', { name: /Yes, allow dev-test/ }).click();
  await tk(p2).locator('text=INC0012345').first().waitFor({ timeout: 10000 });
  check('security: after authorization the ticket is scanned', true);
  await ctx.close();
  await c2.close();
}

// ───────────── 5. Hardware Form Generator ─────────────
{
  const { execFileSync } = await import('node:child_process');
  const { inflateSync } = await import('node:zlib');
  const pdfText = (file) => { try { return execFileSync('pdftotext', ['-layout', file, '-'], { encoding: 'utf8' }); } catch { return null; } };
  const pdfContent = (file) => {
    const buf = readFileSync(file);
    const s = buf.toString('latin1');
    const i = s.indexOf('4 0 obj');
    const a = s.indexOf('stream\n', i) + 7;
    const b = s.indexOf('\nendstream', a);
    return inflateSync(buf.subarray(a, b)).toString('latin1');
  };
  // The PDF writer adds an invisible marker for every ticked box (see layout.ts)
  const TYPE_IDS = ['joiner', 'leaver', 'swap_defect', 'swap_upgrade', 'handed_out'];
  const typeMark = (i) => `% checked:type:${TYPE_IDS[i]}`;

  const { page, ctx } = await newPage();
  await page.goto(`${SN}/sc_req_item.do?sys_id=${RITM_ID}`);
  const t0 = Date.now();
  await page.evaluate(hwBookmarklet(['dev-test.service-now.com']));
  await tk(page).locator('text=Filled in from RITM0012345').waitFor({ timeout: 10000 });
  const elapsed = Date.now() - t0;
  check('hardware: one bookmark click opens the form already filled in', true, `${elapsed} ms`);
  const val = async (label) => (/device/i.test(label) ? tk(page).getByRole('combobox', { name: label, exact: true }) : tk(page).getByRole('textbox', { name: label, exact: true })).inputValue();
  check('hardware: RITM → requested for → employee', (await val('Employee name')) === 'Chloe Behr');
  check('hardware: employee ID from user record', (await val('Employee ID')) === 'ID080474');
  check('hardware: email from user record', (await val('Email')) === 'chloe.behr@odido.nl');
  check('hardware: ticket number as ServiceNow reference', (await val('ServiceNow reference')) === 'RITM0012345');
  check('hardware: current device = assigned computer', (await val('Current device')) === 'OLTfg1rj64');
  check('hardware: missing phone stays empty (never invented)', (await val('Phone number (optional)')) === '');
  check('hardware: form type suggested (not pre-selected) from request text', (await tk(page).getByRole('radio', { name: 'Leaver' }).textContent()).includes('Suggested') && (await tk(page).getByRole('radio', { name: 'Leaver' }).getAttribute('aria-checked')) === 'false');
  check('hardware: notes stepper/output hidden on this section', !(await shadowText(page)).includes('Review & insert your notes'));
  await tk(page).getByRole('radio', { name: 'Leaver' }).click();
  await page.waitForTimeout(500);
  const previewInk = await tk(page).locator('canvas[aria-label="Preview"]').first().evaluate((c) => {
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    let bright = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i] > 200) bright++;
    return { w: c.width, bright };
  });
  check('hardware: live preview is drawn', previewInk.w > 100 && previewInk.bright > 500, JSON.stringify(previewInk));
  await page.screenshot({ path: join(shots, '8-hardware-form.png') });

  // All five form types → PDF
  const types = ['Joiner', 'Leaver', 'Swap Defect', 'Swap Upgrade', 'Handed Out'];
  for (let i = 0; i < types.length; i++) {
    await tk(page).getByRole('radio', { name: types[i] }).click();
    if (types[i] === 'Swap Defect') {
      await tk(page).getByRole('button', { name: 'Battery' }).click();
      await tk(page).getByRole('textbox', { name: 'Describe the cause' }).fill('Battery swells');
    }
    const [dl] = await Promise.all([page.waitForEvent('download'), tk(page).getByRole('button', { name: 'Generate PDF' }).first().click()]);
    const file = join(shots, `hw-${i}.pdf`);
    await dl.saveAs(file);
    const head = readFileSync(file).subarray(0, 5).toString();
    const content = pdfContent(file);
    const others = TYPE_IDS.map((_, j) => j).filter((j) => j !== i);
    check(`hardware: ${types[i]} PDF generated with only its box ticked`, head === '%PDF-' && content.includes(typeMark(i)) && others.every((j) => !content.includes(typeMark(j))));
    if (i === 1) {
      check('hardware: filename "FULL NAME - LAPTOP.pdf"', dl.suggestedFilename() === 'Chloe Behr - OLTfg1rj64.pdf', dl.suggestedFilename());
      const txt = pdfText(file);
      if (txt) {
        check('hardware: PDF contains the employee data as real text', ['Chloe Behr', 'ID080474', 'chloe.behr@odido.nl', 'RITM0012345', 'OLTfg1rj64'].every((x) => txt.includes(x)));
        check('hardware: PDF contains the agreement articles and today\'s date', txt.includes('Article 3') && txt.includes('Business Security') && /\b(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday), [A-Z][a-z]+ \d{1,2}, \d{4}/.test(txt));
        const content1 = pdfContent(file);
        check('hardware: ticked items are on the PDF', content1.includes('% checked:item:laptop') && content1.includes('% checked:item:adapter') && !content1.includes('% checked:item:mouse'));
      }
      try { execFileSync('pdftoppm', ['-r', '90', '-png', '-singlefile', file, join(shots, '9-hardware-pdf-leaver')]); } catch { /* optional */ }
    }
    if (i === 2) {
      const txt = pdfText(file);
      if (txt) check('hardware: swap reason printed on swap form', txt.includes('Battery swells'));
    }
  }

  // Validation — never generate without name/type
  page.once('dialog', (d) => d.accept());
  await tk(page).getByRole('button', { name: 'Clear form' }).click();
  let downloaded = false;
  page.once('download', () => (downloaded = true));
  await tk(page).getByRole('button', { name: 'Generate PDF' }).first().click();
  await tk(page).locator('text=Before you can generate the PDF').waitFor({ timeout: 3000 });
  await page.waitForTimeout(500);
  check('hardware: empty form is blocked with a clear message (no PDF)', !downloaded);

  // Manual entry
  await tk(page).getByRole('button', { name: 'Manual entry' }).click();
  await tk(page).getByRole('textbox', { name: 'Employee name', exact: true }).fill('Piet de Vries');
  await tk(page).getByRole('radio', { name: 'Joiner' }).click();
  const [dl2] = await Promise.all([page.waitForEvent('download'), tk(page).getByRole('button', { name: 'Generate PDF' }).first().click()]);
  check('hardware: manual entry works without ServiceNow data', dl2.suggestedFilename() === 'Piet de Vries.pdf', dl2.suggestedFilename());

  // Regular bookmark still toggles the toolkit
  await page.evaluate(bookmarklet(['dev-test.service-now.com']));
  await page.waitForTimeout(700);
  check('hardware: regular bookmark still toggles the toolkit', !(await shadowText(page)).includes('Generate PDF'));
  await page.evaluate(hwBookmarklet(['dev-test.service-now.com']));
  await tk(page).getByRole('button', { name: 'Generate PDF' }).first().waitFor({ timeout: 3000 });
  check('hardware: hardware bookmark reopens straight on Hardware Forms', true);
  await ctx.close();
}
{
  // User record in Workspace (REST)
  const { page, ctx } = await newPage();
  await page.goto(`${SN}/now/sow/record/sys_user/${CHLOE_ID}`);
  await page.evaluate(hwBookmarklet(['dev-test.service-now.com']));
  await tk(page).locator('text=Filled in from Chloe Behr').waitFor({ timeout: 10000 });
  const v = await tk(page).getByRole('textbox', { name: 'Employee ID', exact: true }).inputValue();
  check('hardware: works on a user record (sys_user) in Workspace', v === 'ID080474');
  check('hardware: user record → no false "missing ticket" warning', !(await shadowText(page)).includes('No ticket number was found'));
  await ctx.close();
}
{
  // REST blocked → label-based reading + title
  const { page, ctx } = await newPage();
  await page.goto(`${SN}/now/sow/record/sc_task/${TASK_ID}`);
  await page.evaluate(hwBookmarklet(['dev-test.service-now.com']));
  await tk(page).locator('text=no access').first().waitFor({ timeout: 10000 });
  const name = await tk(page).getByRole('textbox', { name: 'Employee name', exact: true }).inputValue();
  const email = await tk(page).getByRole('textbox', { name: 'Email', exact: true }).inputValue();
  const ref = await tk(page).getByRole('textbox', { name: 'ServiceNow reference', exact: true }).inputValue();
  check('hardware: REST blocked → reads the page by its labels (no fixed selectors)', name === 'Jan Jansen' && email === 'jan.jansen@odido.nl', `${name} / ${email}`);
  check('hardware: ticket number from page title', ref === 'SCTASK0010001', ref);
  check('hardware: Swap Defect suggested from "screen broken"', (await tk(page).getByRole('radio', { name: 'Swap Defect' }).textContent()).includes('Suggested'));
  await ctx.close();
}
{
  // ServiceNow page without a record
  const { page, ctx } = await newPage();
  await page.goto(`${SN}/navpage.do`);
  await page.evaluate(hwBookmarklet(['dev-test.service-now.com']));
  await tk(page).locator('text=No ServiceNow record was found').waitFor({ timeout: 10000 });
  check('hardware: clear warning when no record is open', true);
  await ctx.close();
}

// ───────────── 6. Standalone web version (bookmarklets blocked) ─────────────
{
  const { page, ctx } = await newPage();
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: 'https://toolkit.test' });
  const app = page.locator('#root');
  const download = async (href) => {
    const p2 = await ctx.newPage();
    const [d] = await Promise.all([p2.waitForEvent('download'), p2.goto(href).catch(() => {})]);
    const file = join(shots, d.suggestedFilename());
    await d.saveAs(file);
    await p2.close();
    return file;
  };
  const dropFile = (file) => app.locator('input[type=file][aria-label="Choose file"]').setInputFiles(file);

  await page.goto(`${HOST}toolkit.html`);
  await app.locator('text=Start with a ServiceNow ticket').waitFor({ timeout: 10000 });
  check('standalone: web version opens as a normal page', true);
  const appFont = await app.locator('text=ITSM Toolkit').first().evaluate((e) => getComputedStyle(e).fontFamily);
  check('standalone: Inter font', appFont.includes('Inter'), appFont);

  // The REST API rejects a plain browser tab (as on Odido's instance)
  const rest = await (await ctx.newPage()).goto(`${SN}/api/now/table/sys_user/${CHLOE_ID}`);
  check('standalone: (mock) REST API rejects browser tabs like Odido', rest.status() === 401);

  // Record → employee → notes
  await app.getByRole('button', { name: 'Paste from ServiceNow' }).first().click();
  await app.getByRole('textbox', { name: 'ServiceNow address' }).fill(`${SN}/now/nav/ui/classic/params/target/sc_req_item.do%3Fsys_id%3D${RITM_ID}`);
  const href = await app.getByRole('link', { name: 'Download from ServiceNow' }).getAttribute('href');
  check('standalone: uses ServiceNow\'s own XML export (works with the normal login)', href === `${SN}/sc_req_item_list.do?XML&sysparm_query=sys_id%3D${RITM_ID}`, href);
  await page.waitForTimeout(400);
  await page.screenshot({ path: join(shots, '10-standalone-paste.png') });
  await dropFile(await download(href));
  await app.locator('text=One more step').waitFor({ timeout: 5000 });
  check('standalone: ticket file read → asks for the employee details', true);
  await dropFile(await download(await app.getByRole('link', { name: 'Download employee details' }).getAttribute('href')));
  await app.locator('text=Leaver – return laptop and accessories').first().waitFor({ timeout: 5000 });
  const v1 = await app.locator('input').evaluateAll((els) => els.map((e) => e.value));
  check('standalone: ticket + employee filled in', v1.includes('Chloe Behr') && v1.includes('chloe.behr@odido.nl') && (await app.textContent()).includes('RITM0012345'), v1.slice(0, 6).join(' | '));
  check('standalone: numeric states translated', (await app.textContent()).includes('New'));

  await app.getByRole('button', { name: 'Contact User' }).click();
  await app.getByRole('radio', { name: /Microsoft Teams/ }).click();
  await app.getByRole('button', { name: 'Reached the user' }).click();
  await app.getByRole('button', { name: 'Copy work notes' }).click();
  const clip = await page.evaluate(() => navigator.clipboard.readText());
  check('standalone: work notes copied to the clipboard', clip.includes('Contact via Teams with Chloe Behr'), clip.split('\n')[0]);
  check('standalone: no "Insert into ServiceNow" (cannot reach the ticket)', !(await app.textContent()).includes('Insert into ServiceNow'));
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(shots, '11-standalone-notes.png') });

  // Hardware form: record → employee → devices
  await app.getByRole('button', { name: 'Hardware Forms' }).click();
  await app.getByRole('button', { name: 'Paste from ServiceNow' }).nth(1).click();
  await app.getByRole('textbox', { name: 'ServiceNow address' }).fill(`${SN}/sc_req_item.do?sys_id=${RITM_ID}`);
  await dropFile(await download(await app.getByRole('link', { name: 'Download from ServiceNow' }).getAttribute('href')));
  await dropFile(await download(await app.getByRole('link', { name: 'Download employee details' }).getAttribute('href')));
  await page.waitForTimeout(400);
  check('standalone: no "Download devices / assets" step any more', !(await app.textContent()).match(/Download devices|Download assets/));
  // "Check in SharePoint" opens the laptop list in a new tab; coming back asks for the device name
  await ctx.route('https://tmnlso.sharepoint.com/**', (r) => r.fulfill({ status: 200, contentType: 'text/html', body: '<title>CMDB-Laptops</title>SharePoint' }));
  const [sp] = await Promise.all([ctx.waitForEvent('page'), app.getByRole('button', { name: 'Check in SharePoint' }).click()]);
  await sp.waitForLoadState().catch(() => {});
  check('standalone: "Check in SharePoint" opens the CMDB-Laptops list', sp.url().startsWith('https://tmnlso.sharepoint.com/sites/OSSteam326/Lists/CMDBLaptops/AllItems.aspx'), sp.url());
  await sp.close();
  await page.bringToFront();
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await app.getByRole('textbox', { name: 'Device name' }).waitFor({ timeout: 3000 });
  check('standalone: back from SharePoint → asks for the device name', true);
  await page.screenshot({ path: join(shots, '12b-device-prompt.png') });
  await app.getByRole('textbox', { name: 'Device name' }).fill('  OLTfg1rj64 ');
  await app.getByRole('textbox', { name: 'Device name' }).press('Enter');
  const hv = async (label) => (/device/i.test(label) ? app.getByRole('combobox', { name: label, exact: true }) : app.getByRole('textbox', { name: label, exact: true })).inputValue();
  check('standalone: hardware form filled (name, ID, ticket, device)', (await hv('Employee name')) === 'Chloe Behr' && (await hv('Employee ID')) === 'ID080474' && (await hv('ServiceNow reference')) === 'RITM0012345' && (await hv('Current device')) === 'OLTfg1rj64', `${await hv('Employee ID')} / ${await hv('Current device')}`);
  await app.getByRole('radio', { name: 'Leaver' }).click();
  const [dl] = await Promise.all([page.waitForEvent('download'), app.getByRole('button', { name: 'Generate PDF' }).first().click()]);
  check('standalone: hardware PDF downloaded', dl.suggestedFilename() === 'Chloe Behr - OLTfg1rj64.pdf', dl.suggestedFilename());
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(shots, '12-standalone-hardware.png') });

  // A user record directly, pasted as text copied from the browser's XML viewer
  await app.getByRole('button', { name: 'Paste from ServiceNow' }).nth(1).click();
  await app.getByRole('textbox', { name: 'Pasted ServiceNow data' }).fill(`This XML file does not appear to have any style information associated with it. The document tree is shown below.\n<unload unload_date="2026-12-01"><sys_user action="INSERT_OR_UPDATE"><name>Peter Janse</name><user_name>ID070001</user_name><email>peter.janse@odido.nl</email><sys_id>7f621998db2073003ef1e0a1ca961937</sys_id></sys_user></unload>`);
  await app.getByRole('button', { name: 'Fill in', exact: true }).click();
  await page.waitForTimeout(300);
  check('standalone: user record pasted from the XML viewer', (await hv('Employee name')) === 'Peter Janse' && (await hv('Employee ID')) === 'ID070001');
  // Laptop name in copied page text
  await app.getByRole('button', { name: 'Paste from ServiceNow' }).nth(1).click();
  await app.getByRole('textbox', { name: 'Pasted ServiceNow data' }).fill('First name\nPeter\nLast name\nJanse\nEmployee number\nID090403\nEmail\npeter.janse@odido.nl\nAssets\nOLTpj7k2m1 HP EliteBook 840 G10');
  await app.getByRole('button', { name: 'Fill in', exact: true }).click();
  await page.waitForTimeout(300);
  check('standalone: laptop name recognised in copied page text', (await hv('Current device')) === 'OLTpj7k2m1' && (await hv('Employee ID')) === 'ID090403');
  if (await app.getByRole('button', { name: 'Skip' }).isVisible().catch(() => false)) await app.getByRole('button', { name: 'Skip' }).click();

  // Fallback: plain page text
  await app.getByRole('button', { name: 'Paste from ServiceNow' }).nth(1).click();
  await app.getByRole('textbox', { name: 'Pasted ServiceNow data' }).fill('Requested Item\nNumber\nRITM0099999\nRequested for\nJan Jansen\nE-mail\njan.jansen@odido.nl\nShort description\nNew starter laptop');
  await app.getByRole('button', { name: 'Fill in', exact: true }).click();
  await page.waitForTimeout(300);
  check('standalone: plain copied page text also works', (await hv('Employee name')) === 'Jan Jansen' && (await hv('ServiceNow reference')) === 'RITM0099999');
  check('standalone: never invents missing values', (await hv('Employee ID')) === '' && (await hv('Current device')) === '');
  // SharePoint laptop list (CSV export) → laptop found automatically
  const csv = join(shots, 'CMDB-Laptops.csv');
  writeFileSync(csv, '\uFEFFTitle,State,Substate,Location,Assignee to,ID,E-mail\r\nOLT-7HPP374,In use,,The Hague,Aafke Geers,ID090569,aafke.geers@odido.nl\r\nOLT-OLD0001,In stock,Available,The Hague,Jan Jansen,ID011111,jan.jansen@odido.nl\r\nOLT-J12RJ64,In use,,"The Hague, HQ",Jan Jansen,ID011111,jan.jansen@odido.nl\r\n');
  await app.locator('input[type=file][aria-label="Load laptop list"]').setInputFiles(csv);
  await page.waitForTimeout(400);
  check('standalone: SharePoint laptop list fills in the current laptop (in-use one first)', (await hv('Current device')) === 'OLT-J12RJ64', await hv('Current device'));
  check('standalone: laptop list shows the employee\'s laptops', (await app.textContent()).includes('OLT-OLD0001'));
  check('standalone: missing employee ID taken from the laptop list (matched by email)', (await hv('Employee ID')) === 'ID011111');
  // Laptop list buttons: "Use as new" moves the laptop to New device; clicking it again clears it
  const row = app.locator('div.shadow-card', { hasText: 'OLT-J12RJ64' }).first();
  await row.getByRole('button', { name: 'Use as new' }).click();
  check('hardware: "Use as new" fills New device and clears it from Current device', (await hv('New device')) === 'OLT-J12RJ64' && (await hv('Current device')) === '', `${await hv('Current device')} / ${await hv('New device')}`);
  await row.getByRole('button', { name: 'New device', exact: true }).click();
  check('hardware: clicking it again removes it', (await hv('New device')) === '' && (await hv('Current device')) === '');
  await row.getByRole('button', { name: 'Use as current' }).click();
  check('hardware: "Use as current" puts it back', (await hv('Current device')) === 'OLT-J12RJ64' && (await hv('New device')) === '');
  // Type-ahead on the device fields
  const nd = app.getByRole('combobox', { name: 'New device' });
  await nd.click();
  await nd.fill('7hpp');
  await app.getByRole('option', { name: /OLT-7HPP374/ }).waitFor({ timeout: 3000 });
  check('hardware: device field suggests laptops while typing', true);
  await nd.press('Enter');
  check('hardware: choosing a suggestion fills the field', (await nd.inputValue()) === 'OLT-7HPP374');
  const cd = app.getByRole('combobox', { name: 'Current device' });
  await cd.fill('');
  await cd.click();
  const ownOpts = await app.getByRole('option').allTextContents();
  check('hardware: empty current device suggests the employee\'s own laptops', ownOpts.length === 2 && ownOpts[0].includes('OLT-J12RJ64') && ownOpts.every((o) => o.includes('This employee')), ownOpts.join(' | '));
  await cd.fill('olt-j12');
  await page.waitForTimeout(200);
  await page.screenshot({ path: join(shots, '13-laptop-list.png') });
  await cd.press('Enter');
  await ctx.close();
}

await browser.close();
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed. Screenshots: tests/screenshots/`);
process.exit(failed.length ? 1 : 0);
