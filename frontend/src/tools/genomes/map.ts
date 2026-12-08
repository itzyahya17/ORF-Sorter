/**
 * The genome map: a ruler and one lane per kind of feature, for one sequence and one view window.
 * The same SVG is shown on screen and saved, so exports look like the page.
 */
import { KIND_INFO, type Feature, type FeatureKind } from "./features.ts";

export type MapColors = { ink: string; muted: string; grid: string; bg?: string; select: string };

export type Lane = { id: string; name: string; test: (f: Feature) => boolean; color: (f: Feature) => string };

const cdsColor = (f: Feature) => (f.kind === "amr" ? KIND_INFO.amr.color : (f as any).partial && (f as any).partial !== "00" ? "#7FB8B3" : KIND_INFO.cds.color);

/** Colours for genes by start codon (Genome map tool). The group is in attrs.group. */
export const START_COLORS: Record<string, string> = { ATG: "#0E7C74", GTG: "#C9820A", TTG: "#8A5CC2", Other: "#D0533F", Unknown: "#9AA7B2" };
const startColor = (f: Feature) => START_COLORS[f.attrs.group] ?? START_COLORS.Unknown;

export const LANES: Lane[] = [
  { id: "sfwd", name: "Genes, forward strand", test: (f) => f.kind === "cds" && f.strand === "+", color: startColor },
  { id: "srev", name: "Genes, reverse strand", test: (f) => f.kind === "cds" && f.strand === "-", color: startColor },
  { id: "fwd", name: "Genes, forward strand", test: (f) => f.kind === "cds" && f.strand === "+", color: cdsColor },
  { id: "rev", name: "Genes, reverse strand", test: (f) => f.kind === "cds" && f.strand === "-", color: cdsColor },
  { id: "rna", name: "tRNA and tmRNA", test: (f) => f.kind === "trna" || f.kind === "tmrna", color: (f) => KIND_INFO[f.kind].color },
  { id: "crispr", name: "CRISPR arrays", test: (f) => f.kind === "crispr", color: () => KIND_INFO.crispr.color },
  { id: "amr", name: "Resistance genes", test: (f) => f.kind === "amr", color: () => KIND_INFO.amr.color },
];

export type View = { from: number; to: number };

export type Hit = { x0: number; x1: number; y: number; h: number; feature: Feature };

const LANE_H = 18;
const LANE_GAP = 22;
const PAD_L = 12;
const PAD_R = 12;
const CHAR_W = 6.3;

export function niceStep(span: number, ticks: number): number {
  const raw = span / Math.max(1, ticks);
  const p = 10 ** Math.floor(Math.log10(raw));
  for (const m of [1, 2, 5, 10]) if (m * p >= raw) return m * p;
  return 10 * p;
}

export function bp(n: number): string {
  if (n >= 1e6) return `${+(n / 1e6).toFixed(n % 1e6 ? 2 : 0)} Mb`;
  if (n >= 1e3) return `${+(n / 1e3).toFixed(n % 1e3 ? 1 : 0)} kb`;
  return `${n} bp`;
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

/**
 * Draw `features` of one sequence between view.from and view.to.
 * `lanes` lists the lane ids to show, in order. Bars under a pixel wide are merged per pixel.
 */
export function genomeMapSvg(opts: {
  features: Feature[];
  view: View;
  width: number;
  lanes: string[];
  colors: MapColors;
  title?: string;
  caption?: string;
  selected?: Feature | null;
}): { svg: string; height: number; hits: Hit[] } {
  const { features, view, width, colors: c } = opts;
  const lanes = opts.lanes.map((id) => LANES.find((l) => l.id === id)!).filter(Boolean);
  const span = Math.max(1, view.to - view.from + 1);
  const inner = width - PAD_L - PAD_R;
  const x = (p: number) => PAD_L + ((p - view.from) / span) * inner;
  const parts: string[] = [];
  const hits: Hit[] = [];
  let y = opts.caption ? 22 : 6;
  if (opts.caption) parts.push(`<text x="${PAD_L}" y="15" font-size="12" font-weight="600" fill="${c.ink}">${esc(opts.caption)}</text>`);

  // Ruler
  const step = niceStep(span, Math.max(2, Math.floor(inner / 90)));
  const rulerY = y + 16;
  parts.push(`<line x1="${PAD_L}" x2="${width - PAD_R}" y1="${rulerY}" y2="${rulerY}" stroke="${c.muted}"/>`);
  for (let t = Math.ceil(view.from / step) * step; t <= view.to; t += step) {
    const tx = x(t);
    const anchor = tx < PAD_L + 20 ? "start" : tx > width - PAD_R - 24 ? "end" : "middle";
    parts.push(`<line x1="${tx.toFixed(1)}" x2="${tx.toFixed(1)}" y1="${rulerY}" y2="${rulerY - 5}" stroke="${c.muted}"/>`);
    parts.push(`<text x="${tx.toFixed(1)}" y="${rulerY - 8}" text-anchor="${anchor}" font-size="10.5" fill="${c.muted}">${bp(t)}</text>`);
  }
  y = rulerY + 12;

  for (const lane of lanes) {
    parts.push(`<text x="${PAD_L}" y="${y + 9}" font-size="11" fill="${c.muted}">${esc(lane.name)}</text>`);
    const top = y + 13;
    parts.push(`<rect x="${PAD_L}" y="${top + LANE_H / 2 - 0.5}" width="${inner}" height="1" fill="${c.grid}"/>`);
    // Merge sub-pixel bars: one rect per pixel column per colour.
    const merged = new Map<string, { x0: number; x1: number; color: string; feature: Feature }>();
    for (const f of features) {
      if (f.end < view.from || f.start > view.to || !lane.test(f)) continue;
      const a = Math.max(PAD_L, x(f.start));
      const b = Math.min(width - PAD_R, x(f.end + 1));
      const color = lane.color(f);
      if (b - a < 1.5) {
        const key = `${Math.floor(a)}|${color}`;
        const m = merged.get(key);
        if (m) m.x1 = Math.max(m.x1, b);
        else merged.set(key, { x0: Math.floor(a), x1: Math.max(Math.floor(a) + 1, b), color, feature: f });
        continue;
      }
      const sel = opts.selected === f;
      const arrow = f.strand === "+" || f.strand === "-" ? Math.min(6, (b - a) / 3) : 0;
      const yt = top + 1;
      const yb = top + LANE_H - 1;
      const ym = (yt + yb) / 2;
      const d =
        f.strand === "-"
          ? `M${a.toFixed(1)},${ym} L${(a + arrow).toFixed(1)},${yt} L${b.toFixed(1)},${yt} L${b.toFixed(1)},${yb} L${(a + arrow).toFixed(1)},${yb} Z`
          : `M${a.toFixed(1)},${yt} L${(b - arrow).toFixed(1)},${yt} L${b.toFixed(1)},${ym} L${(b - arrow).toFixed(1)},${yb} L${a.toFixed(1)},${yb} Z`;
      parts.push(`<path d="${d}" fill="${color}"${sel ? ` stroke="${c.select}" stroke-width="2"` : ""}><title>${esc(tip(f))}</title></path>`);
      const label = f.kind === "cds" ? "" : f.label;
      if (label && label.length * CHAR_W + 8 < b - a - arrow) parts.push(`<text x="${(a + 4).toFixed(1)}" y="${ym + 3.8}" font-size="10.5" fill="#fff">${esc(label)}</text>`);
      hits.push({ x0: a, x1: b, y: top, h: LANE_H, feature: f });
    }
    for (const m of merged.values()) {
      parts.push(`<rect x="${m.x0}" y="${top + 1}" width="${(m.x1 - m.x0).toFixed(1)}" height="${LANE_H - 2}" fill="${m.color}"/>`);
      hits.push({ x0: m.x0 - 1, x1: m.x1 + 1, y: top, h: LANE_H, feature: m.feature });
    }
    y = top + LANE_H + LANE_GAP - 13;
  }
  const height = Math.ceil(y + 4);
  const bg = c.bg ? `<rect width="${width}" height="${height}" fill="${c.bg}"/>` : "";
  return {
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" font-family="Segoe UI, Roboto, Helvetica, Arial, sans-serif">${opts.title ? `<title>${esc(opts.title)}</title>` : ""}${bg}${parts.join("")}</svg>`,
    height,
    hits,
  };
}

export function tip(f: Feature): string {
  const what = f.kind === "cds" ? "Gene" : KIND_INFO[f.kind].name;
  return `${what} ${f.label} ${f.start.toLocaleString("en")}-${f.end.toLocaleString("en")} (${f.strand === "." ? "" : f.strand + " strand, "}${(f.end - f.start + 1).toLocaleString("en")} bp)`;
}

export function laneCounts(features: Feature[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const l of LANES) out[l.id] = 0;
  for (const f of features) for (const l of LANES) if (l.test(f)) out[l.id]++;
  return out;
}

export type { FeatureKind };
