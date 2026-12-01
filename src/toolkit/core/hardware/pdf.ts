import { canvasMeasure, drawHardwareForm, PAGE_H, PAGE_W, type FontKey, type Painter } from './layout';
import type { HwForm } from './model';

/**
 * Minimal, dependency-free PDF 1.4 writer for the hardware form.
 * Vector text with the standard Helvetica / Times fonts (WinAnsi encoding),
 * vector lines and boxes, and the logo as a Flate-compressed RGB image.
 */

const FONT_RES: Record<FontKey, string> = { r: 'F1', b: 'F2', i: 'F3', bi: 'F4', serif: 'F5' };
const FONT_NAMES: Record<string, string> = { F1: 'Helvetica', F2: 'Helvetica-Bold', F3: 'Helvetica-Oblique', F4: 'Helvetica-BoldOblique', F5: 'Times-Roman' };

// Unicode → WinAnsi (cp1252) for the characters that differ from Latin-1.
const WIN: Record<number, number> = {
  0x20ac: 0x80, 0x201a: 0x82, 0x0192: 0x83, 0x201e: 0x84, 0x2026: 0x85, 0x2020: 0x86, 0x2021: 0x87, 0x02c6: 0x88, 0x2030: 0x89,
  0x0160: 0x8a, 0x2039: 0x8b, 0x0152: 0x8c, 0x017d: 0x8e, 0x2018: 0x91, 0x2019: 0x92, 0x201c: 0x93, 0x201d: 0x94, 0x2022: 0x95,
  0x2013: 0x96, 0x2014: 0x97, 0x02dc: 0x98, 0x2122: 0x99, 0x0161: 0x9a, 0x203a: 0x9b, 0x0153: 0x9c, 0x017e: 0x9e, 0x0178: 0x9f,
};
function pdfString(s: string): string {
  let out = '';
  for (const ch of s.normalize('NFC')) {
    const cp = ch.codePointAt(0)!;
    let b = cp < 0x80 || (cp >= 0xa0 && cp <= 0xff) ? cp : WIN[cp];
    if (b === undefined) {
      const base = ch.normalize('NFD').charCodeAt(0);
      b = base < 0x80 ? base : 0x3f; // "?"
    }
    if (b === 0x28 || b === 0x29 || b === 0x5c) out += '\\' + String.fromCharCode(b);
    else if (b < 0x20) out += ' ';
    else out += String.fromCharCode(b);
  }
  return `(${out})`;
}
function rgb(hex: string): string {
  const h = hex.replace('#', '');
  const n = (i: number) => (parseInt(h.slice(i, i + 2), 16) / 255).toFixed(3);
  return `${n(0)} ${n(2)} ${n(4)}`;
}
const num = (v: number) => (Math.round(v * 100) / 100).toString();

async function deflate(data: Uint8Array): Promise<Uint8Array | null> {
  try {
    if (typeof CompressionStream === 'undefined') return null;
    const cs = new CompressionStream('deflate');
    const stream = new Blob([data]).stream().pipeThrough(cs);
    return new Uint8Array(await new Response(stream).arrayBuffer());
  } catch {
    return null;
  }
}

const latin1 = (s: string) => {
  const a = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) a[i] = s.charCodeAt(i) & 0xff;
  return a;
};

export async function buildHardwarePdf(form: HwForm, logo: HTMLCanvasElement): Promise<Uint8Array> {
  const ops: string[] = [];
  const Y = (y: number) => num(PAGE_H - y);
  const p: Painter = {
    background(color) {
      ops.push(`${rgb(color)} rg 0 0 ${num(PAGE_W)} ${num(PAGE_H)} re f`);
    },
    rect(x, y, w, h, o) {
      if (o.fill) ops.push(`${rgb(o.fill)} rg ${num(x)} ${Y(y + h)} ${num(w)} ${num(h)} re f`);
      if (o.stroke) ops.push(`${rgb(o.stroke)} RG ${num(o.lw ?? 1)} w ${num(x)} ${Y(y + h)} ${num(w)} ${num(h)} re S`);
    },
    roundRect(x, y, w, h, r, o) {
      const k = 0.5523 * r;
      const x2 = x + w;
      const y2 = y + h;
      const path = [
        `${num(x + r)} ${Y(y)} m`,
        `${num(x2 - r)} ${Y(y)} l`,
        `${num(x2 - r + k)} ${Y(y)} ${num(x2)} ${Y(y + r - k)} ${num(x2)} ${Y(y + r)} c`,
        `${num(x2)} ${Y(y2 - r)} l`,
        `${num(x2)} ${Y(y2 - r + k)} ${num(x2 - r + k)} ${Y(y2)} ${num(x2 - r)} ${Y(y2)} c`,
        `${num(x + r)} ${Y(y2)} l`,
        `${num(x + r - k)} ${Y(y2)} ${num(x)} ${Y(y2 - r + k)} ${num(x)} ${Y(y2 - r)} c`,
        `${num(x)} ${Y(y + r)} l`,
        `${num(x)} ${Y(y + r - k)} ${num(x + r - k)} ${Y(y)} ${num(x + r)} ${Y(y)} c h`,
      ].join(' ');
      const paint = o.fill && o.stroke ? 'B' : o.fill ? 'f' : 'S';
      ops.push(`${o.fill ? `${rgb(o.fill)} rg ` : ''}${o.stroke ? `${rgb(o.stroke)} RG ${num(o.lw ?? 1)} w ` : ''}${path} ${paint}`);
    },
    line(x1, y1, x2, y2, color, lw, dash) {
      ops.push(`${rgb(color)} RG ${num(lw)} w 1 J ${dash ? `[${dash.join(' ')}] 0 d ` : ''}${num(x1)} ${Y(y1)} m ${num(x2)} ${Y(y2)} l S${dash ? ' [] 0 d' : ''}`);
    },
    mark(label) {
      ops.push(`% ${label}`);
    },
    text(s, x, y, size, font, color) {
      ops.push(`BT /${FONT_RES[font]} ${num(size)} Tf ${rgb(color)} rg ${num(x)} ${Y(y)} Td ${pdfString(s)} Tj ET`);
    },
    logo(x, y, w, h) {
      ops.push(`q ${num(w)} 0 0 ${num(h)} ${num(x)} ${Y(y + h)} cm /Im1 Do Q`);
    },
  };
  drawHardwareForm(p, form, canvasMeasure());

  // Logo pixels → RGB
  const ctx = logo.getContext('2d')!;
  const { data } = ctx.getImageData(0, 0, logo.width, logo.height);
  const rgbBytes = new Uint8Array(logo.width * logo.height * 3);
  for (let i = 0, j = 0; i < data.length; i += 4, j += 3) {
    const a = data[i + 3] / 255; // composite on white
    rgbBytes[j] = Math.round(data[i] * a + 255 * (1 - a));
    rgbBytes[j + 1] = Math.round(data[i + 1] * a + 255 * (1 - a));
    rgbBytes[j + 2] = Math.round(data[i + 2] * a + 255 * (1 - a));
  }
  const imgZ = await deflate(rgbBytes);
  const content = latin1(ops.join('\n'));
  const contentZ = await deflate(content);

  const chunks: Uint8Array[] = [];
  const offsets: number[] = [];
  let size = 0;
  const push = (b: Uint8Array | string) => {
    const u = typeof b === 'string' ? latin1(b) : b;
    chunks.push(u);
    size += u.length;
  };
  const obj = (id: number, body: string, stream?: Uint8Array) => {
    offsets[id] = size;
    push(`${id} 0 obj\n${body}\n`);
    if (stream) {
      push('stream\n');
      push(stream);
      push('\nendstream\n');
    }
    push('endobj\n');
  };

  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const date = `D:${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;

  push('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
  obj(2, '<< /Type /Pages /Kids [3 0 R] /Count 1 >>');
  const fonts = Object.keys(FONT_NAMES)
    .map((k, i) => `/${k} ${10 + i} 0 R`)
    .join(' ');
  obj(3, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${num(PAGE_W)} ${num(PAGE_H)}] /Resources << /Font << ${fonts} >> /XObject << /Im1 5 0 R >> >> /Contents 4 0 R >>`);
  obj(4, `<< /Length ${(contentZ || content).length}${contentZ ? ' /Filter /FlateDecode' : ''} >>`, contentZ || content);
  obj(
    5,
    `<< /Type /XObject /Subtype /Image /Width ${logo.width} /Height ${logo.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Length ${(imgZ || rgbBytes).length}${imgZ ? ' /Filter /FlateDecode' : ''} >>`,
    imgZ || rgbBytes,
  );
  obj(6, `<< /Title ${pdfString(`Odido Hardware Asset Form - ${form.name}`)} /Producer (ITSM Toolkit) /Creator (ITSM Toolkit) /CreationDate (${date}) >>`);
  Object.values(FONT_NAMES).forEach((name, i) => obj(10 + i, `<< /Type /Font /Subtype /Type1 /BaseFont /${name} /Encoding /WinAnsiEncoding >>`));

  const ids = Object.keys(offsets).map(Number).sort((a, b) => a - b);
  const maxId = ids[ids.length - 1];
  const xrefAt = size;
  let xref = `xref\n0 ${maxId + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= maxId; i++) xref += offsets[i] !== undefined ? `${String(offsets[i]).padStart(10, '0')} 00000 n \n` : '0000000000 65535 f \n';
  push(xref);
  push(`trailer\n<< /Size ${maxId + 1} /Root 1 0 R /Info 6 0 R >>\nstartxref\n${xrefAt}\n%%EOF\n`);

  const out = new Uint8Array(size);
  let o = 0;
  for (const c of chunks) {
    out.set(c, o);
    o += c.length;
  }
  return out;
}

/** Triggers a browser download of the PDF. */
export function downloadPdf(bytes: Uint8Array, filename: string) {
  // iOS Safari opens a PDF blob in its viewer instead of saving it; as a generic file it asks to download it.
  const nav = typeof navigator !== 'undefined' ? navigator : undefined;
  const ios = !!nav && (/iPad|iPhone|iPod/.test(nav.userAgent) || (nav.platform === 'MacIntel' && nav.maxTouchPoints > 1));
  const blob = new Blob([bytes], { type: ios ? 'application/octet-stream' : 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.style.display = 'none';
  (document.body || document.documentElement).appendChild(a);
  a.click();
  setTimeout(() => {
    URL.revokeObjectURL(url);
    a.remove();
  }, 2000);
}
