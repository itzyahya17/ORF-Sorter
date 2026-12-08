/**
 * Non-coding RNA search in RNAcentral (through EBI Search, which allows calls from the browser).
 * RNAcentral joins miRBase, Rfam, Ensembl, RefSeq, GtRNAdb, SILVA and other RNA databases.
 * Pure URL builders and parsers, unit tested with saved replies.
 */

export const EBI_RNACENTRAL = "https://www.ebi.ac.uk/ebisearch/ws/rest/rnacentral";

export const RNA_TYPES = ["miRNA", "pre miRNA", "tRNA", "rRNA", "lncRNA", "snoRNA", "snRNA", "piRNA", "SRP RNA", "ribozyme", "riboswitch"];

export const POPULAR_SPECIES = [
  { taxon: "", name: "Any species" },
  { taxon: "9606", name: "Human" },
  { taxon: "10090", name: "Mouse" },
  { taxon: "7955", name: "Zebrafish" },
  { taxon: "7227", name: "Fruit fly" },
  { taxon: "6239", name: "C. elegans" },
  { taxon: "3702", name: "Arabidopsis" },
  { taxon: "4932", name: "Baker's yeast" },
  { taxon: "562", name: "E. coli" },
];

const FIELDS = "description,rna_type,length,expert_db,gene,common_name,rfam_id,has_secondary_structure";

export type NcrnaQuery = { term: string; type?: string; taxon?: string; start: number; size: number };

export function ncrnaSearchUrl(q: NcrnaQuery): string {
  const parts = [q.term.trim() || "*"];
  if (q.type) parts.push(`rna_type:"${q.type}"`);
  if (q.taxon) parts.push(`TAXONOMY:${q.taxon}`);
  const p = new URLSearchParams({ query: parts.join(" AND "), format: "json", size: String(q.size), start: String(q.start), fields: FIELDS });
  return `${EBI_RNACENTRAL}?${p}`;
}

export type NcrnaHit = {
  id: string;
  urs: string;
  taxon: string;
  description: string;
  type: string;
  length: number;
  databases: string[];
  genes: string[];
  rfam: string[];
  hasStructure: boolean;
  ensemblGene: string;
  mirbase: string;
};

const DB_NAMES: Record<string, string> = {
  MIRBASE: "miRBase",
  RFAM: "Rfam",
  ENSEMBL: "Ensembl",
  REFSEQ: "RefSeq",
  ENA: "ENA",
  HGNC: "HGNC",
  GTRNADB: "GtRNAdb",
  SILVA: "SILVA",
  LNCIPEDIA: "LNCipedia",
  GENCODE: "GENCODE",
  PDBE: "PDBe",
  NONCODE: "NONCODE",
  SNODB: "snoDB",
  MIRGENEDB: "MirGeneDB",
  GENECARDS: "GeneCards",
  MALACARDS: "MalaCards",
  EXPRESSION_ATLAS: "Expression Atlas",
  TARBASE: "TarBase",
  LNCBASE: "LncBase",
  PSICQUIC: "PSICQUIC",
  INTACT: "IntAct",
  ZFIN: "ZFIN",
  FLYBASE: "FlyBase",
  WORMBASE: "WormBase",
  MGI: "MGI",
  RGD: "RGD",
  SGD: "SGD",
  TAIR: "TAIR",
  PDB: "PDB",
  RIBOVISION: "RiboVision",
  "5SRRNADB": "5SrRNAdb",
};

export function parseNcrnaSearch(json: any): { total: number; hits: NcrnaHit[] } {
  if (!json || typeof json.hitCount !== "number") throw new Error(json?.diagnostics?.message || "RNAcentral sent a reply BioLoom could not read.");
  const hits = (json.entries || []).map((e: any) => {
    const f = e.fields || {};
    const [urs, taxon = ""] = String(e.id).split("_");
    const dbs = [...new Set((f.expert_db || []).map((d: string) => DB_NAMES[d.toUpperCase()] || d))] as string[];
    const genes: string[] = f.gene || [];
    // The miRBase name, such as hsa-mir-21 or hsa-miR-21-5p, without words after it.
    const mir = genes.map((g) => g.match(/^[a-z]{3}-(?:mir|miR|let)-[\w-]+/)?.[0]).find(Boolean) || "";
    return {
      id: String(e.id),
      urs,
      taxon,
      description: String((f.description || [])[0] || e.id),
      type: String((f.rna_type || [])[0] || ""),
      length: Number((f.length || [])[0] || 0),
      databases: dbs,
      genes: cleanNames(genes),
      rfam: f.rfam_id || [],
      hasStructure: (f.has_secondary_structure || [])[0] === "True",
      ensemblGene: (genes.find((g) => /^ENS[A-Z]*G\d+$/.test(g)) || "").replace(/\.\d+$/, ""),
      mirbase: dbs.includes("miRBase") ? mir : "",
    };
  });
  return { total: json.hitCount, hits };
}

/** Gene names without Ensembl IDs, repeats, or names cut short inside another name. */
export function cleanNames(genes: string[]): string[] {
  const list = [...new Set(genes.filter((g) => !/^ENS[A-Z]*G\d/.test(g)).map((g) => g.trim()))];
  const lower = list.map((g) => g.toLowerCase());
  return list.filter((g, i) => !lower.some((o, j) => j !== i && o.length > lower[i].length && o.startsWith(lower[i]) && o[lower[i].length] !== " ")).slice(0, 6);
}

export function rnacentralLink(h: NcrnaHit): string {
  return `https://rnacentral.org/rna/${h.urs}${h.taxon ? `/${h.taxon}` : ""}`;
}

export function mirbaseLink(name: string): string {
  return `https://mirbase.org/results/?query=${encodeURIComponent(name)}`;
}

export function rfamLink(id: string): string {
  return `https://rfam.org/family/${id}`;
}

/** The RNA sequence through Ensembl REST (RNAcentral's own API does not allow calls from a browser). */
export function ensemblRnaUrl(gene: string): string {
  return `https://rest.ensembl.org/sequence/id/${encodeURIComponent(gene)}?type=cdna;multiple_sequences=1;content-type=application/json`;
}

export function parseEnsemblRna(json: any): string {
  const list = Array.isArray(json) ? json : [json];
  const seq = String(list[0]?.seq || "");
  return seq.toUpperCase().replace(/T/g, "U");
}
