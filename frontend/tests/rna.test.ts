import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import createRnafold from "../src/tools/rna/wasm/rnafold.mjs";
import { baseConfidence, cleanRna, pairTable, pairTypes, parseLayout, parsePairProbs, parseRnafold, rnafoldArgs, structureParts, toCt } from "../src/tools/rna/rnafold.ts";
import { ncrnaSearchUrl, parseEnsemblRna, parseNcrnaSearch } from "../src/tools/rna/ncrna.ts";

const fx = (name: string) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8").replace(/\r/g, "");
const wasm = readFileSync(new URL("../src/tools/rna/wasm/rnafold.wasm", import.meta.url));

async function rnafold(fasta: string, args: string[]) {
  let out = "";
  const m = await createRnafold({ wasmBinary: wasm, print: (s: string) => (out += s + "\n"), printErr: () => {} });
  m.FS.writeFile("/in.fa", fasta);
  m.callMain(args);
  const read = (f: string) => {
    try {
      return m.FS.readFile(f, { encoding: "utf8" }) as string;
    } catch {
      return "";
    }
  };
  return { out, ss: read("/rna_ss.ps"), dp: read("/rna_dp.ps") };
}

test("WebAssembly RNAfold gives the same output as native RNAfold 2.7.2", async () => {
  const { out } = await rnafold(fx("rnafold_cases.fa"), ["-p", "--MEA", "--noPS", "-i", "/in.fa"]);
  assert.deepEqual(out.trim().split("\n"), fx("rnafold_native.txt").trim().split("\n"));
});

test("reading RNAfold output, layout and pair probabilities", async () => {
  const seq = fx("rnafold_cases.fa").split("\n")[1];
  const r = await rnafold(`>rna\n${seq}\n`, rnafoldArgs({ temperature: 37, noLP: false, circular: false, ensemble: true }));
  const f = parseRnafold(r.out);
  assert.equal(f.sequence, seq);
  assert.equal(f.mfe.energy, -34.6);
  assert.equal(f.mfe.structure.length, seq.length);
  assert.equal(f.ensemble!.energy, -36.07);
  assert.equal(f.ensemble!.diversity, 3.51);
  assert.ok(Math.abs(f.ensemble!.frequency - 0.0924137) < 1e-9);
  assert.equal(parseLayout(r.ss).length, seq.length);
  const probs = parsePairProbs(r.dp);
  assert.deepEqual(probs[0], { i: 1, j: 72, p: 0.734588511 ** 2 });
  const conf = baseConfidence(f.mfe.structure, probs);
  assert.ok(conf[1] > 0.99 && conf.every((c) => c >= 0 && c <= 1.0000001));
  // Without pair probabilities there is no ensemble and no dot plot.
  const plain = parseRnafold((await rnafold(`>rna\n${seq}\n`, rnafoldArgs({ temperature: 37, noLP: true, circular: false, ensemble: false }))).out);
  assert.equal(plain.ensemble, undefined);
});

test("structure parts, pair types, CT and cleaning", () => {
  // Two hairpins joined by a multi loop, with a bulge and an interior loop.
  const db = "((((..((((...))))..((((...)).))))))";
  assert.equal(pairTable(db)[0], 34);
  const p = structureParts(db);
  assert.deepEqual(p, { pairs: 12, stems: 4, hairpins: 2, bulges: 1, interior: 0, multi: 1 });
  assert.deepEqual(structureParts("((..((...))..))"), { pairs: 4, stems: 2, hairpins: 1, bulges: 0, interior: 1, multi: 0 });
  assert.deepEqual(pairTypes("GGAAACCAAAUAGU", "((...))(.....)"), { gc: 2, au: 1, gu: 0, other: 0 });
  assert.throws(() => pairTable("(()"), /Unbalanced/);
  const ct = toCt("x", "GGAAACC", "((...))", -1.2).split("\n");
  assert.equal(ct[0], "    7  ENERGY = -1.20  x");
  assert.equal(ct[1], "    1 G     0     2     7     1");
  assert.deepEqual(cleanRna("acg tXu"), { seq: "ACGUNU", changed: 1 });
});

test("ncRNA search in RNAcentral", () => {
  const u = new URL(ncrnaSearchUrl({ term: "mir-21", type: "pre miRNA", taxon: "9606", start: 20, size: 20 }));
  assert.equal(u.searchParams.get("query"), 'mir-21 AND rna_type:"pre miRNA" AND TAXONOMY:9606');
  assert.equal(u.searchParams.get("start"), "20");
  const r = parseNcrnaSearch(JSON.parse(fx("rnacentral_search.json")));
  assert.equal(r.total, 6);
  const h = r.hits[0];
  assert.equal(h.urs, "URS00000AF93C");
  assert.equal(h.taxon, "9606");
  assert.equal(h.type, "pre miRNA");
  assert.equal(h.length, 72);
  assert.ok(h.databases.includes("miRBase") && h.databases.includes("Rfam"));
  assert.equal(h.ensemblGene, "ENSG00000284190");
  assert.equal(h.mirbase, "hsa-mir-21");
  assert.throws(() => parseNcrnaSearch({ diagnostics: { message: "bad query" } }), /bad query/);
  assert.equal(parseEnsemblRna([{ seq: "TGTCG" }]), "UGUCG");
});
