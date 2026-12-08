import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { citation, countUrl, NCBI_DBS, ncbiSiteUrl, parseAbstract, parseCount, parsePubmedSearch, parsePubmedSummary, pubmedSearchUrl, toRis } from "../src/tools/search/ncbi.ts";

const fx = (name: string) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8");

test("database counts: URL and reply", () => {
  assert.equal(new Set(NCBI_DBS.map((d) => d.db)).size, NCBI_DBS.length);
  assert.match(countUrl("gene", "dnaA E. coli"), /db=gene&term=dnaA%20E\.%20coli&retmax=0&retmode=json/);
  assert.equal(parseCount(JSON.parse(fx("ncbi_count_gene.json"))), 19190);
  assert.throws(() => parseCount({ esearchresult: { ERROR: "Invalid db name" } }), /Invalid db/);
  assert.equal(ncbiSiteUrl("pubmed", "a b"), "https://pubmed.ncbi.nlm.nih.gov/?term=a%20b");
  assert.equal(ncbiSiteUrl("clinvar", "BRCA1"), "https://www.ncbi.nlm.nih.gov/clinvar/?term=BRCA1");
});

test("PubMed search with a year range, newest first", () => {
  const u = new URL(pubmedSearchUrl({ term: "CRISPR Cas9 bacteria", from: 2020, to: 2022, sort: "date", start: 20, size: 20 }));
  assert.equal(u.searchParams.get("mindate"), "2020");
  assert.equal(u.searchParams.get("maxdate"), "2022");
  assert.equal(u.searchParams.get("datetype"), "pdat");
  assert.equal(u.searchParams.get("sort"), "pub_date");
  assert.equal(u.searchParams.get("retstart"), "20");
  assert.equal(new URL(pubmedSearchUrl({ term: "x", sort: "relevance", start: 0, size: 5 })).searchParams.get("mindate"), null);
});

test("PubMed summaries: title, authors, journal, year, DOI", () => {
  const s = parsePubmedSearch(JSON.parse(fx("pubmed_search.json")));
  assert.equal(s.ids.length, 5);
  assert.ok(s.total > 100);
  const list = parsePubmedSummary(JSON.parse(fx("pubmed_summary.json")), s.ids);
  assert.equal(list.length, 5);
  const a = list.find((x) => x.pmid === "33339441")!;
  assert.equal(a.title, "Various Aspects of a Gene Editing System-CRISPR-Cas9.");
  assert.equal(a.journal, "Int J Mol Sci");
  assert.equal(a.year, "2020");
  assert.equal(a.doi, "10.3390/ijms21249604");
  assert.equal(a.pmc, "PMC7767219");
  assert.equal(a.authors.length, 6);
  for (const x of list) assert.ok(Number(x.year) >= 2020 && Number(x.year) <= 2022, x.year);
  assert.match(citation(a), /^[^.]+\. Various Aspects .+ Int J Mol Sci\. 2020;.+ doi:10\.3390\/ijms21249604\. PMID: 33339441\.$/);
  const ris = toRis([a]);
  assert.match(ris, /^TY {2}- JOUR\r\n/);
  assert.match(ris, /AN {2}- PMID:33339441\r\nUR {2}- https:\/\/pubmed\.ncbi\.nlm\.nih\.gov\/33339441\/\r\nER {2}- /);
});

test("abstract sections and keywords from PubMed XML", () => {
  const ab = parseAbstract(fx("pubmed_abstract.xml"));
  assert.deepEqual(ab.sections.map((s) => s.label), ["BACKGROUND", "RESULTS"]);
  assert.equal(ab.sections[0].text, "Bacteria start copying their DNA at oriC, where DnaA binds & opens the strands.");
  assert.equal(ab.sections[1].text, "We found 3 boxes with the motif TTATCCACA (α = 0.05).");
  assert.deepEqual(ab.keywords, ["DnaA", "replication origin"]);
  assert.deepEqual(parseAbstract("<PubmedArticle></PubmedArticle>").sections, []);
});
