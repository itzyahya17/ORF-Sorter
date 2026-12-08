/**
 * The comparison picture: one bar per genome on a common scale, and bands between each genome and
 * the next for the stretches whose genes line up. The same SVG is shown and saved.
 */
import { offsets, type Block, type CGenome } from "./compare.ts";
import { bp, niceStep, type MapColors } from "./map.ts";

export const SAME_COLOR = "#0E7C74";
export const TURNED_COLOR = "#C9820A";
export const UNIQUE_COLOR = "#D0533F";

const PAD = 12;
const BAR_H = 10;
const ROW_GAP = 110;
const LABEL_H = 22;
const CHAR_W = 6.6;

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

function fit(text: string, room: number): string {
  const max = Math.floor(room / CHAR_W);
  return text.length <= max ? text : text.slice(0, Math.max(1, max - 1)) + "…";
}

export function comparisonSvg(opts: {
  genomes: CGenome[];
  /** blocks[k]: between genome k and genome k + 1. */
  blocks: Block[][];
  /** Gene indexes found in no other genome, per genome. */
  unique: number[][];
  width: number;
  colors: MapColors;
  caption?: string;
}): { svg: string; height: number } {
  const { genomes, width, colors: c } = opts;
  const inner = width - 2 * PAD;
  const longest = Math.max(1, ...genomes.map((g) => g.total));
  const x = (p: number) => PAD + (p / longest) * inner;
  const parts: string[] = [];
  let top = opts.caption ? 26 : 6;
  if (opts.caption) parts.push(`<text x="${PAD}" y="16" font-size="12" font-weight="600" fill="${c.ink}">${esc(fit(opts.caption, inner))}</text>`);

  // Ruler on the common scale.
  const step = niceStep(longest, Math.max(2, Math.floor(inner / 90)));
  const rulerY = top + 16;
  parts.push(`<line x1="${PAD}" x2="${x(longest).toFixed(1)}" y1="${rulerY}" y2="${rulerY}" stroke="${c.muted}"/>`);
  for (let t = 0; t <= longest; t += step) {
    const tx = x(t);
    const anchor = t === 0 ? "start" : tx > width - PAD - 24 ? "end" : "middle";
    parts.push(`<line x1="${tx.toFixed(1)}" x2="${tx.toFixed(1)}" y1="${rulerY}" y2="${rulerY - 5}" stroke="${c.muted}"/>`);
    parts.push(`<text x="${tx.toFixed(1)}" y="${rulerY - 8}" text-anchor="${anchor}" font-size="10.5" fill="${c.muted}">${t ? bp(t) : "0"}</text>`);
  }
  top = rulerY + 30;

  const rowY = genomes.map((_, k) => top + k * ROW_GAP);
  // Bands first, so the bars are drawn over their ends.
  opts.blocks.forEach((list, k) => {
    const y0 = rowY[k] + BAR_H;
    // Stop above the next genome's name, so the name stays readable.
    const y1 = rowY[k + 1] - LABEL_H;
    const ym = (y0 + y1) / 2;
    for (const b of list) {
      const [p0, p1] = b.inverted ? [b.b1, b.b0] : [b.b0, b.b1];
      const ax0 = x(b.a0 - 1);
      const ax1 = Math.max(ax0 + 0.6, x(b.a1));
      const bx0 = x(p0 - (b.inverted ? 0 : 1));
      const bx1 = x(p1 - (b.inverted ? 1 : 0));
      const color = b.inverted ? TURNED_COLOR : SAME_COLOR;
      const d = `M${ax0.toFixed(1)},${y0} C${ax0.toFixed(1)},${ym} ${bx0.toFixed(1)},${ym} ${bx0.toFixed(1)},${y1} L${bx1.toFixed(1)},${y1} C${bx1.toFixed(1)},${ym} ${ax1.toFixed(1)},${ym} ${ax1.toFixed(1)},${y0} Z`;
      parts.push(`<path d="${d}" fill="${color}" fill-opacity="0.32" stroke="${color}" stroke-opacity="0.5" stroke-width="0.4"/>`);
    }
  });

  genomes.forEach((g, k) => {
    const y = rowY[k];
    const label = `${g.name} (${bp(g.total)}, ${g.genes.length.toLocaleString("en")} genes)`;
    parts.push(`<text x="${PAD}" y="${y - 7}" font-size="11.5" font-weight="600" fill="${c.ink}">${esc(fit(label, inner))}</text>`);
    parts.push(`<rect x="${PAD}" y="${y}" width="${(x(g.total) - PAD).toFixed(1)}" height="${BAR_H}" rx="2" fill="${c.grid}"/>`);
    // Where one sequence ends and the next starts.
    const off = offsets(g);
    for (const n of g.names.slice(1)) parts.push(`<line x1="${x(off[n]).toFixed(1)}" x2="${x(off[n]).toFixed(1)}" y1="${y - 3}" y2="${y + BAR_H + 3}" stroke="${c.ink}"/>`);
    // Genes found in no other genome, merged per pixel.
    const cols = new Set<number>();
    for (const i of opts.unique[k] || []) {
      const gene = g.genes[i];
      const a = x(off[gene.seqid] + gene.start - 1);
      const b = x(off[gene.seqid] + gene.end);
      for (let px = Math.floor(a); px <= Math.max(Math.floor(a), Math.floor(b - 0.01)); px++) cols.add(px);
    }
    const sorted = [...cols].sort((p, q) => p - q);
    for (let s = 0; s < sorted.length; ) {
      let e = s;
      while (e + 1 < sorted.length && sorted[e + 1] === sorted[e] + 1) e++;
      parts.push(`<rect x="${sorted[s]}" y="${y}" width="${sorted[e] - sorted[s] + 1}" height="${BAR_H}" fill="${UNIQUE_COLOR}"/>`);
      s = e + 1;
    }
  });

  const height = Math.ceil(rowY[rowY.length - 1] + BAR_H + 8);
  const bg = c.bg ? `<rect width="${width}" height="${height}" fill="${c.bg}"/>` : "";
  return {
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" font-family="Segoe UI, Roboto, Helvetica, Arial, sans-serif"><title>Genome comparison</title>${bg}${parts.join("")}</svg>`,
    height,
  };
}
