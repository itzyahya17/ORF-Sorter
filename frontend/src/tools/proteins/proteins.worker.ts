/// <reference lib="webworker" />
import { guessKind, parseSequences, type SeqKind } from "../sequences/dna.ts";
import { hydropathy, proteinProps } from "./protparam.ts";

/** Every heavy job of the Proteins tools runs here, so typing and scrolling never wait on it. */

type Msg = { id: number; op: string; payload: any };

function summary(text: string) {
  const p = parseSequences(text);
  return {
    records: p.records.map((r) => ({ id: r.id, desc: r.desc, length: r.seq.replace(/\*$/, "").length })),
    total: p.records.reduce((a, r) => a + r.seq.length, 0),
    kind: guessKind(p.records.slice(0, 20).map((r) => r.seq).join("")) as SeqKind,
    removed: p.removed,
    format: p.format,
  };
}

const ops: Record<string, (payload: any, progress: (f: number) => void) => unknown> = {
  summary: (p) => summary(p.text),

  /** One protein in full, plus a short row for every protein when the file has more than one. */
  props: (p: { text: string; record: number; window: number }, progress) => {
    const { records } = parseSequences(p.text);
    const r = records[Math.min(p.record, records.length - 1)];
    if (!r) return null;
    const one = proteinProps(r.seq);
    const seq = r.seq.replace(/\*$/, "");
    const profile = hydropathy(seq, p.window);
    let table: { id: string; length: number; mass: number; pI: number; charge: number; gravy: number; instability: number; ext: number }[] = [];
    if (records.length > 1) {
      table = records.map((x, i) => {
        if (i % 200 === 0) progress(i / records.length);
        const q = proteinProps(x.seq);
        return { id: x.id, length: q.length, mass: q.massAverage, pI: q.pI, charge: q.chargeAt7, gravy: q.gravy, instability: q.instability, ext: q.extinctionCystines };
      });
    }
    return { id: r.id, desc: r.desc, seq, props: one, profile, table };
  },

  /** Up to `max` proteins as plain FASTA with unique simple names, for services that take a batch. */
  plainAll: (p: { text: string; max: number }) => {
    const { records } = parseSequences(p.text);
    const seen = new Set<string>();
    const list = records.slice(0, p.max).map((r, i) => {
      let id = r.id.replace(/[^\w.|-]/g, "_").slice(0, 40) || `protein_${i + 1}`;
      while (seen.has(id)) id = `${id}_${i + 1}`;
      seen.add(id);
      return { id, seq: r.seq.replace(/\*$/, "").replace(/[^A-Z]/g, "") };
    });
    return { fasta: list.map((r) => `>${r.id}\n${r.seq}\n`).join(""), count: list.length, total: records.length };
  },

  /** The plain protein of one record, for the online services. */
  plain: (p: { text: string; record: number }) => {
    const { records } = parseSequences(p.text);
    const r = records[Math.min(p.record, records.length - 1)];
    return r ? { id: r.id, desc: r.desc, seq: r.seq.replace(/\*$/, "").replace(/[^A-Z]/g, "") } : null;
  },
};

self.onmessage = (e: MessageEvent<Msg>) => {
  const { id, op, payload } = e.data;
  let last = 0;
  const progress = (value: number) => {
    const now = performance.now();
    if (now - last < 80) return;
    last = now;
    self.postMessage({ id, type: "progress", value });
  };
  try {
    const fn = ops[op];
    if (!fn) throw new Error(`Unknown job: ${op}`);
    self.postMessage({ id, type: "done", result: fn(payload, progress) });
  } catch (err) {
    self.postMessage({ id, type: "error", message: err instanceof Error ? err.message : String(err) });
  }
};
