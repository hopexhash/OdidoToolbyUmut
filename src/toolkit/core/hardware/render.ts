import { cssFont, fontMeasure, drawHardwareForm, PAGE_H, PAGE_W, type FontKey, type Painter } from './layout';
import type { HwForm } from './model';

/** Live preview: draws the form on a canvas at the given scale (device pixels per point). */
export function renderPreview(canvas: HTMLCanvasElement, form: HwForm, logo: HTMLCanvasElement, scale: number) {
  canvas.width = Math.round(PAGE_W * scale);
  canvas.height = Math.round(PAGE_H * scale);
  const ctx = canvas.getContext('2d')!;
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.textBaseline = 'alphabetic';
  // No kerning, exactly like the PDF, so line breaks and widths match.
  if ('fontKerning' in ctx) ctx.fontKerning = 'none';
  const p: Painter = {
    background(color) {
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, PAGE_W, PAGE_H);
    },
    rect(x, y, w, h, o) {
      if (o.fill) {
        ctx.fillStyle = o.fill;
        ctx.fillRect(x, y, w, h);
      }
      if (o.stroke) {
        ctx.strokeStyle = o.stroke;
        ctx.lineWidth = o.lw ?? 1;
        ctx.strokeRect(x, y, w, h);
      }
    },
    roundRect(x, y, w, h, r, o) {
      ctx.beginPath();
      ctx.moveTo(x + r, y);
      ctx.arcTo(x + w, y, x + w, y + h, r);
      ctx.arcTo(x + w, y + h, x, y + h, r);
      ctx.arcTo(x, y + h, x, y, r);
      ctx.arcTo(x, y, x + w, y, r);
      ctx.closePath();
      if (o.fill) {
        ctx.fillStyle = o.fill;
        ctx.fill();
      }
      if (o.stroke) {
        ctx.strokeStyle = o.stroke;
        ctx.lineWidth = o.lw ?? 1;
        ctx.stroke();
      }
    },
    line(x1, y1, x2, y2, color, lw, dash) {
      ctx.strokeStyle = color;
      ctx.lineWidth = lw;
      ctx.lineCap = 'round';
      ctx.setLineDash(dash || []);
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
      ctx.setLineDash([]);
    },
    mark() {
      /* preview only */
    },
    text(s, x, y, size, font: FontKey, color) {
      ctx.fillStyle = color;
      ctx.font = cssFont(font, size);
      ctx.fillText(s, x, y);
    },
    logo(x, y, w, h) {
      ctx.drawImage(logo, x, y, w, h);
    },
  };
  drawHardwareForm(p, form, fontMeasure());
}

/** Resolves once Poppins is ready to draw on a canvas (falls back silently after a short wait). */
export function previewFontsReady(): Promise<void> {
  const fonts = typeof document !== 'undefined' ? document.fonts : undefined;
  if (!fonts?.load) return Promise.resolve();
  const load = Promise.all([fonts.load(cssFont('r', 12)), fonts.load(cssFont('b', 12))]).then(() => undefined);
  return Promise.race([load, new Promise<void>((r) => setTimeout(r, 1500))]).catch(() => undefined);
}
