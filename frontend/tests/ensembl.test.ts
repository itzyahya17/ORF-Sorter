import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { geneLookupUrl, parseAssembly, parseGene, parseSpecies } from "../src/tools/search/ensembl.ts";

const fx = (name: string) => JSON.parse(readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8"));

test("yeast assembly: 16 chromosomes plus the mitochondrion", () => {
  const a = parseAssembly(fx("ensembl_assembly_yeast.json"));
  assert.equal(a.assembly, "R64-1-1");
  assert.equal(a.chromosomes.length, 16);
  assert.deepEqual(a.organelles.map((r) => r.name), ["Mito"]);
  assert.equal(a.chromosomes[0].name, "I");
  assert.equal(a.total, 12157105);
  assert.equal(a.largest!.name, "IV");
  assert.equal(a.smallest!.name, "I");
  assert.equal(a.regions, 17);
  assert.ok(a.n50 > 900_000 && a.n50 < 1_100_000, String(a.n50));
});

test("gene lookup by symbol or Ensembl ID", () => {
  assert.match(geneLookupUrl("homo_sapiens", "BRCA2"), /lookup\/symbol\/homo_sapiens\/BRCA2\?/);
  assert.match(geneLookupUrl("homo_sapiens", "ENSG00000139618"), /lookup\/id\/ENSG00000139618\?/);
  const g = parseGene(fx("ensembl_symbol_brca2.json"));
  assert.deepEqual([g.id, g.symbol, g.region, g.start, g.end, g.strand, g.biotype], ["ENSG00000139618", "BRCA2", "13", 32315086, 32400268, 1, "protein coding"]);
  assert.equal(g.description, "BRCA2 DNA repair associated");
  assert.throws(() => parseGene({ error: "No valid lookup found" }), /not found/);
});

test("species list is sorted by name", () => {
  const s = parseSpecies({ species: [{ name: "b_b", display_name: "Zebra" }, { name: "a_a", display_name: "Aardvark", common_name: "aardvark" }] });
  assert.deepEqual(s.map((x) => x.name), ["a_a", "b_b"]);
});
