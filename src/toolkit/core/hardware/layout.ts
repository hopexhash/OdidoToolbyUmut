import { DOC, FORM_TYPES, isSwap, ITEMS, longDate, REASONS, type HwForm } from './model';

/** A4 portrait in PDF points. */
export const PAGE_W = 595.28;
export const PAGE_H = 841.89;

export type FontKey = 'r' | 'b' | 'i' | 'bi' | 'serif';
export interface Painter {
  background(color: string): void;
  rect(x: number, y: number, w: number, h: number, o: { fill?: string; stroke?: string; lw?: number }): void;
  line(x1: number, y1: number, x2: number, y2: number, color: string, lw: number): void;
  /** y is the text baseline; coordinates have their origin at the top-left. */
  text(s: string, x: number, y: number, size: number, font: FontKey, color: string): void;
  logo(x: number, y: number, w: number, h: number): void;
}
export type Measure = (s: string, size: number, font: FontKey) => number;

export interface Palette {
  bg: string;
  fg: string;
  line: string;
  red: string;
  muted: string;
}
export const PALETTES: Record<HwForm['theme'], Palette> = {
  // Matches the reference document (dark background, white text).
  dark: { bg: '#1c1c1c', fg: '#ffffff', line: '#e8e8e8', red: '#ff5b5b', muted: '#bdbdbd' },
  // Printer-friendly variant.
  light: { bg: '#ffffff', fg: '#000000', line: '#000000', red: '#d40000', muted: '#555555' },
};

/** Canvas-based text measuring. Arial / Liberation Sans share Helvetica's metrics, Times/Liberation Serif share Times'. */
export function canvasMeasure(): Measure {
  const c = document.createElement('canvas').getContext('2d')!;
  const cache = new Map<string, number>();
  return (s, size, font) => {
    const key = `${font}|${s}`;
    let w = cache.get(key);
    if (w === undefined) {
      c.font = cssFont(font, 100);
      w = c.measureText(s).width / 100;
      cache.set(key, w);
    }
    return w * size;
  };
}
export function cssFont(font: FontKey, size: number): string {
  if (font === 'serif') return `${size}px "Times New Roman", "Liberation Serif", Times, serif`;
  const style = font === 'i' || font === 'bi' ? 'italic ' : '';
  const weight = font === 'b' || font === 'bi' ? 'bold ' : '';
  return `${style}${weight}${size}px Arial, "Liberation Sans", Helvetica, sans-serif`;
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

/** Fits a single-line value into a cell by shrinking the font slightly, then truncating. */
function fit(s: string, width: number, size: number, font: FontKey, m: Measure): { s: string; size: number } {
  let sz = size;
  while (sz > 7 && m(s, sz, font) > width) sz -= 0.5;
  let out = s;
  while (out.length > 1 && m(out, sz, font) > width) out = out.slice(0, -2) + '…';
  return { s: out, size: sz };
}

function checkbox(p: Painter, x: number, y: number, s: number, on: boolean, col: Palette) {
  p.rect(x, y, s, s, { stroke: col.fg, lw: 0.9 });
  if (on) {
    p.line(x + 1.6, y + 1.6, x + s - 1.6, y + s - 1.6, col.fg, 1);
    p.line(x + s - 1.6, y + 1.6, x + 1.6, y + s - 1.6, col.fg, 1);
  }
}

/** Draws the complete Odido Hardware Asset Form. Shared by the live preview and the PDF. */
export function drawHardwareForm(p: Painter, f: HwForm, m: Measure) {
  const c = PALETTES[f.theme];
  const L = 34; // left margin
  const R = PAGE_W - 32; // right edge
  p.background(c.bg);

  // ── Header ─────────────────────────────────────────────
  p.logo(L + 6, 28, 110, 42);
  const title = DOC.title;
  p.text(title, 300 - m(title, 10.5, 'r') / 2 + 40, 74, 10.5, 'r', c.fg);

  // ── Undersigned ────────────────────────────────────────
  p.text(DOC.undersigned, L, 110, 10, 'b', c.fg);
  if (f.name) p.text(fit(f.name, 330, 13, 'serif', m).s, L + 108, 110, fit(f.name, 330, 13, 'serif', m).size, 'serif', c.fg);
  let y = 126;
  for (const line of wrap(DOC.intro, R - L, 9.5, 'b', m)) {
    p.text(line, L, y, 9.5, 'b', c.fg);
    y += 12;
  }

  // ── Employee table ─────────────────────────────────────
  const tx = L;
  const ty = 156;
  const c1 = 172;
  const c2 = 186;
  const rh = 21;
  const values = [f.employeeId, f.email, f.phone, f.reference, f.currentDevice, f.newDevice];
  DOC.rows.forEach((label, i) => {
    const ry = ty + i * rh;
    p.rect(tx, ry, c1, rh, { stroke: c.line, lw: 0.8 });
    p.rect(tx + c1, ry, c2, rh, { stroke: c.line, lw: 0.8 });
    p.text(label, tx + 6, ry + 14, 9.5, 'b', c.fg);
    if (values[i]) {
      const v = fit(values[i], c2 - 12, 10, 'r', m);
      p.text(v.s, tx + c1 + 6, ry + 14.5, v.size, 'r', c.fg);
    }
  });
  p.rect(tx - 1.5, ty - 1.5, c1 + c2 + 3, rh * 6 + 3, { stroke: c.line, lw: 0.6 });

  // ── Request type ───────────────────────────────────────
  const bx = 408;
  const bw1 = 86;
  const bw2 = R - bx - bw1;
  const bh = 15.5;
  FORM_TYPES.forEach((t, i) => {
    const ry = 150 + i * bh;
    p.rect(bx, ry, bw1, bh, { stroke: c.line, lw: 0.8 });
    p.rect(bx + bw1, ry, bw2, bh, { stroke: c.line, lw: 0.8 });
    p.text(t.label, bx + 6, ry + 11, 9.5, 'b', c.fg);
    checkbox(p, bx + bw1 + 6, ry + 3.8, 8, f.type === t.id, c);
  });
  p.rect(bx - 1.5, 150 - 1.5, bw1 + bw2 + 3, bh * 4 + 3, { stroke: c.line, lw: 0.6 });
  y = 225;
  for (const line of wrap(DOC.typeNote, bw1 + bw2, 9.5, 'b', m)) {
    p.text(line, bx, y, 9.5, 'b', c.fg);
    y += 11.5;
  }

  // ── Agreement paragraph ────────────────────────────────
  y = 318;
  for (const line of wrap(DOC.continuation, R - L, 9.5, 'b', m)) {
    p.text(line, L, y, 9.5, 'b', c.fg);
    y += 12;
  }
  p.text(DOC.pleaseNote, L, y + 10, 9.5, 'b', c.fg);

  // ── Receipt / Handover ─────────────────────────────────
  const hy = y + 36;
  p.text(DOC.receipt, L, hy, 9.5, 'b', c.fg);
  const rx = L;
  const rw1 = 104;
  const rw2 = 22;
  const rrh = 14;
  ITEMS.forEach((it, i) => {
    const ry = hy + 4 + i * rrh;
    p.rect(rx, ry, rw1, rrh, { stroke: c.line, lw: 0.8 });
    p.rect(rx + rw1, ry, rw2, rrh, { stroke: c.line, lw: 0.8 });
    p.text(it.label, rx + 5, ry + 10.2, 9.5, 'b', c.fg);
    checkbox(p, rx + rw1 + 7, ry + 3, 8, f.items[it.id], c);
  });
  p.rect(rx - 1.5, hy + 4 - 1.5, rw1 + rw2 + 3, rrh * 7 + 3, { stroke: c.line, lw: 0.6 });

  // ── Swap cause ─────────────────────────────────────────
  const sx = 172;
  const sy = hy + 12;
  const pre = DOC.swapTitlePre;
  const bold = DOC.swapTitleBold;
  const tx0 = sx + 14;
  p.text(pre, tx0, sy, 9.5, 'r', c.red);
  p.text(bold, tx0 + m(pre, 9.5, 'r'), sy, 9.5, 'b', c.red);
  p.text(DOC.swapTitlePost, tx0 + m(pre, 9.5, 'r') + m(bold, 9.5, 'b'), sy, 9.5, 'r', c.red);
  const swap = isSwap(f.type);
  const boxW = R - 18 - sx;
  const boxH = f.reasonText && swap ? 40 : 26;
  p.rect(sx, sy + 5, boxW, boxH, { stroke: c.line, lw: 0.8 });
  let cx = sx + 8;
  const cy = sy + 13;
  REASONS.forEach((r, i) => {
    checkbox(p, cx, cy, 7.5, swap && f.reasons[r.id], c);
    cx += 10;
    const label = i < REASONS.length - 1 ? `${r.label} :` : `: ${r.label}`;
    p.text(label, cx, cy + 6.8, 9.5, 'r', c.fg);
    cx += m(label, 9.5, 'r') + 7;
  });
  if (swap && f.reasonText) {
    const rt = fit(f.reasonText, boxW - 16, 9, 'i', m);
    p.text(rt.s, sx + 8, sy + 38, rt.size, 'i', c.fg);
  }

  // ── Place, date and signatures ─────────────────────────
  const dy = hy + 92;
  const drawn = DOC.drawnUp(f.location);
  p.text(drawn, sx + 4, dy, 9.5, 'r', c.fg);
  p.text(longDate(f.date), sx + 4 + m(drawn, 9.5, 'r'), dy, 9.5, 'b', c.fg);
  p.text(DOC.company, sx + 4, dy + 26, 9.5, 'b', c.fg);
  p.text(DOC.helpdesk, L, dy + 40, 9.5, 'b', c.fg);
  p.text(DOC.signatureEmployee, 330, dy + 40, 9.5, 'r', c.fg);
  if (f.representative) p.text(f.representative, L, dy + 53, 8.5, 'r', c.muted);
  if (f.name) p.text(f.name, 330, dy + 53, 8.5, 'r', c.muted);
  p.line(L, dy + 84, L + 190, dy + 84, c.muted, 0.6);
  p.line(330, dy + 84, 330 + 200, dy + 84, c.muted, 0.6);

  // ── Conditions ─────────────────────────────────────────
  let ay = dy + 102;
  p.line(L - 8, ay, R + 4, ay, c.fg, 1.2);
  ay += 13;
  p.text(DOC.conditionsTitle, L + 2, ay, 8.6, 'bi', c.fg);
  ay += 12;
  for (const a of DOC.articles) {
    p.text(a.title, L + 2, ay, 8.2, 'bi', c.fg);
    p.line(L + 2, ay + 1.3, L + 2 + m(a.title, 8.2, 'bi'), ay + 1.3, c.fg, 0.5);
    ay += 9.8;
    for (const para of a.text) {
      for (const line of wrap(para, R - L - 4, 7.9, 'i', m)) {
        p.text(line, L + 2, ay, 7.9, 'i', c.fg);
        ay += 9.4;
      }
    }
    ay += 6;
  }
}
