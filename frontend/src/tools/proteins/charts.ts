/** Pictures for the Proteins tools, drawn as SVG text so the same drawing is shown and exported. */

export type ChartColors = { ink: string; muted: string; grid: string; line: string; accent: string; band: string; bg: string | null };

export const PRINT_COLORS: ChartColors = {
  ink: "#111111",
  muted: "#4a5866",
  grid: "#dde3ea",
  line: "#0E7C74",
  accent: "#C9820A",
  band: "rgba(201,130,10,0.16)",
  bg: "#ffffff",
};

/** Colours of the page, read from the theme, for drawings shown on screen. */
export function screenColors(): ChartColors {
  const cs = getComputedStyle(document.documentElement);
  const v = (n: string, f: string) => cs.getPropertyValue(n).trim() || f;
  return {
    ink: v("--ink", "#111"),
    muted: v("--ink2", "#4a5866"),
    grid: v("--rule", "#dde3ea"),
    line: v("--std", "#0E7C74"),
    accent: v("--alt", "#C9820A"),
    band: "color-mix(in srgb, var(--alt) 18%, transparent)",
    bg: null,
  };
}

export const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function niceStep(range: number, target: number): number {
  const raw = range / Math.max(1, target);
  const mag = 10 ** Math.floor(Math.log10(raw));
  return [1, 2, 5, 10].map((m) => m * mag).find((s) => s >= raw) || raw;
}

/** Residue numbers for the x axis: tidy steps, always ending inside the sequence. */
export function residueTicks(length: number, target = 6): number[] {
  if (length <= 1) return [1];
  const step = niceStep(length, target);
  const out = [1];
  for (let v = step; v < length; v += step) if (v - out[out.length - 1] >= step * 0.5) out.push(v);
  if (length - out[out.length - 1] >= step * 0.4) out.push(length);
  return out;
}

export type HydroLayout = {
  width: number;
  height: number;
  pad: { l: number; r: number; t: number; b: number };
  lo: number;
  hi: number;
  x: (pos: number) => number;
  y: (v: number) => number;
};

export const MEMBRANE_CUTOFF = 1.6;

export function hydroLayout(length: number, profile: { pos: number; value: number }[], width: number, height: number): HydroLayout {
  const pad = { l: 52, r: 14, t: 12, b: 40 };
  let m = 2;
  for (const p of profile) m = Math.max(m, Math.abs(p.value));
  const hi = Math.ceil(m);
  const lo = -hi;
  const x = (pos: number) => pad.l + ((pos - 1) / Math.max(1, length - 1)) * (width - pad.l - pad.r);
  const y = (v: number) => pad.t + (1 - (v - lo) / (hi - lo)) * (height - pad.t - pad.b);
  return { width, height, pad, lo, hi, x, y };
}

/**
 * Stretches where the profile stays above the cutoff: likely membrane spans when the window is 19.
 * Each window centre above the cutoff covers half a window on each side, so the stretch is widened by that.
 */
export function hydrophobicStretches(
  profile: { pos: number; value: number }[],
  window = 19,
  length = Infinity,
  cutoff = MEMBRANE_CUTOFF,
): { from: number; to: number }[] {
  const half = Math.floor(window / 2);
  const out: { from: number; to: number }[] = [];
  let start = -1;
  for (let i = 0; i <= profile.length; i++) {
    const above = i < profile.length && profile[i].value >= cutoff;
    if (above && start < 0) start = i;
    if (!above && start >= 0) {
      out.push({ from: Math.max(1, profile[start].pos - half), to: Math.min(length, profile[i - 1].pos + half) });
      start = -1;
    }
  }
  return out;
}

export function hydropathySvg(
  length: number,
  profile: { pos: number; value: number }[],
  window: number,
  width: number,
  height: number,
  c: ChartColors,
  title = "",
): string {
  const L = hydroLayout(length, profile, width, height);
  const { pad, x, y } = L;
  const font = `font-family="Segoe UI, Roboto, Helvetica, Arial, sans-serif"`;
  const parts: string[] = [];
  if (c.bg) parts.push(`<rect width="${width}" height="${height}" fill="${c.bg}"/>`);
  if (title) parts.push(`<title>${esc(title)}</title>`);
  const showCutoff = window >= 15;
  if (showCutoff) {
    for (const s of hydrophobicStretches(profile, window, length)) {
      const x0 = x(s.from);
      const x1 = Math.max(x0 + 2, x(s.to));
      parts.push(`<rect x="${x0.toFixed(1)}" y="${pad.t}" width="${(x1 - x0).toFixed(1)}" height="${height - pad.t - pad.b}" fill="${c.band}"/>`);
    }
  }
  const step = L.hi > 3 ? 2 : 1;
  for (let v = L.lo; v <= L.hi + 1e-9; v += step) {
    const yy = y(v).toFixed(1);
    parts.push(`<line x1="${pad.l}" x2="${width - pad.r}" y1="${yy}" y2="${yy}" stroke="${c.grid}"${v === 0 ? ' stroke-width="1.5"' : ""}/>`);
    parts.push(`<text x="${pad.l - 6}" y="${(y(v) + 4).toFixed(1)}" text-anchor="end" font-size="11" fill="${c.muted}">${v}</text>`);
  }
  if (showCutoff) {
    const yy = y(MEMBRANE_CUTOFF).toFixed(1);
    parts.push(`<line x1="${pad.l}" x2="${width - pad.r}" y1="${yy}" y2="${yy}" stroke="${c.accent}" stroke-dasharray="5 4"/>`);
  }
  const ticks = residueTicks(length);
  ticks.forEach((v, i) => {
    const anchor = i === 0 ? "start" : i === ticks.length - 1 && x(v) > width - pad.r - 20 ? "end" : "middle";
    parts.push(`<line x1="${x(v).toFixed(1)}" x2="${x(v).toFixed(1)}" y1="${height - pad.b}" y2="${height - pad.b + 4}" stroke="${c.muted}"/>`);
    parts.push(`<text x="${x(v).toFixed(1)}" y="${height - pad.b + 16}" text-anchor="${anchor}" font-size="11" fill="${c.muted}">${v}</text>`);
  });
  parts.push(`<text x="${(pad.l + (width - pad.r)) / 2}" y="${height - 6}" text-anchor="middle" font-size="12" fill="${c.ink}">Residue</text>`);
  const midY = (pad.t + height - pad.b) / 2;
  parts.push(`<text transform="translate(14 ${midY.toFixed(1)}) rotate(-90)" text-anchor="middle" font-size="12" fill="${c.ink}">Hydropathy</text>`);
  if (profile.length) {
    const bucket = Math.max(1, Math.ceil(profile.length / 1200));
    const pts: string[] = [];
    for (let i = 0; i < profile.length; i += bucket) pts.push(`${x(profile[i].pos).toFixed(1)},${y(profile[i].value).toFixed(1)}`);
    const last = profile[profile.length - 1];
    pts.push(`${x(last.pos).toFixed(1)},${y(last.value).toFixed(1)}`);
    parts.push(`<polyline points="${pts.join(" ")}" fill="none" stroke="${c.line}" stroke-width="1.6" stroke-linejoin="round"/>`);
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" ${font}>${parts.join("")}</svg>`;
}
