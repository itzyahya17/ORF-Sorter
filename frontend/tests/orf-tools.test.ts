import assert from "node:assert/strict";
import { test } from "node:test";
import { buildLogo, positionNumber } from "../src/tools/alignment/logo.ts";
import { genesFromFile, gffFromLst, groupOf, looksLikeLst, sortedGff, sortGenes, upstreamFasta, UPSTREAM } from "../src/tools/genomes/startsort.ts";
import { firstChainSequence } from "../src/tools/proteins/structure.ts";
import { nextTools, relatedTools, tools } from "../src/lib/tools.ts";

// 84 bases: an ATG gene on + (31 to 39) and a TTG gene on - (51 to 59, reverse of TTGCCCTAG).
const SEQ = "C".repeat(30) + "ATGAAATAA" + "C".repeat(11) + "CTAGGGCAA" + "C".repeat(25);
const records = [{ id: "s1", desc: "", seq: SEQ }];
const GFF = ["##gff-version 3", "s1\tx\tCDS\t31\t39\t.\t+\t0\tID=a", "s1\tx\tCDS\t51\t59\t.\t-\t0\tID=b"].join("\n") + "\n";

test("start codon groups", () => {
  assert.equal(groupOf("ATG"), "ATG");
  assert.equal(groupOf("GTG"), "GTG");
  assert.equal(groupOf("TTG"), "TTG");
  assert.equal(groupOf("CTG"), "Other");
  assert.equal(groupOf("ATG", true), "Unknown");
  assert.equal(groupOf(""), "Unknown");
});

test("sortGenes reads start and stop codons on both strands", () => {
  const r = sortGenes(genesFromFile(GFF, records), records, "file");
  assert.equal(r.genes.length, 2);
  const [a, b] = r.genes;
  assert.deepEqual([a.startCodon, a.stopCodon, a.group, a.length], ["ATG", "TAA", "ATG", 9]);
  assert.deepEqual([b.startCodon, b.stopCodon, b.group, b.strand], ["TTG", "TAG", "TTG", "-"]);
  assert.equal(r.counts.ATG, 1);
  assert.equal(r.counts.TTG, 1);
  assert.equal(r.standard.genes, 1);
  assert.equal(r.alternative.genes, 1);
  // Upstream: 20 bases before the start, then the start codon itself.
  assert.equal(a.upstream, "C".repeat(UPSTREAM) + "ATG");
  assert.equal(b.upstream, "G".repeat(UPSTREAM) + "TTG");
  assert.equal(upstreamFasta(r.genes), `>a_ATG\n${a.upstream}\n>b_TTG\n${b.upstream}\n`);
  // The GFF3 we pass to the next tool reads back as the same genes.
  const again = sortGenes(genesFromFile(sortedGff(r), records), records, "file");
  assert.deepEqual(again.genes.map((g) => [g.id, g.start, g.end, g.group]), r.genes.map((g) => [g.id, g.start, g.end, g.group]));
});

test("GeneMark list files become GFF3, cut ends marked", () => {
  const lst = "FASTA definition line: s1\n  1   +    31   39   9 1\n  2   -    <51   59   9 1\n";
  assert.equal(looksLikeLst(lst), true);
  assert.equal(looksLikeLst(GFF), false);
  const gff = gffFromLst(lst, records);
  assert.match(gff, /s1\tGeneMark\tCDS\t31\t39\t\.\t\+/);
  assert.match(gff, /ID=gene_2;partial=true/);
  const r = sortGenes(genesFromFile(lst, records), records, "file");
  assert.deepEqual(r.genes.map((g) => g.group), ["ATG", "Unknown"]);
});

test("sequence logo bits and position numbers", () => {
  // Position 0 all A (kept), position 1 half A half C.
  const seqs = Array.from({ length: 40 }, (_, i) => "A" + (i % 2 ? "A" : "C"));
  const logo = buildLogo(seqs);
  assert.equal(logo.kind, "dna");
  const corr = 3 / (2 * Math.LN2 * 40);
  assert.ok(Math.abs(logo.columns[0].bits - (2 - corr)) < 1e-9);
  assert.ok(Math.abs(logo.columns[1].bits - (1 - corr)) < 1e-9);
  assert.throws(() => buildLogo(["AC", "A"]), /same length/);
  assert.equal(positionNumber(-3, 0), -3);
  assert.equal(positionNumber(-3, 2), -1);
  assert.equal(positionNumber(-3, 3), 1);
  assert.equal(positionNumber(1, 4), 5);
});

test("first chain of a PDB file", () => {
  const atom = (n: number, res: string, ch: string, num: number) =>
    `ATOM  ${String(n).padStart(5)}  CA  ${res} ${ch}${String(num).padStart(4)}      11.104   6.134  -6.504  1.00  0.00           C`;
  const pdb = [atom(1, "MET", "A", 1), atom(2, "LYS", "A", 2), atom(3, "TRP", "A", 3), atom(4, "GLY", "B", 1)].join("\n");
  assert.deepEqual(firstChainSequence(pdb, "pdb"), { chain: "A", seq: "MKW" });
});

test("next steps and related tools point at real, ready tools", () => {
  const ids = new Set(tools.map((t) => t.id));
  for (const t of tools) for (const n of t.next ?? []) assert.ok(ids.has(n), `${t.id} -> ${n}`);
  assert.deepEqual(nextTools("orf-sorter").map((t) => t.id).slice(0, 2), ["start-codons", "genome-map"]);
  const r = relatedTools("start-codons");
  assert.ok([...r.next, ...r.before].some((t) => t.id === "orf-sorter"));
  const all = [...r.next, ...r.before, ...r.section].map((t) => t.id);
  assert.equal(new Set(all).size, all.length);
  assert.ok(!all.includes("start-codons"));
});
