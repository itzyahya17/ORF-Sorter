import assert from "node:assert/strict";
import { test } from "node:test";
import { reverseComplement } from "../src/tools/sequences/dna.ts";
import { bestPairs, blocks, exactPairs, families, genesFromGff, parseHits, startMatrix, summarise, type CGene, type CGenome, type PairSet } from "../src/tools/genomes/compare.ts";
import { comparisonSvg } from "../src/tools/genomes/comparemap.ts";

const PRINT = { ink: "#111", muted: "#555", grid: "#ddd", bg: "#fff", select: "#000" };

// Gene 1 on the plus strand (1-36, ATG), gene 2 on the minus strand (41-76, GTG start).
const g1 = "ATG" + "GCT".repeat(10) + "TAA";
const g2 = "GTG" + "AAA".repeat(10) + "TGA";
const SEQ = g1 + "CCCC" + reverseComplement(g2) + "CCCC";

test("genes from a GFF3 file are translated from the genome", () => {
  const gff = [
    "##gff-version 3",
    "chr\tRefSeq\tgene\t1\t36\t.\t+\t.\tID=gene-a",
    "chr\tRefSeq\tCDS\t1\t36\t.\t+\t0\tID=cds-a;Parent=gene-a;gene=alaA;product=alanine protein;locus_tag=A1",
    "chr\tRefSeq\tCDS\t41\t76\t.\t-\t0\tID=cds-b;locus_tag=B1",
    "chr\tRefSeq\tpseudogene\t5\t20\t.\t+\t.\tID=gene-p",
    "chr\tRefSeq\tCDS\t5\t20\t.\t+\t0\tID=cds-p;Parent=gene-p",
  ].join("\n");
  const genes = genesFromGff(gff, [{ id: "chr", desc: "", seq: SEQ }], 0);
  assert.equal(genes.length, 2);
  assert.deepEqual([genes[0].id, genes[0].name, genes[0].product, genes[0].startCodon, genes[0].protein], ["A1", "alaA", "alanine protein", "ATG", "M" + "A".repeat(10)]);
  // GTG is read as M at a start, as in the cell.
  assert.deepEqual([genes[1].strand, genes[1].startCodon, genes[1].protein], ["-", "GTG", "M" + "K".repeat(10)]);
});

const gene = (g: number, i: number, protein: string, start: number, strand: "+" | "-" = "+", startCodon = "ATG"): CGene => ({
  g, i, id: `g${g}_${i}`, name: "", product: "", seqid: "s", start, end: start + 299, strand, startCodon, partial: false, protein,
});

const genome = (g: number, genes: CGene[]): CGenome => ({ name: `G${g}`, source: "file", names: ["s"], lengths: { s: 10_000 }, total: 10_000, genes });

test("identical proteins are paired at once, but not when one genome has two copies", () => {
  const a = [gene(0, 0, "MKV"), gene(0, 1, "MLL"), gene(0, 2, "MQQ")];
  const b = [gene(1, 0, "MKV"), gene(1, 1, "MLL"), gene(1, 2, "MLL"), gene(1, 3, "MWW")];
  const r = exactPairs(a, b);
  assert.deepEqual(r.pairs.map((p) => [p.a, p.b]), [[0, 0]]);
  assert.deepEqual(r.restA.map((x) => x.i), [1, 2]);
  assert.deepEqual(r.restB.map((x) => x.i), [1, 2, 3]);
});

test("reciprocal best hits with identity, coverage and start shift", () => {
  const tsv = [
    // p0 matches p5 best, and p5's best is p0: a pair. Query starts 3 residues further in: shift 2.
    "p0\tp5\t95.0\t300\t310\t300\t3\t1\t500",
    "p0\tp6\t60.0\t280\t310\t300\t1\t1\t200",
    // p1's best is p6, but p6's best is p0? No: p6 has a better hit from p1 (300 > 200): a pair.
    "p1\tp6\t80.0\t290\t300\t300\t1\t1\t300",
    // Too little identity.
    "p2\tp7\t40.0\t300\t300\t300\t1\t1\t150",
    // Too short (coverage 100/300 = 33%).
    "p3\tp8\t99.0\t100\t300\t120\t1\t1\t180",
  ].join("\n");
  const pairs = bestPairs(parseHits(tsv), { minIdentity: 50, minCoverage: 60 });
  assert.deepEqual(pairs.map((p) => [p.a, p.b, p.shift]), [[0, 5, 2], [1, 6, 0]]);
});

test("families join pairs across genomes and count unique genes", () => {
  const gs = [genome(0, [gene(0, 0, "A", 1), gene(0, 1, "B", 500)]), genome(1, [gene(1, 0, "A", 1), gene(1, 1, "C", 500)]), genome(2, [gene(2, 0, "A", 1)])];
  const sets: PairSet[] = [
    { ga: 0, gb: 1, pairs: [{ a: 0, b: 0, identity: 100, coverage: 100, shift: 0, exact: true }] },
    { ga: 1, gb: 2, pairs: [{ a: 0, b: 0, identity: 100, coverage: 100, shift: 0, exact: true }] },
  ];
  const f = families(gs, sets);
  assert.equal(f.length, 3);
  const s = summarise(f, 3);
  assert.deepEqual([s.core, s.shared, s.unique], [1, 0, [1, 1, 0]]);
});

test("blocks follow gene order, and a turned-round stretch is marked", () => {
  const a = genome(0, [0, 1, 2, 3, 4, 5].map((k) => gene(0, k, `P${k}`, 1 + k * 1000)));
  // Genes 0-2 in the same order; genes 3-5 turned round further on, after 3 genes found only in b.
  const b = genome(1, [0, 1, 2, 3, 4, 5, 6, 7, 8].map((k) => gene(1, k, `Q${k}`, 1 + k * 1000, k >= 6 ? "-" : "+")));
  const pair = (x: number, y: number, shift = 0) => ({ a: x, b: y, identity: 99, coverage: 100, shift, exact: false });
  const set: PairSet = { ga: 0, gb: 1, pairs: [pair(0, 0), pair(1, 1), pair(2, 2, 4), pair(3, 8), pair(4, 7), pair(5, 6)] };
  const bl = blocks(set, [a, b]);
  assert.deepEqual(bl.map((x) => [x.genes, x.inverted]), [[3, false], [3, true]]);
  const m = startMatrix(set, [a, b]);
  assert.deepEqual([m.pairs, m.sameStart, m.moved, m.m.ATG.ATG], [6, 5, 1, 6]);
});

test("comparison picture stays inside its width with long names", () => {
  const a = { ...genome(0, [gene(0, 0, "P", 100)]), name: "A genome with a very long name that would not fit on a phone screen at all" };
  const b = { ...genome(1, [gene(1, 0, "Q", 9000)]), total: 6000, lengths: { s: 6000 } };
  for (const width of [320, 1200]) {
    const { svg, height } = comparisonSvg({ genomes: [a, b], blocks: [[{ a0: 1, a1: 10000, b0: 1, b1: 6000, inverted: true, genes: 1 }]], unique: [[0], [0]], width, colors: PRINT, caption: "Genome comparison" });
    assert.ok(height > 100);
    for (const [, x] of svg.matchAll(/ x="([\d.-]+)"/g)) assert.ok(Number(x) >= 0 && Number(x) <= width, `x ${x} at ${width}`);
    for (const [, t] of svg.matchAll(/font-size="11.5"[^>]*>([^<]+)</g)) assert.ok(t.length * 6.6 <= width - 24 + 7, `label ${t} at ${width}`);
  }
});
