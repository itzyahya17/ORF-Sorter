import assert from "node:assert/strict";
import { test } from "node:test";
import { AUGUSTUS_EXAMPLE, detectProgram, eukGff, GENSCAN_EXAMPLE, parseEukPrediction } from "../src/tools/genomes/euk.ts";
import { proteinProps, residueGroups } from "../src/tools/proteins/protparam.ts";
import { alignPair, scoreAlignment, scoreWorking } from "../src/tools/alignment/align.ts";
import { tools } from "../src/lib/tools.ts";

test("GENSCAN output: genes, exons on both strands, proteins", () => {
  assert.equal(detectProgram(GENSCAN_EXAMPLE), "GENSCAN");
  const r = parseEukPrediction(GENSCAN_EXAMPLE);
  assert.equal(r.seqid, "example");
  assert.equal(r.length, 12000);
  assert.equal(r.gc, 44.2);
  assert.equal(r.matrix, "HumanIso.smat");
  assert.equal(r.genes.length, 3);
  const [g1, g2, g3] = r.genes;
  assert.deepEqual([g1.strand, g1.start, g1.end, g1.exons, g1.coding], ["+", 1033, 3998, 3, 465]);
  assert.equal(g1.parts.length, 5, "promoter and poly-A are kept as parts");
  assert.equal(g1.minProb, 0.648);
  // Minus strand: Begin > End in GENSCAN, stored low to high.
  assert.deepEqual([g2.strand, g2.start, g2.end, g2.coding], ["-", 6013, 8240, 351]);
  assert.equal(g3.exons, 1);
  // Each protein is one amino acid per codon, without the stop.
  for (const g of r.genes) assert.equal(g.protein.length, g.coding / 3 - 1);
  const gff = eukGff(r).split("\n");
  assert.equal(gff[0], "##gff-version 3");
  assert.equal(gff.filter((l) => l.includes("\tCDS\t")).length, 7);
});

test("AUGUSTUS output: CDS parts, scores and protein lines", () => {
  assert.equal(detectProgram(AUGUSTUS_EXAMPLE), "AUGUSTUS");
  const r = parseEukPrediction(AUGUSTUS_EXAMPLE);
  assert.deepEqual(r.genes.map((g) => g.id), ["g1", "g2"]);
  assert.equal(r.genes[0].exons, 3);
  assert.equal(r.genes[0].minProb, 0.65);
  assert.ok(r.genes[0].parts.some((p) => p.type === "intron"));
  for (const g of r.genes) assert.equal(g.protein.length, g.coding / 3 - 1);
  assert.throws(() => parseEukPrediction(">seq\nACGT\n"), /GENSCAN or AUGUSTUS/);
});

test("hydrophobic and hydrophilic shares add up with G and P", () => {
  const p = proteinProps("AILMFWVGPRNDQEHKSTYC");
  assert.equal(p.groups.hydrophobic, 35);
  assert.equal(p.groups.hydrophilic, 55);
  assert.equal(p.groups.other, 10);
  assert.deepEqual(residueGroups({}, 0), { hydrophobic: 0, hydrophilic: 0, other: 0 });
});

test("pairwise score working adds up to the score", () => {
  const opt = { mode: "global" as const, endGaps: false, matrix: "BLOSUM62", match: 1, mismatch: -1, gapOpen: 10, gapExtend: 0.5 };
  const r = alignPair("MVLSPADKTNVKAAWGKVGAHAGEYGAEALERMF", "MVHLTPEEKSAVTALWGKVNVDEVGGEALGRLL", opt);
  const w = scoreWorking(r.a, r.b, opt);
  assert.equal(w.total, r.score);
  assert.equal(w.total, scoreAlignment(r.a, r.b, opt));
  assert.equal(w.pairs + w.opens + w.extends + w.freeEnds, r.a.length);
  assert.ok(w.columns.length <= 12);
});

test("every ready tool except BioLoom's own names a well-known tool", () => {
  const own = new Set(["orf-sorter", "guides"]);
  for (const t of tools.filter((x) => x.status === "ready" && !own.has(x.id))) assert.ok(t.like?.length, t.id);
});
