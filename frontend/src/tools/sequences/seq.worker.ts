/// <reference lib="webworker" />
import {
  codonUsage,
  complement,
  findOrfs,
  gcWindows,
  guessKind,
  parseSequences,
  reverse,
  reverseComplement,
  sequenceStats,
  sixFrames,
  toFasta,
  translate,
  type OrfOptions,
  type SeqKind,
} from "./dna.ts";
import { ENZYMES, findCuts } from "./enzymes.ts";
import { designPrimers, type DesignOptions } from "./primers.ts";

/** Every heavy job of the Sequences tools runs here, so typing and scrolling never wait on it. */

type Msg = { id: number; op: string; payload: any };

const PREVIEW = 20000;

function summary(text: string) {
  const p = parseSequences(text);
  const total = p.records.reduce((a, r) => a + r.seq.length, 0);
  return {
    records: p.records.map((r) => ({ id: r.id, desc: r.desc, length: r.seq.length })),
    total,
    kind: guessKind(p.records[0]?.seq || "") as SeqKind,
    removed: p.removed,
    format: p.format,
  };
}

const ops: Record<string, (payload: any, progress: (f: number) => void) => unknown> = {
  summary: (p) => summary(p.text),

  revcomp: (p: { text: string; mode: "rc" | "r" | "c"; rna: boolean }) => {
    const { records } = parseSequences(p.text);
    const label = { rc: "reverse complement", r: "reverse", c: "complement" }[p.mode];
    const out = records.map((r) => {
      let s = p.mode === "rc" ? reverseComplement(r.seq, p.rna) : p.mode === "c" ? complement(r.seq, p.rna) : reverse(r.seq);
      if (p.rna) s = s.replace(/T/g, "U");
      else s = s.replace(/U/g, "T");
      return { id: r.id, desc: label, seq: s };
    });
    const fasta = toFasta(out);
    return { fasta, preview: out.length === 1 ? out[0].seq.slice(0, PREVIEW) : fasta.slice(0, PREVIEW), total: out.reduce((a, r) => a + r.seq.length, 0), records: out.length };
  },

  translate: (p: { text: string; code: number; cds: boolean; record: number }) => {
    const { records } = parseSequences(p.text);
    const r = records[Math.min(p.record, records.length - 1)];
    if (!r) return { frames: [], fasta: "" };
    if (p.cds) {
      const protein = translate(r.seq, p.code, { startAsM: true, toStop: true });
      const all = records.map((x) => ({ id: x.id, desc: "translation", seq: translate(x.seq, p.code, { startAsM: true, toStop: true }) }));
      return { frames: [{ frame: "CDS", protein: protein.slice(0, PREVIEW), length: protein.length }], fasta: toFasta(all) };
    }
    const frames = sixFrames(r.seq, p.code);
    return {
      frames: frames.map((f) => ({ frame: f.frame, protein: f.protein.slice(0, PREVIEW), length: f.protein.length, stops: (f.protein.match(/\*/g) || []).length })),
      fasta: toFasta(frames.map((f) => ({ id: `${r.id}_frame${f.frame}`, desc: `frame ${f.frame}`, seq: f.protein }))),
    };
  },

  orfs: (p: { text: string; options: OrfOptions; record: number }, progress) => {
    const { records } = parseSequences(p.text);
    const r = records[Math.min(p.record, records.length - 1)];
    if (!r) return { orfs: [], length: 0, id: "" };
    return { orfs: findOrfs(r.seq, p.options, progress), length: r.seq.length, id: r.id };
  },

  orfDna: (p: { text: string; record: number; orfs: [number, number, number, string][] }) => {
    const { records } = parseSequences(p.text);
    const r = records[Math.min(p.record, records.length - 1)];
    if (!r) return "";
    return toFasta(
      p.orfs.map(([strand, start, end, id]) => {
        const s = r.seq.slice(start - 1, end);
        return { id, desc: `${strand === 1 ? "" : "complement"}(${start}..${end})`, seq: strand === 1 ? s : reverseComplement(s) };
      }),
    );
  },

  gc: (p:{ text: string; window: number; step: number; record: number }, progress) => {
    const { records } = parseSequences(p.text);
    const stats = sequenceStats(records, "dna");
    const r = records[Math.min(p.record, records.length - 1)];
    const windows = r ? gcWindows(r.seq, p.window, p.step, progress) : [];
    return { stats: { ...stats, perRecord: stats.perRecord.slice(0, 5000) }, windows, id: r?.id || "", length: r?.seq.length || 0 };
  },

  codons: (p: { text: string; code: number }) => {
    const { records } = parseSequences(p.text);
    return codonUsage(records, p.code);
  },

  sites: (p: { text: string; circular: boolean; record: number }, progress) => {
    const { records } = parseSequences(p.text);
    const r = records[Math.min(p.record, records.length - 1)];
    if (!r) return { hits: [], length: 0, id: "" };
    return { hits: findCuts(r.seq, ENZYMES, p.circular, progress), length: r.seq.length, id: r.id };
  },

  design: (p: { text: string; record: number; options: DesignOptions }, progress) => {
    const { records } = parseSequences(p.text);
    const r = records[Math.min(p.record, records.length - 1)];
    if (!r) return { pairs: [], note: "No sequence.", forwardTried: 0, reverseTried: 0, forwardOk: 0, reverseOk: 0 };
    return designPrimers(r.seq, p.options, progress);
  },

  stats: (p: { text: string }, progress) => {
    const { records } = parseSequences(p.text);
    return sequenceStats(records, undefined, progress);
  },
};

self.onmessage = (e: MessageEvent<Msg>) => {
  const { id, op, payload } = e.data;
  let last = 0;
  const progress = (f: number) => {
    const now = performance.now();
    if (now - last < 80) return;
    last = now;
    (self as DedicatedWorkerGlobalScope).postMessage({ id, type: "progress", value: f });
  };
  try {
    const fn = ops[op];
    if (!fn) throw new Error(`Unknown job ${op}`);
    const result = fn(payload, progress);
    (self as DedicatedWorkerGlobalScope).postMessage({ id, type: "done", result });
  } catch (err) {
    (self as DedicatedWorkerGlobalScope).postMessage({ id, type: "error", message: err instanceof Error ? err.message : String(err) });
  }
};
