/**
 * Writes BioLoom's protein properties for a list of sequences to JSON, so tools/proteins/crosscheck.py
 * can compare them with Biopython's ProteinAnalysis (ExPASy ProtParam). Run through that script.
 * Usage: node tests/protein-dump.ts <in.json> <out.json>   (in.json is a list of sequences)
 */
import { readFileSync, writeFileSync } from "node:fs";
import { hydropathy, proteinProps } from "../src/tools/proteins/protparam.ts";

const [inPath, outPath] = process.argv.slice(2);
const seqs: string[] = JSON.parse(readFileSync(inPath, "utf8"));
const out = seqs.map((s) => {
  const p = proteinProps(s);
  return {
    mass: p.massAverage,
    mono: p.massMono,
    pI: p.pI,
    charge7: p.chargeAt7,
    instability: p.instability,
    gravy: p.gravy,
    aliphatic: p.aliphatic,
    aromaticity: p.aromaticity,
    ext: [p.extinctionReduced, p.extinctionCystines],
    hydro9: hydropathy(s, 9).map((h) => h.value),
  };
});
writeFileSync(outPath, JSON.stringify(out));
