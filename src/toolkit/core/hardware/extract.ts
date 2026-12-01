import { detectContext, TICKET_RE, type SnContext } from '../sn/context';
import { deepQueryAll, readElementValue } from '../sn/dom';
import { dv, SnRest, type DisplayAll } from '../sn/rest';
import { pickEmployeeId, suggestType, type FormType, type HwField } from './model';

/**
 * Hardware-form extraction. Works on incidents, requests (sc_request / sc_req_item /
 * sc_task), HR cases, user records (sys_user) and asset/CI records, in classic UI,
 * Next Experience and Workspaces. Layers, each only filling what is still missing:
 *   1. REST Table API with the logged-in user's own session (any table, any UI)
 *   2. GlideForm on the open form (classic / Next Experience)
 *   3. Label-based reading of the page ("Requested for", "E-mail", …) — no fixed selectors
 *   4. Ticket number from the page title
 * Nothing is ever guessed: a value is only used when it was actually found.
 */

export interface DeviceOption {
  name: string;
  model: string;
  serial: string;
  assetTag: string;
  className: string;
  /** Laptop / computer (preferred for "Current device"). */
  computer: boolean;
}

export interface HwExtract {
  isServiceNow: boolean;
  table: string | null;
  sysId: string | null;
  recordLabel: string;
  values: Partial<Record<HwField, string>>;
  description: string;
  devices: DeviceOption[];
  suggestedType: FormType | '';
  warnings: string[];
}

const USER_FIELDS = ['u_affected_user', 'u_affected_end_user', 'requested_for', 'u_requested_for', 'opened_for', 'subject_person', 'u_employee', 'u_user', 'caller_id'];
const ASSET_TABLE = /^(alm_hardware|alm_asset|cmdb_ci_computer|cmdb_ci_hardware|cmdb_ci_pc_hardware|cmdb_ci_.*)$/;
const NEW_DEVICE_FIELDS = ['u_new_device', 'u_new_asset', 'u_new_laptop', 'u_replacement_device'];
const COMPUTER_RE = /computer|laptop|notebook|pc\b|workstation|desktop/i;

const LABELS: Record<'name' | 'email' | 'phone' | 'employeeId' | 'reference' | 'short', RegExp> = {
  short: /^(short description|korte omschrijving|subject|onderwerp)\s*\*?$/i,
  name: /^(requested for|affected user|affected end user|caller|employee|user|opened for|subject person|aangevraagd voor|getroffen gebruiker|melder|medewerker|gebruiker|name|naam)\s*\*?$/i,
  email: /^(e-?mail|email address|e-mailadres)\s*\*?$/i,
  phone: /^(mobile phone|business phone|phone|telefoon|mobiel|telefoonnummer)\s*\*?$/i,
  employeeId: /^(employee number|employee id|employee no\.?|personeelsnummer|medewerkersnummer)\s*\*?$/i,
  reference: /^(number|nummer|request number|ticket)\s*\*?$/i,
};

/** Finds form values by their visible label text (classic, Next Experience and Workspace). */
function readByLabel(roots: ParentNode[], re: RegExp): string {
  for (const root of roots) {
    const labels = deepQueryAll<HTMLElement>(root, 'label, .label-text, [class*="label"], dt, th', 400);
    for (const l of labels) {
      const text = (l.textContent || '').replace(/\s+/g, ' ').trim();
      if (!text || text.length > 40 || !re.test(text)) continue;
      const doc = l.ownerDocument;
      const forId = l.getAttribute('for');
      const candidates: (Element | null)[] = [];
      if (forId) {
        candidates.push(doc.getElementById(forId), doc.getElementById(`sys_display.${forId}`), doc.getElementById(forId.replace(/^label\./, 'sys_display.')));
      }
      const container = l.closest('.form-group, .form-field, [class*="form-field"], tr, dl, [role="group"]') || l.parentElement;
      if (container) candidates.push(...Array.from(container.querySelectorAll('input:not([type=hidden]):not([type=checkbox]), textarea, select, [role="textbox"], dd, td, a')));
      for (const c of candidates) {
        if (!c || c === l || l.contains(c)) continue;
        const v = readElementValue(c).trim();
        if (v && v.length < 200 && !re.test(v)) return v;
      }
    }
  }
  return '';
}

async function loadDevices(rest: SnRest, userId: string): Promise<DeviceOption[]> {
  const [hw, ci] = await Promise.allSettled([
    rest.query<Record<string, string>>('alm_hardware', `assigned_to=${userId}^install_status!=7^ORDERBYDESCsys_updated_on`, ['display_name', 'asset_tag', 'serial_number', 'model', 'model_category', 'ci'], 25),
    rest.query<Record<string, string>>('cmdb_ci_computer', `assigned_to=${userId}^ORDERBYDESCsys_updated_on`, ['name', 'asset_tag', 'serial_number', 'model_id', 'sys_class_name'], 25),
  ]);
  const out: DeviceOption[] = [];
  const add = (d: DeviceOption) => {
    if (!d.name && !d.serial) return;
    if (out.some((o) => (d.serial && o.serial === d.serial) || (d.name && o.name === d.name))) return;
    out.push(d);
  };
  // CI names (e.g. "OLTfg1rj64") are what the form uses as "Current Device".
  if (ci.status === 'fulfilled')
    for (const r of ci.value) add({ name: r.name, model: r.model_id, serial: r.serial_number, assetTag: r.asset_tag, className: r.sys_class_name || 'Computer', computer: true });
  if (hw.status === 'fulfilled')
    for (const r of hw.value)
      add({
        name: r.ci || r.display_name,
        model: r.model,
        serial: r.serial_number,
        assetTag: r.asset_tag,
        className: r.model_category || 'Hardware',
        computer: COMPUTER_RE.test(`${r.model_category} ${r.model} ${r.display_name}`),
      });
  return out.sort((a, b) => Number(b.computer) - Number(a.computer));
}

export async function extractHardwareInfo(opts: { useRest: boolean; userFields?: string[] }, ctx: SnContext = detectContext()): Promise<HwExtract> {
  const res: HwExtract = {
    isServiceNow: !!(ctx.gck || ctx.gForm || location.pathname.startsWith('/now/') || /\.do$/.test(location.pathname)),
    table: ctx.table,
    sysId: ctx.sysId,
    recordLabel: '',
    values: {},
    description: '',
    devices: [],
    suggestedType: '',
    warnings: [],
  };
  const set = (k: HwField, v: string | undefined) => {
    const s = (v || '').trim();
    if (s && !res.values[k]) res.values[k] = s;
  };
  if (!res.isServiceNow) {
    res.warnings.push('This page does not look like ServiceNow. Fill in the form manually.');
    return res;
  }
  const userFields = [...new Set([...(opts.userFields || []), ...USER_FIELDS])];
  let userId: string | null = null;
  let typeText = '';

  // 1) REST — record, linked request item, user and devices
  const rest = opts.useRest && ctx.sysId && ctx.table ? new SnRest(location.origin, ctx.gck) : null;
  if (rest && ctx.table && ctx.sysId) {
    try {
      const rec: DisplayAll = await rest.record(ctx.table, ctx.sysId);
      if (ctx.table === 'sys_user') {
        userId = ctx.sysId;
        res.recordLabel = dv(rec, 'name').display;
      } else {
        set('reference', dv(rec, 'number').display);
        res.recordLabel = dv(rec, 'number').display || dv(rec, 'name').display;
        res.description = [dv(rec, 'short_description').display, dv(rec, 'cat_item').display].filter(Boolean).join(' · ');
        typeText = `${dv(rec, 'short_description').display} ${dv(rec, 'description').display} ${dv(rec, 'cat_item').display}`;
        if (ASSET_TABLE.test(ctx.table)) {
          const a = dv(rec, 'assigned_to').value;
          if (/^[0-9a-f]{32}$/.test(a)) userId = a;
          set('currentDevice', dv(rec, 'name').display || dv(rec, 'ci').display || dv(rec, 'display_name').display);
        } else {
          for (const f of userFields) {
            const v = dv(rec, f).value;
            if (/^[0-9a-f]{32}$/.test(v)) {
              userId = v;
              break;
            }
          }
          // Catalog task → requested item → requested for
          const ritm = dv(rec, 'request_item').value || dv(rec, 'parent').value;
          if (!userId && /^[0-9a-f]{32}$/.test(ritm)) {
            const r2 = await rest.record('sc_req_item', ritm, ['requested_for', 'number', 'short_description', 'cat_item']).catch(() => null);
            if (r2) {
              const v = dv(r2, 'requested_for').value;
              if (/^[0-9a-f]{32}$/.test(v)) userId = v;
              typeText += ` ${dv(r2, 'short_description').display} ${dv(r2, 'cat_item').display}`;
            }
          }
          const ci = dv(rec, 'cmdb_ci');
          if (ci.value && /^[0-9a-f]{32}$/.test(ci.value)) {
            const c = await rest.get<Record<string, string>>(`/api/now/table/cmdb_ci/${ci.value}`, { sysparm_fields: 'name,sys_class_name', sysparm_display_value: 'true' }).catch(() => null);
            if (c && COMPUTER_RE.test(`${c.sys_class_name} ${c.name}`)) set('currentDevice', c.name);
          }
          for (const f of NEW_DEVICE_FIELDS) set('newDevice', dv(rec, f).display);
        }
      }
      if (userId) {
        const u = await rest.record('sys_user', userId, ['name', 'first_name', 'last_name', 'user_name', 'employee_number', 'email', 'mobile_phone', 'phone']);
        set('name', dv(u, 'name').display || [dv(u, 'first_name').display, dv(u, 'last_name').display].filter(Boolean).join(' '));
        set('employeeId', pickEmployeeId(dv(u, 'employee_number').display, dv(u, 'user_name').display));
        set('email', dv(u, 'email').display);
        set('phone', dv(u, 'mobile_phone').display || dv(u, 'phone').display);
        res.devices = await loadDevices(rest, userId).catch(() => []);
        const first = res.devices.find((d) => d.computer) || res.devices[0];
        if (first) set('currentDevice', first.name || first.serial);
      }
    } catch {
      res.warnings.push('Some details could not be loaded from ServiceNow (no access). The available information was filled in.');
    }
  }

  // 2) GlideForm on the open form
  const g = ctx.gForm;
  if (g) {
    const read = (f: string, ref = true) => {
      try {
        if (typeof g.hasField === 'function' && !g.hasField(f)) return '';
        if (ref && g.getDisplayBox) {
          const b = g.getDisplayBox(f);
          if (b?.value) return b.value;
        }
        return String(g.getValue(f) || '');
      } catch {
        return '';
      }
    };
    set('reference', read('number', false));
    if (ctx.table === 'sys_user') {
      set('name', read('name', false));
      set('employeeId', pickEmployeeId(read('employee_number', false), read('user_name', false)));
      if (!res.values.name) set('name', [read('first_name', false), read('last_name', false)].filter(Boolean).join(' '));
      set('email', read('email', false));
      set('phone', read('mobile_phone', false) || read('phone', false));
    } else {
      for (const f of userFields) {
        const v = read(f);
        if (v && !/^[0-9a-f]{32}$/.test(v)) {
          set('name', v);
          break;
        }
      }
    }
    if (!res.description) res.description = read('short_description', false);
    typeText += ` ${read('short_description', false)}`;
  }

  // 3) Label-based page reading (no fixed selectors)
  const roots: ParentNode[] = [];
  try {
    if (ctx.formWin) roots.push(ctx.formWin.document);
  } catch {
    /* ignore */
  }
  roots.push(document);
  for (const k of ['name', 'email', 'phone', 'employeeId'] as const) if (!res.values[k]) set(k, readByLabel(roots, LABELS[k]));
  if (!res.values.reference) {
    const n = readByLabel(roots, LABELS.reference);
    if (TICKET_RE.test(n)) set('reference', n);
  }

  if (!res.description) {
    const sd = readByLabel(roots, LABELS.short);
    if (sd) {
      res.description = sd;
      typeText += ` ${sd}`;
    }
  }

  // 4) Page title
  if (!res.values.reference && ctx.titleNumber) set('reference', ctx.titleNumber);

  // Clean-up: only accept a plausible email
  if (res.values.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(res.values.email)) delete res.values.email;
  if (!res.recordLabel) res.recordLabel = res.values.reference || res.values.name || '';
  res.suggestedType = suggestType(typeText);

  if (!ctx.sysId && !res.values.name) res.warnings.push('No ServiceNow record was found on this page. Open a user, incident or request and try again — or fill in the form manually.');
  else if (!res.values.name) res.warnings.push('The employee could not be found on this record. Fill in the name manually.');
  if (ctx.sysId && !res.values.reference && ctx.table !== 'sys_user') res.warnings.push('No ticket number was found.');
  return res;
}
