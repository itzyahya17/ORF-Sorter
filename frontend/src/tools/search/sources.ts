/**
 * Search sources: query parsing, request URLs and response parsers.
 * Pure functions only (no fetch), so they can be tested with `node --test`.
 */
import { isoelectricPoint, molecularWeight } from "../proteins/protparam.ts";

export type SourceId =
  | "ncbi-gene"
  | "ncbi-protein"
  | "ncbi-nucleotide"
  | "ncbi-genome"
  | "uniprot"
  | "pdb"
  | "alphafold"
  | "ensembl";

export type DataKind = "dna" | "protein" | "structure";

export type SourceInfo = {
  id: SourceId;
  name: string;
  site: string;
  pageSize: number;
};

export const SOURCES: SourceInfo[] = [
  { id: "ncbi-gene", name: "NCBI Gene", site: "https://www.ncbi.nlm.nih.gov/gene/", pageSize: 8 },
  { id: "uniprot", name: "UniProt", site: "https://www.uniprot.org/", pageSize: 8 },
  { id: "pdb", name: "RCSB PDB", site: "https://www.rcsb.org/", pageSize: 8 },
  { id: "alphafold", name: "AlphaFold DB", site: "https://alphafold.ebi.ac.uk/", pageSize: 5 },
  { id: "ensembl", name: "Ensembl", site: "https://www.ensembl.org/", pageSize: 8 },
  { id: "ncbi-protein", name: "NCBI Protein", site: "https://www.ncbi.nlm.nih.gov/protein/", pageSize: 8 },
  { id: "ncbi-nucleotide", name: "NCBI Nucleotide", site: "https://www.ncbi.nlm.nih.gov/nuccore/", pageSize: 8 },
  { id: "ncbi-genome", name: "NCBI Genome", site: "https://www.ncbi.nlm.nih.gov/datasets/genome/", pageSize: 8 },
];

export function sourceInfo(id: SourceId): SourceInfo {
  return SOURCES.find((s) => s.id === id)!;
}

export type Field = { label: string; value: string; href?: string };

export type SaveOption = {
  key: string;
  label: string;
  kind: DataKind;
  filename: string;
  /** Rough size in bytes, used to warn before big downloads. */
  approxBytes?: number;
};

export type Hit = {
  source: SourceId;
  id: string;
  title: string;
  organism?: string;
  length?: number;
  unit?: "bp" | "aa";
  tags: string[];
  fields: Field[];
  summary?: string;
  link: string;
  saves: SaveOption[];
  /** Source specific data the client needs for downloads. */
  extra: Record<string, unknown>;
};

export type Page = {
  hits: Hit[];
  total: number | null;
  /** Cursor for the next page, or null when there is no more. */
  next: string | null;
};

/* ---------------- query parsing ---------------- */

export type Organism = { words: string[]; scientific: string; taxid: number; ensembl?: string };

export const ORGANISMS: Organism[] = [
  { words: ["human", "humans", "homo sapiens"], scientific: "Homo sapiens", taxid: 9606, ensembl: "homo_sapiens" },
  { words: ["mouse", "mice", "mus musculus"], scientific: "Mus musculus", taxid: 10090, ensembl: "mus_musculus" },
  { words: ["rat", "rattus norvegicus"], scientific: "Rattus norvegicus", taxid: 10116, ensembl: "rattus_norvegicus" },
  { words: ["zebrafish", "danio rerio"], scientific: "Danio rerio", taxid: 7955, ensembl: "danio_rerio" },
  { words: ["chicken", "gallus gallus"], scientific: "Gallus gallus", taxid: 9031, ensembl: "gallus_gallus" },
  { words: ["cow", "cattle", "bos taurus"], scientific: "Bos taurus", taxid: 9913, ensembl: "bos_taurus" },
  { words: ["pig", "sus scrofa"], scientific: "Sus scrofa", taxid: 9823, ensembl: "sus_scrofa" },
  { words: ["dog", "canis familiaris"], scientific: "Canis lupus familiaris", taxid: 9615, ensembl: "canis_lupus_familiaris" },
  { words: ["fly", "drosophila", "drosophila melanogaster"], scientific: "Drosophila melanogaster", taxid: 7227, ensembl: "drosophila_melanogaster" },
  { words: ["worm", "c. elegans", "c elegans", "caenorhabditis elegans"], scientific: "Caenorhabditis elegans", taxid: 6239, ensembl: "caenorhabditis_elegans" },
  { words: ["yeast", "saccharomyces cerevisiae"], scientific: "Saccharomyces cerevisiae", taxid: 4932, ensembl: "saccharomyces_cerevisiae" },
  { words: ["arabidopsis", "arabidopsis thaliana"], scientific: "Arabidopsis thaliana", taxid: 3702, ensembl: "arabidopsis_thaliana" },
  { words: ["e. coli", "e coli", "ecoli", "escherichia coli"], scientific: "Escherichia coli", taxid: 562 },
];

export type QueryKind = "uniprot" | "pdb" | "ensembl" | "accession" | "text";

export type ParsedQuery = {
  raw: string;
  /** Query with the organism words taken out. */
  terms: string;
  organism?: Organism;
  kind: QueryKind;
};

const UNIPROT_ACC = /^([OPQ][0-9][A-Z0-9]{3}[0-9]|[A-NR-Z][0-9]([A-Z][A-Z0-9]{2}[0-9]){1,2})(\.\d+)?$/i;
const PDB_ID = /^[0-9][A-Z0-9]{3}$/i;
const ENSEMBL_ID = /^ENS[A-Z]*[GTPE]\d{11}(\.\d+)?$/i;
const NCBI_ACC = /^([A-Z]{1,2}_?\d{5,9}|[A-Z]{2}_\d+|GC[AF]_\d{9})(\.\d+)?$/i;

export function parseQuery(input: string): ParsedQuery {
  const raw = input.trim().replace(/\s+/g, " ");
  let terms = raw;
  let organism: Organism | undefined;
  const lower = ` ${raw.toLowerCase()} `;
  for (const org of ORGANISMS) {
    const word = [...org.words].sort((a, b) => b.length - a.length).find((w) => lower.includes(` ${w} `));
    if (word) {
      organism = org;
      const at = lower.indexOf(` ${word} `);
      terms = (raw.slice(0, at) + " " + raw.slice(at + word.length)).trim().replace(/\s+/g, " ");
      break;
    }
  }
  if (!terms) terms = raw;
  let kind: QueryKind = "text";
  if (!terms.includes(" ")) {
    if (PDB_ID.test(terms)) kind = "pdb";
    else if (ENSEMBL_ID.test(terms)) kind = "ensembl";
    else if (UNIPROT_ACC.test(terms) && /\d/.test(terms.slice(1))) kind = "uniprot";
    else if (NCBI_ACC.test(terms)) kind = "accession";
  }
  return { raw, terms, organism, kind };
}

/* ---------------- NCBI E-utilities ---------------- */

export const EUTILS = "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/";

export function ncbiDb(source: SourceId): string {
  if (source === "ncbi-gene") return "gene";
  if (source === "ncbi-protein") return "protein";
  if (source === "ncbi-nucleotide") return "nuccore";
  return "assembly";
}

export function ncbiTerm(q: ParsedQuery): string {
  if (q.kind !== "text" || !q.organism) return q.kind === "text" ? q.raw : q.terms;
  return `(${q.terms}) AND "${q.organism.scientific}"[Organism]`;
}

export function esearchUrl(source: SourceId, q: ParsedQuery, start: number, size: number): string {
  // Leave out discontinued gene records.
  const term = source === "ncbi-gene" && q.kind === "text" ? `(${ncbiTerm(q)}) AND alive[prop]` : ncbiTerm(q);
  const p = new URLSearchParams({
    db: ncbiDb(source),
    term,
    retmode: "json",
    retmax: String(size),
    retstart: String(start),
    sort: "relevance",
  });
  return `${EUTILS}esearch.fcgi?${p}`;
}

export function esummaryUrl(source: SourceId, ids: string[]): string {
  const p = new URLSearchParams({ db: ncbiDb(source), id: ids.join(","), retmode: "json" });
  return `${EUTILS}esummary.fcgi?${p}`;
}

export function efetchFastaUrl(db: "nuccore" | "protein", id: string, range?: { start: number; stop: number; strand: 1 | 2 }): string {
  const p = new URLSearchParams({ db, id, rettype: "fasta", retmode: "text" });
  if (range) {
    p.set("seq_start", String(range.start));
    p.set("seq_stop", String(range.stop));
    p.set("strand", String(range.strand));
  }
  return `${EUTILS}efetch.fcgi?${p}`;
}

/** NCBI Datasets lists every sequence in an assembly (ELink for assemblies is unreliable). */
export function sequenceReportsUrl(assemblyAccession: string): string {
  return `https://api.ncbi.nlm.nih.gov/datasets/v2/genome/accession/${encodeURIComponent(assemblyAccession)}/sequence_reports?page_size=1000`;
}

type Json = Record<string, any>;

export function parseEsearch(json: Json): { ids: string[]; total: number } {
  const r = json?.esearchresult;
  if (!r) throw new Error(json?.error || "NCBI sent an unexpected reply.");
  return { ids: (r.idlist as string[]) || [], total: Number(r.count) || 0 };
}

function summaryItems(json: Json, ids: string[]): Json[] {
  const res = json?.result;
  if (!res) return [];
  const order: string[] = res.uids || ids;
  return order.map((u) => res[u]).filter((x: Json | undefined) => x && !x.error);
}

function fastaName(base: string): string {
  return base.replace(/[^A-Za-z0-9._-]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 80) || "sequence";
}

export function parseGeneSummary(json: Json, ids: string[]): Hit[] {
  return summaryItems(json, ids).map((g) => {
    const info: Json | undefined = (g.genomicinfo || [])[0];
    const org = g.organism?.scientificname || "";
    const fields: Field[] = [
      { label: "Gene ID", value: String(g.uid), href: `https://www.ncbi.nlm.nih.gov/gene/${g.uid}` },
      { label: "Symbol", value: g.name || "" },
      { label: "Organism", value: org },
    ];
    if (g.otheraliases) fields.push({ label: "Also known as", value: g.otheraliases });
    if (g.chromosome) fields.push({ label: "Chromosome", value: g.chromosome });
    if (g.maplocation) fields.push({ label: "Map location", value: g.maplocation });
    const saves: SaveOption[] = [];
    let length: number | undefined;
    const extra: Json = {};
    if (info && info.chraccver && info.chrstart != null && info.chrstop != null) {
      const a = Number(info.chrstart);
      const b = Number(info.chrstop);
      length = Math.abs(b - a) + 1;
      const start = Math.min(a, b) + 1;
      const stop = Math.max(a, b) + 1;
      const strand: 1 | 2 = a > b ? 2 : 1;
      fields.push({
        label: "Location",
        value: `${info.chraccver}:${start.toLocaleString("en-US")}-${stop.toLocaleString("en-US")} (${strand === 1 ? "+" : "-"})`,
      });
      extra.range = { acc: info.chraccver, start, stop, strand };
      saves.push({
        key: "gene",
        label: "Gene sequence (FASTA)",
        kind: "dna",
        filename: `${fastaName(g.name || "gene")}_${g.uid}.fasta`,
        approxBytes: length,
      });
    }
    return {
      source: "ncbi-gene" as const,
      id: String(g.uid),
      title: [g.name, g.description].filter(Boolean).join(" · ") || `Gene ${g.uid}`,
      organism: org,
      length,
      unit: length ? ("bp" as const) : undefined,
      tags: g.status && Number(g.status) !== 0 ? ["Replaced"] : [],
      fields,
      summary: g.summary || undefined,
      link: `https://www.ncbi.nlm.nih.gov/gene/${g.uid}`,
      saves,
      extra,
    };
  });
}

export function parseSeqSummary(json: Json, ids: string[], source: "ncbi-protein" | "ncbi-nucleotide"): Hit[] {
  const protein = source === "ncbi-protein";
  return summaryItems(json, ids).map((s) => {
    const acc: string = s.accessionversion || s.caption || String(s.uid);
    const len = Number(s.slen) || undefined;
    const path = protein ? "protein" : "nuccore";
    const fields: Field[] = [
      { label: "Accession", value: acc, href: `https://www.ncbi.nlm.nih.gov/${path}/${acc}` },
      { label: "Organism", value: s.organism || "" },
    ];
    if (len) fields.push({ label: "Length", value: `${len.toLocaleString("en-US")} ${protein ? "aa" : "bp"}` });
    if (!protein) {
      const type = [s.biomol && s.biomol !== "genomic" ? String(s.biomol) : s.moltype ? `genomic ${String(s.moltype).toUpperCase()}` : "", s.topology].filter(Boolean).join(", ");
      if (type) fields.push({ label: "Type", value: type.charAt(0).toUpperCase() + type.slice(1) });
      if (s.genome && s.genome !== "genomic") fields.push({ label: "Replicon", value: String(s.genome).charAt(0).toUpperCase() + String(s.genome).slice(1) });
      if (s.completeness) fields.push({ label: "Completeness", value: s.completeness });
    }
    // Strain, isolate, chromosome and similar, as NCBI lists them in subtype and subname.
    const subT = String(s.subtype || "").split("|");
    const subN = String(s.subname || "").split("|");
    subT.forEach((t, k) => {
      if (t && subN[k] && ["strain", "isolate", "chromosome", "plasmid", "cultivar", "serovar", "clone", "segment", "sub_strain"].includes(t))
        fields.push({ label: t === "sub_strain" ? "Substrain" : t.charAt(0).toUpperCase() + t.slice(1), value: subN[k] });
    });
    if (s.sourcedb) fields.push({ label: "Database", value: s.sourcedb === "refseq" ? "RefSeq" : s.sourcedb === "insd" ? "GenBank (INSDC)" : s.sourcedb });
    // GenBank, ENA and DDBJ share one set of records (INSDC); RefSeq records are NCBI only.
    if (!protein && s.sourcedb === "insd") {
      const bare = acc.replace(/\.\d+$/, "");
      fields.push({ label: "Also at", value: "ENA", href: `https://www.ebi.ac.uk/ena/browser/view/${bare}` });
      fields.push({ label: "", value: "DDBJ", href: `https://getentry.ddbj.nig.ac.jp/getentry/na/${bare}?filetype=html` });
    }
    if (s.updatedate) fields.push({ label: "Updated", value: String(s.updatedate).slice(0, 10).replace(/\//g, "-") });
    const tags: string[] = [];
    if (s.sourcedb === "refseq") tags.push("RefSeq");
    return {
      source,
      id: acc,
      title: s.title || acc,
      organism: s.organism || undefined,
      length: len,
      unit: protein ? ("aa" as const) : ("bp" as const),
      tags,
      fields,
      link: `https://www.ncbi.nlm.nih.gov/${path}/${acc}`,
      saves: [
        {
          key: "fasta",
          label: protein ? "Protein (FASTA)" : "Sequence (FASTA)",
          kind: protein ? "protein" : "dna",
          filename: `${fastaName(acc)}.fasta`,
          approxBytes: len,
        },
      ],
      extra: { uid: String(s.uid), db: protein ? "protein" : "nuccore", insd: s.sourcedb === "insd" },
    };
  });
}

export function assemblyTotalLength(meta: string | undefined): number | undefined {
  if (!meta) return undefined;
  const m = /<Stat category="total_length" sequence_tag="all">(\d+)<\/Stat>/.exec(meta);
  return m ? Number(m[1]) : undefined;
}

export function parseAssemblySummary(json: Json, ids: string[]): Hit[] {
  return summaryItems(json, ids).map((a) => {
    const acc: string = a.assemblyaccession || String(a.uid);
    const total = assemblyTotalLength(a.meta);
    const fields: Field[] = [
      { label: "Assembly", value: acc, href: `https://www.ncbi.nlm.nih.gov/datasets/genome/${acc}/` },
      { label: "Name", value: a.assemblyname || "" },
      { label: "Organism", value: a.organism || "" },
      { label: "Level", value: a.assemblystatus || "" },
    ];
    if (total) fields.push({ label: "Total length", value: `${total.toLocaleString("en-US")} bp` });
    if (a.submitterorganization) fields.push({ label: "Submitter", value: a.submitterorganization });
    if (a.asmreleasedate_genbank) fields.push({ label: "Released", value: String(a.asmreleasedate_genbank).slice(0, 10).replace(/\//g, "-") });
    const tags: string[] = [];
    if (a.refseq_category && a.refseq_category !== "na") tags.push(a.refseq_category === "reference genome" ? "Reference" : "Representative");
    if (a.assemblystatus === "Complete Genome") tags.push("Complete");
    const saves: SaveOption[] = [
      { key: "genome", label: "Genome (FASTA)", kind: "dna", filename: `${fastaName(acc)}.fasta`, approxBytes: total },
    ];
    return {
      source: "ncbi-genome" as const,
      id: acc,
      title: `${a.organism || acc} (${a.assemblyname || acc})`,
      organism: a.speciesname || a.organism || undefined,
      length: total,
      unit: total ? ("bp" as const) : undefined,
      tags,
      fields,
      link: `https://www.ncbi.nlm.nih.gov/datasets/genome/${acc}/`,
      saves,
      extra: {},
    };
  });
}

export function parseSequenceReports(json: Json): { accessions: string[]; total: number } {
  const reports: Json[] = json?.reports || [];
  const accessions = reports
    .map((r) => r.refseq_accession || r.genbank_accession)
    .filter((a: unknown): a is string => typeof a === "string" && a.length > 0 && a !== "na");
  return { accessions, total: Number(json?.total_count) || reports.length };
}

/** Put hits whose name is exactly the search term first, keeping the rest in order. */
export function exactFirst(hits: Hit[], terms: string): Hit[] {
  const t = terms.toLowerCase();
  const exact = (h: Hit) => {
    const sym = h.fields.find((f) => f.label === "Symbol")?.value.toLowerCase();
    const name = h.title.split(" · ").pop()?.toLowerCase();
    return sym === t || name === t;
  };
  return [...hits.filter(exact), ...hits.filter((h) => !exact(h))];
}

/* ---------------- UniProt ---------------- */

export const UNIPROT = "https://rest.uniprot.org/uniprotkb/";

const UNIPROT_FIELDS = "accession,id,protein_name,gene_names,organism_name,organism_id,length,reviewed,annotation_score";

export function uniprotQuery(q: ParsedQuery): string {
  if (q.kind === "uniprot") return `accession:${q.terms.split(".")[0]}`;
  if (q.organism) return `(${q.terms}) AND (taxonomy_id:${q.organism.taxid})`;
  return q.raw;
}

export function uniprotSearchUrl(q: ParsedQuery, size: number): string {
  const p = new URLSearchParams({ query: uniprotQuery(q), format: "json", size: String(size), fields: UNIPROT_FIELDS });
  return `${UNIPROT}search?${p}`;
}

/** UniProt pages with a cursor in the Link header. */
export function parseLinkNext(link: string | null): string | null {
  if (!link) return null;
  const m = /<([^>]+)>;\s*rel="next"/.exec(link);
  return m ? m[1] : null;
}

export function parseUniprot(json: Json): Hit[] {
  const results: Json[] = json?.results || [];
  return results.map((r) => {
    const acc: string = r.primaryAccession;
    const desc = r.proteinDescription || {};
    const name: string =
      desc.recommendedName?.fullName?.value ||
      desc.submissionNames?.[0]?.fullName?.value ||
      desc.submittedName?.[0]?.fullName?.value ||
      r.uniProtkbId ||
      acc;
    const gene: string | undefined = r.genes?.[0]?.geneName?.value || r.genes?.[0]?.orderedLocusNames?.[0]?.value;
    const org: string = r.organism?.scientificName || "";
    const len: number | undefined = r.sequence?.length;
    const reviewed = String(r.entryType || "").includes("Swiss-Prot");
    const fields: Field[] = [
      { label: "Accession", value: acc, href: `https://www.uniprot.org/uniprotkb/${acc}/entry` },
      { label: "Entry name", value: r.uniProtkbId || "" },
      { label: "Protein", value: name },
    ];
    if (gene) fields.push({ label: "Gene", value: gene });
    fields.push({ label: "Organism", value: org });
    if (len) fields.push({ label: "Length", value: `${len} aa` });
    fields.push({ label: "Status", value: reviewed ? "Reviewed (Swiss-Prot)" : "Unreviewed (TrEMBL)" });
    return {
      source: "uniprot" as const,
      id: acc,
      title: gene ? `${name} (${gene})` : name,
      organism: org || undefined,
      length: len,
      unit: "aa" as const,
      tags: reviewed ? ["Reviewed"] : [],
      fields,
      link: `https://www.uniprot.org/uniprotkb/${acc}/entry`,
      saves: [{ key: "fasta", label: "Protein (FASTA)", kind: "protein", filename: `${acc}.fasta`, approxBytes: len }],
      extra: {},
    };
  });
}

export function uniprotFunction(json: Json): string | undefined {
  const comments: Json[] = json?.comments || [];
  const fn = comments.find((c) => c.commentType === "FUNCTION");
  const text = fn?.texts?.map((t: Json) => t.value).join(" ");
  return text || undefined;
}

/* EBI Proteins API: the same UniProt data, used when rest.uniprot.org does not answer. */

export const EBI_PROTEINS = "https://www.ebi.ac.uk/proteins/api/proteins";

/** EBI has no free text search: one word is tried as a gene name first, then as a protein name. */
export function ebiProteinsUrl(q: ParsedQuery, offset: number, size: number, reviewed: boolean, byProtein = false): string {
  const p = new URLSearchParams({ offset: String(offset), size: String(size) });
  if (q.kind === "uniprot") p.set("accession", q.terms.split(".")[0].toUpperCase());
  else if (!q.terms.includes(" ") && !byProtein) p.set("gene", q.terms);
  else p.set("protein", q.terms);
  // The name also matches strains (E. coli K-12 is its own taxon).
  if (q.organism) p.set("organism", q.organism.scientific);
  if (reviewed) p.set("reviewed", "true");
  return `${EBI_PROTEINS}?${p}`;
}

/** EBI Search ranks UniProt entries by free text. Entry details then come from EBI Proteins. */
export function ebiSearchUrl(q: ParsedQuery, start: number, size: number): string {
  // The organism name also matches strains, which TAXONOMY:<id> does not.
  const text = q.organism ? `${q.terms} AND organism_scientific_name:"${q.organism.scientific}"` : q.raw;
  const p = new URLSearchParams({ query: text, format: "json", size: String(size), start: String(start) });
  return `https://www.ebi.ac.uk/ebisearch/ws/rest/uniprot?${p}`;
}

export function parseEbiSearch(json: Json): { accessions: string[]; total: number } {
  const entries: Json[] = json?.entries || [];
  return { accessions: entries.map((e) => String(e.acc)).filter(Boolean), total: Number(json?.hitCount) || 0 };
}

export function ebiByAccessionUrl(accessions: string[]): string {
  const p = new URLSearchParams({ accession: accessions.join(","), size: String(accessions.length) });
  return `${EBI_PROTEINS}?${p}`;
}

/** Keep the ranked order from EBI Search. */
export function orderByAccession(hits: Hit[], accessions: string[]): Hit[] {
  const at = new Map(accessions.map((a, i) => [a, i]));
  return [...hits].sort((a, b) => (at.get(a.id) ?? 999) - (at.get(b.id) ?? 999));
}

/** Turn EBI Proteins entries into the UniProt REST shape, then reuse that parser. */
export function ebiToUniprot(entry: Json): Json {
  const prot = entry.protein || {};
  const name = prot.recommendedName?.fullName?.value || prot.submittedName?.[0]?.fullName?.value;
  const sci = (entry.organism?.names || []).find((n: Json) => n.type === "scientific")?.value;
  return {
    primaryAccession: entry.accession,
    uniProtkbId: entry.id,
    entryType: entry.info?.type === "Swiss-Prot" ? "UniProtKB reviewed (Swiss-Prot)" : "UniProtKB unreviewed (TrEMBL)",
    proteinDescription: name ? { recommendedName: { fullName: { value: name } } } : {},
    genes: (entry.gene || []).map((g: Json) => ({ geneName: g.name ? { value: g.name.value } : undefined })),
    organism: { scientificName: sci },
    sequence: { length: entry.sequence?.length, value: entry.sequence?.sequence },
    comments: (entry.comments || [])
      .filter((c: Json) => c.type === "FUNCTION")
      .map((c: Json) => ({ commentType: "FUNCTION", texts: c.text || [] })),
  };
}

export function parseEbiProteins(json: Json): Hit[] {
  if (!Array.isArray(json)) return [];
  return parseUniprot({ results: json.map(ebiToUniprot) });
}

/* ---------------- RCSB PDB ---------------- */

export function rcsbSearchUrl(q: ParsedQuery, start: number, size: number): string {
  const body = {
    query: { type: "terminal", service: "full_text", parameters: { value: q.kind === "pdb" ? q.terms : q.raw } },
    return_type: "entry",
    request_options: { paginate: { start, rows: size }, results_content_type: ["experimental"], sort: [{ sort_by: "score", direction: "desc" }] },
  };
  return `https://search.rcsb.org/rcsbsearch/v2/query?json=${encodeURIComponent(JSON.stringify(body))}`;
}

export function parseRcsbSearch(json: Json | null): { ids: string[]; total: number } {
  if (!json) return { ids: [], total: 0 };
  return {
    ids: ((json.result_set || []) as Json[]).map((r) => String(r.identifier)),
    total: Number(json.total_count) || 0,
  };
}

export const RCSB_GRAPHQL = "https://data.rcsb.org/graphql";

export function rcsbEntriesQuery(ids: string[]): string {
  const list = ids.map((id) => JSON.stringify(id)).join(",");
  return `{entries(entry_ids:[${list}]){rcsb_id struct{title} struct_keywords{pdbx_keywords} exptl{method} rcsb_accession_info{initial_release_date} rcsb_entry_info{resolution_combined molecular_weight deposited_polymer_entity_instance_count polymer_entity_count} polymer_entities{rcsb_polymer_entity{pdbx_description pdbx_ec} rcsb_entity_source_organism{scientific_name} rcsb_polymer_entity_container_identifiers{auth_asym_ids} entity_poly{rcsb_entity_polymer_type pdbx_seq_one_letter_code_can} uniprots{rcsb_uniprot_container_identifiers{uniprot_id} rcsb_uniprot_protein{function{details}}}}}}`;
}

function cap(s: string): string {
  const lower = s.toLowerCase();
  return lower.charAt(0).toUpperCase() + lower.slice(1);
}

export type PdbChain = { chains: string[]; name: string; type: string; sequence: string; uniprot: string[]; ec: string; mass?: number; pi?: number };

export function parseRcsbEntries(json: Json, order: string[]): Hit[] {
  const entries: Json[] = json?.data?.entries || [];
  const byId = new Map(entries.map((e) => [String(e.rcsb_id).toUpperCase(), e]));
  return order
    .map((id) => byId.get(id.toUpperCase()))
    .filter((e): e is Json => !!e)
    .map((e) => {
      const id: string = e.rcsb_id;
      const info = e.rcsb_entry_info || {};
      const method: string = (e.exptl || []).map((x: Json) => cap(String(x.method))).join(", ");
      const res: number | undefined = info.resolution_combined?.[0];
      const ents: Json[] = e.polymer_entities || [];
      const orgs = [
        ...new Set(
          ents
            .flatMap((p) => (p.rcsb_entity_source_organism || []).map((o: Json) => String(o.scientific_name || "")))
            .filter(Boolean)
            .map((n: string) => (n === n.toUpperCase() ? cap(n) : n)),
        ),
      ] as string[];
      const chains: PdbChain[] = ents.map((p) => ({
        chains: p.rcsb_polymer_entity_container_identifiers?.auth_asym_ids || [],
        name: p.rcsb_polymer_entity?.pdbx_description || "",
        type: p.entity_poly?.rcsb_entity_polymer_type || "",
        sequence: p.entity_poly?.pdbx_seq_one_letter_code_can || "",
        uniprot: (p.uniprots || []).map((u: Json) => String(u.rcsb_uniprot_container_identifiers?.uniprot_id || "")).filter(Boolean),
        ec: String(p.rcsb_polymer_entity?.pdbx_ec || ""),
      }));
      // Mass and pI of each protein chain, worked out here the same way as Protein properties (ExPASy ProtParam).
      for (const c of chains) {
        const seq = c.sequence.replace(/\s+/g, "");
        if (c.type === "Protein" && seq && /^[ACDEFGHIKLMNPQRSTVWY]+$/.test(seq)) {
          c.mass = molecularWeight(seq);
          c.pi = isoelectricPoint(seq);
        }
      }
      const functions = [
        ...new Set(ents.flatMap((p) => (p.uniprots || []).map((u: Json) => String(u.rcsb_uniprot_protein?.function?.details || "")).filter(Boolean))),
      ] as string[];
      const fields: Field[] = [
        { label: "PDB ID", value: id, href: `https://www.rcsb.org/structure/${id}` },
        { label: "Method", value: method },
      ];
      if (e.struct_keywords?.pdbx_keywords) fields.push({ label: "Classification", value: cap(String(e.struct_keywords.pdbx_keywords)) });
      if (res) fields.push({ label: "Resolution", value: `${res.toFixed(2)} Å` });
      if (orgs.length) fields.push({ label: "Organism", value: orgs.join(", ") });
      if (info.molecular_weight) fields.push({ label: "Total weight", value: `${Number(info.molecular_weight).toFixed(1)} kDa` });
      if (info.deposited_polymer_entity_instance_count)
        fields.push({ label: "Chains", value: String(info.deposited_polymer_entity_instance_count) });
      const released = e.rcsb_accession_info?.initial_release_date;
      if (released) fields.push({ label: "Released", value: String(released).slice(0, 10) });
      for (const c of chains) {
        if (c.name) {
          const extra = c.mass ? `, ${(c.mass / 1000).toFixed(1)} kDa, pI ${c.pi!.toFixed(2)}` : "";
          fields.push({ label: `Chain ${c.chains.join(", ")}`, value: `${cap(c.name)} (${c.sequence.length} ${c.type === "Protein" ? "aa" : "nt"}${extra})` });
        }
        if (c.uniprot.length) fields.push({ label: "UniProt", value: c.uniprot.join(", "), href: `https://www.uniprot.org/uniprotkb/${c.uniprot[0]}/entry` });
        if (c.ec) fields.push({ label: "Enzyme (EC)", value: c.ec });
      }
      const saves: SaveOption[] = [
        { key: "cif", label: "Structure (mmCIF)", kind: "structure", filename: `${id}.cif`, approxBytes: (info.molecular_weight || 50) * 9000 },
      ];
      if (chains.some((c) => c.type === "Protein" && c.sequence))
        saves.push({ key: "fasta", label: "Chain sequences (FASTA)", kind: "protein", filename: `${id}.fasta` });
      const tags: string[] = [];
      if (res && res <= 2) tags.push("High resolution");
      return {
        source: "pdb" as const,
        id,
        title: e.struct?.title ? cap(e.struct.title) : id,
        organism: orgs[0],
        tags,
        fields,
        summary: functions.length ? functions.join(" ") : undefined,
        link: `https://www.rcsb.org/structure/${id}`,
        saves,
        extra: { chains },
      };
    });
}

export function pdbChainsFasta(id: string, chains: PdbChain[]): string {
  return chains
    .filter((c) => c.sequence)
    .map((c) => `>${id}_${c.chains.join(",")} ${c.name}\n${wrap(c.sequence.replace(/\s+/g, ""))}`)
    .join("\n") + "\n";
}

export function wrap(seq: string, width = 60): string {
  const out: string[] = [];
  for (let i = 0; i < seq.length; i += width) out.push(seq.slice(i, i + width));
  return out.join("\n");
}

/* ---------------- AlphaFold DB ---------------- */

export function alphafoldUrl(accession: string): string {
  return `https://alphafold.ebi.ac.uk/api/prediction/${encodeURIComponent(accession)}`;
}

export function parseAlphafold(json: Json): Hit | null {
  const m: Json | undefined = Array.isArray(json) ? json[0] : undefined;
  if (!m) return null;
  const acc: string = m.uniprotAccession;
  const plddt: number | undefined = m.globalMetricValue;
  const len = m.uniprotSequence ? String(m.uniprotSequence).length : m.uniprotEnd;
  const fields: Field[] = [
    { label: "Model", value: m.entryId || m.modelEntityId || "", href: `https://alphafold.ebi.ac.uk/entry/${acc}` },
    { label: "UniProt", value: acc, href: `https://www.uniprot.org/uniprotkb/${acc}/entry` },
    { label: "Protein", value: m.uniprotDescription || "" },
  ];
  if (m.gene) fields.push({ label: "Gene", value: m.gene });
  if (m.organismScientificName) fields.push({ label: "Organism", value: m.organismScientificName });
  if (len) fields.push({ label: "Length", value: `${len} aa` });
  if (plddt != null) fields.push({ label: "Mean pLDDT", value: `${Number(plddt).toFixed(1)} (${plddtWord(plddt)})` });
  if (m.latestVersion) fields.push({ label: "Version", value: `v${m.latestVersion}` });
  const tags = plddt != null ? [`pLDDT ${Math.round(plddt)}`] : [];
  const saves: SaveOption[] = [];
  if (m.cifUrl) saves.push({ key: "cif", label: "Model (mmCIF)", kind: "structure", filename: `AF-${acc}.cif`, approxBytes: (len || 300) * 1000 });
  if (m.pdbUrl) saves.push({ key: "pdb", label: "Model (PDB)", kind: "structure", filename: `AF-${acc}.pdb`, approxBytes: (len || 300) * 650 });
  if (m.uniprotSequence) saves.push({ key: "fasta", label: "Protein (FASTA)", kind: "protein", filename: `${acc}.fasta`, approxBytes: len });
  return {
    source: "alphafold",
    id: acc,
    title: m.uniprotDescription ? `${m.uniprotDescription}${m.gene ? ` (${m.gene})` : ""}` : acc,
    organism: m.organismScientificName,
    length: len,
    unit: "aa",
    tags,
    fields,
    summary: "Predicted structure. pLDDT is the model's own confidence per residue: above 90 is very high, below 50 is low.",
    link: `https://alphafold.ebi.ac.uk/entry/${acc}`,
    saves,
    extra: { cifUrl: m.cifUrl, pdbUrl: m.pdbUrl, sequence: m.uniprotSequence, description: m.uniprotDescription },
  };
}

export function plddtWord(v: number): string {
  if (v >= 90) return "very high";
  if (v >= 70) return "confident";
  if (v >= 50) return "low";
  return "very low";
}

/* ---------------- Ensembl ---------------- */

export const ENSEMBL = "https://rest.ensembl.org/";

export function ensemblSpecies(q: ParsedQuery): string {
  return q.organism?.ensembl || "homo_sapiens";
}

export function ensemblXrefUrl(species: string, symbol: string): string {
  return `${ENSEMBL}xrefs/symbol/${species}/${encodeURIComponent(symbol)}?content-type=application/json;object_type=gene`;
}

export function ensemblSymbolLookupUrl(species: string): string {
  return `${ENSEMBL}lookup/symbol/${species}?content-type=application/json`;
}

export function ensemblLookupUrl(): string {
  return `${ENSEMBL}lookup/id?content-type=application/json`;
}

export function ensemblSymbol(q: ParsedQuery): string | null {
  if (q.kind === "ensembl") return null;
  const words = q.terms.split(" ");
  // Ensembl only looks up gene symbols, so a single short word works best.
  if (words.length > 2) return null;
  return words[0];
}

export function parseEnsemblXrefs(json: Json): string[] {
  if (!Array.isArray(json)) return [];
  return [...new Set(json.filter((x: Json) => String(x.id).startsWith("ENS") || x.type === "gene").map((x: Json) => String(x.id)))];
}

export function parseEnsemblLookup(json: Json, order: string[]): Hit[] {
  const out: Hit[] = [];
  for (const id of order) {
    const g: Json | undefined = json?.[id];
    if (!g || !g.id) continue;
    const species = String(g.species || "").replace(/_/g, " ");
    const sp = species.charAt(0).toUpperCase() + species.slice(1);
    const len = g.end && g.start ? Number(g.end) - Number(g.start) + 1 : undefined;
    const desc = String(g.description || "").replace(/\s*\[Source:.*\]$/, "");
    const fields: Field[] = [
      { label: "Ensembl ID", value: g.id, href: `https://www.ensembl.org/id/${g.id}` },
      { label: "Name", value: g.display_name || g.id },
      { label: "Species", value: sp },
    ];
    if (g.biotype) fields.push({ label: "Type", value: String(g.biotype).replace(/_/g, " ") });
    if (g.seq_region_name)
      fields.push({
        label: "Location",
        value: `Chr ${g.seq_region_name}:${Number(g.start).toLocaleString("en-US")}-${Number(g.end).toLocaleString("en-US")} (${g.strand === -1 ? "-" : "+"})`,
      });
    if (g.assembly_name) fields.push({ label: "Assembly", value: g.assembly_name });
    if (g.canonical_transcript) fields.push({ label: "Main transcript", value: g.canonical_transcript });
    const saves: SaveOption[] = [
      { key: "genomic", label: "Gene sequence (FASTA)", kind: "dna", filename: `${g.display_name || g.id}_${g.id}.fasta`, approxBytes: len },
    ];
    if (g.biotype === "protein_coding" && g.canonical_transcript)
      saves.push({ key: "protein", label: "Protein (FASTA)", kind: "protein", filename: `${g.display_name || g.id}_protein.fasta` });
    out.push({
      source: "ensembl",
      id: g.id,
      title: desc ? `${g.display_name || g.id} · ${desc}` : g.display_name || g.id,
      organism: sp,
      length: len,
      unit: len ? "bp" : undefined,
      tags: [],
      fields,
      link: `https://www.ensembl.org/id/${g.id}`,
      saves,
      extra: { transcript: g.canonical_transcript ? String(g.canonical_transcript).split(".")[0] : undefined },
    });
  }
  return out;
}

export function ensemblSequenceUrl(id: string, type: "genomic" | "protein"): string {
  return `${ENSEMBL}sequence/id/${encodeURIComponent(id)}?type=${type};content-type=text/x-fasta`;
}

/** Domains the search page talks to. Used for the Content Security Policy. */
export const SEARCH_ORIGINS = [
  "https://eutils.ncbi.nlm.nih.gov",
  "https://api.ncbi.nlm.nih.gov",
  "https://rest.uniprot.org",
  "https://www.ebi.ac.uk",
  "https://search.rcsb.org",
  "https://data.rcsb.org",
  "https://files.rcsb.org",
  "https://alphafold.ebi.ac.uk",
  "https://rest.ensembl.org",
  "https://prosite.expasy.org",
];

export function formatLength(n: number | undefined, unit: "bp" | "aa" | undefined): string {
  if (!n || !unit) return "";
  if (unit === "aa") return `${n.toLocaleString("en-US")} aa`;
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)} Mb`;
  if (n >= 10_000) return `${(n / 1000).toFixed(1)} kb`;
  return `${n.toLocaleString("en-US")} bp`;
}
