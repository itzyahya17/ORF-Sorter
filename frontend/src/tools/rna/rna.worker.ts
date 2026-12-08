/// <reference lib="webworker" />
/**
 * The RNA worker: runs RNAfold (ViennaRNA 2.7.2 in WebAssembly) and reads its output.
 * Each fold gets a fresh copy of the program, so nothing is left over from the last one.
 */
import { guessKind, parseSequences, type SeqKind } from "../sequences/dna.ts";
import createRnafold from "./wasm/rnafold.mjs";
import rnafoldWasm from "./wasm/rnafold.wasm?url";
import { baseConfidence, cleanRna, MAX_RNA, parseLayout, parsePairProbs, parseRnafold, pairTypes, rnafoldArgs, structureParts, type FoldOptions } from "./rnafold.ts";

type Msg = { id: number; op: string; payload: any };
type Progress = (f: number, note?: string) => void;

let compiled: Promise<WebAssembly.Module> | null = null;
function compile(): Promise<WebAssembly.Module> {
  if (!compiled) {
    compiled = WebAssembly.compileStreaming(fetch(rnafoldWasm));
    compiled.catch(() => (compiled = null));
  }
  return compiled;
}

async function rnafold(seq: string, o: FoldOptions) {
  const module = await compile();
  let stdout = "";
  const log: string[] = [];
  const mod = await createRnafold({
    instantiateWasm: (imports: WebAssembly.Imports, done: (i: WebAssembly.Instance) => void) => {
      WebAssembly.instantiate(module, imports).then((i) => done(i));
      return {};
    },
    print: (s: string) => (stdout += s + "\n"),
    printErr: (s: string) => log.push(s),
  });
  mod.FS.writeFile("/in.fa", `>rna\n${seq}\n`);
  try {
    mod.callMain(rnafoldArgs(o));
  } catch (e: any) {
    if (!(e && typeof e.status === "number" && e.status === 0)) throw new Error(`RNAfold stopped: ${e?.message || e}. ${log.slice(-2).join(" ")}`.trim());
  }
  const read = (f: string) => {
    try {
      return mod.FS.readFile(f, { encoding: "utf8" }) as string;
    } catch {
      return "";
    }
  };
  return { stdout, ss: read("/rna_ss.ps"), dp: read("/rna_dp.ps") };
}

const ops: Record<string, (p: any, progress: Progress) => unknown> = {
  summary: ({ text }: { text: string }) => {
    const p = parseSequences(text);
    return {
      records: p.records.map((r) => ({ id: r.id, desc: r.desc, length: r.seq.length })),
      total: p.records.reduce((a, r) => a + r.seq.length, 0),
      kind: guessKind(p.records.slice(0, 5).map((r) => r.seq.slice(0, 20000)).join("")) as SeqKind,
      removed: p.removed,
      format: p.format,
    };
  },
  fold: async ({ text, record, options }: { text: string; record: number; options: FoldOptions }, progress) => {
    const recs = parseSequences(text).records;
    const r = recs[Math.min(record, recs.length - 1)];
    if (!r) throw new Error("No sequence found.");
    const { seq, changed } = cleanRna(r.seq);
    if (seq.length < 4) throw new Error("The sequence is too short to fold (4 bases at least).");
    if (seq.length > MAX_RNA) throw new Error(`The sequence has ${seq.length.toLocaleString("en-US")} bases. RNA structure folds up to ${MAX_RNA.toLocaleString("en-US")}; pick a shorter part.`);
    progress(0.05, options.ensemble ? "Folding and working out pair probabilities…" : "Folding…");
    const t0 = performance.now();
    const out = await rnafold(seq, options);
    const fold = parseRnafold(out.stdout);
    const probs = out.dp ? parsePairProbs(out.dp) : [];
    progress(1);
    return {
      id: r.id,
      changed,
      fold,
      layout: parseLayout(out.ss),
      probs,
      confidence: probs.length ? Array.from(baseConfidence(fold.mfe.structure, probs)) : null,
      parts: structureParts(fold.mfe.structure),
      pairTypes: pairTypes(seq, fold.mfe.structure),
      ms: Math.round(performance.now() - t0),
    };
  },
};

self.onmessage = async (e: MessageEvent<Msg>) => {
  const { id, op, payload } = e.data;
  const progress: Progress = (value, note) => self.postMessage({ id, type: "progress", value, note });
  try {
    const fn = ops[op];
    if (!fn) throw new Error(`Unknown job: ${op}`);
    self.postMessage({ id, type: "done", result: await fn(payload, progress) });
  } catch (err) {
    self.postMessage({ id, type: "error", message: err instanceof Error ? err.message : String(err) });
  }
};
