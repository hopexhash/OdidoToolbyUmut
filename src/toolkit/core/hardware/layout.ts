import { regular, semibold, type PdfFont } from './pdfFonts';
import { DOC, FORM_TYPES, isSwap, ITEMS, longDate, REASONS, type HwForm } from './model';

/** A4 portrait in PDF points. */
export const PAGE_W = 595.28;
export const PAGE_H = 841.89;

export type FontKey = 'r' | 'b' | 'i' | 'bi' | 'serif';
export interface Painter {
  background(color: string): void;
  rect(x: number, y: number, w: number, h: number, o: { fill?: string; stroke?: string; lw?: number }): void;
  roundRect(x: number, y: number, w: number, h: number, r: number, o: { fill?: string; stroke?: string; lw?: number }): void;
  line(x1: number, y1: number, x2: number, y2: number, color: string, lw: number, dash?: number[]): void;
  /** y is the text baseline; coordinates have their origin at the top-left. */
  text(s: string, x: number, y: number, size: number, font: FontKey, color: string): void;
  logo(x: number, y: number, w: number, h: number): void;
  /** Invisible marker (PDF comment) — used by automated tests. */
  mark(label: string): void;
}
export type Measure = (s: string, size: number, font: FontKey) => number;

export interface Palette {
  bg: string;
  fg: string;
  muted: string;
  line: string;
  panel: string;
  accent: string;
  accentTint: string;
  red: string;
  redTint: string;
  amber: string;
  amberTint: string;
  check: string;
  logoTile: boolean;
}
export const PALETTES: Record<HwForm['theme'], Palette> = {
  light: {
    bg: '#ffffff', fg: '#16161d', muted: '#6b6b76', line: '#e3e3ea', panel: '#f6f6f9',
    accent: '#5b3fd6', accentTint: '#f1edff', red: '#d93a48', redTint: '#fff2f3', amber: '#c27a00', amberTint: '#fff7e6', check: '#ffffff', logoTile: false,
  },
  dark: {
    bg: '#17171b', fg: '#ffffff', muted: '#a6a6b2', line: '#34343c', panel: '#212127',
    accent: '#a993ff', accentTint: '#2a2542', red: '#ff6b76', redTint: '#341f24', amber: '#ffc35a', amberTint: '#33291a', check: '#17171b', logoTile: true,
  },
};
/** The Odido brand colours (from the wordmark), used for the header bar. */
const BRAND = ['#8fd8f5', '#b8ecd0', '#f2c94c', '#f0a93c', '#f39a86', '#f4a6c8', '#b69cf4'];

/**
 * Text measuring from Inter's own character widths, so the preview and the PDF wrap text identically.
 * Only the regular and semibold weights are used; italic / serif fall back to them.
 */
export function fontMeasure(): Measure {
  return (s, size, font) => {
    const w = fontFor(font).widths;
    let total = 0;
    for (const ch of s) total += w[winAnsiCode(ch) - 32] ?? w[0];
    return (total * size) / 1000;
  };
}
/** @deprecated kept for older callers — same as fontMeasure(). */
export const canvasMeasure = fontMeasure;
export function fontFor(font: FontKey): PdfFont {
  return font === 'b' || font === 'bi' ? semibold : regular;
}
export function cssFont(font: FontKey, size: number): string {
  const weight = font === 'b' || font === 'bi' ? 600 : 400;
  return `${weight} ${size}px "ITSMTK Inter", Inter, Arial, sans-serif`;
}
// Unicode → WinAnsi (cp1252) for the characters that differ from Latin-1.
const WIN: Record<number, number> = {
  0x20ac: 0x80, 0x201a: 0x82, 0x0192: 0x83, 0x201e: 0x84, 0x2026: 0x85, 0x2020: 0x86, 0x2021: 0x87, 0x02c6: 0x88, 0x2030: 0x89,
  0x0160: 0x8a, 0x2039: 0x8b, 0x0152: 0x8c, 0x017d: 0x8e, 0x2018: 0x91, 0x2019: 0x92, 0x201c: 0x93, 0x201d: 0x94, 0x2022: 0x95,
  0x2013: 0x96, 0x2014: 0x97, 0x02dc: 0x98, 0x2122: 0x99, 0x0161: 0x9a, 0x203a: 0x9b, 0x0153: 0x9c, 0x017e: 0x9e, 0x0178: 0x9f,
};
/** The WinAnsi byte the PDF uses for a character (accents dropped, "?" when there is no equivalent). */
export function winAnsiCode(ch: string): number {
  const cp = ch.codePointAt(0)!;
  let b = cp < 0x80 || (cp >= 0xa0 && cp <= 0xff) ? cp : WIN[cp];
  if (b === undefined) {
    const base = ch.normalize('NFD').charCodeAt(0);
    b = base < 0x80 ? base : 0x3f;
  }
  return b < 0x20 ? 0x20 : b;
}

export function wrap(text: string, width: number, size: number, font: FontKey, m: Measure): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (cur && m(next, size, font) > width) {
      lines.push(cur);
      cur = w;
    } else cur = next;
  }
  if (cur) lines.push(cur);
  return lines;
}

/** Fits a single-line value into a box by shrinking the font slightly, then truncating. */
function fit(s: string, width: number, size: number, font: FontKey, m: Measure): { s: string; size: number } {
  let sz = size;
  while (sz > 7 && m(s, sz, font) > width) sz -= 0.5;
  let out = s;
  while (out.length > 1 && m(out, sz, font) > width) out = out.slice(0, -2) + '…';
  return { s: out, size: sz };
}

function hex(c: string): [number, number, number] {
  const h = c.replace('#', '');
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as [number, number, number];
}
function mix(a: string, b: string, t: number): string {
  const x = hex(a);
  const y = hex(b);
  return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join('');
}

/** Rounded checkbox; when ticked: filled in the accent colour with a white check mark. */
function checkbox(p: Painter, x: number, y: number, s: number, on: boolean, c: Palette, color = c.accent) {
  if (on) {
    p.roundRect(x, y, s, s, 2, { fill: color });
    p.line(x + s * 0.24, y + s * 0.54, x + s * 0.43, y + s * 0.72, c.check, 1.3);
    p.line(x + s * 0.43, y + s * 0.72, x + s * 0.78, y + s * 0.3, c.check, 1.3);
  } else {
    p.roundRect(x, y, s, s, 2, { fill: c.bg, stroke: mix(c.muted, c.bg, 0.35), lw: 0.8 });
  }
}

function sectionLabel(p: Painter, label: string, x: number, y: number, c: Palette, m: Measure, right: number) {
  const s = label.toUpperCase();
  p.text(s, x, y, 7.4, 'b', c.accent);
  const w = m(s, 7.4, 'b');
  p.line(x + w + 8, y - 2.6, right, y - 2.6, c.line, 0.6);
}

/** Draws the complete Odido Hardware Asset Form. Shared by the live preview and the PDF. */
export function drawHardwareForm(p: Painter, f: HwForm, m: Measure) {
  const c = PALETTES[f.theme];
  const L = 40;
  const R = PAGE_W - 40;
  const W = R - L;
  p.background(c.bg);

  // ── Header ─────────────────────────────────────────────
  if (c.logoTile) p.roundRect(L - 4, 30, 106, 42, 6, { fill: '#ffffff' });
  p.logo(L, 32, 98, 38);
  const title = 'Hardware Asset Form';
  p.text(title, R - m(title, 19, 'b'), 52, 19, 'b', c.fg);
  const sub = `${DOC.company} · ${DOC.helpdesk}`;
  p.text(sub, R - m(sub, 8.3, 'r'), 66, 8.3, 'r', c.muted);
  // brand colour bar
  const segs = 120;
  for (let i = 0; i < segs; i++) {
    const t = i / (segs - 1);
    const pos = t * (BRAND.length - 1);
    const k = Math.min(BRAND.length - 2, Math.floor(pos));
    p.rect(L + (W / segs) * i, 84, W / segs + 0.4, 3.2, { fill: mix(BRAND[k], BRAND[k + 1], pos - k) });
  }

  // ── Meta row ───────────────────────────────────────────
  const meta: [string, string][] = [
    ['Form type', FORM_TYPES.find((t) => t.id === f.type)?.label || '—'],
    ['Date', longDate(f.date) || '—'],
    ['Location', f.location || '—'],
  ];
  const mw = (W - 16) / 3;
  meta.forEach(([label, value], i) => {
    const x = L + i * (mw + 8);
    p.text(label.toUpperCase(), x, 106, 6.6, 'b', c.muted);
    const v = fit(value, mw - 4, 10, 'b', m);
    p.text(v.s, x, 120, v.size, 'b', c.fg);
  });

  // ── Employee ───────────────────────────────────────────
  let y = 146;
  sectionLabel(p, 'Employee', L, y, c, m, R);
  y += 20;
  p.text(DOC.undersigned, L, y, 8.5, 'r', c.muted);
  if (f.name) {
    const n = fit(f.name, W - 70, 15, 'b', m);
    p.text(n.s, L + 64, y + 1, n.size, 'b', c.fg);
  } else {
    p.line(L + 64, y + 2, L + 300, y + 2, c.line, 0.8);
  }
  y += 14;
  for (const line of wrap(DOC.intro, W, 8.2, 'r', m)) {
    p.text(line, L, y, 8.2, 'r', c.muted);
    y += 10.5;
  }
  y += 4;
  const fields: [string, string][] = [
    ['ID', f.employeeId],
    ['E-mail', f.email],
    ['Phone number (optional)', f.phone],
    ['ServiceNow reference', f.reference],
    ['Current device', f.currentDevice],
    ['New device', f.newDevice],
  ];
  const fw = (W - 16) / 3;
  const fh = 36;
  fields.forEach(([label, value], i) => {
    const x = L + (i % 3) * (fw + 8);
    const yy = y + Math.floor(i / 3) * (fh + 7);
    p.roundRect(x, yy, fw, fh, 6, { fill: c.panel });
    p.text(label.toUpperCase(), x + 10, yy + 13, 6.5, 'b', c.muted);
    if (value) {
      const v = fit(value, fw - 20, 10.5, 'r', m);
      p.text(v.s, x + 10, yy + 28, v.size, 'r', c.fg);
    }
  });
  y += fh * 2 + 7 + 20;

  // ── Request type ───────────────────────────────────────
  sectionLabel(p, 'Request type', L, y, c, m, R);
  y += 10;
  const n = FORM_TYPES.length;
  const gap = 7;
  const tw = (W - gap * (n - 1)) / n;
  FORM_TYPES.forEach((t, i) => {
    const x = L + i * (tw + gap);
    const on = f.type === t.id;
    if (on) p.mark(`checked:type:${t.id}`);
    p.roundRect(x, y, tw, 30, 7, on ? { fill: c.accentTint, stroke: c.accent, lw: 1.2 } : { fill: c.bg, stroke: c.line, lw: 0.9 });
    checkbox(p, x + 10, y + 10, 10, on, c);
    const lbl = fit(t.label, tw - 34, 9.4, on ? 'b' : 'r', m);
    p.text(lbl.s, x + 26, y + 18.6, lbl.size, on ? 'b' : 'r', c.fg);
  });
  y += 30 + 12;
  for (const line of wrap(`${DOC.typeNote} ${DOC.continuation}`, W, 8.2, 'r', m)) {
    p.text(line, L, y, 8.2, 'r', c.muted);
    y += 10.5;
  }
  y += 3;
  p.roundRect(L, y, W, 22, 6, { fill: c.amberTint });
  p.rect(L, y, 3, 22, { fill: c.amber });
  p.text(DOC.pleaseNote, L + 12, y + 14.2, 8.8, 'b', c.fg);
  y += 22 + 15;

  // ── Hardware + swap cause ─────────────────────────────
  const hw = 236;
  const sx = L + hw + 14;
  const sw = R - sx;
  sectionLabel(p, DOC.receipt, L, y, c, m, L + hw);
  sectionLabel(p, 'Swap cause', sx, y, c, m, R);
  y += 10;
  const ph = 84;
  p.roundRect(L, y, hw, ph, 8, { fill: c.panel });
  ITEMS.forEach((it, i) => {
    const col = i < 4 ? 0 : 1;
    const row = i < 4 ? i : i - 4;
    const x = L + 12 + col * 116;
    const yy = y + 12 + row * 17.5;
    if (f.items[it.id]) p.mark(`checked:item:${it.id}`);
    checkbox(p, x, yy, 9.5, f.items[it.id], c);
    p.text(it.label, x + 15, yy + 8, 9.2, 'r', c.fg);
  });

  const swap = isSwap(f.type);
  p.roundRect(sx, y, sw, ph, 8, swap ? { fill: c.redTint } : { fill: c.bg, stroke: c.line, lw: 0.9 });
  const head = swap ? 'Write down the cause of the swap' : 'Only for Swap Defect or Swap Upgrade';
  p.text(head, sx + 12, y + 16, 8.4, 'b', swap ? c.red : c.muted);
  REASONS.forEach((r, i) => {
    const col = i % 3;
    const row = Math.floor(i / 3);
    const x = sx + 12 + col * ((sw - 24) / 3);
    const yy = y + 26 + row * 17;
    const on = swap && f.reasons[r.id];
    if (on) p.mark(`checked:reason:${r.id}`);
    checkbox(p, x, yy, 9.5, on, c, c.red);
    p.text(r.label, x + 15, yy + 8, 9, 'r', swap ? c.fg : c.muted);
  });
  const ry = y + ph - 13;
  if (swap && f.reasonText) {
    const rt = fit(f.reasonText, sw - 24, 8.8, 'i', m);
    p.text(rt.s, sx + 12, ry, rt.size, 'i', c.fg);
  } else {
    p.line(sx + 12, ry + 1, sx + sw - 12, ry + 1, swap ? mix(c.red, c.redTint, 0.55) : c.line, 0.7, [2, 2]);
  }
  y += ph + 16;

  // ── Signatures ─────────────────────────────────────────
  sectionLabel(p, 'Signatures', L, y, c, m, R);
  y += 15;
  const drawn = DOC.drawnUp(f.location);
  p.text(drawn, L, y, 8.4, 'r', c.muted);
  p.text(longDate(f.date), L + m(drawn, 8.4, 'r'), y, 8.4, 'b', c.fg);
  y += 9;
  const bw = (W - 14) / 2;
  const bh = 60;
  const boxes: [string, string, string][] = [
    [DOC.company, DOC.helpdesk, f.representative],
    ['Employee', DOC.signatureEmployee, f.name],
  ];
  boxes.forEach(([t1, t2, name], i) => {
    const x = L + i * (bw + 14);
    p.roundRect(x, y, bw, bh, 8, { fill: c.bg, stroke: c.line, lw: 0.9 });
    p.text(t1, x + 12, y + 16, 8.8, 'b', c.fg);
    p.text(t2, x + 12, y + 27, 7.6, 'r', c.muted);
    p.line(x + 12, y + bh - 15, x + bw - 12, y + bh - 15, mix(c.muted, c.bg, 0.4), 0.7);
    const sig = name ? `${name} — signature` : 'Name and signature';
    p.text(sig, x + 12, y + bh - 5.5, 6.8, 'r', c.muted);
  });
  y += bh + 15;

  // ── Conditions (two columns) ───────────────────────────
  sectionLabel(p, DOC.conditionsTitle.replace(/:$/, ''), L, y, c, m, R);
  y += 13;
  const footerY = PAGE_H - 30;
  const cw = (W - 18) / 2;
  type Line = { s: string; head?: boolean; gap?: number };
  const avail = footerY - 14 - y;
  // Pick the largest text size at which the full conditions fit in two balanced columns.
  let size = 6.9;
  let lh = 8.3;
  let cols: Line[][] = [];
  for (const [sz, h] of [[6.9, 8.3], [6.7, 8.0], [6.5, 7.75], [6.3, 7.5], [6.1, 7.25], [5.9, 7.0]] as const) {
    size = sz;
    lh = h;
    const lines: Line[] = [];
    DOC.articles.forEach((a, ai) => {
      if (ai) lines.push({ s: '', gap: 4 });
      lines.push({ s: a.title, head: true });
      for (const para of a.text) for (const l of wrap(para, cw, sz, 'r', m)) lines.push({ s: l });
    });
    const hOf = (l: Line) => l.gap ?? (l.head ? 9.5 : h);
    const total = lines.reduce((t, l) => t + hOf(l), 0);
    let split = 0;
    let acc = 0;
    while (split < lines.length && acc + hOf(lines[split]) <= total / 2 + h) acc += hOf(lines[split++]);
    if (lines[split - 1]?.head) split--;
    cols = [lines.slice(0, split), lines.slice(split)];
    if (cols.every((col) => col.reduce((t, l) => t + hOf(l), 0) <= avail)) break;
  }
  cols.forEach((col, ci) => {
    let yy = y;
    const x = L + ci * (cw + 18);
    for (const l of col) {
      if (l.gap !== undefined) {
        yy += l.gap;
        continue;
      }
      if (l.head) {
        yy += 1.5;
        p.text(l.s, x, yy, 7.6, 'b', c.fg);
        yy += 8;
      } else {
        p.text(l.s, x, yy, size, 'r', c.muted);
        yy += lh;
      }
    }
  });

  // ── Footer ─────────────────────────────────────────────
  p.line(L, footerY - 8, R, footerY - 8, c.line, 0.6);
  p.text(`${DOC.company} · Hardware asset form`, L, footerY + 2, 6.8, 'r', c.muted);
  const fr = [f.reference, longDate(f.date)].filter(Boolean).join(' · ');
  if (fr) p.text(fr, R - m(fr, 6.8, 'r'), footerY + 2, 6.8, 'r', c.muted);
}
