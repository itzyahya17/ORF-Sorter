/**
 * Extra details for one search result, loaded when it is opened: the full UniProt entry, related
 * proteins (UniRef), PROSITE motifs (ScanProsite), the gene behind an NCBI protein and the ENA record
 * of a GenBank sequence. Pure URL builders and parsers, unit tested with saved replies.
 */
import { EUTILS, UNIPROT } from "./sources.ts";

export type DetailItem = { label: string; value: string; href?: string };
export type DetailSection = { title: string; note?: string; items: DetailItem[] };

type Json = any;

/* ---------------- UniProt entry ---------------- */

export function uniprotEntryUrl(acc: string): string {
  const fields = ["cc_subcellular_location", "cc_similarity", "keyword", "xref_prosite", "xref_pfam", "xref_smart", "xref_interpro", "xref_geneid", "xref_ensembl", "sequence"];
  return `${UNIPROT}${encodeURIComponent(acc)}.json?fields=${fields.join(",")}`;
}

const DOMAIN_LINKS: Record<string, (id: string) => string> = {
  InterPro: (id) => `https://www.ebi.ac.uk/interpro/entry/InterPro/${id}/`,
  Pfam: (id) => `https://www.ebi.ac.uk/interpro/entry/pfam/${id}/`,
  SMART: (id) => `https://smart.embl.de/smart/do_annotation.pl?DOMAIN=${id}`,
  PROSITE: (id) => `https://prosite.expasy.org/${id}`,
};

const entryName = (x: Json) => String((x.properties || []).find((p: Json) => p.key === "EntryName")?.value || "");

export type UniprotDetails = { sections: DetailSection[]; sequence: string; prositeNames: Record<string, string> };

export function parseUniprotEntry(json: Json): UniprotDetails {
  const sections: DetailSection[] = [];
  const texts = (type: string) =>
    (json?.comments || [])
      .filter((c: Json) => c.commentType === type)
      .flatMap((c: Json) => (c.texts || []).map((t: Json) => String(t.value)).concat((c.subcellularLocations || []).map((l: Json) => String(l.location?.value || ""))))
      .filter(Boolean);
  const about: DetailItem[] = [];
  const loc = [...new Set(texts("SUBCELLULAR LOCATION"))];
  if (loc.length) about.push({ label: "Location in the cell", value: loc.join(", ") });
  const fam = texts("SIMILARITY");
  if (fam.length) about.push({ label: "Family", value: fam.join(" ") });
  const kw = (json?.keywords || []).filter((k: Json) => k.category !== "Technical term").map((k: Json) => String(k.name));
  if (kw.length) about.push({ label: "Keywords", value: kw.join(", ") });
  if (about.length) sections.push({ title: "About this protein", items: about });

  const xrefs: Json[] = json?.uniProtKBCrossReferences || [];
  const domains: DetailItem[] = [];
  const prositeNames: Record<string, string> = {};
  for (const db of ["InterPro", "Pfam", "SMART", "PROSITE"]) {
    for (const x of xrefs.filter((r) => r.database === db)) {
      const name = entryName(x).replace(/_/g, " ");
      if (db === "PROSITE") prositeNames[x.id] = name;
      domains.push({ label: db, value: `${x.id}${name ? ` ${name}` : ""}`, href: DOMAIN_LINKS[db](x.id) });
    }
  }
  if (domains.length) sections.push({ title: "Domains and families", note: "As listed in UniProt.", items: domains });

  const gene: DetailItem[] = [];
  for (const x of xrefs.filter((r) => r.database === "GeneID")) gene.push({ label: "NCBI Gene", value: x.id, href: `https://www.ncbi.nlm.nih.gov/gene/${x.id}` });
  const ensGenes = [
    ...new Set(
      xrefs
        .filter((r) => r.database === "Ensembl")
        .map((r) => String((r.properties || []).find((p: Json) => p.key === "GeneId")?.value || "").replace(/\.\d+$/, ""))
        .filter(Boolean),
    ),
  ];
  for (const g of ensGenes) gene.push({ label: "Ensembl gene", value: g, href: `https://www.ensembl.org/id/${g}` });
  if (gene.length) sections.push({ title: "Gene", items: gene });

  return { sections, sequence: String(json?.sequence?.value || ""), prositeNames };
}

/* ---------------- UniRef: related proteins ---------------- */

export function unirefUrl(acc: string): string {
  return `https://rest.uniprot.org/uniref/search?query=${encodeURIComponent(`uniprot_id:${acc}`)}&format=json`;
}

export function parseUniref(json: Json): DetailSection | null {
  const order = ["UniRef100", "UniRef90", "UniRef50"];
  const rows: Json[] = [...(json?.results || [])].sort((a, b) => order.indexOf(a.entryType) - order.indexOf(b.entryType));
  if (!rows.length) return null;
  const pct = (t: string) => t.replace("UniRef", "");
  return {
    title: "Related proteins",
    note: "UniRef groups proteins that share at least 100%, 90% or 50% of their sequence.",
    items: rows.map((r) => ({
      label: `${pct(String(r.entryType))}% identical`,
      value: `${Number(r.memberCount).toLocaleString("en-US")} proteins${r.commonTaxon?.scientificName ? ` (${r.commonTaxon.scientificName})` : ""}`,
      href: `https://www.uniprot.org/uniref/${r.id}`,
    })),
  };
}

/* ---------------- ScanProsite ---------------- */

export const SCANPROSITE_MAX = 3000;

export function scanPrositeUrl(seq: string): string {
  return `https://prosite.expasy.org/cgi-bin/prosite/scanprosite/PSScan.cgi?seq=${encodeURIComponent(seq)}&output=json`;
}

export function parseScanProsite(json: Json, names: Record<string, string> = {}): DetailSection {
  const hits: Json[] = json?.matchset || [];
  return {
    title: "PROSITE motifs",
    note: "Found by ScanProsite in this sequence (motifs that match often by chance are left out).",
    items: hits.length
      ? hits.map((m) => ({
          label: `${m.start}-${m.stop}`,
          value: `${m.signature_ac}${names[m.signature_ac] ? ` ${names[m.signature_ac]}` : ""}${m.score !== undefined ? `, score ${Number(m.score).toFixed(1)}` : ""}`,
          href: `https://prosite.expasy.org/${m.signature_ac}`,
        }))
      : [{ label: "", value: "No PROSITE motifs found." }],
  };
}

/* ---------------- NCBI protein to gene ---------------- */

export function proteinGeneUrl(uid: string): string {
  return `${EUTILS}elink.fcgi?dbfrom=protein&db=gene&id=${encodeURIComponent(uid)}&retmode=json`;
}

export function parseElinkIds(json: Json): string[] {
  return (json?.linksets || []).flatMap((s: Json) => (s.linksetdbs || []).flatMap((d: Json) => d.links || [])).map(String);
}

/* ---------------- ENA record ---------------- */

export function enaUrl(acc: string): string {
  const bare = acc.replace(/\.\d+$/, "");
  const fields = "accession,description,mol_type,scientific_name,tax_id,base_count,topology,strain,first_public,last_updated,dataclass";
  return `https://www.ebi.ac.uk/ena/portal/api/search?result=sequence&query=${encodeURIComponent(`accession="${bare}"`)}&fields=${fields}&format=json`;
}

export function parseEna(json: Json): DetailSection | null {
  const r = Array.isArray(json) ? json[0] : null;
  if (!r) return null;
  const items: DetailItem[] = [{ label: "Accession", value: r.accession, href: `https://www.ebi.ac.uk/ena/browser/view/${r.accession}` }];
  if (r.mol_type) items.push({ label: "Molecule", value: r.mol_type });
  if (r.strain) items.push({ label: "Strain", value: r.strain });
  if (r.tax_id) items.push({ label: "Taxon", value: r.tax_id, href: `https://www.ebi.ac.uk/ena/browser/view/Taxon:${r.tax_id}` });
  if (r.first_public) items.push({ label: "First public", value: r.first_public });
  if (r.last_updated) items.push({ label: "Last updated", value: r.last_updated });
  items.push({ label: "DDBJ", value: "Same record at DDBJ", href: `https://getentry.ddbj.nig.ac.jp/getentry/na/${r.accession}?filetype=html` });
  return { title: "ENA and DDBJ", note: "GenBank, ENA and DDBJ share their records every day (INSDC).", items };
}
