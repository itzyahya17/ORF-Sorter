import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  assemblyTotalLength,
  esearchUrl,
  formatLength,
  parseAlphafold,
  parseAssemblySummary,
  parseEnsemblLookup,
  parseEnsemblXrefs,
  parseEsearch,
  parseGeneSummary,
  parseLinkNext,
  parseQuery,
  parseRcsbEntries,
  parseRcsbSearch,
  parseSeqSummary,
  parseSequenceReports,
  parseUniprot,
  parseEbiSearch,
  ebiSearchUrl,
  ebiToUniprot,
  pdbChainsFasta,
  uniprotFunction,
  uniprotQuery,
  type PdbChain,
} from "../src/tools/search/sources.ts";

const fx = (name: string) => JSON.parse(readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8"));

test("query parsing finds IDs and species", () => {
  assert.equal(parseQuery("P69905").kind, "uniprot");
  assert.equal(parseQuery("1A3N").kind, "pdb");
  assert.equal(parseQuery("ENSG00000254647").kind, "ensembl");
  assert.equal(parseQuery("NC_000913.3").kind, "accession");
  assert.equal(parseQuery("GCF_000005845.2").kind, "accession");
  assert.equal(parseQuery("dnaA").kind, "text");
  const q = parseQuery("  insulin   human ");
  assert.equal(q.raw, "insulin human");
  assert.equal(q.terms, "insulin");
  assert.equal(q.organism?.taxid, 9606);
  const e = parseQuery("dnaA E. coli");
  assert.equal(e.terms, "dnaA");
  assert.equal(e.organism?.scientific, "Escherichia coli");
  // A species word alone stays the search term.
  assert.equal(parseQuery("human").terms, "human");
});

test("NCBI search adds species filter and relevance sort", () => {
  const url = new URL(esearchUrl("ncbi-protein", parseQuery("insulin human"), 0, 8));
  assert.equal(url.searchParams.get("db"), "protein");
  assert.equal(url.searchParams.get("sort"), "relevance");
  assert.equal(url.searchParams.get("term"), '(insulin) AND "Homo sapiens"[Organism]');
  assert.deepEqual(parseEsearch({ esearchresult: { count: "12", idlist: ["1", "2"] } }), { ids: ["1", "2"], total: 12 });
  const gene = new URL(esearchUrl("ncbi-gene", parseQuery("dnaA"), 0, 8));
  assert.equal(gene.searchParams.get("term"), "(dnaA) AND alive[prop]");
  assert.throws(() => parseEsearch({ error: "API rate limit exceeded" }), /rate limit/);
});

test("NCBI gene summary gives location and a gene download", () => {
  const [ins] = parseGeneSummary(fx("ncbi-gene-summary.json"), ["3630"]);
  assert.equal(ins.id, "3630");
  assert.match(ins.title, /^INS · insulin/);
  assert.equal(ins.organism, "Homo sapiens");
  // chrstart 2161208, chrstop 2159778 (0-based) is the minus strand.
  assert.deepEqual(ins.extra.range, { acc: "NC_000011.10", start: 2159779, stop: 2161209, strand: 2 });
  assert.equal(ins.length, 1431);
  assert.equal(ins.saves[0].kind, "dna");
});

test("NCBI protein summary", () => {
  const [p] = parseSeqSummary(fx("ncbi-protein-summary.json"), ["4504671"], "ncbi-protein");
  assert.match(p.id, /^NP_/);
  assert.equal(p.unit, "aa");
  assert.equal(p.organism, "Homo sapiens");
  assert.equal(p.saves[0].kind, "protein");
  assert.ok(p.tags.includes("RefSeq"));
});

test("NCBI assembly summary and sequence list", () => {
  const json = fx("ncbi-assembly-summary.json");
  const uid = json.result.uids[0];
  const [g] = parseAssemblySummary(json, [uid]);
  assert.equal(g.id, "GCF_000005845.2");
  assert.equal(g.length, 4641652);
  assert.ok(g.tags.includes("Complete"));
  assert.equal(assemblyTotalLength('<Stat category="total_length" sequence_tag="all">42</Stat>'), 42);
  assert.deepEqual(parseSequenceReports(fx("datasets-sequence-reports.json")), { accessions: ["NC_000913.3"], total: 1 });
});

test("UniProt reply, query and paging", () => {
  const json = {
    results: [
      {
        entryType: "UniProtKB reviewed (Swiss-Prot)",
        primaryAccession: "P69905",
        uniProtkbId: "HBA_HUMAN",
        proteinDescription: { recommendedName: { fullName: { value: "Hemoglobin subunit alpha" } } },
        genes: [{ geneName: { value: "HBA1" } }],
        organism: { scientificName: "Homo sapiens", taxonId: 9606 },
        sequence: { length: 142 },
      },
      {
        entryType: "UniProtKB unreviewed (TrEMBL)",
        primaryAccession: "A0A000",
        proteinDescription: { submissionNames: [{ fullName: { value: "Something" } }] },
        organism: { scientificName: "Bacillus" },
        sequence: { length: 20 },
      },
    ],
  };
  const [a, b] = parseUniprot(json);
  assert.equal(a.title, "Hemoglobin subunit alpha (HBA1)");
  assert.deepEqual(a.tags, ["Reviewed"]);
  assert.equal(b.title, "Something");
  assert.deepEqual(b.tags, []);
  assert.equal(uniprotQuery(parseQuery("P69905")), "accession:P69905");
  assert.equal(uniprotQuery(parseQuery("insulin human")), "(insulin) AND (taxonomy_id:9606)");
  assert.equal(
    parseLinkNext('<https://rest.uniprot.org/uniprotkb/search?cursor=abc&size=8>; rel="next"'),
    "https://rest.uniprot.org/uniprotkb/search?cursor=abc&size=8",
  );
  assert.equal(parseLinkNext(null), null);
  assert.equal(uniprotFunction({ comments: [{ commentType: "FUNCTION", texts: [{ value: "Carries oxygen." }] }] }), "Carries oxygen.");
});

test("EBI fallback for UniProt", () => {
  const url = new URL(ebiSearchUrl(parseQuery("insulin human"), 0, 8));
  assert.equal(url.searchParams.get("query"), 'insulin AND organism_scientific_name:"Homo sapiens"');
  assert.deepEqual(parseEbiSearch({ hitCount: 737, entries: [{ acc: "P01308", id: "INS_HUMAN" }] }), {
    accessions: ["P01308"],
    total: 737,
  });
  const entry = ebiToUniprot({
    accession: "P01308",
    id: "INS_HUMAN",
    info: { type: "Swiss-Prot" },
    protein: { recommendedName: { fullName: { value: "Insulin" } } },
    gene: [{ name: { value: "INS" } }],
    organism: { names: [{ type: "scientific", value: "Homo sapiens" }] },
    sequence: { length: 110, sequence: "MALW" },
    comments: [{ type: "FUNCTION", text: [{ value: "Lowers blood glucose." }] }],
  });
  const [h] = parseUniprot({ results: [entry] });
  assert.equal(h.title, "Insulin (INS)");
  assert.deepEqual(h.tags, ["Reviewed"]);
  assert.equal(uniprotFunction(entry), "Lowers blood glucose.");
});

test("RCSB PDB entries", () => {
  assert.deepEqual(parseRcsbSearch({ total_count: 3, result_set: [{ identifier: "1A3N" }] }), { ids: ["1A3N"], total: 3 });
  assert.deepEqual(parseRcsbSearch(null), { ids: [], total: 0 });
  const [e] = parseRcsbEntries(fx("rcsb-entries.json"), ["1a3n"]);
  assert.equal(e.id, "1A3N");
  assert.equal(e.organism, "Homo sapiens");
  const res = e.fields.find((f) => f.label === "Resolution");
  assert.equal(res?.value, "1.80 Å");
  const fasta = pdbChainsFasta(e.id, e.extra.chains as PdbChain[]);
  assert.match(fasta, /^>1A3N_A,C /);
  assert.ok(fasta.split("\n").every((l) => l.length <= 80));
});

test("AlphaFold DB model", () => {
  const h = parseAlphafold(fx("alphafold.json"));
  assert.ok(h);
  assert.equal(h.id, "P69905");
  assert.equal(h.length, 142);
  assert.ok(h.saves.some((s) => s.kind === "structure"));
  assert.match(h.tags[0], /^pLDDT \d+$/);
  assert.equal(parseAlphafold([]), null);
});

test("Ensembl lookup", () => {
  assert.deepEqual(parseEnsemblXrefs([{ id: "ENSG00000254647", type: "gene" }, { id: "ENSG00000254647", type: "gene" }]), [
    "ENSG00000254647",
  ]);
  const [g] = parseEnsemblLookup(fx("ensembl-lookup.json"), ["ENSG00000254647"]);
  assert.equal(g.title, "INS · insulin");
  assert.equal(g.organism, "Homo sapiens");
  assert.equal(g.length, 1443);
  assert.equal(g.extra.transcript, "ENST00000381330");
  assert.equal(g.saves.length, 2);
});

test("length labels", () => {
  assert.equal(formatLength(142, "aa"), "142 aa");
  assert.equal(formatLength(1431, "bp"), "1,431 bp");
  assert.equal(formatLength(52_000, "bp"), "52.0 kb");
  assert.equal(formatLength(4_641_652, "bp"), "4.64 Mb");
});
