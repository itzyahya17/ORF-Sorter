/**
 * Writes BioLoom's Sequences results for a set of inputs to JSON, so tools/sequences/crosscheck.py
 * can compare them with Biopython and Primer3. Run through that script, not by hand.
 * Usage: node tests/crosscheck-dump.ts <genome.fasta> <out.json>
 */
import { readFileSync, writeFileSync } from "node:fs";
import {
  codonUsage,
  findOrfs,
  gcFraction,
  gcWindows,
  molecularWeight,
  parseSequences,
  reverseComplement,
  sixFrames,
  translate,
} from "../src/tools/sequences/dna.ts";
import { ENZYMES, findCuts } from "../src/tools/sequences/enzymes.ts";
import { bestDuplex, bestHairpin, meltingTemp } from "../src/tools/sequences/primers.ts";

const [genomePath, outPath] = process.argv.slice(2);
const genome = parseSequences(readFileSync(genomePath, "utf8")).records[0].seq;

// A small random generator with a fixed seed, so both sides see the same inputs.
let state = 12345;
const rand = () => ((state = (state * 1103515245 + 12345) % 2147483648) / 2147483648);
const randSeq = (n: number, letters = "ACGT") => Array.from({ length: n }, () => letters[Math.floor(rand() * letters.length)]).join("");

const slice = genome.slice(100000, 112000);
const iupac = randSeq(600, "ACGTACGTACGTRYSWKMBDHVN");
const oligos = Array.from({ length: 300 }, (_, i) => randSeq(15 + (i % 21)));
const proteins = Array.from({ length: 20 }, () => randSeq(50 + Math.floor(rand() * 400), "ACDEFGHIKLMNPQRSTVWY"));

const translations: Record<string, string[]> = {};
for (const code of [1, 2, 3, 4, 5, 6, 9, 11, 12, 13, 14, 21, 25]) {
  translations[code] = sixFrames(slice.slice(0, 3000), code).map((f) => f.protein);
}

const out = {
  genomeLength: genome.length,
  slice,
  iupac,
  revcompSlice: reverseComplement(slice),
  revcompIupac: reverseComplement(iupac),
  translateIupac: translate(iupac, 1),
  translations,
  gcGenome: gcFraction(genome),
  gcIupac: gcFraction(iupac),
  windows: gcWindows(genome, 10000, 5000).slice(0, 50),
  orfs: findOrfs(genome, { code: 11, minLength: 75, startMode: "alternative" }).map((o) => [o.strand, o.start, o.end, o.protein]),
  orfsAtg: findOrfs(slice, { code: 1, minLength: 150, startMode: "atg" }).map((o) => [o.strand, o.start, o.end]),
  orfsAny: findOrfs(slice, { code: 1, minLength: 150, startMode: "any" }).map((o) => [o.strand, o.start, o.end]),
  mwDna: molecularWeight(slice.slice(0, 2000), "dna"),
  mwDnaDs: molecularWeight(slice.slice(0, 2000), "dna", true),
  mwRna: molecularWeight(slice.slice(0, 2000).replace(/T/g, "U"), "rna"),
  proteins,
  mwProteins: proteins.map((p) => molecularWeight(p, "protein")),
  cutsGenome: Object.fromEntries(findCuts(genome, ENZYMES).map((h) => [h.enzyme.name, h.cuts])),
  cutsCircular: Object.fromEntries(findCuts(slice.slice(0, 5000), ENZYMES, true).map((h) => [h.enzyme.name, h.cuts])),
  oligos,
  tm: oligos.map((o) => meltingTemp(o)),
  hairpin: oligos.map((o) => bestHairpin(o).dg),
  homodimer: oligos.map((o) => bestDuplex(o, o).any.dg),
  codonUsageGenomeFrames: codonUsage([{ id: "x", desc: "", seq: slice }], 11).rows.map((r) => r.count),
};
writeFileSync(outPath, JSON.stringify(out));
console.log(`Wrote ${outPath}`);
