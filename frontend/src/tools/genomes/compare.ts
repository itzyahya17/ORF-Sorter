/**
 * Compare genomes: shared and unique genes, start codon use, and which parts line up.
 * Pure functions (no DOM), used by the worker and the unit tests. BLAST is passed in, so the
 * same code runs in the browser and in Node (tools/genomes/compare_check.ts).
 *
 * Two genes in different genomes are "the same gene" when their proteins are each other's best
 * match (reciprocal best hit) with enough identity and coverage. Identical proteins are paired
 * at once; only the rest go to BLAST.
 */
import { reverseComplement, translate, type SeqRecord } from "../sequences/dna.ts";

export type CGene = {
  /** Genome number and the gene's place in that genome's list (sorted by position). */
  g: number;
  i: number;
  id: string;
  /** Gene name and product, from an NCBI file; empty for Prodigal genes. */
  name: string;
  product: string;
  seqid: string;
  start: number;
  end: number;
  strand: "+" | "-";
  startCodon: string;
  /** Cut by a sequence end, so the start is not known. */
  partial: boolean;
  protein: string;
};

export type CGenome = {
  name: string;
  /** "prodigal" when the genes were predicted here, "file" when loaded from a GFF3 file. */
  source: "prodigal" | "file";
  names: string[];
  lengths: Record<string, number>;
  total: number;
  genes: CGene[];
};

/** One gene pair between genome a and genome b. */
export type Pair = {
  a: number;
  b: number;
  identity: number;
  coverage: number;
  /**
   * Where the two proteins start against each other, in amino acids: 0 = the same start,
   * > 0 = the gene in genome a starts that much earlier (upstream), < 0 = later.
   */
  shift: number;
  exact: boolean;
};

export type PairSet = { ga: number; gb: number; pairs: Pair[] };

export type CompareOptions = { minIdentity: number; minCoverage: number };
export const DEFAULT_OPTIONS: CompareOptions = { minIdentity: 50, minCoverage: 60 };

/** blastp settings used for the pairs (protein against protein, one direction per genome pair). */
export const BLAST_ARGS = ["-task", "blastp-fast", "-evalue", "1e-5", "-max_hsps", "1", "-max_target_seqs", "50", "-outfmt", "6 qseqid sseqid pident length qlen slen qstart sstart bitscore"];

/* ---------------- Genes ---------------- */

const kv = (s: string) => {
  const out: Record<string, string> = {};
  for (const part of s.split(";")) {
    const eq = part.indexOf("=");
    if (eq > 0) out[part.slice(0, eq).trim()] = decodeURIComponent(part.slice(eq + 1).trim());
  }
  return out;
};

function finish(genes: Omit<CGene, "i">[]): CGene[] {
  const order = [...genes].sort((x, y) => (x.seqid === y.seqid ? x.start - y.start : x.seqid < y.seqid ? -1 : 1));
  return order.map((x, i) => ({ ...x, i }));
}

/** The record a GFF sequence name points at: exact id, or the only record. */
function recordFor(seqid: string, recs: Map<string, SeqRecord>): SeqRecord | undefined {
  return recs.get(seqid) || recs.get(seqid.split(/\s/)[0]) || (recs.size === 1 ? [...recs.values()][0] : undefined);
}

/**
 * Protein-coding genes from a GFF3 file (NCBI RefSeq, Prodigal or similar), translated from the
 * genome. Pseudogenes are left out. A CDS written on several lines is joined.
 */
export function genesFromGff(gff: string, records: SeqRecord[], g: number, table = 11): CGene[] {
  const recs = new Map(records.map((r) => [r.id, r]));
  const parts = new Map<string, { seqid: string; start: number; end: number; strand: "+" | "-"; a: Record<string, string> }>();
  const pseudoGenes = new Set<string>();
  let n = 0;
  for (const line of gff.split("\n")) {
    if (!line || line[0] === "#") continue;
    const p = line.split("\t");
    if (p.length < 9) continue;
    const a = kv(p[8]);
    if (p[2] === "pseudogene" || a.pseudo === "true") pseudoGenes.add(a.ID || "");
    if (p[2] !== "CDS" || a.pseudo === "true" || pseudoGenes.has(a.Parent || "")) continue;
    const start = Number(p[3]);
    const end = Number(p[4]);
    const strand = p[6] === "-" ? "-" : "+";
    const key = `${p[0]}|${a.ID || `cds${++n}`}`;
    const had = parts.get(key);
    if (had) {
      had.start = Math.min(had.start, start);
      had.end = Math.max(had.end, end);
    } else parts.set(key, { seqid: p[0], start, end, strand, a });
  }
  const out: Omit<CGene, "i">[] = [];
  for (const [, c] of parts) {
    const rec = recordFor(c.seqid, recs);
    // A CDS across the origin of a circular genome is written as two far-apart pieces: skip it.
    if (!rec || c.end > rec.seq.length || c.end - c.start > 100_000) continue;
    let nt = rec.seq.slice(c.start - 1, c.end);
    if (c.strand === "-") nt = reverseComplement(nt);
    const partial = c.a.partial === "true" || /^(10|01|11)$/.test(c.a.partial || "") || c.a.start_range !== undefined;
    const protein = translate(nt, table, { startAsM: !partial }).replace(/\*$/, "");
    out.push({
      g,
      id: c.a.locus_tag || c.a.Name || c.a.ID || `${c.seqid}_${c.start}`,
      name: c.a.gene || "",
      product: c.a.product || "",
      seqid: rec.id,
      start: c.start,
      end: c.end,
      strand: c.strand,
      startCodon: nt.slice(0, 3),
      partial,
      protein,
    });
  }
  return finish(out);
}

/** Genes predicted by Prodigal, with its own protein FASTA ("-a"). */
export function genesFromProdigal(
  genes: { seqid: string; start: number; end: number; strand: string; partial: string; startCodon: string; attrs: Record<string, string> }[],
  proteins: string,
  g: number,
): CGene[] {
  const prot = new Map<string, string>();
  for (const block of proteins.split(">").slice(1)) {
    const nl = block.indexOf("\n");
    prot.set(block.slice(0, nl).split(/\s/)[0], block.slice(nl + 1).replace(/\s+/g, "").replace(/\*$/, ""));
  }
  return finish(
    genes.map((x) => ({
      g,
      id: `${x.seqid}_${x.attrs.ID.split("_")[1]}`,
      name: "",
      product: "",
      seqid: x.seqid,
      start: x.start,
      end: x.end,
      strand: x.strand === "-" ? "-" : "+",
      startCodon: x.startCodon === "Edge" ? "" : x.startCodon,
      partial: x.partial !== "00",
      protein: prot.get(`${x.seqid}_${x.attrs.ID.split("_")[1]}`) || "",
    })),
  );
}

/* ---------------- Pairs ---------------- */

/** Identical proteins found once in each genome are paired without BLAST. */
export function exactPairs(a: CGene[], b: CGene[]): { pairs: Pair[]; restA: CGene[]; restB: CGene[] } {
  const count = (list: CGene[]) => {
    const m = new Map<string, CGene[]>();
    for (const x of list) if (x.protein) (m.get(x.protein) || m.set(x.protein, []).get(x.protein)!).push(x);
    return m;
  };
  const ma = count(a);
  const mb = count(b);
  const pairs: Pair[] = [];
  const doneA = new Set<number>();
  const doneB = new Set<number>();
  for (const [seq, xs] of ma) {
    const ys = mb.get(seq);
    if (xs.length === 1 && ys?.length === 1) {
      pairs.push({ a: xs[0].i, b: ys[0].i, identity: 100, coverage: 100, shift: 0, exact: true });
      doneA.add(xs[0].i);
      doneB.add(ys[0].i);
    }
  }
  return { pairs, restA: a.filter((x) => x.protein && !doneA.has(x.i)), restB: b.filter((x) => x.protein && !doneB.has(x.i)) };
}

/** Protein FASTA with short names ("p" and the gene's place), which BLAST keeps as is. */
export function blastFasta(list: CGene[]): string {
  return list.map((x) => `>p${x.i}\n${x.protein.replace(/\*/g, "X")}\n`).join("");
}

type Hit = { q: number; s: number; identity: number; length: number; qlen: number; slen: number; qstart: number; sstart: number; bits: number };

export function parseHits(tsv: string): Hit[] {
  const out: Hit[] = [];
  for (const line of tsv.split("\n")) {
    const p = line.split("\t");
    if (p.length < 9) continue;
    out.push({ q: Number(p[0].slice(1)), s: Number(p[1].slice(1)), identity: Number(p[2]), length: Number(p[3]), qlen: Number(p[4]), slen: Number(p[5]), qstart: Number(p[6]), sstart: Number(p[7]), bits: Number(p[8]) });
  }
  return out;
}

/**
 * Reciprocal best hits from one BLAST table (a against b). The best match of each b gene is read
 * from the same table, since a BLAST score is the same in both directions.
 */
export function bestPairs(hits: Hit[], opt: CompareOptions): Pair[] {
  const bestQ = new Map<number, Hit>();
  const bestS = new Map<number, Hit>();
  for (const h of hits) {
    const q = bestQ.get(h.q);
    if (!q || h.bits > q.bits) bestQ.set(h.q, h);
    const s = bestS.get(h.s);
    if (!s || h.bits > s.bits) bestS.set(h.s, h);
  }
  const out: Pair[] = [];
  for (const [q, h] of bestQ) {
    if (bestS.get(h.s) !== h) continue;
    const coverage = (100 * h.length) / Math.max(h.qlen, h.slen);
    if (h.identity < opt.minIdentity || coverage < opt.minCoverage) continue;
    out.push({ a: q, b: h.s, identity: h.identity, coverage: Math.min(100, coverage), shift: h.qstart - h.sstart, exact: false });
  }
  return out;
}

/* ---------------- Families ---------------- */

export type Family = {
  /** Genes in each genome (index = genome number). */
  genes: number[][];
  present: number;
};

/** Genes linked by any pair become one family; a gene with no pair is a family of its own. */
export function families(genomes: CGenome[], sets: PairSet[]): Family[] {
  const offset: number[] = [];
  let total = 0;
  for (const gn of genomes) {
    offset.push(total);
    total += gn.genes.length;
  }
  const parent = new Int32Array(total).map((_, k) => k);
  const find = (k: number): number => {
    while (parent[k] !== k) k = parent[k] = parent[parent[k]];
    return k;
  };
  for (const set of sets)
    for (const p of set.pairs) {
      const x = find(offset[set.ga] + p.a);
      const y = find(offset[set.gb] + p.b);
      if (x !== y) parent[Math.max(x, y)] = Math.min(x, y);
    }
  const byRoot = new Map<number, Family>();
  genomes.forEach((gn, g) =>
    gn.genes.forEach((_, i) => {
      const r = find(offset[g] + i);
      let f = byRoot.get(r);
      if (!f) byRoot.set(r, (f = { genes: genomes.map(() => []), present: 0 }));
      f.genes[g].push(i);
    }),
  );
  const out = [...byRoot.values()];
  for (const f of out) f.present = f.genes.filter((x) => x.length).length;
  return out;
}

export type FamilySummary = { core: number; shared: number; unique: number[]; inAll: number[] };

export function summarise(fams: Family[], n: number): FamilySummary {
  const unique = new Array(n).fill(0);
  const inAll = new Array(n).fill(0);
  let core = 0;
  let shared = 0;
  for (const f of fams) {
    if (f.present === n) {
      core++;
      f.genes.forEach((x, g) => (inAll[g] += x.length));
    } else if (f.present === 1) f.genes.forEach((x, g) => (unique[g] += x.length));
    else shared++;
  }
  return { core, shared, unique, inAll };
}

/* ---------------- Start codons ---------------- */

export const STARTS = ["ATG", "GTG", "TTG", "Other"];
export const startKey = (c: string) => (c === "ATG" || c === "GTG" || c === "TTG" ? c : "Other");

/** Start codon counts of complete genes (genes cut by a sequence end are left out). */
export function startCounts(genes: CGene[]): Record<string, number> {
  const out: Record<string, number> = { ATG: 0, GTG: 0, TTG: 0, Other: 0 };
  for (const x of genes) if (!x.partial) out[startKey(x.startCodon)]++;
  return out;
}

export type StartMatrix = {
  /** [start codon in a][start codon in b] for genes paired one to one, both complete. */
  m: Record<string, Record<string, number>>;
  pairs: number;
  sameStart: number;
  /** Pairs whose proteins start at different places. */
  moved: number;
};

export function startMatrix(set: PairSet, genomes: CGenome[]): StartMatrix {
  const m: Record<string, Record<string, number>> = {};
  for (const a of STARTS) m[a] = Object.fromEntries(STARTS.map((b) => [b, 0]));
  let pairs = 0;
  let sameStart = 0;
  let moved = 0;
  for (const p of set.pairs) {
    const x = genomes[set.ga].genes[p.a];
    const y = genomes[set.gb].genes[p.b];
    if (x.partial || y.partial) continue;
    pairs++;
    m[startKey(x.startCodon)][startKey(y.startCodon)]++;
    if (p.shift === 0) sameStart++;
    else moved++;
  }
  return { m, pairs, sameStart, moved };
}

/* ---------------- Blocks that line up ---------------- */

export type Block = {
  /** Positions on each genome's own scale (sequences laid end to end in file order). */
  a0: number;
  a1: number;
  b0: number;
  b1: number;
  /** Same direction in both, or turned round. */
  inverted: boolean;
  genes: number;
};

/** Where each sequence starts when a genome's sequences are laid end to end. */
export function offsets(gn: CGenome): Record<string, number> {
  const out: Record<string, number> = {};
  let at = 0;
  for (const n of gn.names) {
    out[n] = at;
    at += gn.lengths[n] || 0;
  }
  return out;
}

/**
 * Runs of paired genes that keep their order in both genomes become one block. A run may skip
 * up to `gap` genes on either side, so a single insertion does not split it.
 */
export function blocks(set: PairSet, genomes: CGenome[], gap = 4): Block[] {
  const A = genomes[set.ga];
  const B = genomes[set.gb];
  const oa = offsets(A);
  const ob = offsets(B);
  const pairs = [...set.pairs].sort((x, y) => x.a - y.a);
  const out: Block[] = [];
  let cur: (Block & { lastA: number; lastB: number; dir: number; flip: boolean }) | null = null;
  const posA = (i: number) => oa[A.genes[i].seqid] + A.genes[i].start;
  const posB = (i: number) => ob[B.genes[i].seqid] + B.genes[i].start;
  const endA = (i: number) => oa[A.genes[i].seqid] + A.genes[i].end;
  const endB = (i: number) => ob[B.genes[i].seqid] + B.genes[i].end;
  const close = () => {
    // A one-gene block has no order to read: it is turned round when the two genes' strands differ.
    if (cur) out.push({ a0: cur.a0, a1: cur.a1, b0: cur.b0, b1: cur.b1, inverted: cur.genes > 1 ? cur.dir < 0 : cur.flip, genes: cur.genes });
    cur = null;
  };
  for (const p of pairs) {
    const sameSeqA = cur && A.genes[cur.lastA].seqid === A.genes[p.a].seqid;
    const sameSeqB = cur && B.genes[cur.lastB].seqid === B.genes[p.b].seqid;
    const da = cur ? p.a - cur.lastA : 0;
    const db = cur ? p.b - cur.lastB : 0;
    const fits = cur && sameSeqA && sameSeqB && da > 0 && da <= gap + 1 && Math.abs(db) <= gap + 1 && db !== 0 && (cur.dir === 0 || Math.sign(db) === cur.dir);
    if (cur && fits) {
      cur.a1 = Math.max(cur.a1, endA(p.a));
      cur.b0 = Math.min(cur.b0, posB(p.b));
      cur.b1 = Math.max(cur.b1, endB(p.b));
      if (cur.dir === 0) cur.dir = Math.sign(db);
      cur.lastA = p.a;
      cur.lastB = p.b;
      cur.genes++;
    } else {
      close();
      cur = { a0: posA(p.a), a1: endA(p.a), b0: posB(p.b), b1: endB(p.b), inverted: false, genes: 1, lastA: p.a, lastB: p.b, dir: 0, flip: A.genes[p.a].strand !== B.genes[p.b].strand };
    }
  }
  close();
  return out;
}

/* ---------------- The whole comparison ---------------- */

export type BlastFn = (query: string, subject: string) => Promise<string>;

/** Pair every two genomes (one BLAST run each), then group the genes into families. */
export async function compareGenomes(genomes: CGenome[], blast: BlastFn, opt: CompareOptions = DEFAULT_OPTIONS, progress?: (done: number, total: number) => void) {
  const sets: PairSet[] = [];
  const jobs: [number, number][] = [];
  for (let a = 0; a < genomes.length; a++) for (let b = a + 1; b < genomes.length; b++) jobs.push([a, b]);
  for (const [k, [ga, gb]] of jobs.entries()) {
    progress?.(k, jobs.length);
    const ex = exactPairs(genomes[ga].genes, genomes[gb].genes);
    let pairs = ex.pairs;
    if (ex.restA.length && ex.restB.length) {
      const hits = parseHits(await blast(blastFasta(ex.restA), blastFasta(ex.restB)));
      pairs = pairs.concat(bestPairs(hits, opt));
    }
    sets.push({ ga, gb, pairs: pairs.sort((x, y) => x.a - y.a) });
  }
  progress?.(jobs.length, jobs.length);
  const fams = families(genomes, sets);
  return { sets, families: fams, summary: summarise(fams, genomes.length) };
}
