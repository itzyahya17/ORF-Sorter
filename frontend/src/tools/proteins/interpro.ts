/**
 * Domains and families from InterPro: the InterPro API for UniProt proteins (instant), and the
 * InterProScan results EBI sends for any sequence. Both become the same list of matches, drawn
 * as a domain map along the sequence.
 */
import { esc, residueTicks, type ChartColors } from "./charts.ts";

export type Span = { start: number; end: number };

export type Match = {
  /** IPR000971, PF00042, cd08927 ... */
  acc: string;
  name: string;
  /** "interpro" for InterPro entries, otherwise the member database (pfam, cdd, prosite ...). */
  db: string;
  type: FeatureType;
  /** The InterPro entry a member signature belongs to. */
  integrated: string | null;
  spans: Span[];
  url: string;
};

export type FeatureType = "family" | "domain" | "homologous_superfamily" | "repeat" | "site" | "other";

export type DomainReport = {
  id: string;
  title: string;
  length: number;
  entries: Match[];
  members: Match[];
  source: "interpro" | "interproscan";
  version?: string;
};

export const TYPE_INFO: Record<FeatureType, { label: string; color: string; order: number }> = {
  family: { label: "Families", color: "#C9820A", order: 0 },
  domain: { label: "Domains", color: "#0E7C74", order: 1 },
  repeat: { label: "Repeats", color: "#7A5EC8", order: 2 },
  site: { label: "Sites", color: "#D0533F", order: 3 },
  homologous_superfamily: { label: "Homologous superfamilies", color: "#3B82C4", order: 4 },
  other: { label: "Other matches", color: "#7B8794", order: 5 },
};

export const DB_NAMES: Record<string, string> = {
  interpro: "InterPro",
  pfam: "Pfam",
  cdd: "CDD",
  smart: "SMART",
  prosite: "PROSITE patterns",
  profile: "PROSITE profiles",
  prints: "PRINTS",
  panther: "PANTHER",
  cathgene3d: "CATH-Gene3D",
  ssf: "SUPERFAMILY",
  hamap: "HAMAP",
  pirsf: "PIRSF",
  sfld: "SFLD",
  ncbifam: "NCBIfam",
  antifam: "AntiFam",
  funfam: "FunFam",
  pirsr: "PIRSR",
};

export function toType(raw: string | null | undefined): FeatureType {
  const t = String(raw || "").toLowerCase();
  if (t === "family") return "family";
  if (t === "domain") return "domain";
  if (t === "repeat") return "repeat";
  if (t === "homologous_superfamily") return "homologous_superfamily";
  if (t.endsWith("site") || t === "ptm") return "site";
  return "other";
}

/** InterProScan's library names to the InterPro API's database names. */
const LIBRARY: Record<string, string> = {
  PFAM: "pfam",
  CDD: "cdd",
  SMART: "smart",
  PROSITE_PATTERNS: "prosite",
  PROSITE_PROFILES: "profile",
  PRINTS: "prints",
  PANTHER: "panther",
  GENE3D: "cathgene3d",
  SUPERFAMILY: "ssf",
  HAMAP: "hamap",
  PIRSF: "pirsf",
  SFLD: "sfld",
  NCBIFAM: "ncbifam",
  TIGRFAM: "ncbifam",
  ANTIFAM: "antifam",
  FUNFAM: "funfam",
  PIRSR: "pirsr",
  COILS: "coils",
  MOBIDB_LITE: "mobidblite",
};

export function entryUrl(db: string, acc: string): string {
  return `https://www.ebi.ac.uk/interpro/entry/${encodeURIComponent(db)}/${encodeURIComponent(acc)}/`;
}

/** Joins spans that touch or overlap, sorted by start. */
export function mergeSpans(spans: Span[]): Span[] {
  const s = [...spans].sort((a, b) => a.start - b.start);
  const out: Span[] = [];
  for (const x of s) {
    const last = out[out.length - 1];
    if (last && x.start <= last.end + 1) last.end = Math.max(last.end, x.end);
    else out.push({ ...x });
  }
  return out;
}

function byPosition(a: Match, b: Match): number {
  return TYPE_INFO[a.type].order - TYPE_INFO[b.type].order || a.spans[0].start - b.spans[0].start || a.acc.localeCompare(b.acc);
}

/** One page (or all pages joined) of /interpro/api/entry/all/protein/uniprot/ACC. */
export function parseInterproApi(pages: any[]): { entries: Match[]; members: Match[]; length: number } {
  const entries: Match[] = [];
  const members: Match[] = [];
  let length = 0;
  for (const page of pages) {
    for (const r of page?.results || []) {
      const m = r.metadata || {};
      const prot = (r.proteins || [])[0] || {};
      length = Math.max(length, Number(prot.protein_length) || 0);
      const spans: Span[] = [];
      for (const loc of prot.entry_protein_locations || []) for (const f of loc.fragments || []) spans.push({ start: Number(f.start), end: Number(f.end) });
      if (!spans.length) continue;
      const db = String(m.source_database || "").toLowerCase();
      const match: Match = {
        acc: String(m.accession),
        name: String(m.name || m.accession),
        db,
        type: toType(m.type),
        integrated: m.integrated ? String(m.integrated) : null,
        spans: db === "interpro" ? mergeSpans(spans) : spans.sort((a, b) => a.start - b.start),
        url: entryUrl(db, String(m.accession)),
      };
      (db === "interpro" ? entries : members).push(match);
    }
  }
  return { entries: entries.sort(byPosition), members: members.sort(byPosition), length };
}

/** InterProScan JSON (EBI iprscan5 result type "json"). Entries are built from their member signatures. */
export function parseInterproScan(json: any): { entries: Match[]; members: Match[]; length: number; version?: string } {
  const r = (json?.results || [])[0];
  if (!r) return { entries: [], members: [], length: 0 };
  const length = String(r.sequence || "").length;
  const members: Match[] = [];
  const byEntry = new Map<string, { name: string; type: FeatureType; spans: Span[] }>();
  for (const m of r.matches || []) {
    const sig = m.signature || {};
    const lib = String(sig.signatureLibraryRelease?.library || "").toUpperCase();
    const db = LIBRARY[lib] || lib.toLowerCase();
    const spans: Span[] = (m.locations || []).map((l: any) => ({ start: Number(l.start), end: Number(l.end) }));
    if (!spans.length) continue;
    const entry = sig.entry || null;
    members.push({
      acc: String(sig.accession),
      name: String(sig.description || sig.name || sig.accession),
      db,
      type: toType(sig.type || entry?.type),
      integrated: entry ? String(entry.accession) : null,
      spans: spans.sort((a, b) => a.start - b.start),
      url: entryUrl(db, String(sig.accession)),
    });
    if (entry) {
      const e = byEntry.get(entry.accession) || { name: String(entry.description || entry.name || entry.accession), type: toType(entry.type), spans: [] };
      e.spans.push(...spans);
      byEntry.set(entry.accession, e);
    }
  }
  const entries: Match[] = [...byEntry].map(([acc, e]) => ({
    acc,
    name: e.name,
    db: "interpro",
    type: e.type,
    integrated: null,
    spans: mergeSpans(e.spans),
    url: entryUrl("interpro", acc),
  }));
  return { entries: entries.sort(byPosition), members: members.sort(byPosition), length, version: json["interproscan-version"] };
}

/** Lays matches into lanes so bars on one lane never overlap. */
export function lanes(matches: Match[]): Match[][] {
  const out: { end: number; items: Match[] }[] = [];
  for (const m of [...matches].sort((a, b) => a.spans[0].start - b.spans[0].start)) {
    const start = m.spans[0].start;
    const end = m.spans[m.spans.length - 1].end;
    const lane = out.find((l) => l.end < start);
    if (lane) {
      lane.items.push(m);
      lane.end = end;
    } else out.push({ end, items: [m] });
  }
  return out.map((l) => l.items);
}

export type MapLayout = { width: number; height: number; x: (pos: number) => number; rows: { y: number; match: Match }[] };

/**
 * The domain map: a ruler, then one block per kind of match (families, domains ...), each bar labelled
 * inside when the name fits. Returns the SVG and where each bar is, for clicks and tests.
 */
export function domainMapSvg(
  length: number,
  matches: Match[],
  width: number,
  c: ChartColors,
  title = "",
): { svg: string; height: number; bars: { match: Match; x0: number; x1: number; y: number }[] } {
  const font = 12;
  const charW = font * 0.6;
  const pad = { l: 12, r: 16 };
  const x = (pos: number) => pad.l + ((pos - 1) / Math.max(1, length - 1)) * (width - pad.l - pad.r);
  const parts: string[] = [];
  const bars: { match: Match; x0: number; x1: number; y: number }[] = [];
  let y = 8;
  // Ruler.
  parts.push(`<rect x="${pad.l}" y="${y + 10}" width="${width - pad.l - pad.r}" height="8" rx="4" fill="${c.grid}"/>`);
  const ticks = residueTicks(length, Math.max(3, Math.floor(width / 110)));
  ticks.forEach((v, i) => {
    const xx = x(v);
    const anchor = i === 0 ? "start" : i === ticks.length - 1 && xx > width - pad.r - 24 ? "end" : "middle";
    parts.push(`<line x1="${xx.toFixed(1)}" x2="${xx.toFixed(1)}" y1="${y + 18}" y2="${y + 23}" stroke="${c.muted}"/>`);
    parts.push(`<text x="${xx.toFixed(1)}" y="${y + 36}" text-anchor="${anchor}" font-size="11" fill="${c.muted}">${v}</text>`);
  });
  y += 48;
  const groups = (Object.keys(TYPE_INFO) as FeatureType[])
    .map((t) => ({ t, items: matches.filter((m) => m.type === t) }))
    .filter((g) => g.items.length);
  const barH = 20;
  for (const g of groups) {
    const info = TYPE_INFO[g.t];
    parts.push(`<text x="${pad.l}" y="${y + 12}" font-size="12" font-weight="600" fill="${c.ink}">${esc(info.label)}</text>`);
    y += 20;
    for (const lane of lanes(g.items)) {
      for (const m of lane) {
        const first = m.spans[0].start;
        const last = m.spans[m.spans.length - 1].end;
        const x0 = x(first);
        const x1 = Math.max(x0 + 3, x(last));
        // A thin line joins the pieces of a split match.
        if (m.spans.length > 1) parts.push(`<line x1="${x0.toFixed(1)}" x2="${x1.toFixed(1)}" y1="${y + barH / 2}" y2="${y + barH / 2}" stroke="${info.color}" stroke-width="1.5"/>`);
        for (const s of m.spans) {
          const a = x(s.start);
          const b = Math.max(a + 3, x(s.end));
          parts.push(`<rect x="${a.toFixed(1)}" y="${y}" width="${(b - a).toFixed(1)}" height="${barH}" rx="4" fill="${info.color}"><title>${esc(`${m.name} (${m.acc}): ${m.spans.map((q) => `${q.start}-${q.end}`).join(", ")}`)}</title></rect>`);
        }
        // Label inside the bar if it fits, shortened if needed, left out if the bar is tiny.
        // Split matches are labelled inside their first piece only, so the text never crosses a gap.
        const labelEnd = m.spans.length > 1 ? Math.max(x0 + 3, x(m.spans[0].end)) : x1;
        const room = labelEnd - x0 - 10;
        if (room > charW * 4) {
          let label = m.name;
          const fit = Math.floor(room / charW);
          if (label.length > fit) label = label.slice(0, Math.max(3, fit - 1)) + "…";
          parts.push(`<text x="${(x0 + 5).toFixed(1)}" y="${y + barH / 2 + 4}" font-size="${font}" fill="#ffffff" pointer-events="none">${esc(label)}</text>`);
        }
        bars.push({ match: m, x0, x1, y });
      }
      y += barH + 6;
    }
    y += 8;
  }
  const height = Math.ceil(y + 4);
  const bg = c.bg ? `<rect width="${width}" height="${height}" fill="${c.bg}"/>` : "";
  const t = title ? `<title>${esc(title)}</title>` : "";
  return {
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" font-family="Segoe UI, Roboto, Helvetica, Arial, sans-serif">${t}${bg}${parts.join("")}</svg>`,
    height,
    bars,
  };
}

export function matchesTsv(r: DomainReport, withMembers: boolean): string {
  const rows = [["accession", "name", "database", "type", "interpro_entry", "start", "end"]];
  for (const m of [...r.entries, ...(withMembers ? r.members : [])])
    for (const s of m.spans) rows.push([m.acc, m.name, DB_NAMES[m.db] || m.db, TYPE_INFO[m.type].label, m.integrated || "", String(s.start), String(s.end)]);
  return rows.map((r) => r.map((v) => v.replace(/[\t\n]/g, " ")).join("\t")).join("\n") + "\n";
}

/** GFF3, so the matches open in genome browsers and other tools. */
export function matchesGff(r: DomainReport, withMembers: boolean): string {
  const seqid = r.id.replace(/[^\w.|-]/g, "_");
  const lines = ["##gff-version 3", `##sequence-region ${seqid} 1 ${r.length}`];
  for (const m of [...r.entries, ...(withMembers ? r.members : [])])
    for (const s of m.spans) {
      const name = encodeURIComponent(m.name).replace(/%20/g, " ");
      lines.push([seqid, DB_NAMES[m.db] || m.db, "protein_match", s.start, s.end, ".", ".", ".", `ID=${m.acc}_${s.start};Name=${m.acc};Note=${name}${m.integrated ? `;Dbxref=InterPro:${m.integrated}` : ""}`].join("\t"));
    }
  return lines.join("\n") + "\n";
}

export class InterproError extends Error {}

const API = "https://www.ebi.ac.uk/interpro/api";

async function getJson(url: string, signal: AbortSignal): Promise<any | null> {
  let res: Response;
  try {
    res = await fetch(url, { signal, headers: { Accept: "application/json" } });
  } catch (e) {
    if (signal.aborted) throw e;
    throw new InterproError("InterPro did not answer. Check your connection and try again.");
  }
  // InterPro answers 204 when a protein has no matches.
  if (res.status === 204) return null;
  if (res.status === 404) throw new InterproError("InterPro does not know this accession.");
  if (!res.ok) throw new InterproError(`InterPro answered with an error (${res.status}).`);
  return res.json();
}

/** Everything InterPro has for a UniProt protein, following the API's pages. */
export async function fetchInterpro(acc: string, signal: AbortSignal): Promise<DomainReport> {
  const id = acc.toUpperCase();
  const protein = await getJson(`${API}/protein/uniprot/${encodeURIComponent(id)}`, signal);
  if (!protein) throw new InterproError("InterPro does not know this accession.");
  const meta = protein.metadata || {};
  const pages: any[] = [];
  let url: string | null = `${API}/entry/all/protein/uniprot/${encodeURIComponent(id)}?page_size=200`;
  for (let i = 0; url && i < 20; i++) {
    if (!url.startsWith(`${API}/`)) break;
    const page: any = await getJson(url, signal);
    if (!page) break;
    pages.push(page);
    url = page.next || null;
  }
  const parsed = parseInterproApi(pages);
  const org = meta.source_organism?.scientificName;
  return {
    id,
    title: [meta.name, org].filter(Boolean).join(", ") || id,
    length: Number(meta.length) || parsed.length,
    entries: parsed.entries,
    members: parsed.members,
    source: "interpro",
  };
}
