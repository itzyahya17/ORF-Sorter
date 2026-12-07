import assert from "node:assert/strict";
import { test } from "node:test";
import {
  codonUsage,
  findOrfs,
  gcFraction,
  gcWindows,
  guessKind,
  molecularWeight,
  n50,
  parseSequences,
  reverseComplement,
  sixFrames,
  translate,
} from "../src/tools/sequences/dna.ts";
import { ENZYMES, findCuts, fragmentsOf, overhang } from "../src/tools/sequences/enzymes.ts";
import { bestDuplex, bestHairpin, checkPrimer, designPrimers, DEFAULT_DESIGN, meltingTemp } from "../src/tools/sequences/primers.ts";
import { DNAA, GENES_12, PROTEIN_EXAMPLE, REGION_3K } from "../src/tools/sequences/examples.ts";

const enzyme = (name: string) => ENZYMES.filter((e) => e.name === name);

test("reads FASTA, GenBank and plain text", () => {
  const fa = parseSequences(">a first\nACGT\nAC GT\n>b\nTTTT\n");
  assert.deepEqual(fa.records.map((r) => [r.id, r.desc, r.seq]), [["a", "first", "ACGTACGT"], ["b", "", "TTTT"]]);
  const gb = parseSequences("LOCUS       pX 8 bp\nDEFINITION  test plasmid.\nORIGIN\n        1 acgtacgt\n//\n");
  assert.equal(gb.format, "genbank");
  assert.deepEqual([gb.records[0].id, gb.records[0].seq], ["pX", "ACGTACGT"]);
  const plain = parseSequences("1 acgt nnac\n11 gt#");
  assert.equal(plain.records[0].seq, "ACGTNNACGT");
  assert.equal(plain.removed, 1);
  assert.equal(guessKind("ACGUUAGC"), "rna");
  assert.equal(guessKind("NRYGGGTTTCAT"), "dna");
  assert.equal(guessKind("MKVLAAGIVR"), "protein");
  assert.equal(guessKind(parseSequences(PROTEIN_EXAMPLE).records[0].seq), "protein");
});

test("reverse complement keeps IUPAC codes", () => {
  assert.equal(reverseComplement("ATGCRYKMBVDHN"), "NDHBVKMRYGCAT");
  assert.equal(reverseComplement("AUGC", true), "GCAU");
});

test("translation matches Biopython", () => {
  assert.equal(translate("ATGGCCATTGTAATGGGCCGCTGAAAGGGTGCCCGATAG"), "MAIVMGR*KGAR*");
  // TTG is a start in the bacterial code, so a coding sequence starts with M.
  const dnaa = parseSequences(DNAA).records[0].seq;
  const p = translate(dnaa, 11, { startAsM: true, toStop: true });
  assert.equal(p[0], "M");
  assert.equal(p.length, dnaa.length / 3 - 1);
  assert.equal(translate("TGA", 2), "W");
  assert.equal(translate("CTN"), "L");
  assert.equal(translate("NNN"), "X");
  assert.equal(sixFrames("ATGAAATAG").map((f) => f.frame).join(" "), "+1 +2 +3 -1 -2 -3");
});

test("finds ORFs on both strands", () => {
  // Plus strand: ATG AAA CCC TAG at 3..14. Minus strand: the reverse complement of an ORF.
  const plusOrf = "ATGAAACCCTAG";
  const minusOrf = reverseComplement("ATGGGGTTTCCCTAA");
  const seq = "CC" + plusOrf + "CC" + minusOrf + "C";
  const orfs = findOrfs(seq, { minLength: 12 });
  assert.deepEqual(
    orfs.map((o) => [o.strand, o.start, o.end, o.protein]),
    [
      [1, 3, 14, "MKP"],
      [-1, 17, 31, "MGFP"],
    ],
  );
  assert.equal(findOrfs(seq, { minLength: 13 }).length, 1);
  // The dnaA example starts with TTG: found only when alternative starts count.
  const dnaa = parseSequences(DNAA).records[0].seq;
  const alt = findOrfs(dnaa, { code: 11, startMode: "alternative", strands: "plus" });
  assert.ok(alt.some((o) => o.start === 1 && o.end === dnaa.length));
  assert.ok(!findOrfs(dnaa, { code: 11, startMode: "atg", strands: "plus" }).some((o) => o.start === 1));
});

test("GC content and skew", () => {
  assert.equal(gcFraction("GGCCAATT"), 0.5);
  assert.equal(gcFraction("GCNN"), 1);
  assert.equal(gcFraction("SSWW"), 0.5);
  const w = gcWindows("GGGGCCCCAAAA", 4, 4);
  assert.deepEqual(w.map((x) => [x.start, x.gc, x.skew]), [[1, 1, 1], [5, 1, -1], [9, 0, 0]]);
});

test("codon usage counts, fractions and RSCU", () => {
  const u = codonUsage([{ id: "a", desc: "", seq: "ATGCTGCTGCTTTAA" }], 11);
  const row = (c: string) => u.rows.find((r) => r.codon === c)!;
  assert.equal(u.totalCodons, 5);
  assert.equal(row("CTG").count, 2);
  assert.equal(row("CTG").fraction, 2 / 3);
  assert.equal(row("CTG").rscu, 4); // 6 leucine codons, 2 of 3 uses
  assert.equal(row("TAA").aa, "*");
  assert.equal(u.internalStops, 0);
  const genes = codonUsage(parseSequences(GENES_12).records, 11);
  assert.equal(genes.sequences, 12);
  assert.equal(genes.notMultipleOf3, 0);
  assert.equal(genes.internalStops, 0);
});

test("molecular weight matches Biopython", () => {
  const hba = parseSequences(PROTEIN_EXAMPLE).records[0].seq;
  assert.equal(hba.length, 142);
  assert.equal(molecularWeight(hba, "protein")!.toFixed(2), "15257.36");
  assert.equal(molecularWeight("ACGB", "dna"), null);
});

test("N50", () => {
  assert.deepEqual(n50([2, 3, 4, 5, 6, 7, 8, 9, 10]), { n50: 8, l50: 3 });
});

test("restriction sites on both strands, linear and circular", () => {
  const [eco] = enzyme("EcoRI");
  assert.deepEqual(findCuts("AAGAATTCAA", [eco])[0].cuts, [3]);
  assert.deepEqual(findCuts("AAGAATTCAAGAATTCAA", [eco])[0].fragments, [8, 7, 3]);
  // BsaI cuts outside its site: GGTCTC N^NNNN on the top strand, and the mirror on the bottom.
  const [bsa] = enzyme("BsaI");
  assert.deepEqual(findCuts("AAGGTCTCAAAAAAAA", [bsa])[0].cuts, [9]);
  assert.deepEqual(findCuts("AAAAAAAAGAGACCAA", [bsa])[0].cuts, [3]);
  // A site across the end of a circular sequence.
  assert.deepEqual(findCuts("ATTCAAAAAAGA", [eco], true)[0].cuts, [11]);
  assert.deepEqual(findCuts("ATTCAAAAAAGA", [eco], false)[0].cuts, []);
  assert.deepEqual(fragmentsOf([3, 10], 12, true), [7, 5]);
  assert.equal(overhang(eco), "5' overhang, 4 nt");
  assert.equal(overhang(enzyme("PstI")[0]), "3' overhang, 4 nt");
  assert.equal(overhang(enzyme("SmaI")[0]), "Blunt");
});

test("primer Tm matches Primer3", () => {
  // Primer3 calc_tm defaults: 50 mM Na+, 1.5 mM Mg2+, 0.6 mM dNTP, 50 nM primer.
  assert.equal(meltingTemp("GTAAAACGACGGCCAGT").toFixed(1), "54.7");
  assert.equal(meltingTemp("CAGGAAACAGCTATGAC").toFixed(1), "49.1");
  assert.equal(meltingTemp("TTGACCGATGACCCCGGTTC").toFixed(2), "62.18");
  assert.equal(meltingTemp("GCGCGCGCGC").toFixed(2), "55.86");
  assert.equal(meltingTemp("GTAAAACGACGGCCAGT", { mv: 50, dv: 0, dntp: 0, dna: 250 }).toFixed(2), "51.67");
  assert.ok(Number.isNaN(meltingTemp("ACGTN")));
});

test("hairpins and dimers", () => {
  // A strong stem: GCGCGC ... GCGCGC with a 4 base loop.
  assert.ok(bestHairpin("GCGCGCAAAAGCGCGC").dg < -4);
  assert.equal(bestHairpin("AAAAAAAAAAAAAAAA").dg, 0);
  const d = bestDuplex("GAATTCGAATTCGAATTC", "GAATTCGAATTCGAATTC");
  assert.ok(d.any.dg < -8 && d.end3.dg < -5);
  const c = checkPrimer("ATATATATATAT");
  assert.ok(c.warnings.some((w) => w.startsWith("GC is outside")));
});

test("designs primer pairs around a region", () => {
  const seq = parseSequences(REGION_3K).records[0].seq;
  const r = designPrimers(seq, { ...DEFAULT_DESIGN, targetStart: 1200, targetEnd: 1500 });
  assert.ok(r.pairs.length >= 3, r.note);
  for (const p of r.pairs) {
    assert.ok(p.forward.pos5 + p.forward.length - 1 < 1200);
    assert.ok(p.reverse.pos5 - p.reverse.length + 1 > 1500);
    assert.ok(p.product >= 100 && p.product <= 1000);
    assert.ok(p.tmDiff <= 3);
    assert.equal(seq.slice(p.forward.pos5 - 1, p.forward.pos5 - 1 + p.forward.length), p.forward.seq);
    assert.equal(reverseComplement(seq.slice(p.reverse.pos5 - p.reverse.length, p.reverse.pos5)), p.reverse.seq);
  }
  const none = designPrimers(seq, { ...DEFAULT_DESIGN, targetStart: 100, targetEnd: 2900 });
  assert.equal(none.pairs.length, 0);
  assert.match(none.note, /longer than the largest product/);
});
