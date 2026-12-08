/** The secondary structure picture and the pair probability plot, as SVG text (screen and export). */
import { pairTable } from "./rnafold.ts";

export type RnaColors = { ink: string; muted: string; paper: string; pair: string; low: string; mid: string; high: string };

export const RNA_PRINT: RnaColors = { ink: "#1b1f24", muted: "#8a929c", paper: "#ffffff", pair: "#5b6570", low: "#d64545", mid: "#e0a526", high: "#1f8a5b" };

/** Red (unsure) to amber to green (sure). */
export function confColor(c: number, k: RnaColors): string {
  return c >= 0.8 ? k.high : c >= 0.5 ? k.mid : k.low;
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");

/**
 * The structure in the RNAfold (NAView) layout. Bases are circles, coloured by how sure the fold is
 * when pair probabilities are known. Letters show when there are few enough bases to read them.
 */
export function structureSvg(seq: string, db: string, layout: [number, number][], conf: number[] | null, k: RnaColors, title = ""): { svg: string; w: number; h: number; points: [number, number][] } {
  const n = seq.length;
  const t = pairTable(db);
  // PostScript counts y upwards; the screen counts it downwards.
  const xs = layout.map((p) => p[0]);
  const ys = layout.map((p) => -p[1]);
  const pad = 24;
  const minX = Math.min(...xs) - pad;
  const minY = Math.min(...ys) - pad - (title ? 22 : 0);
  const w = Math.max(...xs) + pad - minX;
  const h = Math.max(...ys) + pad - minY + 16;
  const points: [number, number][] = xs.map((x, i) => [x - minX, ys[i] - minY]);
  const r = 6.2;
  const letters = n <= 600;
  const parts: string[] = [];
  parts.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w.toFixed(1)} ${h.toFixed(1)}" width="${w.toFixed(0)}" height="${h.toFixed(0)}" font-family="Inter, Segoe UI, Arial, sans-serif">`);
  parts.push(`<rect width="100%" height="100%" fill="${k.paper}"/>`);
  if (title) parts.push(`<text x="${pad}" y="${pad}" font-size="13" font-weight="600" fill="${k.ink}">${esc(title)}</text>`);
  // Backbone.
  parts.push(`<polyline fill="none" stroke="${k.muted}" stroke-width="1.4" points="${points.map((p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(" ")}"/>`);
  // Pairs.
  const pairLines: string[] = [];
  for (let i = 0; i < n; i++) {
    const j = t[i];
    if (j > i) pairLines.push(`M${points[i][0].toFixed(1)} ${points[i][1].toFixed(1)}L${points[j][0].toFixed(1)} ${points[j][1].toFixed(1)}`);
  }
  parts.push(`<path d="${pairLines.join("")}" stroke="${k.pair}" stroke-width="2.2" stroke-linecap="round"/>`);
  // Bases.
  for (let i = 0; i < n; i++) {
    const [x, y] = points[i];
    const fill = conf ? confColor(conf[i], k) : t[i] >= 0 ? k.high : k.muted;
    parts.push(`<circle data-k="${i}" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${letters ? r : 3.2}" fill="${fill}"/>`);
    if (letters) parts.push(`<text x="${x.toFixed(1)}" y="${(y + 3.4).toFixed(1)}" font-size="9" font-weight="700" fill="#fff" text-anchor="middle" pointer-events="none">${seq[i]}</text>`);
  }
  // Position numbers every 10 bases, pushed out from the backbone.
  const step = n > 400 ? 50 : 10;
  for (let i = step - 1; i < n; i += step) {
    const [x, y] = points[i];
    const a = points[Math.max(0, i - 1)];
    const b = points[Math.min(n - 1, i + 1)];
    let nx = -(b[1] - a[1]);
    let ny = b[0] - a[0];
    const len = Math.hypot(nx, ny) || 1;
    nx /= len;
    ny /= len;
    // Point away from the pair partner, or the middle of the picture.
    const j = t[i];
    const [ox, oy] = j >= 0 ? points[j] : [w / 2, h / 2];
    if ((ox - x) * nx + (oy - y) * ny > 0) {
      nx = -nx;
      ny = -ny;
    }
    parts.push(`<text x="${(x + nx * 15).toFixed(1)}" y="${(y + ny * 15 + 3).toFixed(1)}" font-size="9" fill="${k.ink}" text-anchor="middle">${i + 1}</text>`);
  }
  // 5' and 3' ends.
  // Each end label sits past the end of the backbone, in the direction the chain runs out.
  const end = (i: number, from: number, label: string) => {
    const [x, y] = points[i];
    const [fx, fy] = points[from];
    const len = Math.hypot(x - fx, y - fy) || 1;
    parts.push(`<text x="${(x + ((x - fx) / len) * 16).toFixed(1)}" y="${(y + ((y - fy) / len) * 16 + 3.5).toFixed(1)}" font-size="10" font-weight="700" fill="${k.ink}" text-anchor="middle">${label}</text>`);
  };
  end(0, Math.min(1, n - 1), "5′");
  end(n - 1, Math.max(0, n - 2), "3′");
  parts.push("</svg>");
  return { svg: parts.join(""), w, h, points };
}

/**
 * Pair probability plot like RNAfold's dot plot: upper right shows every pair, with box area
 * matching its probability; lower left shows the pairs of the shown structure.
 */
export function dotPlotSvg(seq: string, db: string, probs: { i: number; j: number; p: number }[], k: RnaColors, size = 520): string {
  const n = seq.length;
  const t = pairTable(db);
  const m = 28;
  const cell = (size - m - 8) / n;
  const parts: string[] = [];
  parts.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" font-family="Inter, Segoe UI, Arial, sans-serif">`);
  parts.push(`<rect width="100%" height="100%" fill="${k.paper}"/>`);
  parts.push(`<rect x="${m}" y="${m}" width="${(n * cell).toFixed(1)}" height="${(n * cell).toFixed(1)}" fill="none" stroke="${k.muted}"/>`);
  parts.push(`<line x1="${m}" y1="${m}" x2="${(m + n * cell).toFixed(1)}" y2="${(m + n * cell).toFixed(1)}" stroke="${k.muted}" stroke-width="0.6"/>`);
  const tick = n > 1000 ? 200 : n > 400 ? 100 : n > 100 ? 20 : 10;
  for (let v = tick; v <= n; v += tick) {
    const p = m + (v - 0.5) * cell;
    parts.push(`<text x="${p.toFixed(1)}" y="${m - 8}" font-size="9" fill="${k.ink}" text-anchor="middle">${v}</text>`);
    parts.push(`<text x="${m - 4}" y="${(p + 3).toFixed(1)}" font-size="9" fill="${k.ink}" text-anchor="end">${v}</text>`);
  }
  const boxes: string[] = [];
  for (const { i, j, p } of probs) {
    const s = Math.max(cell * Math.sqrt(p), 0.6);
    const cx = m + (j - 0.5) * cell;
    const cy = m + (i - 0.5) * cell;
    boxes.push(`M${(cx - s / 2).toFixed(2)} ${(cy - s / 2).toFixed(2)}h${s.toFixed(2)}v${s.toFixed(2)}h${(-s).toFixed(2)}z`);
  }
  parts.push(`<path d="${boxes.join("")}" fill="${k.ink}"/>`);
  const mfe: string[] = [];
  const s = Math.max(cell, 0.8);
  for (let i = 0; i < n; i++) {
    const j = t[i];
    if (j <= i) continue;
    const cx = m + (i + 0.5) * cell;
    const cy = m + (j + 0.5) * cell;
    mfe.push(`M${(cx - s / 2).toFixed(2)} ${(cy - s / 2).toFixed(2)}h${s.toFixed(2)}v${s.toFixed(2)}h${(-s).toFixed(2)}z`);
  }
  parts.push(`<path d="${mfe.join("")}" fill="${k.high}"/>`);
  parts.push("</svg>");
  return parts.join("");
}

export function rnaScreenColors(): RnaColors {
  const css = getComputedStyle(document.documentElement);
  const v = (name: string, fallback: string) => css.getPropertyValue(name).trim() || fallback;
  const dark = document.documentElement.dataset.theme === "dark";
  return {
    ink: v("--ink", "#14201F"),
    muted: v("--ink2", "#5B6B69"),
    paper: v("--panel", "#FFFFFF"),
    pair: dark ? "#9aa6b2" : "#5b6570",
    low: dark ? "#e06666" : "#cc3d3d",
    mid: dark ? "#e8b443" : "#c98a0e",
    high: dark ? "#3fae80" : "#1f8a5b",
  };
}
