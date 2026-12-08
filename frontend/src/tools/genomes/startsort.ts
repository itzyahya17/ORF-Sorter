/**
 * ORF Sorter in BioLoom: sort a genome's genes by start codon (ATG against GTG, TTG and others).
 * Pure functions (no DOM), used by the genomes worker and the unit tests.
 * Same rules as ORF Sorter's own core (core/analysis.py): the start codon is the first three
 * bases of the gene on its own strand, genes cut by a sequence end have no known start.
 */
import { reverseComplement, type SeqRecord } from "../sequences/dna.ts";
import { genesFromGff, type CGene } from "./compare.ts";

export const START_GROUPS = ["ATG", "GTG", "TTG", "Other"] as const;
export type StartGroup = (typeof START_GROUPS)[number];
export const STOPS = ["TAA", "TAG", "TGA"] as const;

/** How many bases before the start codon are kept, for sequence logos of the ribosome binding site. */
export const UPSTREAM = 20;

export type SortedGene = {
  id: string;
  name: string;
  product: string;
  seqid: string;
  start: number;
  end: number;
  strand: "+" | "-";
  startCodon: string;
  group: StartGroup | "Unknown";
  stopCodon: string;
  length: number;
  gc: number;
  /** UPSTREAM bases before the start codon, then the start codon itself, on the gene's strand. Empty near an edge. */
  upstream: string;
  protein: string;
};

export type GroupStats = { genes: number; meanLength: number; medianLength: number; gc: number; stops: Record<string, number> };

export type SortResult = {
  genes: SortedGene[];
  counts: Record<StartGroup | "Unknown", number>;
  standard: GroupStats;
  alternative: GroupStats;
  /** Gene lengths in bins of 300 bp (last bin is 3,000 bp and longer), for ATG and alternative starts. */
  lengthBins: { from: number; atg: number; alt: number }[];
  source: "prodigal" | "file";
  total: number;
  names: string[];
  lengths: Record<string, number>;
};

export function groupOf(codon: string, partial = false): StartGroup | "Unknown" {
  if (partial || codon.length !== 3) return "Unknown";
  return codon === "ATG" || codon === "GTG" || codon === "TTG" ? codon : "Other";
}

/**
 * Genes from a GeneMark list file (.lst): lines like "  1   +    337   2799   2463 1".
 * Positions marked with < or > run off the sequence end. The first record gets the genes
 * unless a "FASTA definition line" or "Sequence:" header names another.
 */
export function gffFromLst(lst: string, records: SeqRecord[]): string {
  const ids = new Set(records.map((r) => r.id));
  let seqid = records[0]?.id ?? "seq";
  const out: string[] = ["##gff-version 3"];
  let n = 0;
  for (const line of lst.split(/\r?\n/)) {
    const head = line.match(/^\s*(?:FASTA definition line|Sequence(?: file)?):\s*>?(\S+)/i);
    if (head) {
      if (ids.has(head[1])) seqid = head[1];
      continue;
    }
    const m = line.match(/^\s*(\d+)\s+([+-])\s+(<?)(\d+)\s+(>?)(\d+)\s+(\d+)/);
    if (!m) continue;
    const cut = m[3] === "<" || m[5] === ">";
    out.push([seqid, "GeneMark", "CDS", m[4], m[6], ".", m[2], "0", `ID=gene_${m[1]};${cut ? "partial=true" : ""}`].join("\t"));
    n++;
  }
  return n ? out.join("\n") + "\n" : "";
}

/** True when the text looks like a GeneMark list rather than GFF3. */
export function looksLikeLst(text: string): boolean {
  const lines = text.split(/\r?\n/).filter((l) => l.trim() && !l.startsWith("#"));
  const tabbed = lines.slice(0, 50).filter((l) => l.split("\t").length >= 9).length;
  const listed = lines.slice(0, 400).filter((l) => /^\s*\d+\s+[+-]\s+<?\d+\s+>?\d+\s+\d+/.test(l)).length;
  return listed > tabbed;
}

function gcOf(s: string): number {
  let gc = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c === 71 || c === 67) gc++;
  }
  return s.length ? gc / s.length : 0;
}

function stats(list: SortedGene[]): GroupStats {
  const lens = list.map((g) => g.length).sort((a, b) => a - b);
  const stops: Record<string, number> = { TAA: 0, TAG: 0, TGA: 0 };
  let gcSum = 0;
  for (const g of list) {
    if (g.stopCodon in stops) stops[g.stopCodon]++;
    gcSum += g.gc * g.length;
  }
  const total = lens.reduce((a, b) => a + b, 0);
  const mid = lens.length >> 1;
  return {
    genes: list.length,
    meanLength: list.length ? total / list.length : 0,
    medianLength: !lens.length ? 0 : lens.length % 2 ? lens[mid] : (lens[mid - 1] + lens[mid]) / 2,
    gc: total ? gcSum / total : 0,
    stops,
  };
}

/** Adds stop codon, length, GC and the upstream region to each gene, then counts the groups. */
export function sortGenes(genes: CGene[], records: SeqRecord[], source: "prodigal" | "file"): SortResult {
  const recs = new Map(records.map((r) => [r.id, r]));
  const out: SortedGene[] = [];
  for (const g of genes) {
    const rec = recs.get(g.seqid);
    if (!rec) continue;
    let nt = rec.seq.slice(g.start - 1, g.end).toUpperCase();
    let up = "";
    if (g.strand === "+") {
      if (g.start - 1 >= UPSTREAM) up = rec.seq.slice(g.start - 1 - UPSTREAM, g.start + 2);
    } else {
      nt = reverseComplement(nt);
      if (g.end + UPSTREAM <= rec.seq.length) up = reverseComplement(rec.seq.slice(g.end - 3, g.end + UPSTREAM));
    }
    const startCodon = g.partial ? "" : nt.slice(0, 3);
    out.push({
      id: g.id,
      name: g.name,
      product: g.product,
      seqid: g.seqid,
      start: g.start,
      end: g.end,
      strand: g.strand,
      startCodon,
      group: groupOf(startCodon, g.partial),
      stopCodon: nt.slice(-3),
      length: nt.length,
      gc: gcOf(nt),
      upstream: g.partial ? "" : up.toUpperCase(),
      protein: g.protein,
    });
  }
  const counts = { ATG: 0, GTG: 0, TTG: 0, Other: 0, Unknown: 0 } as Record<StartGroup | "Unknown", number>;
  for (const g of out) counts[g.group]++;
  const atg = out.filter((g) => g.group === "ATG");
  const alt = out.filter((g) => g.group === "GTG" || g.group === "TTG" || g.group === "Other");
  const bins = Array.from({ length: 11 }, (_, i) => ({ from: i * 300, atg: 0, alt: 0 }));
  const bin = (len: number) => Math.min(10, Math.floor(len / 300));
  for (const g of atg) bins[bin(g.length)].atg++;
  for (const g of alt) bins[bin(g.length)].alt++;
  return { genes: out, counts, standard: stats(atg), alternative: stats(alt), lengthBins: bins, source, total: records.reduce((a, r) => a + r.seq.length, 0), names: records.map((r) => r.id), lengths: Object.fromEntries(records.map((r) => [r.id, r.seq.length])) };
}

/** Genes from a gene file (GFF3 or GeneMark list) for these sequences. */
export function genesFromFile(file: string, records: SeqRecord[], table = 11): CGene[] {
  const gff = looksLikeLst(file) ? gffFromLst(file, records) : file;
  return genesFromGff(gff, records, 0, table);
}

/** The genes as GFF3, so the next ORF Sorter tool reads the same genes without running Prodigal again. */
export function sortedGff(r: SortResult): string {
  const lines = ["##gff-version 3"];
  for (const g of r.genes) {
    const a = [`ID=${g.id}`, g.name ? `gene=${g.name}` : "", g.product ? `product=${encodeURIComponent(g.product)}` : "", g.group === "Unknown" ? "partial=true" : ""].filter(Boolean).join(";");
    lines.push([g.seqid, r.source === "prodigal" ? "Prodigal" : "file", "CDS", g.start, g.end, ".", g.strand, "0", a].join("\t"));
  }
  return lines.join("\n") + "\n";
}

/** Upstream regions (for a sequence logo) of the given genes, as FASTA. */
export function upstreamFasta(genes: SortedGene[]): string {
  return genes.filter((g) => g.upstream.length === UPSTREAM + 3).map((g) => `>${g.id}_${g.startCodon}\n${g.upstream}\n`).join("");
}
