import { drawHardwareForm, fontMeasure, PAGE_H, PAGE_W, winAnsiCode, type FontKey, type Painter } from './layout';
import { regular, semibold, type PdfFont } from './pdfFonts';
import type { HwForm } from './model';

/**
 * Minimal, dependency-free PDF 1.4 writer for the hardware form.
 * Vector text in embedded Inter (TrueType, WinAnsi encoding),
 * vector lines and boxes, and the logo as a Flate-compressed RGB image.
 */

// Inter is embedded in the PDF (regular + semibold), so the form looks the same on every computer.
const FONT_RES: Record<FontKey, string> = { r: 'F1', i: 'F1', serif: 'F1', b: 'F2', bi: 'F2' };
const EMBEDDED: [string, PdfFont][] = [['F1', regular], ['F2', semibold]];

function pdfString(s: string): string {
  let out = '';
  for (const ch of s.normalize('NFC')) {
    const b = winAnsiCode(ch);
    if (b === 0x28 || b === 0x29 || b === 0x5c) out += '\\' + String.fromCharCode(b);
    else out += String.fromCharCode(b);
  }
  return `(${out})`;
}
const fromBase64 = (b64: string) => {
  const bin = atob(b64);
  const a = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i);
  return a;
};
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
  drawHardwareForm(p, form, fontMeasure());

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
  const fonts = EMBEDDED.map(([k], i) => `/${k} ${10 + i * 3} 0 R`).join(' ');
  obj(3, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${num(PAGE_W)} ${num(PAGE_H)}] /Resources << /Font << ${fonts} >> /XObject << /Im1 5 0 R >> >> /Contents 4 0 R >>`);
  obj(4, `<< /Length ${(contentZ || content).length}${contentZ ? ' /Filter /FlateDecode' : ''} >>`, contentZ || content);
  obj(
    5,
    `<< /Type /XObject /Subtype /Image /Width ${logo.width} /Height ${logo.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Length ${(imgZ || rgbBytes).length}${imgZ ? ' /Filter /FlateDecode' : ''} >>`,
    imgZ || rgbBytes,
  );
  obj(6, `<< /Title ${pdfString(`Odido Hardware Asset Form - ${form.name}`)} /Producer (ITSM Toolkit) /Creator (ITSM Toolkit) /CreationDate (${date}) >>`);
  EMBEDDED.forEach(([, f], i) => {
    const id = 10 + i * 3;
    const file = fromBase64(f.ttf); // already Flate-compressed TrueType data
    obj(id, `<< /Type /Font /Subtype /TrueType /BaseFont /${f.name} /FirstChar 32 /LastChar 255 /Widths [${f.widths.join(' ')}] /Encoding /WinAnsiEncoding /FontDescriptor ${id + 1} 0 R >>`);
    obj(
      id + 1,
      `<< /Type /FontDescriptor /FontName /${f.name} /Flags 32 /FontBBox [${f.bbox.join(' ')}] /ItalicAngle 0 /Ascent ${f.ascent} /Descent ${f.descent} /CapHeight ${f.capHeight} /StemV ${f === semibold ? 120 : 80} /FontFile2 ${id + 2} 0 R >>`,
    );
    obj(id + 2, `<< /Length ${file.length} /Length1 ${f.length1} /Filter /FlateDecode >>`, file);
  });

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

type SaveHandle = { createWritable(): Promise<{ write(data: Blob): Promise<void>; close(): Promise<void> }> };
type SavePicker = (o: { suggestedName: string; types: { description: string; accept: Record<string, string[]> }[] }) => Promise<SaveHandle>;

/** True when the browser can show a "Save as" window (Chrome and Edge on a computer). */
export function canAskWhereToSave(): boolean {
  return typeof window !== 'undefined' && typeof (window as unknown as { showSaveFilePicker?: unknown }).showSaveFilePicker === 'function';
}

/**
 * Opens the browser's "Save as" window with the file name filled in.
 * Must be called straight from the click (browsers only allow it right after a user action).
 * Returns null when the user cancelled.
 */
export async function askWhereToSave(filename: string): Promise<SaveHandle | null> {
  const pick = (window as unknown as { showSaveFilePicker: SavePicker }).showSaveFilePicker;
  try {
    return await pick({ suggestedName: filename, types: [{ description: 'PDF', accept: { 'application/pdf': ['.pdf'] } }] });
  } catch (e) {
    if ((e as Error)?.name === 'AbortError') return null;
    throw e;
  }
}

/** Writes the PDF to the place the user picked. */
export async function savePdfTo(handle: SaveHandle, bytes: Uint8Array) {
  const w = await handle.createWritable();
  await w.write(new Blob([bytes], { type: 'application/pdf' }));
  await w.close();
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
