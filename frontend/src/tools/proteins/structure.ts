/**
 * Getting 3D structures for the Structure tool: RCSB PDB entries, AlphaFold DB models, ESMFold
 * predictions from a sequence, and files the user opens. The viewer itself is loaded by mol3d.ts.
 */

export type Source = "pdb" | "alphafold" | "esmfold" | "file";

export type Model = {
  /** The structure file itself. */
  text: string;
  format: "pdb" | "cif";
  source: Source;
  /** PDB ID, AlphaFold entry ID, "ESMFold" or the file name. */
  id: string;
  title: string;
  /** Lab method and resolution for experimental structures. */
  method?: string;
  resolution?: number;
  atoms?: number;
  /** UniProt accession, when known. */
  acc?: string;
  /** Page at the source. */
  url?: string;
  /** Average model confidence (pLDDT, 0 to 100) for predictions. */
  plddt?: number;
  /** pLDDT is stored as 0 to 1 by ESMFold: multiply B-factors by this to get 0 to 100. */
  scale: number;
  /** Coloured by confidence (predictions) or by chain (experimental). */
  predicted: boolean;
  chains: string[];
};

export class StructureError extends Error {}

/** pLDDT colour bands, the same as AlphaFold DB and ORF Sorter. */
export const PLDDT: [number, string, string][] = [
  [90, "#0053D6", "Very high (90+)"],
  [70, "#65CBF3", "Confident (70 to 90)"],
  [50, "#FFDB13", "Low (50 to 70)"],
  [0, "#FF7D45", "Very low (below 50)"],
];
export const plddtColor = (v: number) => (PLDDT.find((p) => v >= p[0]) || PLDDT[PLDDT.length - 1])[1];

/** ESMFold's public service takes up to 400 amino acids. */
export const ESMFOLD_MAX = 400;
/** Above this many atoms the page asks before drawing (big complexes are slow on phones). */
export const BIG_ATOMS = 120_000;

const PDB_ID = /^[0-9][A-Za-z0-9]{3}$/;
const UNIPROT = /^([OPQ][0-9][A-Z0-9]{3}[0-9]|[A-NR-Z][0-9]([A-Z][A-Z0-9]{2}[0-9]){1,2})(-\d+)?$/i;
const AF_ID = /^AF-([A-Z0-9-]+)-F\d+$/i;

export type Lookup = { kind: "pdb"; id: string } | { kind: "uniprot"; acc: string } | { kind: "none" };

/** What a typed ID is: a PDB ID (4HHB), a UniProt accession (P69905) or an AlphaFold ID (AF-P69905-F1). */
export function readId(raw: string): Lookup {
  const q = raw.trim();
  if (PDB_ID.test(q)) return { kind: "pdb", id: q.toUpperCase() };
  const af = q.match(AF_ID);
  if (af) return { kind: "uniprot", acc: af[1].toUpperCase() };
  if (UNIPROT.test(q)) return { kind: "uniprot", acc: q.toUpperCase().replace(/-\d+$/, "") };
  return { kind: "none" };
}

async function get(url: string, signal: AbortSignal, init: RequestInit = {}): Promise<Response> {
  let res: Response;
  try {
    res = await fetch(url, { ...init, signal });
  } catch (e) {
    if (signal.aborted) throw e;
    throw new StructureError(navigator.onLine === false ? "No internet connection." : "The structure service did not answer. Try again in a moment.");
  }
  return res;
}

/** Chain IDs in a PDB or mmCIF file, in order. */
export function chainsOf(text: string, format: "pdb" | "cif"): string[] {
  const seen = new Set<string>();
  if (format === "pdb") {
    for (const line of text.split("\n")) {
      if (line.startsWith("ATOM")) seen.add(line.slice(21, 22).trim() || "A");
      else if (line.startsWith("ENDMDL")) break;
    }
    return [...seen];
  }
  // mmCIF: find the atom_site loop and read auth_asym_id from ATOM rows.
  const lines = text.split("\n");
  let cols: string[] = [];
  let i = 0;
  for (; i < lines.length; i++) {
    if (lines[i].startsWith("_atom_site.")) {
      while (i < lines.length && lines[i].startsWith("_atom_site.")) cols.push(lines[i++].trim());
      break;
    }
  }
  const c = cols.indexOf("_atom_site.auth_asym_id");
  const g = cols.indexOf("_atom_site.group_PDB");
  const m = cols.indexOf("_atom_site.pdbx_PDB_model_num");
  if (c < 0) return [];
  for (; i < lines.length; i++) {
    const l = lines[i];
    if (!l || l.startsWith("#") || l.startsWith("_") || l.startsWith("loop_")) break;
    const f = l.trim().split(/\s+/);
    if (g >= 0 && f[g] !== "ATOM") continue;
    if (m >= 0 && f[m] !== "1") break;
    seen.add(f[c]);
  }
  return [...seen];
}

/** Count of ATOM and HETATM records (first model only). */
export function atomCount(text: string): number {
  let n = 0;
  for (const l of text.split("\n")) {
    if (l.startsWith("ATOM") || l.startsWith("HETATM")) n++;
    else if (l.startsWith("ENDMDL")) break;
  }
  return n;
}

/** Mean pLDDT from the B-factor column of CA atoms (PDB format), and the scale it is stored in. */
export function plddtOf(pdb: string): { mean: number | null; scale: number } {
  let s = 0;
  let n = 0;
  let mx = 0;
  for (const l of pdb.split("\n")) {
    if (l.startsWith("ATOM") && l.slice(12, 16).trim() === "CA") {
      const b = parseFloat(l.slice(60, 66));
      if (!isNaN(b)) {
        s += b;
        n++;
        mx = Math.max(mx, b);
      }
    }
  }
  if (!n) return { mean: null, scale: 1 };
  const scale = mx <= 1.0001 ? 100 : 1;
  return { mean: Math.round((s / n) * scale * 10) / 10, scale };
}

export function sniffFormat(text: string): "pdb" | "cif" {
  // mmCIF always has a data_ block and _atom_site. items; PDB files have neither.
  return /^(data_|_atom_site\.)/m.test(text.slice(0, 50000)) ? "cif" : "pdb";
}

/** RCSB PDB: the mmCIF file (always there, even for big entries) and a few facts about the entry. */
export async function fetchPdbEntry(id: string, signal: AbortSignal, onInfo?: (atoms: number) => Promise<boolean>): Promise<Model> {
  const info = await get(`https://data.rcsb.org/rest/v1/core/entry/${id}`, signal);
  if (info.status === 404) throw new StructureError(`There is no PDB entry ${id}.`);
  if (!info.ok) throw new StructureError(`RCSB PDB answered with an error (${info.status}).`);
  const meta = await info.json();
  const atoms = Number(meta?.rcsb_entry_info?.deposited_atom_count) || 0;
  if (onInfo && !(await onInfo(atoms))) throw new DOMException("Aborted", "AbortError");
  const res = await get(`https://files.rcsb.org/download/${id}.cif`, signal);
  if (!res.ok) throw new StructureError(`Could not download ${id} from RCSB PDB (${res.status}).`);
  const text = await res.text();
  const res0 = meta?.rcsb_entry_info?.resolution_combined?.[0];
  return {
    text,
    format: "cif",
    source: "pdb",
    id,
    title: tidyTitle(String(meta?.struct?.title || id)),
    method: meta?.exptl?.[0]?.method ? sentence(String(meta.exptl[0].method)) : undefined,
    resolution: typeof res0 === "number" ? res0 : undefined,
    atoms,
    url: `https://www.rcsb.org/structure/${id}`,
    scale: 1,
    predicted: false,
    chains: chainsOf(text, "cif"),
  };
}

/** AlphaFold DB: the model for a UniProt accession. */
export async function fetchAlphafold(acc: string, signal: AbortSignal): Promise<Model> {
  const res = await get(`https://alphafold.ebi.ac.uk/api/prediction/${encodeURIComponent(acc)}`, signal);
  if (res.status === 404 || res.status === 422) throw new StructureError(`AlphaFold DB has no model for ${acc}.`);
  if (!res.ok) throw new StructureError(`AlphaFold DB answered with an error (${res.status}).`);
  const list = await res.json();
  const e = Array.isArray(list) ? list[0] : null;
  const url = String(e?.pdbUrl || "");
  if (!url.startsWith("https://alphafold.ebi.ac.uk/")) throw new StructureError(`AlphaFold DB has no model for ${acc}.`);
  const file = await get(url, signal);
  if (!file.ok) throw new StructureError(`Could not download the AlphaFold model (${file.status}).`);
  const text = await file.text();
  const p = plddtOf(text);
  return {
    text,
    format: "pdb",
    source: "alphafold",
    id: String(e.entryId || `AF-${acc}-F1`),
    title: [e.uniprotDescription, e.organismScientificName].filter(Boolean).join(", ") || acc,
    acc,
    url: `https://alphafold.ebi.ac.uk/entry/${acc}`,
    plddt: typeof e.globalMetricValue === "number" ? e.globalMetricValue : p.mean ?? undefined,
    scale: p.scale,
    predicted: true,
    chains: chainsOf(text, "pdb"),
  };
}

/** ESMFold (Meta): predicts a structure from the sequence in a few seconds. */
export async function esmFold(seq: string, name: string, signal: AbortSignal): Promise<Model> {
  const s = seq.toUpperCase().replace(/[^A-Z]/g, "");
  if (s.length < 10) throw new StructureError("The protein is too short to fold.");
  if (s.length > ESMFOLD_MAX) throw new StructureError(`ESMFold here takes up to ${ESMFOLD_MAX} amino acids. This protein has ${s.length}.`);
  // Plain text keeps this a simple request, which the service allows from web pages.
  const res = await get("https://api.esmatlas.com/foldSequence/v1/pdb/", signal, {
    method: "POST",
    headers: { "Content-Type": "text/plain" },
    body: s,
  });
  if (!res.ok) throw new StructureError(`ESMFold could not fold this protein (${res.status}). It may be busy; try again later.`);
  const text = await res.text();
  if (!/^(ATOM|HETATM)/m.test(text)) throw new StructureError("ESMFold did not send a structure.");
  const p = plddtOf(text);
  return {
    text,
    format: "pdb",
    source: "esmfold",
    id: "ESMFold",
    title: name || "Predicted from your sequence",
    url: "https://esmatlas.com/resources?action=fold",
    plddt: p.mean ?? undefined,
    scale: p.scale,
    predicted: true,
    chains: chainsOf(text, "pdb"),
  };
}

/** A structure file the user opened or pasted. */
export function fromFile(text: string, name: string): Model {
  const format = sniffFormat(text);
  if (!/(^|\n)(ATOM|HETATM)/.test(text) && !/_atom_site\./.test(text)) throw new StructureError("This does not look like a PDB or mmCIF structure file.");
  const head = text.slice(0, 4000).toUpperCase();
  const af = /ALPHAFOLD/.test(head);
  const p = format === "pdb" ? plddtOf(text) : { mean: null, scale: 1 };
  // ESMFold files store pLDDT as 0 to 1, which no lab structure does.
  const predicted = af || (format === "pdb" && p.scale === 100 && !/^EXPDTA/m.test(text));
  const title = format === "pdb" ? (text.match(/^TITLE\s+(.*)$/m)?.[1] || "").trim() : (text.match(/^_struct\.title\s+(.+)$/m)?.[1] || "").replace(/^['"]|['"]$/g, "").trim();
  return {
    text,
    format,
    source: "file",
    id: name || "structure",
    title: tidyTitle(title) || name || "Your structure",
    plddt: predicted ? p.mean ?? undefined : undefined,
    scale: p.scale,
    predicted,
    chains: chainsOf(text, format),
  };
}

function sentence(s: string): string {
  return s.charAt(0) + s.slice(1).toLowerCase();
}

/** PDB titles come in capitals; make them readable. */
export function tidyTitle(t: string): string {
  if (t && t === t.toUpperCase()) return sentence(t);
  return t;
}

export function sourceLabel(m: Model): string {
  if (m.source === "pdb") return `Experimental structure, RCSB PDB ${m.id}`;
  if (m.source === "alphafold") return `AlphaFold DB model ${m.id}`;
  if (m.source === "esmfold") return "ESMFold prediction from your sequence";
  return m.predicted ? `Predicted model from ${m.id}` : `Structure file ${m.id}`;
}

export function sourceText(m: Model): string {
  if (m.source === "esmfold") return "Predicted by Meta's ESMFold from the exact sequence you gave.";
  if (m.source === "alphafold") return "Predicted by DeepMind's AlphaFold for this UniProt protein.";
  if (m.source === "pdb") {
    const how = m.method ? ` by ${m.method.toLowerCase()}` : "";
    const res = m.resolution && m.resolution < 9 ? ` at ${m.resolution} Å resolution` : "";
    return `Solved in the lab${how}${res}.`;
  }
  return "Opened from your file.";
}

const THREE: Record<string, string> = {
  ALA: "A", ARG: "R", ASN: "N", ASP: "D", CYS: "C", GLN: "Q", GLU: "E", GLY: "G", HIS: "H", ILE: "I",
  LEU: "L", LYS: "K", MET: "M", PHE: "F", PRO: "P", SER: "S", THR: "T", TRP: "W", TYR: "Y", VAL: "V",
  SEC: "U", PYL: "O", MSE: "M",
};

/** The protein sequence of the first chain, read from the alpha carbons (PDB or mmCIF). Empty when there is none. */
export function firstChainSequence(text: string, format: "pdb" | "cif"): { chain: string; seq: string } {
  const out: string[] = [];
  let chain = "";
  let last = "";
  const add = (ch: string, res: string, num: string) => {
    if (!chain) chain = ch;
    if (ch !== chain) return false;
    const key = `${ch}:${num}`;
    if (key === last) return true;
    last = key;
    out.push(THREE[res] ?? "X");
    return true;
  };
  if (format === "pdb") {
    for (const line of text.split(/\r?\n/)) {
      if (line.startsWith("ENDMDL")) break;
      if (!line.startsWith("ATOM") || line.slice(12, 16).trim() !== "CA") continue;
      if (!add(line[21] || "A", line.slice(17, 20).trim(), line.slice(22, 27).trim()) && out.length) break;
    }
  } else {
    const lines = text.split(/\r?\n/);
    const cols: string[] = [];
    let i = lines.findIndex((l) => l.startsWith("_atom_site."));
    if (i < 0) return { chain: "", seq: "" };
    while (i < lines.length && lines[i].startsWith("_atom_site.")) cols.push(lines[i++].trim().slice("_atom_site.".length));
    const c = (n: string) => cols.indexOf(n);
    const [g, atom, res, ch, num, model] = [c("group_PDB"), c("label_atom_id"), c("label_comp_id"), c("auth_asym_id") >= 0 ? c("auth_asym_id") : c("label_asym_id"), c("label_seq_id"), c("pdbx_PDB_model_num")];
    for (; i < lines.length; i++) {
      const l = lines[i];
      if (!l || l.startsWith("#") || l.startsWith("_") || l.startsWith("loop_")) break;
      const f = l.trim().split(/\s+/);
      if (f[g] !== "ATOM" || f[atom] !== "CA") continue;
      if (model >= 0 && f[model] !== "1") break;
      if (!add(f[ch], f[res], f[num]) && out.length) break;
    }
  }
  return { chain, seq: out.join("") };
}
