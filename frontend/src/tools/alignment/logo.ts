/**
 * Sequence logos (like WebLogo): at each position of aligned sequences, the letters stacked by how
 * often they occur, the stack as tall as the information at that position (in bits).
 * Pure functions, used by the page and the unit tests.
 */

export type LogoColumn = {
  /** Letters and their share at this position, smallest first (drawn bottom to top as largest on top). */
  letters: { c: string; p: number }[];
  /** Information in bits: log2(alphabet) minus the entropy, minus the small-sample correction. */
  bits: number;
  /** Sequences with a letter (not a gap) here. */
  n: number;
};

export type Logo = { columns: LogoColumn[]; kind: "dna" | "protein"; max: number; sequences: number };

const DNA = "ACGT";
const AA = "ACDEFGHIKLMNPQRSTVWY";

/** Letter colours as in WebLogo: DNA by base, protein by chemistry. */
export function letterColor(c: string, kind: "dna" | "protein"): string {
  if (kind === "dna") return ({ A: "#2E9E44", C: "#2F6FD1", G: "#E39B12", T: "#D53A35", U: "#D53A35" } as Record<string, string>)[c] ?? "#666";
  if ("DE".includes(c)) return "#D53A35";
  if ("KRH".includes(c)) return "#2F6FD1";
  if ("STYCGNQ".includes(c)) return "#2E9E44";
  if ("AVLIPWFM".includes(c)) return "#222B33";
  return "#888";
}

/**
 * Logo from sequences of one length (gaps "-" or "." allowed).
 * Small-sample correction (Schneider et al. 1986, the approximate form WebLogo uses): (s - 1) / (2 ln 2 n).
 */
export function buildLogo(seqs: string[], kind?: "dna" | "protein"): Logo {
  if (!seqs.length) throw new Error("No sequences.");
  const len = seqs[0].length;
  if (seqs.some((s) => s.length !== len)) throw new Error("The sequences are not all the same length. Align them first (Multiple align), or use regions of the same size.");
  const clean = seqs.map((s) => s.toUpperCase().replace(/U/g, "T"));
  const letters = clean.join("").replace(/[-.]/g, "");
  const k: "dna" | "protein" = kind ?? (/^[ACGTN]*$/.test(letters.slice(0, 5000)) ? "dna" : "protein");
  const alpha = k === "dna" ? DNA : AA;
  const s = alpha.length;
  const max = Math.log2(s);
  const columns: LogoColumn[] = [];
  for (let i = 0; i < len; i++) {
    const counts: Record<string, number> = {};
    let n = 0;
    for (const q of clean) {
      const c = q[i];
      if (!alpha.includes(c)) continue;
      counts[c] = (counts[c] || 0) + 1;
      n++;
    }
    let h = 0;
    const list = Object.entries(counts).map(([c, x]) => {
      const p = x / n;
      h -= p * Math.log2(p);
      return { c, p };
    });
    const correction = n ? (s - 1) / (2 * Math.LN2 * n) : 0;
    const bits = n ? Math.max(0, max - (h + correction)) : 0;
    list.sort((a, b) => a.p - b.p || (a.c < b.c ? 1 : -1));
    columns.push({ letters: list, bits, n });
  }
  return { columns, kind: k, max, sequences: seqs.length };
}

/** Position numbers skip 0, as is usual for regions before a start codon: ..., -2, -1, 1, 2, ... */
export function positionNumber(first: number, i: number): number {
  const pos = first + i;
  return first < 0 && pos >= 0 ? pos + 1 : pos;
}

const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

/**
 * The logo as SVG. Letters are drawn as text stretched to their height, so it stays sharp at any size.
 * `first` is the number of the first position (for example -20 for a region before a start codon).
 */
export function logoSvg(logo: Logo, opts: { first?: number; mode?: "bits" | "share"; colWidth?: number; height?: number; print?: boolean; title?: string } = {}): { svg: string; width: number; height: number } {
  const first = opts.first ?? 1;
  const mode = opts.mode ?? "bits";
  const cw = opts.colWidth ?? (logo.kind === "dna" ? 26 : 20);
  const H = opts.height ?? 200;
  const pad = { l: 44, r: 10, t: opts.title ? 28 : 12, b: 34 };
  const plotH = H - pad.t - pad.b;
  const width = pad.l + pad.r + cw * logo.columns.length;
  const top = mode === "bits" ? logo.max : 1;
  const ink = opts.print ? "#111" : "currentColor";
  let s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${H}" width="${width}" height="${H}" font-family="Segoe UI, Arial, sans-serif">`;
  if (opts.print) s += `<rect width="${width}" height="${H}" fill="#fff"/>`;
  if (opts.title) s += `<text x="${pad.l}" y="18" font-size="13" font-weight="600" fill="${ink}">${esc(opts.title)}</text>`;
  // Axis and ticks.
  const ticks = mode === "bits" ? [0, 1, 2, 3, 4].filter((t) => t <= top) : [0, 0.5, 1];
  for (const t of ticks) {
    const y = pad.t + plotH * (1 - t / top);
    s += `<line x1="${pad.l - 4}" x2="${pad.l}" y1="${y}" y2="${y}" stroke="${ink}"/><text x="${pad.l - 7}" y="${y + 4}" font-size="11" text-anchor="end" fill="${ink}">${mode === "bits" ? t : `${t * 100}%`}</text>`;
  }
  s += `<line x1="${pad.l}" x2="${pad.l}" y1="${pad.t}" y2="${pad.t + plotH}" stroke="${ink}"/>`;
  s += `<text transform="translate(12 ${pad.t + plotH / 2}) rotate(-90)" font-size="11" text-anchor="middle" fill="${ink}">${mode === "bits" ? "bits" : "share"}</text>`;
  const every = logo.columns.length > 60 ? 10 : logo.columns.length > 25 ? 5 : 1;
  logo.columns.forEach((col, i) => {
    const x = pad.l + i * cw;
    const stack = mode === "bits" ? col.bits : 1;
    let y = pad.t + plotH;
    for (const { c, p } of col.letters) {
      const h = (plotH * stack * p) / top;
      if (h < 0.4) continue;
      // Cap-height of a bold sans letter is about 0.72 of the font size: scale the letter to fill h.
      const sy = h / 72;
      s += `<text x="${x + cw / 2}" y="0" font-size="100" font-weight="700" text-anchor="middle" fill="${letterColor(c, logo.kind)}" transform="translate(0 ${y}) scale(1 ${sy.toFixed(4)}) translate(0 0)" textLength="${cw - 2}" lengthAdjust="spacingAndGlyphs">${c}</text>`;
      y -= h;
    }
    const pos = positionNumber(first, i);
    if (i % every === 0 || pos === 1) s += `<text x="${x + cw / 2}" y="${pad.t + plotH + 15}" font-size="10.5" text-anchor="middle" fill="${ink}">${pos}</text>`;
  });
  s += `<text x="${pad.l + (width - pad.l) / 2}" y="${H - 4}" font-size="11" text-anchor="middle" fill="${ink}">Position</text></svg>`;
  return { svg: s, width, height: H };
}
