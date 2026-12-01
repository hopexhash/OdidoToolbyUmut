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
  /** sys_id of the employee referenced by a ticket (XML export has no dot-walking). */
  userSysId: string;
}

const USER_PREFIXES = ['u_affected_user', 'requested_for', 'request_item.requested_for', 'opened_for', 'subject_person', 'caller_id', 'assigned_to'];
const USER_REFS = ['u_affected_user', 'u_affected_end_user', 'requested_for', 'u_requested_for', 'opened_for', 'subject_person', 'caller_id'];
const SYS_ID = /^[0-9a-f]{32}$/;

export interface DataLink {
  host: string;
  table: string;
  sysId: string;
  url: string;
}

/**
 * ServiceNow's built-in XML export (the same as "Export → XML" in a list).
 * It runs with the technician's normal logged-in session — unlike the REST API,
 * which many instances only accept with extra authentication.
 */
export function xmlExportUrl(host: string, table: string, query: string): string {
  return `https://${host}/${table}_list.do?XML&sysparm_query=${encodeURIComponent(query)}`;
}

/** Builds the export link for a ServiceNow record URL (classic, Next Experience or Workspace). */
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
  return { host: u.host, table: r.table, sysId: r.sysId, url: xmlExportUrl(u.host, r.table, `sys_id=${r.sysId}`) };
}

/** The employee's own record (email, user ID, phone). */
export function buildUserLink(host: string, userSysId: string): string {
  return xmlExportUrl(host, 'sys_user', `sys_id=${userSysId}`);
}

/**
 * Devices linked to the employee. Searches every CI class (not only computers) and
 * the three standard person fields, because organisations link laptops differently.
 * These are all base fields of cmdb_ci, so the query is always valid.
 */
export function buildDevicesLink(host: string, userSysId: string): string {
  const u = userSysId;
  return `${xmlExportUrl(host, 'cmdb_ci', `assigned_to=${u}^ORowned_by=${u}^ORmanaged_by=${u}^ORDERBYDESCsys_updated_on`)}&sysparm_record_count=50`;
}

/** Assets linked to the employee (Asset Management, all asset classes, not retired). */
export function buildAssetsLink(host: string, userSysId: string): string {
  const u = userSysId;
  return `${xmlExportUrl(host, 'alm_asset', `assigned_to=${u}^ORowned_by=${u}^ORmanaged_by=${u}^install_status!=7^ORDERBYDESCsys_updated_on`)}&sysparm_record_count=50`;
}

/** True when the pasted text is an empty ServiceNow export (e.g. "<xml/>"). */
export function isEmptyExport(text: string): boolean {
  const t = text.slice(text.indexOf('<')).trim();
  return /^<(\?xml[^>]*\?>\s*)?<(xml|unload)[^>]*(\/>|>\s*<\/(xml|unload)>)\s*$/i.test(t) || /^<xml\s*\/>$/i.test(t);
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

function flattenXml(input: string): Flat[] {
  // Text copied from the browser's XML viewer starts with an explanation line.
  const text = input.slice(input.indexOf('<'));
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  if (doc.querySelector('parsererror')) return [];
  const root = doc.documentElement;
  let records = Array.from(doc.getElementsByTagName('result'));
  if (!records.length) records = /^(unload|xml|records|response)$/i.test(root.tagName) ? Array.from(root.children) : [root];
  return records
    .filter((r) => r.children.length > 0 && r.tagName !== 'sys_ui_message')
    .map((r) => {
      const out: Flat = { '@table': r.tagName === 'result' ? '' : r.tagName };
      for (const c of Array.from(r.children)) {
        const raw = (c.textContent ?? '').trim();
        out[c.tagName] = (c.getAttribute('display_value') ?? raw).trim();
        out[`${c.tagName}@value`] = raw;
      }
      return out;
    });
}

/** The XML export stores choice fields as numbers; translate the standard ones. */
const CHOICES: Record<string, Record<string, string>> = {
  state: { '1': 'New', '2': 'In Progress', '3': 'On Hold', '6': 'Resolved', '7': 'Closed', '8': 'Canceled', '-5': 'Pending' },
  priority: { '1': '1 - Critical', '2': '2 - High', '3': '3 - Moderate', '4': '4 - Low', '5': '5 - Planning' },
  impact: { '1': '1 - High', '2': '2 - Medium', '3': '3 - Low' },
  urgency: { '1': '1 - High', '2': '2 - Medium', '3': '3 - Low' },
};
const choice = (field: string, v: string) => (/^-?\d+$/.test(v) && CHOICES[field]?.[v]) || v;

const looksLikeComputerList = (rows: Flat[]) =>
  rows.length > 0 &&
  rows.every((r) => /^(cmdb_ci(_.*)?|alm_(asset|hardware))$/.test(r['@table'] || '') || ('name' in r && ('serial_number' in r || 'asset_tag' in r) && !('number' in r) && !('user_name' in r)));

function toDevice(r: Flat): DeviceOption {
  const isAsset = /^alm_/.test(r['@table'] || '') || ('display_name' in r && !('name' in r));
  const name = isAsset ? r.ci || r.display_name || '' : r.name || '';
  const kind = `${r.sys_class_name || ''} ${r.model_category || ''} ${r.model || r.model_id || ''} ${name}`;
  return {
    name,
    model: r.model_id || r.model || '',
    serial: r.serial_number || '',
    assetTag: r.asset_tag || '',
    className: r.model_category || r.sys_class_name || (isAsset ? 'Asset' : 'Computer'),
    computer: /computer|laptop|notebook|pc\b|workstation|desktop|macbook|elitebook|latitude|thinkpad|surface/i.test(kind) || (!isAsset && !r.sys_class_name),
  };
}

function fromRecord(rec: Flat): PastedData {
  const g = (k: string) => (rec[k] || '').trim();
  const fields: Partial<Record<FieldKey, string>> = {};
  const set = (k: FieldKey, v: string) => v && !fields[k] && (fields[k] = v);
  const isUser = rec['@table'] === 'sys_user' || ('user_name' in rec && !('number' in rec));
  let user: PastedUser | null = null;
  let userSysId = '';
  if (isUser) {
    user = {
      name: g('name') || [g('first_name'), g('last_name')].filter(Boolean).join(' '),
      firstName: g('first_name'),
      userName: g('user_name'),
      employeeNumber: g('employee_number'),
      email: g('email'),
      phone: g('mobile_phone') || g('phone'),
    };
    userSysId = g('sys_id@value') || g('sys_id');
  } else {
    // XML export: references carry the name as display_value and the sys_id as value.
    for (const f of USER_REFS) {
      const id = g(`${f}@value`);
      if (SYS_ID.test(id) && g(f) && g(f) !== id) {
        userSysId = id;
        if (!user) user = { name: g(f), firstName: '', userName: '', employeeNumber: '', email: '', phone: '' };
        break;
      }
    }
    if (!userSysId && SYS_ID.test(g('assigned_to@value')) && (g('serial_number') || g('asset_tag'))) userSysId = g('assigned_to@value');
    for (const p of USER_PREFIXES) {
      if (p === 'assigned_to' && !g('serial_number') && !g('asset_tag')) continue; // only for asset records
      if (!user && (g(`${p}.name`) || g(`${p}.user_name`))) {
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
    set('state', choice('state', g('state')));
    set('priority', choice('priority', g('priority')));
    set('impact', choice('impact', g('impact')));
    set('urgency', choice('urgency', g('urgency')));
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
  return { kind: 'json', table: rec['@table'] || null, fields, user, devices: [], currentDevice, description: [g('short_description'), g('cat_item')].filter(Boolean).join(' · '), userSysId };
}

type TextKey = FieldKey | 'firstName' | 'lastName' | 'fullName' | 'employeeNumber' | 'userId';
const LABEL_MAP: [RegExp, TextKey][] = [
  [/^(requested for|affected user|affected end user|aangevraagd voor|getroffen gebruiker|employee|medewerker|opened for)$/i, 'affected_user'],
  [/^(first name|voornaam|given name)$/i, 'firstName'],
  [/^(last name|achternaam|surname|family name)$/i, 'lastName'],
  [/^(name|full name|naam|volledige naam)$/i, 'fullName'],
  [/^(employee number|employee id|employee no\.?|personeelsnummer|medewerkersnummer)$/i, 'employeeNumber'],
  [/^(user id|user name|username|gebruikers-id|gebruikersnaam)$/i, 'userId'],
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
  [/^(mobile phone|business phone|phone|telefoon|mobiel|mobiele telefoon|zakelijke telefoon)$/i, 'phone'],
];

/** Best-effort parsing of text copied from a ServiceNow page (Ctrl+A, Ctrl+C). */
function fromText(text: string): PastedData {
  const fields: Partial<Record<FieldKey, string>> = {};
  const extra: Partial<Record<'firstName' | 'lastName' | 'fullName' | 'employeeNumber' | 'userId', string>> = {};
  const lines = text.split(/\r?\n/).map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
  const labelKey = (label: string) => {
    const lab = label.replace(/[*:]+$/g, '').trim();
    return LABEL_MAP.find(([re]) => re.test(lab))?.[1];
  };
  const assign = (k: TextKey, value: string) => {
    const val = value.trim();
    if (!val || val.length > 300 || labelKey(val)) return; // never take the next label as a value
    if (k in { firstName: 1, lastName: 1, fullName: 1, employeeNumber: 1, userId: 1 }) {
      const e = k as keyof typeof extra;
      if (!extra[e]) extra[e] = val;
    } else if (!fields[k as FieldKey]) fields[k as FieldKey] = val;
  };
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    const m = /^([A-Za-z][A-Za-z \-/.]{1,30}?)\s*[:\t]\s*(.+)$/.exec(l);
    const k1 = m ? labelKey(m[1]) : undefined;
    if (m && k1) assign(k1, m[2]);
    else {
      const k2 = labelKey(l);
      if (k2 && i + 1 < lines.length) {
        assign(k2, lines[i + 1]);
        i++;
      }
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
  const name = fields.affected_user || extra.fullName || [extra.firstName, extra.lastName].filter(Boolean).join(' ');
  if (name && !fields.affected_user) fields.affected_user = name;
  const hasUser = name || fields.email || extra.employeeNumber || extra.userId;
  const user: PastedUser | null = hasUser
    ? {
        name,
        firstName: extra.firstName || name.split(' ')[0] || '',
        userName: extra.userId || '',
        employeeNumber: extra.employeeNumber || '',
        email: fields.email || '',
        phone: fields.phone || '',
      }
    : null;
  return { kind: 'text', table: null, fields, user, devices: [], currentDevice: '', description: fields.short_description || '', userSysId: '' };
}

/** Device names mentioned in pasted text, e.g. "OLTfg1rj64" for the prefix "OLT". */
export function findDeviceNames(text: string, prefixes: string[]): string[] {
  const out: string[] = [];
  for (const raw of prefixes) {
    const pre = raw.trim().replace(/[^A-Za-z0-9-]/g, '');
    if (pre.length < 2) continue;
    const re = new RegExp(`\\b${pre}[A-Za-z0-9-]{3,}\\b`, 'gi');
    for (const m of text.match(re) || []) if (!out.includes(m)) out.push(m);
  }
  return out;
}

/** Parses whatever the technician pasted. */
export function parsePasted(text: string, opts: { devicePrefixes?: string[] } = {}): PastedData | null {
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
  } else if (t.startsWith('<') || /^This XML file/i.test(t) || /<(unload|xml|response)[\s>]/.test(t)) {
    rows = flattenXml(t);
    kind = 'xml';
  }
  if (rows.length) {
    if (looksLikeComputerList(rows)) {
      return {
        kind, table: 'cmdb_ci_computer', fields: {}, user: null, currentDevice: '', description: '', userSysId: '',
        devices: rows.map(toDevice).sort((a, b) => Number(b.computer) - Number(a.computer)),
      };
    }
    return { ...fromRecord(rows[0]), kind };
  }
  const p = fromText(t);
  const names = findDeviceNames(t, opts.devicePrefixes || []);
  if (names.length) {
    p.devices = names.map((name) => ({ name, model: '', serial: '', assetTag: '', className: 'Computer', computer: true }));
    if (names.length === 1) p.currentDevice = names[0];
  }
  return Object.keys(p.fields).length || p.user || p.devices.length ? p : null;
}

/** Combines a ticket paste with the employee record pasted afterwards. */
export function mergeUser(ticket: PastedData, userRec: PastedData): PastedData {
  const u = userRec.user;
  if (!u) return ticket;
  const fields = { ...ticket.fields };
  if (u.name) fields.affected_user = u.name;
  if (u.email) fields.email = u.email;
  if (u.phone) fields.phone = u.phone;
  return { ...ticket, user: { ...(ticket.user || u), ...u }, fields, userSysId: userRec.userSysId || ticket.userSysId };
}
