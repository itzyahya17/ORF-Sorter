import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { enaUrl, parseElinkIds, parseEna, parseScanProsite, parseUniprotEntry, parseUniref, scanPrositeUrl, uniprotEntryUrl } from "../src/tools/search/details.ts";
import { parseSeqSummary } from "../src/tools/search/sources.ts";

const fx = (name: string) => JSON.parse(readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8"));

test("UniProt entry: family, domains, PROSITE names and genes", () => {
  assert.match(uniprotEntryUrl("P69905"), /P69905\.json\?fields=.*xref_prosite/);
  const d = parseUniprotEntry(fx("uniprot_entry_p69905.json"));
  const sec = (t: string) => d.sections.find((s) => s.title === t)!;
  assert.equal(sec("About this protein").items.find((i) => i.label === "Family")!.value, "Belongs to the globin family");
  const dom = sec("Domains and families").items;
  assert.ok(dom.some((i) => i.label === "Pfam" && i.value === "PF00042 Globin"));
  assert.equal(d.prositeNames.PS01033, "GLOBIN");
  const gene = sec("Gene").items;
  assert.deepEqual(gene.filter((i) => i.label === "NCBI Gene").map((i) => i.value), ["3039", "3040"]);
  assert.ok(gene.some((i) => i.value === "ENSG00000188536"));
  assert.ok(d.sequence.startsWith("MVLSPADKTNVKAAWGKVGAHAGEYGAEALERMF"));
});

test("UniRef clusters and ScanProsite motifs", () => {
  const u = parseUniref(fx("uniref_p69905.json"))!;
  assert.deepEqual(u.items.map((i) => i.label), ["100% identical", "90% identical", "50% identical"]);
  assert.match(u.items[2].value, /^73 proteins \(Boreoeutheria\)$/);
  assert.equal(parseUniref({ results: [] }), null);
  const p = parseScanProsite(fx("scanprosite_hba.json"), { PS01033: "GLOBIN" });
  assert.deepEqual(p.items, [{ label: "2-142", value: "PS01033 GLOBIN, score 42.1", href: "https://prosite.expasy.org/PS01033" }]);
  assert.equal(parseScanProsite({ matchset: [] }).items[0].value, "No PROSITE motifs found.");
  assert.match(scanPrositeUrl("MVL"), /PSScan\.cgi\?seq=MVL&output=json$/);
});

test("protein to gene, nucleotide type and ENA record", () => {
  assert.deepEqual(parseElinkIds(fx("elink_protein_gene.json")), ["3039"]);
  const json = fx("ncbi-nucleotide-summary.json");
  const ids: string[] = json.result.uids;
  const hits = parseSeqSummary(json, ids, "ncbi-nucleotide");
  const k12 = hits.find((h) => h.id.startsWith("U00096"))!;
  const f = (l: string) => k12.fields.find((x) => x.label === l)?.value;
  assert.match(f("Type")!, /^Genomic DNA, circular$/);
  assert.equal(f("Strain"), "K-12");
  assert.ok(k12.fields.some((x) => x.value === "ENA" && x.href === "https://www.ebi.ac.uk/ena/browser/view/U00096"));
  assert.equal(k12.extra.insd, true);
  assert.match(enaUrl("U00096.3"), /accession%3D%22U00096%22/);
  const ena = parseEna(fx("ena_u00096.json"))!;
  assert.equal(ena.items.find((i) => i.label === "Strain")!.value, "K-12");
  assert.equal(parseEna([]), null);
});
