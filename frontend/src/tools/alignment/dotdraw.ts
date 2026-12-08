/** Draws a dot plot with axes on a canvas. The same code draws the screen and the PNG export. */
import type { DotPlot } from "./dotplot";

export type DotColors = { ink: string; muted: string; grid: string; bg: string; fwd: string; rev: string };

export const DOT_PRINT: DotColors = { ink: "#14201F", muted: "#5B6B69", grid: "#D7E0DE", bg: "#FFFFFF", fwd: "#0E7C74", rev: "#C9820A" };

export function dotScreenColors(): DotColors {
  const css = getComputedStyle(document.documentElement);
  const v = (name: string, fallback: string) => css.getPropertyValue(name).trim() || fallback;
  const dark = document.documentElement.dataset.theme === "dark";
  return {
    ink: v("--ink", "#14201F"),
    muted: v("--ink2", "#5B6B69"),
    grid: v("--rule", "#D7E0DE"),
    bg: v("--panel", "#FFFFFF"),
    fwd: dark ? "#4FC2B5" : "#0E7C74",
    rev: dark ? "#F0B04A" : "#C9820A",
  };
}

export const MARGIN = { left: 58, top: 40, right: 14, bottom: 14 };

function niceStep(total: number, ticks: number): number {
  const raw = total / Math.max(1, ticks);
  const p = 10 ** Math.floor(Math.log10(raw));
  for (const f of [1, 2, 5, 10]) if (f * p >= raw) return f * p;
  return 10 * p;
}

const short = (n: number) => (n >= 1e6 ? `${+(n / 1e6).toFixed(2)}M` : n >= 1e4 ? `${+(n / 1e3).toFixed(1)}k` : String(n));

function fit(ctx: CanvasRenderingContext2D, text: string, room: number): string {
  if (ctx.measureText(text).width <= room) return text;
  let t = text;
  while (t.length > 1 && ctx.measureText(t + "…").width > room) t = t.slice(0, -1);
  return t + "…";
}

/**
 * Draws into a canvas of css size (cssW x cssH) at the given pixel ratio. The plot keeps the two
 * sequences' length ratio. Returns where the plot area is, in css pixels.
 */
export function drawDotPlot(
  canvas: HTMLCanvasElement | OffscreenCanvas,
  plot: DotPlot,
  info: { aName: string; bName: string; aLength: number; bLength: number },
  cssW: number,
  ratio: number,
  c: DotColors,
): { x: number; y: number; w: number; h: number; cssH: number } {
  const room = cssW - MARGIN.left - MARGIN.right;
  const aspect = info.bLength / info.aLength;
  let pw = room;
  let ph = pw * aspect;
  const maxH = Math.max(240, room * 1.4);
  if (ph > maxH) {
    ph = maxH;
    pw = ph / aspect;
  }
  pw = Math.max(20, Math.round(pw));
  ph = Math.max(20, Math.round(ph));
  const cssH = MARGIN.top + ph + MARGIN.bottom;
  canvas.width = Math.round(cssW * ratio);
  canvas.height = Math.round(cssH * ratio);
  const ctx = canvas.getContext("2d") as CanvasRenderingContext2D;
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.fillStyle = c.bg;
  ctx.fillRect(0, 0, cssW, cssH);
  const x0 = MARGIN.left;
  const y0 = MARGIN.top;

  // Dots: the grid is drawn cell by cell into an image the size of the plot in device pixels.
  const W = Math.max(1, Math.round(pw * ratio));
  const H = Math.max(1, Math.round(ph * ratio));
  const img = ctx.createImageData(W, H);
  const hex = (s: string) => [1, 3, 5].map((k) => parseInt(s.slice(k, k + 2), 16));
  const [fr, fg, fb] = hex(c.fwd);
  const [rr, rg, rb] = hex(c.rev);
  for (let py = 0; py < H; py++) {
    const gy0 = Math.floor((py * plot.h) / H);
    const gy1 = Math.max(gy0 + 1, Math.floor(((py + 1) * plot.h) / H));
    for (let px = 0; px < W; px++) {
      const gx0 = Math.floor((px * plot.w) / W);
      const gx1 = Math.max(gx0 + 1, Math.floor(((px + 1) * plot.w) / W));
      let f = 0;
      let r = 0;
      for (let gy = gy0; gy < gy1 && !(f && r); gy++)
        for (let gx = gx0; gx < gx1; gx++) {
          const k = gy * plot.w + gx;
          if (plot.fwd[k]) f = 1;
          if (plot.rev[k]) r = 1;
        }
      if (!f && !r) continue;
      const o = (py * W + px) * 4;
      const [R, G, B] = f ? [fr, fg, fb] : [rr, rg, rb];
      img.data[o] = R;
      img.data[o + 1] = G;
      img.data[o + 2] = B;
      img.data[o + 3] = 255;
    }
  }
  // Through a second canvas, so the empty (see-through) cells keep the background.
  const layer = new OffscreenCanvas(W, H);
  (layer.getContext("2d") as OffscreenCanvasRenderingContext2D).putImageData(img, 0, 0);
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(layer, Math.round(x0 * ratio), Math.round(y0 * ratio));
  ctx.restore();

  ctx.strokeStyle = c.muted;
  ctx.lineWidth = 1;
  ctx.strokeRect(x0 - 0.5, y0 - 0.5, pw + 1, ph + 1);

  ctx.font = "10.5px Segoe UI, Roboto, Helvetica, Arial, sans-serif";
  ctx.fillStyle = c.muted;
  // Top axis: sequence a.
  const sa = niceStep(info.aLength, Math.max(2, Math.floor(pw / 70)));
  ctx.textBaseline = "bottom";
  for (let t = 0; t <= info.aLength; t += sa) {
    const x = x0 + (t / info.aLength) * pw;
    ctx.fillRect(Math.round(x), y0 - 4, 1, 4);
    ctx.textAlign = t === 0 ? "left" : x > x0 + pw - 20 ? "right" : "center";
    ctx.fillText(t ? short(t) : "1", x, y0 - 5);
  }
  // Left axis: sequence b.
  const sb = niceStep(info.bLength, Math.max(2, Math.floor(ph / 50)));
  ctx.textAlign = "right";
  ctx.textBaseline = "middle";
  for (let t = 0; t <= info.bLength; t += sb) {
    const y = y0 + (t / info.bLength) * ph;
    ctx.fillRect(x0 - 4, Math.round(y), 4, 1);
    ctx.fillText(t ? short(t) : "1", x0 - 6, Math.min(y0 + ph - 4, Math.max(y0 + 5, y)));
  }
  // Names.
  ctx.font = "600 11.5px Segoe UI, Roboto, Helvetica, Arial, sans-serif";
  ctx.fillStyle = c.ink;
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.fillText(fit(ctx, `${info.aName} (${info.aLength.toLocaleString("en-US")}) →`, cssW - x0 - MARGIN.right), x0, 4);
  ctx.save();
  ctx.translate(12, y0);
  ctx.rotate(Math.PI / 2);
  ctx.textBaseline = "bottom";
  ctx.fillText(fit(ctx, `${info.bName} (${info.bLength.toLocaleString("en-US")}) →`, ph), 0, 0);
  ctx.restore();
  return { x: x0, y: y0, w: pw, h: ph, cssH };
}
