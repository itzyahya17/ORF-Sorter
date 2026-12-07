/**
 * Genome features found by the Genomes tools, and readers for each program's output.
 * Positions are 1-based and inclusive, like GFF.
 */

/** Prodigal needs this much sequence to train on one genome; less runs in its short-sequence mode. */
export const MIN_SINGLE = 20_000;
/** Prodigal 2.6.3 reads at most this much sequence. */
export const MAX_SEQ = 32_000_000;

export type FeatureKind = "cds" | "trna" | "tmrna" | "crispr" | "amr";

export type Feature = {
  seqid: string;
  start: number;
  end: number;
  strand: "+" | "-" | ".";
  kind: FeatureKind;
  /** Short name shown on the map, for example "tRNA-Leu (cag)" or "blaTEM-1". */
  label: string;
  source: string;
  /** Extra columns kept for the table and the GFF3 export. */
  attrs: Record<string, string>;
};

export const KIND_INFO: Record<FeatureKind, { name: string; color: string; so: string }> = {
  cds: { name: "Protein-coding gene", color: "#0E7C74", so: "CDS" },
  trna: { name: "tRNA", color: "#C9820A", so: "tRNA" },
  tmrna: { name: "tmRNA", color: "#8A5CC2", so: "tmRNA" },
  crispr: { name: "CRISPR array", color: "#D0533F", so: "repeat_region" },
  amr: { name: "Resistance gene", color: "#B4235A", so: "CDS" },
};

/* ---------------- Prodigal ---------------- */

export type ProdigalModel = { gc: number; table: number; usesSd: boolean; runType: string };

export type ProdigalGene = Feature & {
  partial: string;
  startCodon: string;
  rbsMotif: string;
  conf: number;
  score: number;
};

/** Prodigal's GFF3 ("-f gff"): genes plus the model it trained, per sequence. */
export function parseProdigalGff(text: string): { genes: ProdigalGene[]; models: ProdigalModel[] } {
  const genes: ProdigalGene[] = [];
  const models: ProdigalModel[] = [];
  for (const line of text.split("\n")) {
    if (line.startsWith("# Model Data:")) {
      const a = kv(line.slice(13), ";");
      models.push({ gc: Number(a.gc_cont), table: Number(a.transl_table), usesSd: a.uses_sd === "1", runType: a.run_type || "" });
      continue;
    }
    if (!line || line[0] === "#") continue;
    const p = line.split("\t");
    if (p.length < 9 || p[2] !== "CDS") continue;
    const a = kv(p[8], ";");
    genes.push({
      seqid: p[0],
      start: Number(p[3]),
      end: Number(p[4]),
      strand: p[6] === "-" ? "-" : "+",
      kind: "cds",
      label: a.ID || "",
      source: "Prodigal",
      attrs: a,
      partial: a.partial || "00",
      startCodon: a.start_type || "",
      rbsMotif: a.rbs_motif || "",
      conf: Number(a.conf) || 0,
      score: Number(a.score) || 0,
    });
  }
  return { genes, models };
}

function kv(s: string, sep: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of s.split(sep)) {
    const i = part.indexOf("=");
    if (i > 0) out[part.slice(0, i).trim()] = part.slice(i + 1).trim();
  }
  return out;
}

/** Prodigal marks a gene cut by the sequence end with partial=10 (left) or 01 (right). */
export function fivePrimeCut(g: ProdigalGene): boolean {
  return g.strand === "+" ? g.partial[0] === "1" : g.partial[1] === "1";
}

/* ---------------- ARAGORN ---------------- */

/**
 * ARAGORN batch output ("-w"): a ">name" line, a count line, then one line per gene:
 *   1   tRNA-Leu                c[1234,1318]      35      (cag)
 *   2   tmRNA                   [5000,5363]       90,125  ADKSLNDNLAA**
 */
export function parseAragorn(text: string, names: string[] = []): Feature[] {
  const out: Feature[] = [];
  let seqid = "";
  let n = 0;
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (line.startsWith(">")) {
      seqid = names[n++] || line.slice(1).split(/\s+/)[0];
      continue;
    }
    const m = line.match(/^\d+\s+(\S+)\s+(c?)\[(-?\d+),(\d+)\]\s+(\S+)\s*(.*)$/);
    if (!m) continue;
    const [, type, comp, a, b, loop, rest] = m;
    const tm = type.startsWith("tmRNA");
    const anticodon = !tm ? rest.match(/\(([a-z]{2,4})\)/i)?.[1]?.toLowerCase() || "" : "";
    const attrs: Record<string, string> = {};
    if (anticodon) attrs.anticodon = anticodon;
    if (tm) attrs.tag_peptide = rest.trim();
    else attrs.anticodon_position = loop;
    out.push({
      seqid,
      start: Math.max(1, Number(a)),
      end: Number(b),
      strand: comp ? "-" : "+",
      kind: tm ? "tmrna" : "trna",
      label: tm ? "tmRNA" : `${type}${anticodon ? ` (${anticodon})` : ""}`,
      source: "ARAGORN",
      attrs,
    });
  }
  return out;
}

/* ---------------- PILER-CR ---------------- */

/**
 * PILER-CR's "SUMMARY BY POSITION" table, one row per array, under a ">full name" line:
 *   Array  Sequence  Position  Length  # Copies  Repeat  Spacer  Distance  Consensus
 * The Sequence column is the name cut to 16 characters; Distance is empty for the first array.
 */
export function parsePilercr(text: string, names: string[] = []): Feature[] {
  const out: Feature[] = [];
  const at = text.indexOf("SUMMARY BY POSITION");
  if (at < 0) return out;
  let seqid = "";
  for (const raw of text.slice(at).split("\n")) {
    const head = raw.match(/^>(\S+)/);
    if (head) {
      seqid = names.find((n) => n.startsWith(head[1])) || head[1];
      continue;
    }
    const m = raw.match(/^\s*(\d+)\s+(.+?)\s+(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s+(\d+)(?:\s+\d+)?\s+([ACGTUN-]+)\s*$/i);
    if (!m) continue;
    const [, num, rawName, pos, len, copies, repeat, spacer, consensus] = m;
    const name = rawName.trim().split(/\s+/)[0];
    const start = Number(pos);
    out.push({
      seqid: seqid || names.find((n) => n.startsWith(name)) || name,
      start,
      end: start + Number(len) - 1,
      strand: ".",
      kind: "crispr",
      label: `CRISPR ${num}`,
      source: "PILER-CR",
      attrs: { repeats: copies, repeat_length: repeat, spacer_length: spacer, consensus: consensus.toUpperCase() },
    });
  }
  return out;
}

/* ---------------- AMRFinderPlus ---------------- */

/** The database files under /amr/, written by tools/genomes/build_wasm.py. */
export const AMR_DB_FILES = ["AMRProt.fa.phr", "AMRProt.fa.pin", "AMRProt.fa.pjs", "AMRProt.fa.psq", "fam.tsv", "AMRProt-mutation.tsv", "AMRProt-susceptible.tsv", "version.txt"];

/** AMRFinderPlus "Method" values, in plain words. */
export const AMR_METHODS: Record<string, string> = {
  ALLELEP: "Same as a named allele",
  EXACTP: "Same as the reference",
  BLASTP: "Close match over the full length",
  PARTIALP: "Covers only part of the reference",
  PARTIAL_CONTIG_ENDP: "Partial, cut by a sequence end",
  INTERNAL_STOP: "Stop codon inside the gene",
  POINTP: "Point mutation",
  HMM: "Protein family match",
};

/**
 * The amr_report table, placed on the genome through the Prodigal gene it names.
 * Prodigal names each protein "<sequence>_<n>", where n is the second part of the gene ID.
 */
export function parseAmrReport(text: string, genes: ProdigalGene[]): Feature[] {
  const byProtein = new Map<string, ProdigalGene>();
  for (const g of genes) byProtein.set(`${g.seqid}_${g.attrs.ID?.split("_")[1]}`, g);
  const lines = text.split("\n").filter((l) => l.trim());
  if (!lines.length) return [];
  const head = lines[0].split("\t");
  const col = (name: string) => head.indexOf(name);
  const c = {
    id: col("Protein id"),
    symbol: col("Element symbol"),
    name: col("Element name"),
    type: col("Type"),
    cls: col("Class"),
    sub: col("Subclass"),
    method: col("Method"),
    cov: col("% Coverage of reference"),
    ident: col("% Identity to reference"),
    acc: col("Closest reference accession"),
  };
  const out: Feature[] = [];
  for (const line of lines.slice(1)) {
    const p = line.split("\t");
    const g = byProtein.get(p[c.id]);
    if (!g) continue;
    out.push({
      seqid: g.seqid,
      start: g.start,
      end: g.end,
      strand: g.strand,
      kind: "amr",
      label: p[c.symbol],
      source: "AMRFinderPlus",
      attrs: {
        gene: g.attrs.ID,
        product: p[c.name],
        type: p[c.type],
        class: p[c.cls],
        subclass: p[c.sub],
        method: p[c.method],
        coverage: p[c.cov],
        identity: p[c.ident],
        closest: p[c.acc],
      },
    });
  }
  return out.sort((a, b) => (a.seqid === b.seqid ? a.start - b.start : a.seqid < b.seqid ? -1 : 1));
}

/* ---------------- GFF3 out ---------------- */

const enc = (v: string) => v.replace(/[;=,&\t%]/g, (c) => "%" + c.charCodeAt(0).toString(16).toUpperCase().padStart(2, "0"));

/** One GFF3 file for any mix of features, sorted by sequence and position. */
export function featuresGff(list: Feature[], lengths: Record<string, number> = {}): string {
  const lines = ["##gff-version 3"];
  for (const [id, len] of Object.entries(lengths)) lines.push(`##sequence-region ${id} 1 ${len}`);
  const sorted = [...list].sort((a, b) => (a.seqid === b.seqid ? a.start - b.start : a.seqid < b.seqid ? -1 : 1));
  const counts: Record<string, number> = {};
  for (const f of sorted) {
    const n = (counts[f.kind] = (counts[f.kind] || 0) + 1);
    const attrs: Record<string, string> = { ID: `${f.kind}_${n}`, Name: f.label, ...f.attrs };
    if (f.kind === "cds" && attrs.ID !== undefined && f.attrs.ID) attrs.ID = `cds_${f.attrs.ID}`;
    const col9 = Object.entries(attrs)
      .filter(([, v]) => v !== "")
      .map(([k, v]) => `${k}=${enc(v)}`)
      .join(";");
    const score = (f as ProdigalGene).score ? (f as ProdigalGene).score.toFixed(1) : ".";
    lines.push([f.seqid, f.source, KIND_INFO[f.kind].so, f.start, f.end, score, f.strand, f.kind === "cds" || f.kind === "amr" ? "0" : ".", col9].join("\t"));
  }
  return lines.join("\n") + "\n";
}
