/// <reference lib="webworker" />
import { guessKind, parseSequences, type SeqKind } from "../sequences/dna.ts";
import { AMR_DB_FILES, MAX_SEQ, MIN_SINGLE, parseAmrReport, parseAragorn, parsePilercr, parseProdigalGff, type Feature, type ProdigalGene, type ProdigalModel } from "./features.ts";
import { runProgram } from "./wasm.ts";
import { genesFromFile, sortGenes, type SortResult } from "./startsort.ts";
import { BLAST_ARGS, blocks, compareGenomes, genesFromGff, genesFromProdigal, startCounts, startMatrix, type Block, type CGenome, type Family, type FamilySummary, type PairSet, type StartMatrix } from "./compare.ts";

type Msg = { id: number; op: string; payload: any };
type Progress = (f: number, note?: string) => void;

function summary(text: string) {
  const p = parseSequences(text);
  return {
    records: p.records.map((r) => ({ id: r.id, desc: r.desc, length: r.seq.length })),
    total: p.records.reduce((a, r) => a + r.seq.length, 0),
    kind: guessKind(p.records.slice(0, 5).map((r) => r.seq.slice(0, 20000)).join("")) as SeqKind,
    removed: p.removed,
    format: p.format,
  };
}

/** Plain FASTA with one simple, unique name per record, which every program keeps as is. */
function plainFasta(text: string) {
  const { records } = parseSequences(text);
  const seen = new Set<string>();
  const names: string[] = [];
  const lengths: Record<string, number> = {};
  const parts: string[] = [];
  let total = 0;
  records.forEach((r, i) => {
    let id = r.id.replace(/[^\w.|-]/g, "_").slice(0, 60) || `seq_${i + 1}`;
    while (seen.has(id)) id = `${id}_${i + 1}`;
    seen.add(id);
    names.push(id);
    const seq = r.seq.toUpperCase().replace(/U/g, "T");
    lengths[id] = seq.length;
    total += seq.length;
    parts.push(`>${id}\n${seq.replace(/(.{80})/g, "$1\n")}\n`);
  });
  return { fasta: parts.join(""), names, lengths, total };
}

/** Prodigal's stderr lines, mapped to rough progress. */
function prodigalProgress(progress: Progress, count: number) {
  const steps: [RegExp, number, string][] = [
    [/Reading in the sequence/, 0.04, "Reading the sequence"],
    [/Locating all potential starts/, 0.12, "Finding every start and stop codon"],
    [/Looking for GC bias/, 0.25, "Checking codon position GC"],
    [/Building initial set/, 0.35, "Building a first set of genes"],
    [/Creating coding model/, 0.45, "Training the coding model"],
    [/Examining upstream regions/, 0.55, "Training start codons and binding sites"],
  ];
  return (line: string) => {
    const g = line.match(/Finding genes in sequence #(\d+)/);
    if (g) return progress(0.65 + (0.3 * (Number(g[1]) - 1)) / Math.max(1, count), "Finding genes");
    for (const [re, f, note] of steps) if (re.test(line)) return progress(f, note);
  };
}

/** The AMRFinderPlus database, fetched once per worker from /amr/ (see tools/genomes/build_wasm.py). */
let amrDb: Promise<Record<string, Uint8Array>> | null = null;

function loadAmrDb(progress: Progress): Promise<Record<string, Uint8Array>> {
  if (!amrDb) {
    let got = 0;
    amrDb = Promise.all(
      AMR_DB_FILES.map(async (f) => {
        const r = await fetch(`/amr/${f}`);
        if (!r.ok) throw new Error(`The resistance database could not be downloaded (${f}: ${r.status}).`);
        let data = new Uint8Array(await r.arrayBuffer());
        // A Windows checkout may have turned the text files to CRLF; amr_report expects LF.
        if (!f.startsWith("AMRProt.fa.")) data = new TextEncoder().encode(new TextDecoder().decode(data).replace(/\r\n/g, "\n"));
        progress(++got / AMR_DB_FILES.length, "Downloading the resistance database");
        return [f, data] as const;
      }),
    ).then((list) => Object.fromEntries(list));
    amrDb.catch(() => (amrDb = null));
  }
  return amrDb;
}

/** BLAST the proteins against the AMRFinderPlus database, then let amr_report pick the calls. */
async function findResistance(proteins: string, genes: ProdigalGene[], progress: Progress) {
  progress(0, "Downloading the resistance database");
  const db = await loadAmrDb((f, note) => progress(0.25 * f, note));
  const dbFiles: Record<string, Uint8Array> = {};
  for (const [f, data] of Object.entries(db)) if (f.startsWith("AMRProt.fa.")) dbFiles[`/${f}`] = data;
  progress(0.3, "Comparing proteins with known resistance proteins");
  // The same blastp settings as amrfinder 4.2.7 in protein mode. Proteins keep Prodigal's final "*".
  const b = await runProgram(
    "blastp",
    ["-query", "/q.faa", "-db", "/AMRProt.fa", "-comp_based_stats", "0", "-seg", "no", "-max_target_seqs", "10000", "-dbsize", "10000", "-evalue", "1e-10", "-word_size", "5", "-task", "blastp-fast", "-outfmt", "6 sseqid qseqid sstart send slen qstart qend qlen sseq qseq", "-out", "/hits.tsv"],
    { "/q.faa": proteins, ...dbFiles },
    ["/hits.tsv"],
  );
  if (b.code !== 0 || b.files["/hits.tsv"] === undefined) throw new Error(`BLAST stopped: ${b.log.slice(-2).join(" ") || "no output"}`);
  progress(0.9, "Reading the matches");
  // Without the family models (HMM) and without a species, as listed on the page.
  const r = await runProgram(
    "amr_report",
    ["-fam", "/fam.tsv", "-blastp", "/hits.tsv", "-hmmsearch", "/none", "-hmmdom", "/none", "-organism", "", "-mutation", "/AMRProt-mutation.tsv", "-susceptible", "/AMRProt-susceptible.tsv", "-core", "-coverage_min", "0.5", "-name", ""],
    { "/hits.tsv": b.files["/hits.tsv"], "/none": "", "/fam.tsv": db["fam.tsv"], "/AMRProt-mutation.tsv": db["AMRProt-mutation.tsv"], "/AMRProt-susceptible.tsv": db["AMRProt-susceptible.tsv"] },
    [],
  );
  if (r.code !== 0) throw new Error(`AMRFinderPlus stopped: ${r.log.filter((l) => l.trim()).slice(-2).join(" ")}`);
  const version = new TextDecoder().decode(db["version.txt"]).trim();
  return { report: r.stdout, features: parseAmrReport(r.stdout, genes), version };
}

export type PredictResult = {
  names: string[];
  lengths: Record<string, number>;
  total: number;
  mode: "single" | "meta";
  genes: ProdigalGene[];
  models: ProdigalModel[];
  rnas: Feature[];
  crispr: Feature[];
  amr: Feature[];
  /** AMRFinderPlus's own table, and the database version. */
  amrReport: string;
  amrVersion: string;
  gff: string;
  proteins: string;
  nucleotides: string;
  ran: { genes: boolean; trna: boolean; crispr: boolean; amr: boolean };
};

type PredictInput = { text: string; table: number; meta: boolean; closed: boolean; genes: boolean; trna: boolean; crispr: boolean; amr: boolean };

async function predict(p: PredictInput, progress: Progress): Promise<PredictResult> {
  // Resistance genes are looked for in the predicted proteins.
  if (p.amr) p.genes = true;
  const input = plainFasta(p.text);
  if (!input.total) throw new Error("No DNA sequence found.");
  if (input.total > MAX_SEQ) throw new Error(`This is ${input.total.toLocaleString("en")} bp. Prodigal reads up to 32 million bp at a time.`);
  const mode = p.meta || input.total < MIN_SINGLE ? "meta" : "single";
  const out: PredictResult = { names: input.names, lengths: input.lengths, total: input.total, mode, genes: [], models: [], rnas: [], crispr: [], amr: [], amrReport: "", amrVersion: "", gff: "", proteins: "", nucleotides: "", ran: { genes: p.genes, trna: p.trna, crispr: p.crispr, amr: p.amr } };
  const share = { genes: p.genes ? 0.8 : 0, trna: p.trna ? 0.12 : 0, crispr: p.crispr ? 0.08 : 0, amr: p.amr ? 0.9 : 0 };
  const sum = share.genes + share.trna + share.crispr + share.amr || 1;
  let done = 0;
  const part = (w: number) => (f: number, note?: string) => progress((done + w * f) / sum, note);

  if (p.genes) {
    const args = ["-i", "/in.fa", "-o", "/genes.gff", "-f", "gff", "-a", "/proteins.faa", "-d", "/genes.fna", "-g", String(p.table)];
    if (mode === "meta") args.push("-p", "meta");
    if (p.closed) args.push("-c");
    const r = await runProgram("prodigal", args, { "/in.fa": input.fasta }, ["/genes.gff", "/proteins.faa", "/genes.fna"], prodigalProgress(part(share.genes), input.names.length));
    if (r.code !== 0 || !r.files["/genes.gff"]) throw new Error(r.log.filter((l) => /error/i.test(l)).join(" ") || "Prodigal stopped without finding genes.");
    out.gff = r.files["/genes.gff"];
    out.proteins = r.files["/proteins.faa"] || "";
    out.nucleotides = r.files["/genes.fna"] || "";
    const parsed = parseProdigalGff(out.gff);
    out.genes = parsed.genes;
    out.models = parsed.models;
    done += share.genes;
  }
  if (p.trna) {
    part(share.trna)(0.1, "Finding tRNA and tmRNA genes");
    const r = await runProgram("aragorn", ["-l", `-gc${p.table === 4 ? 4 : 11}`, "-w", "-o", "/out.txt", "/in.fa"], { "/in.fa": input.fasta }, ["/out.txt"]);
    out.rnas = parseAragorn(r.files["/out.txt"] || "", input.names);
    done += share.trna;
  }
  if (p.crispr) {
    part(share.crispr)(0.1, "Finding CRISPR arrays");
    const r = await runProgram("pilercr", ["-in", "/in.fa", "-out", "/out.txt", "-noinfo", "-quiet"], { "/in.fa": input.fasta }, ["/out.txt"]);
    out.crispr = parsePilercr(r.files["/out.txt"] || "", input.names);
    done += share.crispr;
  }
  if (p.amr) {
    const a = await findResistance(out.proteins, out.genes, part(share.amr));
    out.amr = a.features;
    out.amrReport = a.report;
    out.amrVersion = a.version;
    done += share.amr;
  }
  progress(1, "Done");
  return out;
}

export type CompareInput = {
  genomes: { name: string; text: string; gff?: string }[];
  table: number;
  minIdentity: number;
  minCoverage: number;
};

export type CompareResult = {
  genomes: CGenome[];
  sets: PairSet[];
  families: Family[];
  summary: FamilySummary;
  starts: Record<string, number>[];
  /** For each genome pair, in the order of `sets`. */
  matrices: StartMatrix[];
  /** Blocks between each genome and the next one, for the comparison picture. */
  blocks: Block[][];
};

async function compare(p: CompareInput, progress: Progress): Promise<CompareResult> {
  if (p.genomes.length < 2) throw new Error("Add at least two genomes.");
  const genomes: CGenome[] = [];
  const geneShare = 0.45;
  for (const [g, inp] of p.genomes.entries()) {
    const step = (f: number, note?: string) => progress((geneShare * (g + f)) / p.genomes.length, note);
    if (inp.gff) {
      step(0, `Reading the genes of ${inp.name}`);
      const { records } = parseSequences(inp.text);
      if (!records.length) throw new Error(`${inp.name}: no DNA sequence found.`);
      const genes = genesFromGff(inp.gff, records, g, p.table);
      if (!genes.length) throw new Error(`${inp.name}: no protein-coding genes in the gene file match this genome's sequence names.`);
      genomes.push({ name: inp.name, source: "file", names: records.map((r) => r.id), lengths: Object.fromEntries(records.map((r) => [r.id, r.seq.length])), total: records.reduce((a, r) => a + r.seq.length, 0), genes });
    } else {
      const r = await predict({ text: inp.text, table: p.table, meta: false, closed: false, genes: true, trna: false, crispr: false, amr: false }, (f) => step(f, `Finding the genes of ${inp.name}`));
      genomes.push({ name: inp.name, source: "prodigal", names: r.names, lengths: r.lengths, total: r.total, genes: genesFromProdigal(r.genes, r.proteins, g) });
    }
  }
  const blast = async (query: string, subject: string) => {
    const r = await runProgram("blastp", ["-query", "/q.faa", "-subject", "/s.faa", ...BLAST_ARGS, "-out", "/o.tsv"], { "/q.faa": query, "/s.faa": subject }, ["/o.tsv"]);
    if (r.code !== 0 || r.files["/o.tsv"] === undefined) throw new Error(`BLAST stopped: ${r.log.slice(-2).join(" ") || "no output"}`);
    return r.files["/o.tsv"];
  };
  const names = (a: number, b: number) => `${genomes[a].name} and ${genomes[b].name}`;
  const jobs: [number, number][] = [];
  for (let a = 0; a < genomes.length; a++) for (let b = a + 1; b < genomes.length; b++) jobs.push([a, b]);
  const r = await compareGenomes(genomes, blast, { minIdentity: p.minIdentity, minCoverage: p.minCoverage }, (done, total) => {
    if (done < total) progress(geneShare + ((1 - geneShare) * done) / total, `Matching the genes of ${names(...jobs[done])}`);
  });
  progress(0.99, "Grouping the genes");
  const next = genomes.slice(1).map((_, k) => r.sets.find((s) => s.ga === k && s.gb === k + 1)!);
  return {
    genomes,
    sets: r.sets,
    families: r.families,
    summary: r.summary,
    starts: genomes.map((gn) => startCounts(gn.genes)),
    matrices: r.sets.map((set) => startMatrix(set, genomes)),
    blocks: next.map((set) => blocks(set, genomes)),
  };
}

export type SortInput = { text: string; genes?: string; table: number };

/** Genes of one genome with their start codons: from a gene file, or found with Prodigal. */
async function sortStarts(p: SortInput, progress: Progress): Promise<SortResult> {
  const { records } = parseSequences(p.text);
  if (!records.length) throw new Error("No DNA sequence found.");
  for (const r of records) r.seq = r.seq.toUpperCase().replace(/U/g, "T");
  if (p.genes?.trim()) {
    progress(0.2, "Reading the gene file");
    let genes = genesFromFile(p.genes, records, p.table);
    if (!genes.length) {
      // A gene file made by BioLoom uses the cleaned sequence names (see plainFasta).
      const names = plainFasta(p.text).names;
      const renamed = records.map((rec, i) => ({ ...rec, id: names[i] ?? rec.id }));
      genes = genesFromFile(p.genes, renamed, p.table);
      if (genes.length) return sortGenes(genes, renamed, "file");
    }
    if (!genes.length) throw new Error("No protein-coding genes in the gene file match this genome. Check that the sequence names are the same in both files.");
    progress(0.9, "Sorting the genes");
    return sortGenes(genes, records, "file");
  }
  const r = await predict({ text: p.text, table: p.table, meta: false, closed: false, genes: true, trna: false, crispr: false, amr: false }, (f, note) => progress(f * 0.9, note || "Finding the genes with Prodigal"));
  // Prodigal's names are cleaned for the programs; map them back to the records in order.
  const renamed = records.map((rec, i) => ({ ...rec, id: r.names[i] ?? rec.id }));
  progress(0.95, "Sorting the genes");
  return sortGenes(genesFromGff(r.gff, renamed, 0, p.table), renamed, "prodigal");
}

const ops: Record<string, (payload: any, progress: Progress) => unknown> = {
  sort: sortStarts,
  summary: (p) => summary(p.text),
  predict,
  compare,
  /** The plain sequence of one record, for the ORF Sorter hand-off. */
  fasta: (p: { text: string }) => plainFasta(p.text).fasta,
};

self.onmessage = async (e: MessageEvent<Msg>) => {
  const { id, op, payload } = e.data;
  let last = 0;
  let lastNote: string | undefined;
  const progress: Progress = (value, note) => {
    const now = performance.now();
    // A new phase always gets through; repeats of the same phase are thinned out.
    if (now - last < 80 && value < 1 && (note === undefined || note === lastNote)) return;
    last = now;
    if (note !== undefined) lastNote = note;
    self.postMessage({ id, type: "progress", value, note });
  };
  try {
    const fn = ops[op];
    if (!fn) throw new Error(`Unknown job: ${op}`);
    self.postMessage({ id, type: "done", result: await fn(payload, progress) });
  } catch (err) {
    self.postMessage({ id, type: "error", message: err instanceof Error ? err.message : String(err) });
  }
};
