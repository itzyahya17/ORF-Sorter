/// <reference lib="webworker" />
import { guessKind, parseSequences, type SeqKind } from "../sequences/dna.ts";
import {
  alignMultiple,
  alignPair,
  columnConservation,
  identityMatrix,
  isAligned,
  parseAlignment,
  toAlignedFasta,
  type AlignRecord,
  type MsaOptions,
  type PairwiseOptions,
} from "./align.ts";
import { buildTree, looksLikeNewick, type TreeOptions } from "./tree.ts";
import { dotPlot, type DotOptions } from "./dotplot.ts";

/** Every heavy job of the Alignment tools runs here, so the page never freezes. */

type Msg = { id: number; op: string; payload: any };

/** Records from any input: aligned FASTA, Clustal, PHYLIP, or plain FASTA and GenBank. */
export function readRecords(text: string): { records: AlignRecord[]; aligned: boolean; removed: number; format: string } {
  const aln = parseAlignment(text);
  if (aln.records.length && (aln.format !== "fasta" || aln.records.some((r) => r.seq.includes("-")))) {
    return { records: aln.records, aligned: isAligned(aln.records), removed: 0, format: aln.format };
  }
  const p = parseSequences(text);
  return { records: p.records, aligned: isAligned(p.records) && p.records.some((r) => r.seq.includes("-")), removed: p.removed, format: p.format };
}

function summary(text: string) {
  if (looksLikeNewick(text)) {
    return { records: [], total: 0, kind: "dna" as SeqKind, removed: 0, format: "newick", aligned: false };
  }
  const r = readRecords(text);
  const sample = r.records.slice(0, 20).map((x) => x.seq.replace(/-/g, "")).join("");
  return {
    records: r.records.map((x) => ({ id: x.id, desc: x.desc, length: x.seq.replace(/-/g, "").length })),
    total: r.records.reduce((a, x) => a + x.seq.replace(/-/g, "").length, 0),
    kind: guessKind(sample),
    removed: r.removed,
    format: r.format,
    aligned: r.aligned,
  };
}

const ops: Record<string, (payload: any, progress: (f: number) => void) => unknown> = {
  summary: (p) => summary(p.text),

  pairwise: (p: { a: string; b: string; aRecord: number; bRecord: number; options: PairwiseOptions }, progress) => {
    const ra = parseSequences(p.a).records;
    const rb = parseSequences(p.b).records;
    const a = ra[Math.min(p.aRecord || 0, ra.length - 1)];
    const b = rb[Math.min(p.bRecord || 0, rb.length - 1)];
    if (!a || !b) throw new Error("Add both sequences.");
    const r = alignPair(a.seq.replace(/[-*]/g, ""), b.seq.replace(/[-*]/g, ""), p.options, progress);
    return { ...r, aId: a.id, bId: b.id, aLength: a.seq.length, bLength: b.seq.length };
  },

  /** Dot plot of a against b, or of a against itself when b is empty. */
  dotplot: (p: { a: string; b: string; aRecord: number; bRecord: number; options: DotOptions }, progress) => {
    const ra = parseSequences(p.a).records;
    const a = ra[Math.min(p.aRecord || 0, ra.length - 1)];
    if (!a) throw new Error("Add a sequence.");
    const rb = p.b.trim() ? parseSequences(p.b).records : [a];
    const b = rb[Math.min(p.bRecord || 0, rb.length - 1)];
    if (!b) throw new Error("No sequence found in the second box.");
    const clean = (s: string) => s.replace(/[-*\s]/g, "");
    const kind = guessKind(clean(a.seq).slice(0, 5000) + clean(b.seq).slice(0, 5000)) === "protein" ? "protein" : "dna";
    const r = dotPlot(clean(a.seq), clean(b.seq), kind, p.options, progress);
    return { ...r, kind, aId: a.id, bId: b.id, aLength: clean(a.seq).length, bLength: clean(b.seq).length, self: !p.b.trim() };
  },

  /** Sequences without gaps, as FASTA, for EBI. */
  plain: (p: { text: string }) => {
    const { records } = readRecords(p.text);
    return records.map((r) => `>${r.id}${r.desc ? ` ${r.desc}` : ""}\n${r.seq.replace(/[-.]/g, "")}`).join("\n") + "\n";
  },

  msa: (p: { text: string; options: MsaOptions }, progress) => {
    const { records } = readRecords(p.text);
    const r = alignMultiple(records, p.options, progress);
    return finish(r.records, r.tree);
  },

  /** An alignment that came back from EBI or was pasted in: just measure it. */
  view: (p: { text: string; tree?: string; order?: string[] }) => {
    let { records } = readRecords(p.text);
    if (p.order?.length === records.length) {
      const at = new Map(p.order.map((id, i) => [id, i]));
      if (records.every((r) => at.has(r.id))) records = [...records].sort((a, b) => at.get(a.id)! - at.get(b.id)!);
    }
    if (!isAligned(records)) throw new Error("These sequences are not aligned yet (they have different lengths).");
    return finish(records, p.tree || "");
  },

  tree: (p: { text: string; options: TreeOptions }, progress) => {
    const { records, aligned } = readRecords(p.text);
    if (records.length >= 2 && !aligned && !isAligned(records)) {
      throw new Error("A tree needs aligned sequences. Align them first with Multiple align, or tick Align first.");
    }
    return buildTree(records, p.options, progress);
  },

  /** Align, then build the tree, in one go. */
  alignTree: (p: { text: string; kind: "dna" | "protein"; options: TreeOptions }, progress) => {
    const { records } = readRecords(p.text);
    const m = alignMultiple(records, { kind: p.kind, refine: true }, (f) => progress(f * 0.5));
    const t = buildTree(m.records, p.options, (f) => progress(0.5 + f * 0.5));
    return { ...t, alignment: toAlignedFasta(m.records) };
  },
};

function finish(records: AlignRecord[], tree: string) {
  const rows = records.map((r) => r.seq);
  const n = rows.length;
  return {
    records,
    tree,
    conservation: Array.from(columnConservation(rows)),
    identity: n <= 300 ? identityMatrix(rows) : null,
    fasta: toAlignedFasta(records),
  };
}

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
