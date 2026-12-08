/**
 * Checks Compare genomes on two genomes with NCBI annotation (FASTA + GFF3), using the app's own
 * code (frontend/src/tools/genomes/compare.ts) and its WebAssembly BLAST.
 *
 * The NCBI gene names are the yardstick: a gene name found exactly once in each genome should
 * give a pair of the same two genes. Also lists a few genes known to differ between E. coli
 * K-12 MG1655 and BL21(DE3) (ompT is deleted in BL21; the DE3 prophage carries the T7 RNA
 * polymerase gene, ECD_RS03710).
 *
 *     node tools/genomes/compare_check.ts a.fasta a.gff3 b.fasta b.gff3
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseSequences } from "../../frontend/src/tools/sequences/dna.ts";
import { BLAST_ARGS, blocks, compareGenomes, genesFromGff, startCounts, startMatrix, type CGenome } from "../../frontend/src/tools/genomes/compare.ts";

const [, , fa, ga, fb, gb] = process.argv;
const wasmDir = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "frontend", "src", "tools", "genomes", "wasm");
const { default: createBlastp } = await import(pathToFileURL(path.join(wasmDir, "blastp.mjs")).href);
const wasm = readFileSync(path.join(wasmDir, "blastp.wasm"));

async function blast(query: string, subject: string): Promise<string> {
  const mod = await createBlastp({
    print: () => {},
    printErr: () => {},
    instantiateWasm: (imports: WebAssembly.Imports, done: (i: WebAssembly.Instance) => void) => {
      WebAssembly.instantiate(wasm, imports).then((r) => done(r.instance));
      return {};
    },
  });
  mod.FS.writeFile("/q.faa", query);
  mod.FS.writeFile("/s.faa", subject);
  try {
    mod.callMain(["-query", "/q.faa", "-subject", "/s.faa", ...BLAST_ARGS, "-out", "/o.tsv"]);
  } catch (e: any) {
    if (typeof e?.status !== "number" || e.status !== 0) throw e;
  }
  return mod.FS.readFile("/o.tsv", { encoding: "utf8" });
}

function genome(fasta: string, gff: string, g: number): CGenome {
  const { records } = parseSequences(readFileSync(fasta, "utf8"));
  const lengths = Object.fromEntries(records.map((r) => [r.id, r.seq.length]));
  return {
    name: path.basename(fasta),
    source: "file",
    names: records.map((r) => r.id),
    lengths,
    total: records.reduce((s, r) => s + r.seq.length, 0),
    genes: genesFromGff(readFileSync(gff, "utf8"), records, g),
  };
}

const genomes = [genome(fa, ga, 0), genome(fb, gb, 1)];
const t0 = performance.now();
const r = await compareGenomes(genomes, blast);
const secs = (performance.now() - t0) / 1000;
const set = r.sets[0];
const exact = set.pairs.filter((p) => p.exact).length;
console.log(`${genomes[0].name}: ${genomes[0].genes.length} genes; ${genomes[1].name}: ${genomes[1].genes.length} genes`);
console.log(`Pairs ${set.pairs.length} (identical proteins ${exact}, by BLAST ${set.pairs.length - exact}) in ${secs.toFixed(1)} s`);
console.log(`Families: in both ${r.summary.core}, only in the first ${r.summary.unique[0]}, only in the second ${r.summary.unique[1]}`);

// Gene names found once in each genome.
const once = (gn: CGenome) => {
  const m = new Map<string, number[]>();
  for (const x of gn.genes) if (x.name) (m.get(x.name) || m.set(x.name, []).get(x.name)!).push(x.i);
  return new Map([...m].filter(([, v]) => v.length === 1).map(([k, v]) => [k, v[0]]));
};
const na = once(genomes[0]);
const nb = once(genomes[1]);
const byA = new Map(set.pairs.map((p) => [p.a, p.b]));
let both = 0;
let same = 0;
let other = 0;
let none = 0;
for (const [name, a] of na) {
  const b = nb.get(name);
  if (b === undefined) continue;
  both++;
  const got = byA.get(a);
  if (got === b) same++;
  else if (got === undefined) none++;
  else other++;
}
console.log(`Gene names found once in each: ${both}. Paired with the same name ${same} (${((100 * same) / both).toFixed(1)}%), with another gene ${other}, not paired ${none}`);

const where = (g: number, name: string) => {
  const x = genomes[g].genes.find((y) => y.name === name || y.id === name);
  if (!x) return `${name}: not in genome ${g + 1}`;
  const pairedA = g === 0 ? byA.has(x.i) : set.pairs.some((p) => p.b === x.i);
  return `${name} (${x.id}): ${pairedA ? "shared" : "unique"}`;
};
console.log(where(0, "ompT"), "|", where(1, "ECD_RS03710"), "|", where(0, "lacZ"));

const sm = startMatrix(set, genomes);
console.log("Start codons:", JSON.stringify(startCounts(genomes[0].genes)), JSON.stringify(startCounts(genomes[1].genes)));
console.log(`Pairs with complete genes ${sm.pairs}: same protein start ${sm.sameStart}, start moved ${sm.moved}`);
const bl = blocks(set, genomes);
console.log(`Blocks that line up: ${bl.length}, ${bl.filter((b) => b.inverted).length} turned round; largest ${Math.max(...bl.map((b) => b.genes))} genes`);
