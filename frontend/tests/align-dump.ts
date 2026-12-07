/**
 * Runs BioLoom's Alignment code on jobs written by tools/alignment/crosscheck.py and writes the
 * results to JSON, so that script can compare them with Biopython and FAMSA.
 * Usage: node tests/align-dump.ts <jobs.json> <out.json>
 */
import { readFileSync, writeFileSync } from "node:fs";
import { alignMultiple, alignPair, type AlignRecord, type PairwiseOptions } from "../src/tools/alignment/align.ts";
import { distanceMatrix, neighbourJoining, toNewick, upgmaTree, type DistanceModel } from "../src/tools/alignment/tree.ts";
import { parseEbiJson, parseNcbiJson } from "../src/tools/alignment/blast.ts";

type Jobs = {
  pairs: { a: string; b: string; opt: PairwiseOptions }[];
  msa: { name: string; kind: "dna" | "protein"; records: AlignRecord[] }[];
  dist: { rows: string[]; model: DistanceModel }[];
  trees: { names: string[]; d: number[]; method: "nj" | "upgma" }[];
  blast: { service: "ncbi" | "ebi"; text: string }[];
};

const [jobsPath, outPath] = process.argv.slice(2);
const jobs = JSON.parse(readFileSync(jobsPath, "utf8")) as Jobs;

const t0 = performance.now();
const out = {
  pairs: jobs.pairs.map((p) => {
    const r = alignPair(p.a, p.b, p.opt);
    return { score: r.score, a: r.a, b: r.b };
  }),
  msa: jobs.msa.map((m) => {
    const s = performance.now();
    const r = alignMultiple(m.records, { kind: m.kind, refine: true });
    return { name: m.name, rows: r.records.map((x) => x.seq), ms: performance.now() - s };
  }),
  dist: jobs.dist.map((j) => Array.from(distanceMatrix(j.rows, j.model).d)),
  trees: jobs.trees.map((t) => toNewick(t.method === "nj" ? neighbourJoining(Float64Array.from(t.d), t.names, false) : upgmaTree(Float64Array.from(t.d), t.names))),
  blast: jobs.blast.map((b) => {
    const r = b.service === "ncbi" ? parseNcbiJson(b.text) : parseEbiJson(b.text);
    return r.hits.map((h) => ({ acc: h.accession, bits: h.bestBits, evalue: h.bestE, identity: h.hsps[0].identity, alignLen: h.hsps[0].alignLen, qFrom: h.hsps[0].qFrom, qTo: h.hsps[0].qTo, hFrom: h.hsps[0].hFrom, hTo: h.hsps[0].hTo }));
  }),
  ms: performance.now() - t0,
};
writeFileSync(outPath, JSON.stringify(out));
