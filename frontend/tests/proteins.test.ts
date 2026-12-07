import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { PRINT_COLORS } from "../src/tools/proteins/charts.ts";
import { HBA_HUMAN } from "../src/tools/proteins/examples.ts";
import { domainMapSvg, lanes, matchesGff, mergeSpans, parseInterproApi, parseInterproScan, type DomainReport } from "../src/tools/proteins/interpro.ts";
import { describe, parsePhobius, topologyGff } from "../src/tools/proteins/phobius.ts";
import { cleanProtein, hydropathy, proteinProps } from "../src/tools/proteins/protparam.ts";
import { readId } from "../src/tools/proteins/structure.ts";

const fixture = (name: string) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8");
const hba = HBA_HUMAN.split("\n").slice(1).join("");

test("protein properties of hemoglobin alpha match ExPASy ProtParam", () => {
  const p = proteinProps(hba);
  assert.equal(p.length, 142);
  assert.equal(p.massAverage.toFixed(2), "15257.36");
  assert.equal(p.pI.toFixed(2), "8.72");
  assert.equal(p.extinctionReduced, 9970);
  assert.equal(p.unknown, 0);
});

test("a stop at the end is trimmed and unknown letters are counted", () => {
  assert.deepEqual(cleanProtein("mk v*"), { seq: "MKV", trimmedStop: true });
  const p = proteinProps("MKXV*");
  assert.equal(p.trimmedStop, true);
  assert.equal(p.unknown, 1);
  assert.equal(p.unknownLetters, "X");
});

test("hydropathy windows are centred on residues", () => {
  const h = hydropathy("IIIIIIIIIKKKKKKKKK", 9);
  assert.equal(h.length, 10);
  assert.equal(h[0].pos, 5);
  assert.equal(h[0].value, 4.5);
});

test("InterPro API reply for p53", () => {
  const r = parseInterproApi([JSON.parse(fixture("interpro_p53.json"))]);
  assert.equal(r.length, 393);
  assert.equal(r.entries.length, 9);
  const dbd = r.entries.find((e) => e.acc === "IPR011615");
  assert.equal(dbd?.type, "domain");
  assert.deepEqual(dbd?.spans, [{ start: 100, end: 288 }]);
  // Bars on one lane never overlap.
  for (const lane of lanes(r.entries)) {
    for (let i = 1; i < lane.length; i++) assert.ok(lane[i].spans[0].start > lane[i - 1].spans[lane[i - 1].spans.length - 1].end);
  }
});

test("InterProScan reply for hemoglobin alpha", () => {
  const r = parseInterproScan(JSON.parse(fixture("interproscan_hba.json")));
  assert.equal(r.length, 142);
  assert.ok(r.entries.some((e) => e.acc === "IPR000971" && e.type === "domain"));
  assert.ok(r.members.length >= 5);
  const report: DomainReport = { id: "HBA", title: "HBA", source: "interproscan", ...r };
  assert.match(matchesGff(report, true), /^##gff-version 3/);
  const map = domainMapSvg(r.length, r.entries, 800, PRINT_COLORS);
  assert.match(map.svg, /<svg/);
  assert.ok(map.bars.every((b) => b.x0 >= 0 && b.x1 <= 800));
});

test("touching spans are merged", () => {
  assert.deepEqual(mergeSpans([{ start: 10, end: 20 }, { start: 1, end: 5 }, { start: 21, end: 30 }]), [
    { start: 1, end: 5 },
    { start: 10, end: 30 },
  ]);
});

test("Phobius result for glycophorin A", () => {
  const [t] = parsePhobius(fixture("phobius_glpa.txt"));
  assert.equal(t.id, "GLPA_HUMAN");
  assert.equal(t.length, 150);
  assert.deepEqual(t.signal?.h, [5, 15]);
  assert.equal(t.helices, 1);
  assert.deepEqual(t.regions.find((r) => r.kind === "membrane"), { start: 92, end: 114, kind: "membrane" });
  assert.match(describe(t), /1 membrane helix,/);
  assert.match(topologyGff([t]), /GLPA_HUMAN/);
});

test("structure IDs", () => {
  assert.deepEqual(readId("4hhb"), { kind: "pdb", id: "4HHB" });
  assert.deepEqual(readId("p69905"), { kind: "uniprot", acc: "P69905" });
  assert.deepEqual(readId("hello"), { kind: "none" });
});
