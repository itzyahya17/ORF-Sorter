/// <reference lib="webworker" />
import { guessKind, parseSequences, type SeqKind } from "../sequences/dna.ts";
import { AMR_DB_FILES, MAX_SEQ, MIN_SINGLE, parseAmrReport, parseAragorn, parsePilercr, parseProdigalGff, type Feature, type ProdigalGene, type ProdigalModel } from "./features.ts";
import { runProgram } from "./wasm.ts";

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

const ops: Record<string, (payload: any, progress: Progress) => unknown> = {
  summary: (p) => summary(p.text),
  predict,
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
