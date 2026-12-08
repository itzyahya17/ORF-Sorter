/**
 * NCBI databases with hit counts, and PubMed. Pure functions (URLs and reply parsers), unit tested
 * with saved replies in frontend/tests/fixtures/.
 */
import { EUTILS } from "./sources.ts";

/* ---------------- All databases ---------------- */

export type NcbiDb = { db: string; name: string; about: string; group: string };

/** The E-utilities databases most people use, grouped as on the NCBI home page. */
export const NCBI_DBS: NcbiDb[] = [
  { db: "pubmed", name: "PubMed", about: "Articles from life science journals", group: "Literature" },
  { db: "pmc", name: "PMC", about: "Free full-text articles", group: "Literature" },
  { db: "books", name: "Bookshelf", about: "Books and reports", group: "Literature" },
  { db: "mesh", name: "MeSH", about: "Subject headings used to index articles", group: "Literature" },
  { db: "nlmcatalog", name: "NLM Catalog", about: "Journals and books held by the library", group: "Literature" },
  { db: "gene", name: "Gene", about: "Genes, with location and function", group: "Genes" },
  { db: "nuccore", name: "Nucleotide", about: "DNA and RNA sequences (GenBank, RefSeq)", group: "Genes" },
  { db: "geoprofiles", name: "GEO Profiles", about: "Expression of single genes", group: "Genes" },
  { db: "gds", name: "GEO DataSets", about: "Gene expression studies", group: "Genes" },
  { db: "protein", name: "Protein", about: "Protein sequences", group: "Proteins" },
  { db: "ipg", name: "Identical Protein Groups", about: "The same protein from many records", group: "Proteins" },
  { db: "structure", name: "Structure", about: "3D structures (from PDB)", group: "Proteins" },
  { db: "cdd", name: "Conserved Domains", about: "Protein domain models", group: "Proteins" },
  { db: "protfam", name: "Protein Family Models", about: "Curated protein families", group: "Proteins" },
  { db: "assembly", name: "Assembly", about: "Genome assemblies", group: "Genomes" },
  { db: "bioproject", name: "BioProject", about: "Research projects", group: "Genomes" },
  { db: "biosample", name: "BioSample", about: "Descriptions of samples", group: "Genomes" },
  { db: "sra", name: "SRA", about: "Raw sequencing reads", group: "Genomes" },
  { db: "taxonomy", name: "Taxonomy", about: "Names and lineage of organisms", group: "Genomes" },
  { db: "snp", name: "dbSNP", about: "Short genetic variants", group: "Variation and health" },
  { db: "dbvar", name: "dbVar", about: "Large structural variants", group: "Variation and health" },
  { db: "clinvar", name: "ClinVar", about: "Variants and their link to disease", group: "Variation and health" },
  { db: "medgen", name: "MedGen", about: "Medical genetics terms", group: "Variation and health" },
  { db: "omim", name: "OMIM", about: "Human genes and genetic disorders", group: "Variation and health" },
  { db: "gtr", name: "GTR", about: "Genetic tests", group: "Variation and health" },
  { db: "pccompound", name: "PubChem Compound", about: "Chemical compounds", group: "Chemicals" },
  { db: "pcsubstance", name: "PubChem Substance", about: "Deposited chemical substances", group: "Chemicals" },
  { db: "pcassay", name: "PubChem BioAssay", about: "Results of biological tests", group: "Chemicals" },
];

export function countUrl(db: string, term: string): string {
  return `${EUTILS}esearch.fcgi?db=${db}&term=${encodeURIComponent(term)}&retmax=0&retmode=json`;
}

export function parseCount(json: any): number {
  const c = json?.esearchresult?.count;
  if (c === undefined) throw new Error(json?.esearchresult?.ERROR || json?.error || "No count in the reply.");
  return Number(c);
}

/** The page on the NCBI site that lists the same results. */
export function ncbiSiteUrl(db: string, term: string): string {
  const t = encodeURIComponent(term);
  if (db === "pubmed") return `https://pubmed.ncbi.nlm.nih.gov/?term=${t}`;
  if (db === "pccompound") return `https://pubchem.ncbi.nlm.nih.gov/#query=${t}&tab=compound`;
  if (db === "pcsubstance") return `https://pubchem.ncbi.nlm.nih.gov/#query=${t}&tab=substance`;
  if (db === "pcassay") return `https://pubchem.ncbi.nlm.nih.gov/#query=${t}&tab=bioassay`;
  if (db === "assembly") return `https://www.ncbi.nlm.nih.gov/datasets/genome/?taxon=${t}`;
  if (db === "omim") return `https://www.omim.org/search?search=${t}`;
  return `https://www.ncbi.nlm.nih.gov/${db}/?term=${t}`;
}

/* ---------------- PubMed ---------------- */

export type PubmedQuery = { term: string; from?: number; to?: number; sort: "relevance" | "date"; start: number; size: number };

export function pubmedSearchUrl(q: PubmedQuery): string {
  const p = new URLSearchParams({ db: "pubmed", term: q.term, retmode: "json", retstart: String(q.start), retmax: String(q.size), sort: q.sort === "date" ? "pub_date" : "relevance" });
  if (q.from || q.to) {
    p.set("datetype", "pdat");
    p.set("mindate", String(q.from || 1800));
    p.set("maxdate", String(q.to || 3000));
  }
  return `${EUTILS}esearch.fcgi?${p}`;
}

export function pubmedSummaryUrl(ids: string[]): string {
  return `${EUTILS}esummary.fcgi?db=pubmed&id=${ids.join(",")}&retmode=json`;
}

export function pubmedAbstractUrl(id: string): string {
  return `${EUTILS}efetch.fcgi?db=pubmed&id=${encodeURIComponent(id)}&rettype=abstract&retmode=xml`;
}

export type Article = {
  pmid: string;
  title: string;
  authors: string[];
  journal: string;
  year: string;
  date: string;
  volume: string;
  issue: string;
  pages: string;
  doi: string;
  pmc: string;
  types: string[];
};

const decode = (s: string) =>
  s
    .replace(/<[^>]+>/g, "")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&amp;/g, "&");

export function parsePubmedSearch(json: any): { ids: string[]; total: number } {
  const r = json?.esearchresult;
  if (!r) throw new Error("PubMed sent a reply BioLoom could not read.");
  return { ids: r.idlist || [], total: Number(r.count || 0) };
}

export function parsePubmedSummary(json: any, ids: string[]): Article[] {
  const res = json?.result || {};
  return ids
    .map((id) => res[id])
    .filter((x: any) => x && !x.error)
    .map((x: any) => {
      const ids2: { idtype: string; value: string }[] = x.articleids || [];
      const year = (String(x.pubdate || x.epubdate || "").match(/\d{4}/) || [""])[0];
      return {
        pmid: String(x.uid),
        title: decode(String(x.title || "")).replace(/\s+/g, " ").trim(),
        authors: (x.authors || []).filter((a: any) => a.authtype === "Author" || !a.authtype).map((a: any) => String(a.name)),
        journal: String(x.source || x.fulljournalname || ""),
        year,
        date: String(x.pubdate || ""),
        volume: String(x.volume || ""),
        issue: String(x.issue || ""),
        pages: String(x.pages || ""),
        doi: ids2.find((i) => i.idtype === "doi")?.value || "",
        pmc: ids2.find((i) => i.idtype === "pmc")?.value || "",
        types: (x.pubtype || []).map(String),
      };
    });
}

export type Abstract = { sections: { label: string; text: string }[]; keywords: string[] };

/** The abstract from PubMed's XML: each AbstractText, with its label when the abstract is structured. */
export function parseAbstract(xml: string): Abstract {
  const sections: { label: string; text: string }[] = [];
  const block = xml.match(/<Abstract>([\s\S]*?)<\/Abstract>/)?.[1] || "";
  for (const m of block.matchAll(/<AbstractText([^>]*)>([\s\S]*?)<\/AbstractText>/g)) {
    const label = m[1].match(/Label="([^"]*)"/)?.[1] || "";
    sections.push({ label: decode(label), text: decode(m[2]).replace(/\s+/g, " ").trim() });
  }
  const keywords = [...xml.matchAll(/<Keyword[^>]*>([\s\S]*?)<\/Keyword>/g)].map((m) => decode(m[1]).trim()).filter(Boolean);
  return { sections, keywords };
}

/** "Smith J, Doe A, et al." with up to `max` names. */
export function authorLine(a: string[], max = 3): string {
  if (!a.length) return "";
  return a.length > max ? `${a.slice(0, max).join(", ")}, et al.` : a.join(", ");
}

/** One reference in a plain, common style (like NLM/Vancouver). */
export function citation(x: Article): string {
  const where = [x.volume && `${x.volume}${x.issue ? `(${x.issue})` : ""}`, x.pages].filter(Boolean).join(":");
  const who = authorLine(x.authors, 6);
  return `${who}${who && !who.endsWith(".") ? "." : ""} ${x.title} ${x.journal}. ${x.year}${where ? `;${where}` : ""}.${x.doi ? ` doi:${x.doi}.` : ""} PMID: ${x.pmid}.`.replace(/\s+/g, " ").trim();
}

/** RIS, the format reference managers (Zotero, EndNote, Mendeley) import. */
export function toRis(list: Article[]): string {
  return list
    .map((x) => {
      const lines = ["TY  - JOUR", `TI  - ${x.title}`, ...x.authors.map((a) => `AU  - ${a}`), `JO  - ${x.journal}`, `PY  - ${x.year}`];
      if (x.volume) lines.push(`VL  - ${x.volume}`);
      if (x.issue) lines.push(`IS  - ${x.issue}`);
      if (x.pages) lines.push(`SP  - ${x.pages}`);
      if (x.doi) lines.push(`DO  - ${x.doi}`);
      lines.push(`AN  - PMID:${x.pmid}`, `UR  - https://pubmed.ncbi.nlm.nih.gov/${x.pmid}/`, "ER  - ");
      return lines.join("\r\n");
    })
    .join("\r\n\r\n") + "\r\n";
}
