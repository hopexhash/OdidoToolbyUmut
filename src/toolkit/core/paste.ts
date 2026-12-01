import type { FieldKey } from './fields';
import type { DeviceOption } from './hardware/extract';
import { parseRecordUrl, TICKET_RE } from './sn/context';

/**
 * Standalone mode: getting ServiceNow data into the toolkit without a bookmarklet,
 * extension or admin. The technician pastes either
 *   a) the JSON/XML shown by a ServiceNow "data link" (Table API, opened in their
 *      own logged-in browser — their own permissions apply), or
 *   b) any text copied from a ServiceNow page (best effort, label based).
 * Nothing is invented: only values that are present in the pasted data are used.
 */

export interface PastedUser {
  name: string;
  firstName: string;
  userName: string;
  employeeNumber: string;
  email: string;
  phone: string;
}

export interface PastedData {
  kind: 'json' | 'xml' | 'text';
  table: string | null;
  fields: Partial<Record<FieldKey, string>>;
  user: PastedUser | null;
  devices: DeviceOption[];
  currentDevice: string;
  description: string;
}

const USER_PREFIXES = ['u_affected_user', 'requested_for', 'request_item.requested_for', 'opened_for', 'subject_person', 'caller_id', 'assigned_to'];
const USER_ATTRS = ['name', 'first_name', 'user_name', 'employee_number', 'email', 'mobile_phone', 'phone'];

/** Fields requested in the data link (unknown fields are ignored by ServiceNow). */
function linkFields(table: string): string[] {
  if (table === 'sys_user') return ['sys_id', 'name', 'first_name', 'user_name', 'employee_number', 'email', 'mobile_phone', 'phone'];
  const base = [
    'number', 'short_description', 'description', 'state', 'priority', 'impact', 'urgency', 'assignment_group', 'assigned_to', 'cat_item',
    'cmdb_ci', 'cmdb_ci.name', 'cmdb_ci.sys_class_name', 'name', 'serial_number', 'asset_tag', 'model_id', 'sys_class_name', 'work_notes', 'comments',
  ];
  for (const p of USER_PREFIXES) {
    base.push(p);
    for (const a of USER_ATTRS) base.push(`${p}.${a}`);
  }
  return base;
}

export interface DataLink {
  host: string;
  table: string;
  sysId: string;
  url: string;
}

/** Builds the "data link" for a ServiceNow record URL (classic, Next Experience or Workspace). */
export function buildDataLink(recordUrl: string): DataLink | null {
  let u: URL;
  try {
    u = new URL(recordUrl.trim());
  } catch {
    return null;
  }
  if (u.protocol !== 'https:') return null;
  const r = parseRecordUrl(u.href);
  if (!r) return null;
  const q = new URLSearchParams({
    sysparm_display_value: 'true',
    sysparm_exclude_reference_link: 'true',
    sysparm_fields: linkFields(r.table).join(','),
  });
  return { host: u.host, table: r.table, sysId: r.sysId, url: `https://${u.host}/api/now/table/${r.table}/${r.sysId}?${q}` };
}

/** Second, optional link: the computers assigned to the employee. */
export function buildDevicesLink(host: string, userName: string): string {
  const q = new URLSearchParams({
    sysparm_query: `assigned_to.user_name=${userName}^ORDERBYDESCsys_updated_on`,
    sysparm_fields: 'name,serial_number,asset_tag,model_id,sys_class_name',
    sysparm_display_value: 'true',
    sysparm_limit: '20',
  });
  return `https://${host}/api/now/table/cmdb_ci_computer?${q}`;
}

type Flat = Record<string, string>;

function flattenJson(v: unknown): Flat[] {
  const root = (v as any)?.result ?? (v as any)?.records ?? v;
  const list = Array.isArray(root) ? root : [root];
  return list
    .filter((x) => x && typeof x === 'object')
    .map((rec: any) => {
      const out: Flat = {};
      for (const [k, val] of Object.entries(rec)) {
        if (val == null) continue;
        if (typeof val === 'object') {
          const o = val as any;
          out[k] = String(o.display_value ?? o.value ?? '');
        } else out[k] = String(val);
      }
      return out;
    });
}

function flattenXml(text: string): Flat[] {
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  if (doc.querySelector('parsererror')) return [];
  let records = Array.from(doc.getElementsByTagName('result'));
  // Table API: <response><result>…</result></response>; list: <response><result>…</result><result>…</result>
  if (!records.length) records = Array.from(doc.documentElement.children);
  return records.map((r) => {
    const out: Flat = {};
    for (const c of Array.from(r.children)) out[c.tagName] = (c.getAttribute('display_value') ?? c.textContent ?? '').trim();
    return out;
  });
}

const looksLikeComputerList = (rows: Flat[]) => rows.length > 0 && rows.every((r) => 'name' in r && ('serial_number' in r || 'asset_tag' in r) && !('number' in r) && !('user_name' in r));

function fromRecord(rec: Flat): PastedData {
  const g = (k: string) => (rec[k] || '').trim();
  const fields: Partial<Record<FieldKey, string>> = {};
  const set = (k: FieldKey, v: string) => v && !fields[k] && (fields[k] = v);
  const isUser = 'user_name' in rec && !('number' in rec);
  let user: PastedUser | null = null;
  if (isUser) {
    user = { name: g('name'), firstName: g('first_name'), userName: g('user_name'), employeeNumber: g('employee_number'), email: g('email'), phone: g('mobile_phone') || g('phone') };
  } else {
    for (const p of USER_PREFIXES) {
      if (p === 'assigned_to' && !g('serial_number') && !g('asset_tag')) continue; // only for asset records
      if (g(`${p}.name`) || g(`${p}.user_name`)) {
        user = {
          name: g(`${p}.name`) || g(p),
          firstName: g(`${p}.first_name`),
          userName: g(`${p}.user_name`),
          employeeNumber: g(`${p}.employee_number`),
          email: g(`${p}.email`),
          phone: g(`${p}.mobile_phone`) || g(`${p}.phone`),
        };
        break;
      }
    }
    set('number', g('number'));
    set('short_description', g('short_description'));
    set('description', g('description'));
    set('state', g('state'));
    set('priority', g('priority'));
    set('impact', g('impact'));
    set('urgency', g('urgency'));
    set('assignment_group', g('assignment_group'));
    if (!g('serial_number')) set('assigned_to', g('assigned_to'));
    set('caller', g('caller_id') || g('requested_for') || g('opened_for'));
    set('configuration_item', g('cmdb_ci.name') || g('cmdb_ci'));
    set('work_notes', g('work_notes'));
    set('comments', g('comments'));
  }
  if (user) {
    set('affected_user', user.name);
    set('email', user.email);
    set('phone', user.phone);
  }
  let currentDevice = '';
  if (g('cmdb_ci.name') && /computer|laptop|notebook|pc/i.test(`${g('cmdb_ci.sys_class_name')} ${g('cmdb_ci.name')}`)) currentDevice = g('cmdb_ci.name');
  if (!currentDevice && g('serial_number') && g('name')) currentDevice = g('name'); // asset / CI record
  return { kind: 'json', table: null, fields, user, devices: [], currentDevice, description: [g('short_description'), g('cat_item')].filter(Boolean).join(' · ') };
}

const LABEL_MAP: [RegExp, FieldKey | 'employeeId'][] = [
  [/^(requested for|affected user|affected end user|aangevraagd voor|getroffen gebruiker|employee|medewerker|opened for)$/i, 'affected_user'],
  [/^(caller|melder)$/i, 'caller'],
  [/^(number|nummer)$/i, 'number'],
  [/^(short description|korte omschrijving)$/i, 'short_description'],
  [/^(description|omschrijving)$/i, 'description'],
  [/^(state|status)$/i, 'state'],
  [/^(priority|prioriteit)$/i, 'priority'],
  [/^(impact)$/i, 'impact'],
  [/^(urgency|urgentie)$/i, 'urgency'],
  [/^(assignment group|toewijzingsgroep)$/i, 'assignment_group'],
  [/^(assigned to|toegewezen aan)$/i, 'assigned_to'],
  [/^(configuration item|configuratie-item|ci)$/i, 'configuration_item'],
  [/^(e-?mail|email address|e-mailadres)$/i, 'email'],
  [/^(mobile phone|business phone|phone|telefoon|mobiel)$/i, 'phone'],
  [/^(user id|employee number|employee id|personeelsnummer)$/i, 'employeeId'],
];

/** Best-effort parsing of text copied from a ServiceNow page (Ctrl+A, Ctrl+C). */
function fromText(text: string): PastedData {
  const fields: Partial<Record<FieldKey, string>> = {};
  let employeeId = '';
  const lines = text.split(/\r?\n/).map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
  const assign = (label: string, value: string) => {
    const lab = label.replace(/[*:]+$/g, '').trim();
    const val = value.trim();
    if (!val || val.length > 300) return;
    for (const [re, k] of LABEL_MAP) {
      if (!re.test(lab)) continue;
      if (k === 'employeeId') employeeId = employeeId || val;
      else if (!fields[k]) fields[k] = val;
      return;
    }
  };
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    const m = /^([A-Za-z][A-Za-z \-/]{1,30}?)\s*[:\t]\s*(.+)$/.exec(l);
    if (m) assign(m[1], m[2]);
    else if (i + 1 < lines.length && LABEL_MAP.some(([re]) => re.test(l.replace(/[*:]+$/g, '').trim()))) {
      assign(l, lines[i + 1]);
      i++;
    }
  }
  if (!fields.number) {
    const m = TICKET_RE.exec(text);
    if (m) fields.number = m[0];
  }
  if (!fields.email) {
    const m = /[\w.+-]+@[\w-]+\.[\w.-]+/.exec(text);
    if (m) fields.email = m[0];
  }
  if (fields.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(fields.email)) delete fields.email;
  const name = fields.affected_user || '';
  const user: PastedUser | null = name || fields.email || employeeId ? { name, firstName: name.split(' ')[0] || '', userName: employeeId, employeeNumber: '', email: fields.email || '', phone: fields.phone || '' } : null;
  return { kind: 'text', table: null, fields, user, devices: [], currentDevice: '', description: fields.short_description || '' };
}

/** Parses whatever the technician pasted. */
export function parsePasted(text: string): PastedData | null {
  const t = text.trim();
  if (!t) return null;
  let rows: Flat[] = [];
  let kind: PastedData['kind'] = 'text';
  if (t.startsWith('{') || t.startsWith('[')) {
    try {
      rows = flattenJson(JSON.parse(t));
      kind = 'json';
    } catch {
      /* not JSON */
    }
  } else if (t.startsWith('<')) {
    rows = flattenXml(t);
    kind = 'xml';
  }
  if (rows.length) {
    if (looksLikeComputerList(rows)) {
      return {
        kind, table: 'cmdb_ci_computer', fields: {}, user: null, currentDevice: '', description: '',
        devices: rows.map((r) => ({ name: r.name || '', model: r.model_id || '', serial: r.serial_number || '', assetTag: r.asset_tag || '', className: r.sys_class_name || 'Computer', computer: true })),
      };
    }
    return { ...fromRecord(rows[0]), kind };
  }
  const p = fromText(t);
  return Object.keys(p.fields).length || p.user ? p : null;
}
