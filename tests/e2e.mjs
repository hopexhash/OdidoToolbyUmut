// End-to-end test of the bookmarklet → loader → toolkit chain against simulated
// ServiceNow pages (classic form, Next Experience shell, Workspace) served on a
// *.service-now.com hostname via Playwright request interception.
// Run `npm run build` first.
import { createRequire } from 'node:module';
import { readFileSync, mkdirSync } from 'node:fs';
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
  check('design: Poppins is the UI font (host page CSS did not leak)', font.includes('Poppins') && !font.includes('Comic'), font);
  const fontLoaded = await page.evaluate(async () => { await document.fonts.ready; return document.fonts.check('600 14px "ITSMTK Poppins"'); });
  check('design: embedded Poppins font loaded', fontLoaded);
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
  // Where the X of each form-type checkbox is drawn (see layout.ts)
  const typeMark = (i) => `501.6 ${(Math.round((841.89 - (150 + i * 15.5 + 3.8 + 1.6)) * 100) / 100)} m`;

  const { page, ctx } = await newPage();
  await page.goto(`${SN}/sc_req_item.do?sys_id=${RITM_ID}`);
  const t0 = Date.now();
  await page.evaluate(hwBookmarklet(['dev-test.service-now.com']));
  await tk(page).locator('text=Filled in from RITM0012345').waitFor({ timeout: 10000 });
  const elapsed = Date.now() - t0;
  check('hardware: one bookmark click opens the form already filled in', true, `${elapsed} ms`);
  const val = async (label) => tk(page).getByRole('textbox', { name: label, exact: true }).inputValue();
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

  // All four form types → PDF
  const types = ['Joiner', 'Leaver', 'Swap Defect', 'Swap Upgrade'];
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
    const others = [0, 1, 2, 3].filter((j) => j !== i);
    check(`hardware: ${types[i]} PDF generated with only its box ticked`, head === '%PDF-' && content.includes(typeMark(i)) && others.every((j) => !content.includes(typeMark(j))));
    if (i === 1) {
      check('hardware: filename Odido_Hardware_Form_NAME_TICKET.pdf', dl.suggestedFilename() === 'Odido_Hardware_Form_Chloe_Behr_RITM0012345.pdf', dl.suggestedFilename());
      const txt = pdfText(file);
      if (txt) {
        check('hardware: PDF contains the employee data as real text', ['Chloe Behr', 'ID080474', 'chloe.behr@odido.nl', 'RITM0012345', 'OLTfg1rj64'].every((x) => txt.includes(x)));
        check('hardware: PDF contains the agreement articles and today\'s date', txt.includes('Article 3') && txt.includes('Business Security') && /\b(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday), [A-Z][a-z]+ \d{1,2}, \d{4}/.test(txt));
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
  check('hardware: manual entry works without ServiceNow data', dl2.suggestedFilename() === 'Odido_Hardware_Form_Piet_de_Vries.pdf', dl2.suggestedFilename());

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
  await page.goto(`${HOST}app.html`);
  await app.locator('text=Start with a ServiceNow ticket').waitFor({ timeout: 10000 });
  check('standalone: web version opens as a normal page', true);
  const appFont = await app.locator('text=ITSM Toolkit').first().evaluate((e) => getComputedStyle(e).fontFamily);
  check('standalone: Poppins font', appFont.includes('Poppins'), appFont);

  // Step 1-3: address → data link → paste
  await app.getByRole('button', { name: 'Paste from ServiceNow' }).first().click();
  await app.getByRole('textbox', { name: 'ServiceNow address' }).fill(`${SN}/now/nav/ui/classic/params/target/sc_req_item.do%3Fsys_id%3D${RITM_ID}`);
  const href = await app.getByRole('link', { name: 'Open the data page' }).getAttribute('href');
  check('standalone: data link built from the record address', href.startsWith(`${SN}/api/now/table/sc_req_item/${RITM_ID}?`) && href.includes('requested_for.user_name'));
  const dataPage = await ctx.newPage();
  await dataPage.goto(href);
  const copied = await dataPage.evaluate(() => document.body.innerText);
  await dataPage.close();
  await app.getByRole('textbox', { name: 'Pasted ServiceNow data' }).fill(copied);
  await page.waitForTimeout(600);
  await page.screenshot({ path: join(shots, '10-standalone-paste.png') });
  await app.getByRole('button', { name: 'Fill in', exact: true }).click();
  await app.locator('text=Leaver – return laptop and accessories').first().waitFor({ timeout: 5000 });
  const v1 = await app.locator('input').evaluateAll((els) => els.map((e) => e.value));
  check('standalone: ticket + user filled in from the pasted data', v1.includes('Chloe Behr') && v1.includes('chloe.behr@odido.nl'), v1.slice(0, 4).join(' | '));

  // Notes → copy out
  await app.getByRole('button', { name: 'Contact User' }).click();
  await app.getByRole('radio', { name: /Microsoft Teams/ }).click();
  await app.getByRole('button', { name: 'Reached the user' }).click();
  await app.getByRole('button', { name: 'Copy work notes' }).click();
  const clip = await page.evaluate(() => navigator.clipboard.readText());
  check('standalone: work notes copied to the clipboard', clip.includes('Contact via Teams with Chloe Behr'), clip.split('\n')[0]);
  check('standalone: no "Insert into ServiceNow" (cannot reach the ticket)', !(await app.textContent()).includes('Insert into ServiceNow'));
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(shots, '11-standalone-notes.png') });

  // Hardware form via paste + optional devices step
  await app.getByRole('button', { name: 'Hardware Forms' }).click();
  await app.getByRole('button', { name: 'Paste from ServiceNow' }).nth(1).click();
  await app.getByRole('textbox', { name: 'Pasted ServiceNow data' }).fill(copied);
  await app.getByRole('button', { name: 'Fill in', exact: true }).click();
  const devLink = await app.getByRole('link', { name: /Open the devices page/ }).getAttribute('href');
  const devPage = await ctx.newPage();
  await devPage.goto(devLink);
  const devText = await devPage.evaluate(() => document.body.innerText);
  await devPage.close();
  await app.getByRole('textbox', { name: 'Pasted ServiceNow data' }).fill(devText);
  await app.getByRole('button', { name: 'Fill in', exact: true }).click();
  await page.waitForTimeout(300);
  const hv = async (label) => app.getByRole('textbox', { name: label, exact: true }).inputValue();
  check('standalone: hardware form filled (name, ID, ticket, device)', (await hv('Employee name')) === 'Chloe Behr' && (await hv('Employee ID')) === 'ID080474' && (await hv('ServiceNow reference')) === 'RITM0012345' && (await hv('Current device')) === 'OLTfg1rj64');
  await app.getByRole('radio', { name: 'Leaver' }).click();
  const [dl] = await Promise.all([page.waitForEvent('download'), app.getByRole('button', { name: 'Generate PDF' }).first().click()]);
  check('standalone: hardware PDF downloaded', dl.suggestedFilename() === 'Odido_Hardware_Form_Chloe_Behr_RITM0012345.pdf');
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(shots, '12-standalone-hardware.png') });

  // Fallback: plain page text
  await app.getByRole('button', { name: 'Paste from ServiceNow' }).nth(1).click();
  await app.getByRole('textbox', { name: 'Pasted ServiceNow data' }).fill('Requested Item\nNumber\nRITM0099999\nRequested for\nJan Jansen\nE-mail\njan.jansen@odido.nl\nShort description\nNew starter laptop');
  await app.getByRole('button', { name: 'Fill in', exact: true }).click();
  await page.waitForTimeout(300);
  check('standalone: plain copied page text also works', (await hv('Employee name')) === 'Jan Jansen' && (await hv('ServiceNow reference')) === 'RITM0099999');
  check('standalone: never invents missing values', (await hv('Employee ID')) === '' && (await hv('Current device')) === '');
  await ctx.close();
}

await browser.close();
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed. Screenshots: tests/screenshots/`);
process.exit(failed.length ? 1 : 0);
