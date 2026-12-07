/**
 * Signal peptides and membrane spans from Phobius (Käll, Krogh and Sonnhammer 2004), run at EBI.
 * Phobius predicts both at once, so a signal peptide is not mistaken for a membrane helix.
 */
import { esc, residueTicks, type ChartColors } from "./charts.ts";

export type Region = { start: number; end: number; kind: "signal" | "membrane" | "inside" | "outside" };

export type Topology = {
  id: string;
  length: number;
  signal: { start: number; end: number; n?: [number, number]; h?: [number, number]; c?: [number, number] } | null;
  regions: Region[];
  helices: number;
};

/** Phobius "long" output: one block per protein, FT lines, ending with //. */
export function parsePhobius(text: string): Topology[] {
  const out: Topology[] = [];
  for (const block of text.split(/^\/\/\s*$/m)) {
    const id = block.match(/^ID\s+(\S+)/m)?.[1];
    if (!id) continue;
    const t: Topology = { id, length: 0, signal: null, regions: [], helices: 0 };
    for (const line of block.split("\n")) {
      const m = line.match(/^FT\s+(\S+)\s+(\d+)\s+(\d+)\s*(.*)$/);
      if (!m) continue;
      const [, key, a, b, rest] = m;
      const start = Number(a);
      const end = Number(b);
      const note = rest.trim().replace(/\.$/, "").toUpperCase();
      t.length = Math.max(t.length, end);
      if (key === "SIGNAL") {
        t.signal = { ...(t.signal || {}), start, end };
        t.regions.push({ start, end, kind: "signal" });
      } else if (key === "TRANSMEM") {
        t.helices++;
        t.regions.push({ start, end, kind: "membrane" });
      } else if (key === "DOMAIN") {
        if (note === "N-REGION" || note === "H-REGION" || note === "C-REGION") {
          t.signal = t.signal || { start, end };
          const k = note[0].toLowerCase() as "n" | "h" | "c";
          t.signal[k] = [start, end];
        } else if (note === "CYTOPLASMIC") t.regions.push({ start, end, kind: "inside" });
        else if (note === "NON CYTOPLASMIC") t.regions.push({ start, end, kind: "outside" });
      }
    }
    t.regions.sort((x, y) => x.start - y.start);
    out.push(t);
  }
  return out;
}

/** A short sentence about one protein. */
export function describe(t: Topology): string {
  const parts: string[] = [];
  parts.push(t.signal ? `Signal peptide at 1-${t.signal.end}, cut after residue ${t.signal.end}.` : "No signal peptide.");
  if (t.helices) {
    const nIn = t.regions.find((r) => r.kind === "inside" || r.kind === "outside");
    parts.push(`${t.helices} membrane ${t.helices === 1 ? "helix" : "helices"}, so a membrane protein.`);
    if (nIn) parts.push(`The first part after ${t.signal ? "the signal peptide" : "the start"} is ${nIn.kind === "inside" ? "inside the cell" : "outside the cell"}.`);
  } else parts.push(t.signal ? "No membrane helices, so probably secreted or in an organelle." : "No membrane helices.");
  return parts.join(" ");
}

export const TOPO_COLORS = { signal: "#C9820A", membrane: "#0E7C74", inside: "#3B82C4", outside: "#D0533F" };

/**
 * The topology picture: a ruler, then the protein as a line drawn above the membrane band
 * outside the cell and below it inside, with helices crossing the band and the signal peptide as a bar.
 */
export function topologySvg(t: Topology, width: number, c: ChartColors, title = ""): { svg: string; height: number } {
  const pad = { l: 12, r: 16 };
  const L = Math.max(1, t.length);
  const x = (p: number) => pad.l + ((p - 1) / Math.max(1, L - 1)) * (width - pad.l - pad.r);
  const parts: string[] = [];
  // Rows from the top: signal peptide label, outside line, membrane band, inside line, ruler, colour key.
  const top = 56;
  const bottom = 86;
  const yOut = top - 12;
  const yIn = bottom + 12;
  const rulerY = yIn + 14;
  const ticks = residueTicks(L, Math.max(3, Math.floor(width / 110)));
  ticks.forEach((v, i) => {
    const xx = x(v);
    const anchor = i === 0 ? "start" : i === ticks.length - 1 && xx > width - pad.r - 24 ? "end" : "middle";
    parts.push(`<line x1="${xx.toFixed(1)}" x2="${xx.toFixed(1)}" y1="${rulerY}" y2="${rulerY + 5}" stroke="${c.muted}"/>`);
    parts.push(`<text x="${xx.toFixed(1)}" y="${rulerY + 18}" text-anchor="${anchor}" font-size="11" fill="${c.muted}">${v}</text>`);
  });
  parts.push(`<rect x="${pad.l}" y="${top}" width="${width - pad.l - pad.r}" height="${bottom - top}" fill="${c.grid}" opacity="0.7"/>`);
  for (const r of t.regions) {
    const a = x(r.start);
    const b = Math.max(a + 2, x(r.end));
    if (r.kind === "outside") parts.push(`<line x1="${a.toFixed(1)}" x2="${b.toFixed(1)}" y1="${yOut}" y2="${yOut}" stroke="${TOPO_COLORS.outside}" stroke-width="3" stroke-linecap="round"/>`);
    else if (r.kind === "inside") parts.push(`<line x1="${a.toFixed(1)}" x2="${b.toFixed(1)}" y1="${yIn}" y2="${yIn}" stroke="${TOPO_COLORS.inside}" stroke-width="3" stroke-linecap="round"/>`);
    else if (r.kind === "membrane") {
      parts.push(`<rect x="${a.toFixed(1)}" y="${yOut}" width="${(b - a).toFixed(1)}" height="${yIn - yOut}" rx="3" fill="${TOPO_COLORS.membrane}"><title>Membrane helix ${r.start}-${r.end}</title></rect>`);
    } else if (r.kind === "signal") {
      parts.push(`<rect x="${a.toFixed(1)}" y="${yOut - 6}" width="${(b - a).toFixed(1)}" height="12" rx="3" fill="${TOPO_COLORS.signal}"><title>Signal peptide ${r.start}-${r.end}</title></rect>`);
      const label = `Signal peptide ${r.start}-${r.end}`;
      const lx = Math.max(pad.l, Math.min(a, width - pad.r - label.length * 6.4));
      parts.push(`<text x="${lx.toFixed(1)}" y="${yOut - 14}" font-size="11" fill="${c.ink}">${label}</text>`);
    }
  }
  // Colour key, wrapped to the width, so a saved picture explains itself.
  const keys: [string, string][] = [
    [TOPO_COLORS.signal, "Signal peptide"],
    [TOPO_COLORS.membrane, "Membrane helix"],
    [TOPO_COLORS.outside, "Outside the cell"],
    [TOPO_COLORS.inside, "Inside the cell"],
  ];
  let kx = pad.l;
  let ky = rulerY + 40;
  for (const [col, label] of keys) {
    const w = 18 + label.length * 6.4 + 16;
    if (kx + w > width - pad.r && kx > pad.l) {
      kx = pad.l;
      ky += 18;
    }
    parts.push(`<rect x="${kx}" y="${ky - 9}" width="12" height="10" rx="2" fill="${col}"/>`);
    parts.push(`<text x="${kx + 18}" y="${ky}" font-size="11" fill="${c.muted}">${label}</text>`);
    kx += w;
  }
  // Join neighbouring regions so the chain reads as one line.
  for (let i = 0; i + 1 < t.regions.length; i++) {
    const r = t.regions[i];
    const n = t.regions[i + 1];
    const side = (q: Region) => (q.kind === "inside" ? yIn : yOut);
    if (r.kind === "membrane" || n.kind === "membrane" || r.kind === "signal" || n.kind === "signal") continue;
    if (side(r) !== side(n)) parts.push(`<line x1="${x(r.end).toFixed(1)}" x2="${x(n.start).toFixed(1)}" y1="${side(r)}" y2="${side(n)}" stroke="${c.muted}" stroke-width="1.5"/>`);
  }
  const height = ky + 10;
  const bg = c.bg ? `<rect width="${width}" height="${height}" fill="${c.bg}"/>` : "";
  return {
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" font-family="Segoe UI, Roboto, Helvetica, Arial, sans-serif">${title ? `<title>${esc(title)}</title>` : ""}${bg}${parts.join("")}</svg>`,
    height,
  };
}

export function topologyTsv(list: Topology[]): string {
  const rows = [["protein", "length", "signal_peptide", "membrane_helices", "helix_positions", "regions"]];
  for (const t of list)
    rows.push([
      t.id,
      String(t.length),
      t.signal ? `1-${t.signal.end}` : "",
      String(t.helices),
      t.regions.filter((r) => r.kind === "membrane").map((r) => `${r.start}-${r.end}`).join(" "),
      t.regions.map((r) => `${r.kind}:${r.start}-${r.end}`).join(" "),
    ]);
  return rows.map((r) => r.join("\t")).join("\n") + "\n";
}

export function topologyGff(list: Topology[]): string {
  const lines = ["##gff-version 3"];
  const term: Record<Region["kind"], string> = { signal: "signal_peptide", membrane: "transmembrane_helix", inside: "cytoplasmic_polypeptide_region", outside: "non_cytoplasmic_polypeptide_region" };
  for (const t of list) {
    lines.push(`##sequence-region ${t.id} 1 ${t.length}`);
    for (const r of t.regions) lines.push([t.id, "Phobius", term[r.kind], r.start, r.end, ".", ".", ".", `ID=${t.id}_${r.kind}_${r.start}`].join("\t"));
  }
  return lines.join("\n") + "\n";
}
