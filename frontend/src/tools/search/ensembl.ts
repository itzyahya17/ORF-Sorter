/** Ensembl species genomes: species lists, assembly statistics and gene lookup. Pure, unit tested. */
import { ENSEMBL } from "./sources.ts";

export const DIVISIONS = [
  { id: "EnsemblVertebrates", name: "Vertebrates", site: "https://www.ensembl.org/" },
  { id: "EnsemblPlants", name: "Plants", site: "https://plants.ensembl.org/" },
  { id: "EnsemblFungi", name: "Fungi", site: "https://fungi.ensembl.org/" },
  { id: "EnsemblMetazoa", name: "Invertebrates", site: "https://metazoa.ensembl.org/" },
  { id: "EnsemblProtists", name: "Protists", site: "https://protists.ensembl.org/" },
] as const;

export type Species = { name: string; display: string; common: string; assembly: string; accession: string; taxon: string; division: string };

export function speciesUrl(division: string): string {
  return `${ENSEMBL}info/species?content-type=application/json;division=${division}`;
}

export function parseSpecies(json: any): Species[] {
  return (json?.species || [])
    .map((s: any) => ({
      name: String(s.name),
      display: String(s.display_name || s.name),
      common: String(s.common_name || ""),
      assembly: String(s.assembly || ""),
      accession: String(s.accession || ""),
      taxon: String(s.taxon_id || ""),
      division: String(s.division || ""),
    }))
    .sort((a: Species, b: Species) => a.display.localeCompare(b.display) || a.name.length - b.name.length);
}

export function assemblyUrl(species: string): string {
  return `${ENSEMBL}info/assembly/${encodeURIComponent(species)}?content-type=application/json`;
}

export type Region = { name: string; length: number; kind: string };

export type AssemblyStats = {
  assembly: string;
  accession: string;
  date: string;
  genebuild: string;
  total: number;
  /** Chromosomes in karyotype order, without the mitochondrion and chloroplast. */
  chromosomes: Region[];
  /** Mitochondrion, chloroplast and similar. */
  organelles: Region[];
  /** Every top-level sequence (chromosomes, scaffolds, contigs). */
  regions: number;
  n50: number;
  largest: Region | null;
  smallest: Region | null;
};

const ORGANELLE = /^(MT|Mt|mt|Mito|MITO|chrM|M|Pt|Chr?C|chloroplast|mitochondrion)$/i;

export function parseAssembly(json: any): AssemblyStats {
  const top: Region[] = (json?.top_level_region || []).map((r: any) => ({ name: String(r.name), length: Number(r.length), kind: String(r.coord_system || "") }));
  const byName = new Map(top.map((r) => [r.name, r]));
  const karyo: string[] = json?.karyotype || [];
  const inKaryo = karyo.map((k) => byName.get(k)).filter((r): r is Region => !!r);
  const chromosomes = (inKaryo.length ? inKaryo : top.filter((r) => r.kind === "chromosome")).filter((r) => !ORGANELLE.test(r.name));
  const organelles = top.filter((r) => ORGANELLE.test(r.name));
  const lengths = top.map((r) => r.length).sort((a, b) => b - a);
  const total = Number(json?.golden_path) || lengths.reduce((a, b) => a + b, 0);
  let acc = 0;
  let n50 = 0;
  for (const l of lengths) {
    acc += l;
    if (acc >= total / 2) {
      n50 = l;
      break;
    }
  }
  const sorted = [...chromosomes].sort((a, b) => b.length - a.length);
  return {
    assembly: String(json?.assembly_name || json?.default_coord_system_version || ""),
    accession: String(json?.assembly_accession || ""),
    date: String(json?.assembly_date || ""),
    genebuild: String(json?.genebuild_last_geneset_update || json?.genebuild_initial_release_date || ""),
    total,
    chromosomes,
    organelles,
    regions: top.length,
    n50,
    largest: sorted[0] || null,
    smallest: sorted[sorted.length - 1] || null,
  };
}

export function geneLookupUrl(species: string, symbolOrId: string): string {
  const q = symbolOrId.trim();
  return /^ENS[A-Z]*G\d+/i.test(q) ? `${ENSEMBL}lookup/id/${encodeURIComponent(q)}?content-type=application/json` : `${ENSEMBL}lookup/symbol/${encodeURIComponent(species)}/${encodeURIComponent(q)}?content-type=application/json`;
}

export type EnsGene = { id: string; symbol: string; description: string; biotype: string; region: string; start: number; end: number; strand: 1 | -1; assembly: string; transcript: string };

export function parseGene(json: any): EnsGene {
  if (!json?.id) throw new Error("Gene not found.");
  return {
    id: String(json.id),
    symbol: String(json.display_name || json.id),
    description: String(json.description || "").replace(/\s*\[Source:.*\]$/, ""),
    biotype: String(json.biotype || "").replace(/_/g, " "),
    region: String(json.seq_region_name),
    start: Number(json.start),
    end: Number(json.end),
    strand: Number(json.strand) < 0 ? -1 : 1,
    assembly: String(json.assembly_name || ""),
    transcript: String(json.canonical_transcript || ""),
  };
}

export function ensemblSite(division: string): string {
  return DIVISIONS.find((d) => d.id === division)?.site || "https://www.ensembl.org/";
}
