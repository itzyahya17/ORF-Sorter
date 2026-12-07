/// <reference lib="webworker" />
import { guessKind, parseSequences, type SeqKind } from "../sequences/dna.ts";
import { MAX_SEQ, MIN_SINGLE, parseAragorn, parsePilercr, parseProdigalGff, type Feature, type ProdigalGene, type ProdigalModel } from "./features.ts";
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

export type PredictResult = {
  names: string[];
  lengths: Record<string, number>;
  total: number;
  mode: "single" | "meta";
  genes: ProdigalGene[];
  models: ProdigalModel[];
  rnas: Feature[];
  crispr: Feature[];
  gff: string;
  proteins: string;
  nucleotides: string;
  ran: { genes: boolean; trna: boolean; crispr: boolean };
};

async function predict(p: { text: string; table: number; meta: boolean; closed: boolean; genes: boolean; trna: boolean; crispr: boolean }, progress: Progress): Promise<PredictResult> {
  const input = plainFasta(p.text);
  if (!input.total) throw new Error("No DNA sequence found.");
  if (input.total > MAX_SEQ) throw new Error(`This is ${input.total.toLocaleString("en")} bp. Prodigal reads up to 32 million bp at a time.`);
  const mode = p.meta || input.total < MIN_SINGLE ? "meta" : "single";
  const out: PredictResult = { names: input.names, lengths: input.lengths, total: input.total, mode, genes: [], models: [], rnas: [], crispr: [], gff: "", proteins: "", nucleotides: "", ran: { genes: p.genes, trna: p.trna, crispr: p.crispr } };
  const share = { genes: p.genes ? 0.8 : 0, trna: p.trna ? 0.12 : 0, crispr: p.crispr ? 0.08 : 0 };
  const sum = share.genes + share.trna + share.crispr || 1;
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
  const progress: Progress = (value, note) => {
    const now = performance.now();
    if (now - last < 80 && value < 1) return;
    last = now;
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
