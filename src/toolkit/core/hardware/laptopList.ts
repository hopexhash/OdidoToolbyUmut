/**
 * Laptop list from Odido's own CMDB (a SharePoint list "CMDB-Laptops"),
 * loaded as the CSV that SharePoint's "Export → Export to CSV" produces.
 * Columns are recognised by header name AND by content (IDs like "ID090569",
 * email addresses), so a renamed column keeps working. The list stays in this
 * browser only and is used to look up the employee's laptop automatically.
 */
export interface LaptopEntry {
  device: string;
  name: string;
  id: string;
  email: string;
  state: string;
  location: string;
}

export interface LaptopList {
  entries: LaptopEntry[];
  fileName: string;
  importedAt: number;
}

/** RFC 4180 CSV parser (handles quotes, commas/semicolons, line breaks in quotes, BOM). */
export function parseCsv(text: string): string[][] {
  const t = text.replace(/^﻿/, '');
  const firstLine = t.split(/\r?\n/, 1)[0] || '';
  const delim = (firstLine.match(/;/g) || []).length > (firstLine.match(/,/g) || []).length ? ';' : firstLine.includes('\t') && !firstLine.includes(',') ? '\t' : ',';
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let q = false;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (q) {
      if (ch === '"') {
        if (t[i + 1] === '"') {
          cell += '"';
          i++;
        } else q = false;
      } else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === delim) {
      row.push(cell);
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && t[i + 1] === '\n') i++;
      row.push(cell);
      if (row.some((c) => c.trim())) rows.push(row);
      row = [];
      cell = '';
    } else cell += ch;
  }
  row.push(cell);
  if (row.some((c) => c.trim())) rows.push(row);
  return rows.map((r) => r.map((c) => c.trim()));
}

const ID_RE = /^ID\d{4,}$/i;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DEVICE_HEADER = /^(title|titel|laptop|device|apparaat|computer|hostname|device name|computernaam|name)$/i;
const NAME_HEADER = /(assign|assigned|user|gebruiker|medewerker|employee|owner|eigenaar|toegewezen)/i;
const STATE_HEADER = /^(state|status)$/i;
const LOCATION_HEADER = /^(location|locatie)$/i;

/** Finds the column whose values mostly match a pattern. */
function columnByContent(rows: string[][], re: RegExp, exclude: number[]): number {
  const cols = rows[0]?.length || 0;
  let best = -1;
  let bestScore = 0;
  for (let c = 0; c < cols; c++) {
    if (exclude.includes(c)) continue;
    const vals = rows.map((r) => r[c] || '').filter(Boolean);
    if (!vals.length) continue;
    const score = vals.filter((v) => re.test(v)).length / vals.length;
    if (score > bestScore && score >= 0.5) {
      best = c;
      bestScore = score;
    }
  }
  return best;
}

export function buildLaptopList(text: string, fileName: string): LaptopList {
  const rows = parseCsv(text);
  if (rows.length < 2) throw new Error('empty');
  const header = rows[0];
  const body = rows.slice(1);
  const h = (re: RegExp, exclude: number[] = []) => header.findIndex((x, i) => !exclude.includes(i) && re.test(x));
  const idCol = columnByContent(body, ID_RE, []);
  const emailCol = columnByContent(body, EMAIL_RE, [idCol]);
  let deviceCol = h(DEVICE_HEADER, [idCol, emailCol]);
  if (deviceCol < 0) deviceCol = columnByContent(body, /^[A-Z]{2,4}-?[A-Za-z0-9]{4,}$/, [idCol, emailCol]);
  const nameCol = h(NAME_HEADER, [idCol, emailCol, deviceCol]);
  const stateCol = h(STATE_HEADER);
  const locCol = h(LOCATION_HEADER);
  if (deviceCol < 0 || (idCol < 0 && emailCol < 0 && nameCol < 0)) throw new Error('columns');
  const get = (r: string[], c: number) => (c >= 0 ? r[c] || '' : '');
  const entries = body
    .map((r) => ({ device: get(r, deviceCol), name: get(r, nameCol), id: get(r, idCol), email: get(r, emailCol), state: get(r, stateCol), location: get(r, locCol) }))
    .filter((e) => e.device && (e.name || e.id || e.email));
  if (!entries.length) throw new Error('empty');
  return { entries, fileName, importedAt: Date.now() };
}

const norm = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();

/** Laptops of an employee: by ID first, then email, then exact full name. "In use" first. */
export function findLaptops(list: LaptopList | null, who: { id?: string; email?: string; name?: string }): LaptopEntry[] {
  if (!list) return [];
  const id = norm(who.id || '');
  const email = norm(who.email || '');
  const name = norm(who.name || '');
  let hits = id ? list.entries.filter((e) => norm(e.id) === id) : [];
  if (!hits.length && email) hits = list.entries.filter((e) => norm(e.email) === email);
  if (!hits.length && name.includes(' ')) hits = list.entries.filter((e) => norm(e.name) === name);
  const inUse = (e: LaptopEntry) => /in use|in gebruik/i.test(e.state);
  return [...hits].sort((a, b) => Number(inUse(b)) - Number(inUse(a)));
}
