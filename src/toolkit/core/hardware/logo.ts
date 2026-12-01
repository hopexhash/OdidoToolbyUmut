/**
 * The ODIDO wordmark (O-D-I-D-O in soft gradients on a white tile), drawn on a
 * canvas so it can be used in the preview and embedded in the PDF. An official
 * logo image can be uploaded in the form settings and is then used instead.
 */
export function drawDefaultLogo(ctx: CanvasRenderingContext2D, w: number, h: number) {
  ctx.fillStyle = '#ffffff';
  const r = h * 0.06;
  ctx.beginPath();
  ctx.moveTo(r, 0);
  ctx.arcTo(w, 0, w, h, r);
  ctx.arcTo(w, h, 0, h, r);
  ctx.arcTo(0, h, 0, 0, r);
  ctx.arcTo(0, 0, w, 0, r);
  ctx.fill();

  const H = h * 0.62;
  const top = (h - H) / 2;
  const gap = H * 0.08;
  const widths = [H, H * 0.55, H * 0.3, H * 0.55, H];
  const total = widths.reduce((a, b) => a + b, 0) + gap * 4;
  let x = (w - total) / 2;
  const grad = (x0: number, x1: number, a: string, b: string) => {
    const g = ctx.createLinearGradient(x0, top, x1, top + H);
    g.addColorStop(0, a);
    g.addColorStop(1, b);
    return g;
  };
  // O
  ctx.fillStyle = grad(x, x + H, '#8fd8f5', '#b8ecd0');
  ctx.beginPath();
  ctx.arc(x + H / 2, top + H / 2, H / 2, 0, Math.PI * 2);
  ctx.fill();
  x += widths[0] + gap;
  // D (flat left, round right)
  ctx.fillStyle = grad(x, x + widths[1], '#fbe9a0', '#f2c94c');
  ctx.beginPath();
  ctx.moveTo(x, top);
  ctx.arc(x, top + H / 2, H / 2, -Math.PI / 2, Math.PI / 2);
  ctx.closePath();
  ctx.fill();
  x += widths[1] + gap;
  // I
  ctx.fillStyle = grad(x, x + widths[2], '#f6d35b', '#f0a93c');
  ctx.fillRect(x, top, widths[2], H);
  x += widths[2] + gap;
  // D (round left, flat right)
  ctx.fillStyle = grad(x, x + widths[3], '#f6a35a', '#f39a86');
  ctx.beginPath();
  ctx.moveTo(x + widths[3], top);
  ctx.arc(x + widths[3], top + H / 2, H / 2, -Math.PI / 2, Math.PI / 2, true);
  ctx.closePath();
  ctx.fill();
  x += widths[3] + gap;
  // O
  ctx.fillStyle = grad(x, x + H, '#f4a6c8', '#b69cf4');
  ctx.beginPath();
  ctx.arc(x + H / 2, top + H / 2, H / 2, 0, Math.PI * 2);
  ctx.fill();
}

/** Renders the logo (custom image or default wordmark) to a canvas of the given pixel size. */
export async function renderLogo(pxW: number, pxH: number, customDataUrl?: string | null): Promise<HTMLCanvasElement> {
  const cv = document.createElement('canvas');
  cv.width = pxW;
  cv.height = pxH;
  const ctx = cv.getContext('2d')!;
  if (customDataUrl) {
    try {
      const img = new Image();
      img.src = customDataUrl;
      await img.decode();
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, pxW, pxH);
      const s = Math.min(pxW / img.naturalWidth, pxH / img.naturalHeight);
      const dw = img.naturalWidth * s;
      const dh = img.naturalHeight * s;
      ctx.drawImage(img, (pxW - dw) / 2, (pxH - dh) / 2, dw, dh);
      return cv;
    } catch {
      /* fall back to the default wordmark */
    }
  }
  drawDefaultLogo(ctx, pxW, pxH);
  return cv;
}
