/**
 * Sequence science for the Sequences tools. Pure functions only (no DOM), so they run in the
 * worker and in unit tests. Checked against Biopython: see tools/sequences/crosscheck.py.
 */

export type SeqRecord = { id: string; desc: string; seq: string };
export type SeqKind = "dna" | "rna" | "protein";
export type Progress = (fraction: number) => void;

// ---------- Reading sequences ----------

export type Parsed = { records: SeqRecord[]; removed: number; format: "fasta" | "genbank" | "plain" };

function clean(raw: string): { seq: string; removed: number } {
  // Spaces, digits and line breaks are dropped quietly. Letters, * (stop) and - (gap) are kept.
  const stripped = raw.replace(/[\s0-9]+/g, "");
  const seq = stripped.replace(/[^A-Za-z*-]+/g, "").toUpperCase();
  return { seq, removed: stripped.length - seq.length };
}

/** FASTA (one or many records), a GenBank flat file, or plain sequence text. */
export function parseSequences(text: string): Parsed {
  const t = text.replace(/^﻿/, "");
  if (/^\s*LOCUS\s/m.test(t) && /^ORIGIN/m.test(t)) {
    const records: SeqRecord[] = [];
    let removed = 0;
    for (const block of t.split(/^\/\/\s*$/m)) {
      const origin = block.search(/^ORIGIN/m);
      if (origin < 0) continue;
      const locus = block.match(/^LOCUS\s+(\S+)/m)?.[1] || "sequence";
      const def = block.match(/^DEFINITION\s+(.+)$/m)?.[1]?.trim() || "";
      const body = block.slice(origin).replace(/^ORIGIN.*$/m, "");
      const c = clean(body);
      removed += c.removed;
      if (c.seq) records.push({ id: locus, desc: def, seq: c.seq });
    }
    return { records, removed, format: "genbank" };
  }
  if (/^\s*>/.test(t)) {
    const records: SeqRecord[] = [];
    let removed = 0;
    const chunks = t.split(/^>/m).slice(1);
    for (const chunk of chunks) {
      const nl = chunk.indexOf("\n");
      const header = (nl < 0 ? chunk : chunk.slice(0, nl)).trim();
      const c = clean(nl < 0 ? "" : chunk.slice(nl + 1));
      removed += c.removed;
      const sp = header.search(/\s/);
      records.push({
        id: sp < 0 ? header || `seq${records.length + 1}` : header.slice(0, sp),
        desc: sp < 0 ? "" : header.slice(sp + 1).trim(),
        seq: c.seq,
      });
    }
    return { records: records.filter((r) => r.seq.length > 0), removed, format: "fasta" };
  }
  const c = clean(t);
  return { records: c.seq ? [{ id: "sequence", desc: "", seq: c.seq }] : [], removed: c.removed, format: "plain" };
}

export function guessKind(seq: string): SeqKind {
  const n = Math.min(seq.length, 20000);
  if (!n) return "dna";
  let plain = 0;
  let iupac = 0;
  let u = 0;
  let t = 0;
  for (let i = 0; i < n; i++) {
    const c = seq[i];
    if (c === "A" || c === "C" || c === "G" || c === "T" || c === "U" || c === "N") plain++;
    else if ("RYSWKMBDHV-".includes(c)) iupac++;
    if (c === "U") u++;
    if (c === "T") t++;
  }
  // Mostly A, C, G, T: DNA. Only nucleotide codes (some IUPAC) and at least half plain bases: DNA too.
  const nucleic = plain / n >= 0.9 || (plain + iupac === n && plain / n >= 0.5);
  if (!nucleic) return "protein";
  return u > 0 && t === 0 ? "rna" : "dna";
}

export function wrap(seq: string, width = 60): string {
  const lines: string[] = [];
  for (let i = 0; i < seq.length; i += width) lines.push(seq.slice(i, i + width));
  return lines.join("\n");
}

export function toFasta(records: { id: string; desc?: string; seq: string }[], width = 60): string {
  return records.map((r) => `>${r.id}${r.desc ? " " + r.desc : ""}\n${wrap(r.seq, width)}\n`).join("");
}

// ---------- Complement ----------

const COMP: Record<string, string> = {
  A: "T", T: "A", U: "A", G: "C", C: "G", R: "Y", Y: "R", S: "S", W: "W",
  K: "M", M: "K", B: "V", V: "B", D: "H", H: "D", N: "N", "-": "-", "*": "*",
};

const COMP_CODE = (() => {
  const t = new Uint8Array(128).fill(78); // N
  for (const [k, v] of Object.entries(COMP)) t[k.charCodeAt(0)] = v.charCodeAt(0);
  return t;
})();

/** Build a string from char codes in pieces (String.fromCharCode cannot take millions at once). */
function fromCodes(codes: Uint8Array): string {
  const parts: string[] = [];
  for (let i = 0; i < codes.length; i += 32768) {
    parts.push(String.fromCharCode.apply(null, codes.subarray(i, i + 32768) as unknown as number[]));
  }
  return parts.join("");
}

function mapCodes(seq: string, rev: boolean, comp: boolean, rna: boolean): string {
  const n = seq.length;
  const out = new Uint8Array(n);
  const T = 84;
  const U = 85;
  for (let i = 0; i < n; i++) {
    const code = seq.charCodeAt(rev ? n - 1 - i : i);
    let c = comp ? COMP_CODE[code & 127] : code;
    if (rna && c === T) c = U;
    out[i] = c;
  }
  return fromCodes(out);
}

export function complement(seq: string, rna = false): string {
  return mapCodes(seq, false, true, rna);
}

export function reverse(seq: string): string {
  return mapCodes(seq, true, false, false);
}

export function reverseComplement(seq: string, rna = false): string {
  return mapCodes(seq, true, true, rna);
}

// ---------- Genetic codes (NCBI tables, generated from Biopython's CodonTable) ----------

export type GeneticCode = { id: number; name: string; aas: string; starts: string };

/** Codon order is TCAG at each position, as in the NCBI tables. */
export const GENETIC_CODES: GeneticCode[] = [
  { id: 1, name: "Standard", aas: "FFLLSSSSYY**CC*WLLLLPPPPHHQQRRRRIIIMTTTTNNKKSSRRVVVVAAAADDEEGGGG", starts: "---M---------------M---------------M----------------------------" },
  { id: 2, name: "Vertebrate mitochondrial", aas: "FFLLSSSSYY**CCWWLLLLPPPPHHQQRRRRIIMMTTTTNNKKSS**VVVVAAAADDEEGGGG", starts: "--------------------------------MMMM---------------M------------" },
  { id: 3, name: "Yeast mitochondrial", aas: "FFLLSSSSYY**CCWWTTTTPPPPHHQQRRRRIIMMTTTTNNKKSSRRVVVVAAAADDEEGGGG", starts: "----------------------------------MM---------------M------------" },
  { id: 4, name: "Mold, protozoan and coelenterate mitochondrial, Mycoplasma", aas: "FFLLSSSSYY**CCWWLLLLPPPPHHQQRRRRIIIMTTTTNNKKSSRRVVVVAAAADDEEGGGG", starts: "--MM---------------M------------MMMM---------------M------------" },
  { id: 5, name: "Invertebrate mitochondrial", aas: "FFLLSSSSYY**CCWWLLLLPPPPHHQQRRRRIIMMTTTTNNKKSSSSVVVVAAAADDEEGGGG", starts: "---M----------------------------MMMM---------------M------------" },
  { id: 6, name: "Ciliate, dasycladacean and Hexamita nuclear", aas: "FFLLSSSSYYQQCC*WLLLLPPPPHHQQRRRRIIIMTTTTNNKKSSRRVVVVAAAADDEEGGGG", starts: "-----------------------------------M----------------------------" },
  { id: 9, name: "Echinoderm and flatworm mitochondrial", aas: "FFLLSSSSYY**CCWWLLLLPPPPHHQQRRRRIIIMTTTTNNNKSSSSVVVVAAAADDEEGGGG", starts: "-----------------------------------M---------------M------------" },
  { id: 10, name: "Euplotid nuclear", aas: "FFLLSSSSYY**CCCWLLLLPPPPHHQQRRRRIIIMTTTTNNKKSSRRVVVVAAAADDEEGGGG", starts: "-----------------------------------M----------------------------" },
  { id: 11, name: "Bacterial, archaeal and plant plastid", aas: "FFLLSSSSYY**CC*WLLLLPPPPHHQQRRRRIIIMTTTTNNKKSSRRVVVVAAAADDEEGGGG", starts: "---M---------------M------------MMMM---------------M------------" },
  { id: 12, name: "Alternative yeast nuclear", aas: "FFLLSSSSYY**CC*WLLLSPPPPHHQQRRRRIIIMTTTTNNKKSSRRVVVVAAAADDEEGGGG", starts: "-------------------M---------------M----------------------------" },
  { id: 13, name: "Ascidian mitochondrial", aas: "FFLLSSSSYY**CCWWLLLLPPPPHHQQRRRRIIMMTTTTNNKKSSGGVVVVAAAADDEEGGGG", starts: "---M------------------------------MM---------------M------------" },
  { id: 14, name: "Alternative flatworm mitochondrial", aas: "FFLLSSSSYYY*CCWWLLLLPPPPHHQQRRRRIIIMTTTTNNNKSSSSVVVVAAAADDEEGGGG", starts: "-----------------------------------M----------------------------" },
  { id: 15, name: "Blepharisma macronuclear", aas: "FFLLSSSSYY*QCC*WLLLLPPPPHHQQRRRRIIIMTTTTNNKKSSRRVVVVAAAADDEEGGGG", starts: "-----------------------------------M----------------------------" },
  { id: 16, name: "Chlorophycean mitochondrial", aas: "FFLLSSSSYY*LCC*WLLLLPPPPHHQQRRRRIIIMTTTTNNKKSSRRVVVVAAAADDEEGGGG", starts: "-----------------------------------M----------------------------" },
  { id: 21, name: "Trematode mitochondrial", aas: "FFLLSSSSYY**CCWWLLLLPPPPHHQQRRRRIIMMTTTTNNNKSSSSVVVVAAAADDEEGGGG", starts: "-----------------------------------M---------------M------------" },
  { id: 22, name: "Scenedesmus obliquus mitochondrial", aas: "FFLLSS*SYY*LCC*WLLLLPPPPHHQQRRRRIIIMTTTTNNKKSSRRVVVVAAAADDEEGGGG", starts: "-----------------------------------M----------------------------" },
  { id: 23, name: "Thraustochytrium mitochondrial", aas: "FF*LSSSSYY**CC*WLLLLPPPPHHQQRRRRIIIMTTTTNNKKSSRRVVVVAAAADDEEGGGG", starts: "--------------------------------M--M---------------M------------" },
  { id: 24, name: "Rhabdopleuridae mitochondrial", aas: "FFLLSSSSYY**CCWWLLLLPPPPHHQQRRRRIIIMTTTTNNKKSSSKVVVVAAAADDEEGGGG", starts: "---M---------------M---------------M---------------M------------" },
  { id: 25, name: "Candidate division SR1 and Gracilibacteria", aas: "FFLLSSSSYY**CCGWLLLLPPPPHHQQRRRRIIIMTTTTNNKKSSRRVVVVAAAADDEEGGGG", starts: "---M-------------------------------M---------------M------------" },
  { id: 26, name: "Pachysolen tannophilus nuclear", aas: "FFLLSSSSYY**CC*WLLLAPPPPHHQQRRRRIIIMTTTTNNKKSSRRVVVVAAAADDEEGGGG", starts: "-------------------M---------------M----------------------------" },
  { id: 29, name: "Mesodinium nuclear", aas: "FFLLSSSSYYYYCC*WLLLLPPPPHHQQRRRRIIIMTTTTNNKKSSRRVVVVAAAADDEEGGGG", starts: "-----------------------------------M----------------------------" },
  { id: 30, name: "Peritrich nuclear", aas: "FFLLSSSSYYEECC*WLLLLPPPPHHQQRRRRIIIMTTTTNNKKSSRRVVVVAAAADDEEGGGG", starts: "-----------------------------------M----------------------------" },
  { id: 32, name: "Balanophoraceae plastid", aas: "FFLLSSSSYY*WCC*WLLLLPPPPHHQQRRRRIIIMTTTTNNKKSSRRVVVVAAAADDEEGGGG", starts: "---M---------------M------------MMMM---------------M------------" },
  { id: 33, name: "Cephalodiscidae mitochondrial", aas: "FFLLSSSSYYY*CCWWLLLLPPPPHHQQRRRRIIIMTTTTNNKKSSSKVVVVAAAADDEEGGGG", starts: "---M---------------M---------------M---------------M------------" },
];

export function geneticCode(id: number): GeneticCode {
  return GENETIC_CODES.find((c) => c.id === id) || GENETIC_CODES[0];
}

const BASE_INDEX: Record<string, number> = { T: 0, U: 0, C: 1, A: 2, G: 3 };
const BASES = "TCAG";

/** All 64 codons in TCAG order. */
export const CODONS: string[] = (() => {
  const out: string[] = [];
  for (const a of BASES) for (const b of BASES) for (const c of BASES) out.push(a + b + c);
  return out;
})();

const IUPAC: Record<string, string> = {
  A: "A", C: "C", G: "G", T: "T", U: "T", R: "AG", Y: "CT", S: "CG", W: "AT", K: "GT", M: "AC",
  B: "CGT", D: "AGT", H: "ACT", V: "ACG", N: "ACGT",
};

/** Index 0-63 of a plain codon, or -1 when it has other letters. */
const CODE_INDEX = (() => {
  const t = new Int8Array(128).fill(-1);
  for (const [k, v] of Object.entries(BASE_INDEX)) t[k.charCodeAt(0)] = v;
  return t;
})();

export function codonIndex(seq: string, i: number): number {
  const a = CODE_INDEX[seq.charCodeAt(i) & 127];
  const b = CODE_INDEX[seq.charCodeAt(i + 1) & 127];
  const c = CODE_INDEX[seq.charCodeAt(i + 2) & 127];
  if (a < 0 || b < 0 || c < 0) return -1;
  return a * 16 + b * 4 + c;
}

function ambiguousAa(codon: string, aas: string): string {
  const sets = [IUPAC[codon[0]], IUPAC[codon[1]], IUPAC[codon[2]]];
  if (!sets[0] || !sets[1] || !sets[2]) return "X";
  let found = "";
  for (const a of sets[0])
    for (const b of sets[1])
      for (const c of sets[2]) {
        const aa = aas[BASE_INDEX[a] * 16 + BASE_INDEX[b] * 4 + BASE_INDEX[c]];
        if (!found) found = aa;
        else if (found !== aa) return "X";
      }
  return found || "X";
}

export type TranslateOptions = {
  /** Translate the first codon as M when it is a start codon of this code (for a coding sequence). */
  startAsM?: boolean;
  /** Stop at the first stop codon. */
  toStop?: boolean;
};

export function translate(seq: string, codeId = 1, opts: TranslateOptions = {}): string {
  const code = geneticCode(codeId);
  const out: string[] = [];
  for (let i = 0; i + 2 < seq.length; i += 3) {
    const k = codonIndex(seq, i);
    let aa = k >= 0 ? code.aas[k] : ambiguousAa(seq.slice(i, i + 3), code.aas);
    if (i === 0 && opts.startAsM && k >= 0 && code.starts[k] === "M") aa = "M";
    if (opts.toStop && aa === "*") break;
    out.push(aa);
  }
  return out.join("");
}

export type Frame = { frame: string; protein: string };

/** +1, +2, +3 read the sequence as given; -1, -2, -3 read the reverse complement. */
export function sixFrames(seq: string, codeId = 1): Frame[] {
  const rc = reverseComplement(seq);
  const out: Frame[] = [];
  for (let f = 0; f < 3; f++) out.push({ frame: `+${f + 1}`, protein: translate(seq.slice(f), codeId) });
  for (let f = 0; f < 3; f++) out.push({ frame: `-${f + 1}`, protein: translate(rc.slice(f), codeId) });
  return out;
}

// ---------- ORFs ----------

export type StartMode = "atg" | "alternative" | "any";

export type Orf = {
  strand: 1 | -1;
  /** +1..+3 or -1..-3, same frames as sixFrames. */
  frame: number;
  /** 1-based, start <= end, on the given strand's coordinates of the top strand. */
  start: number;
  end: number;
  lengthNt: number;
  lengthAa: number;
  startCodon: string;
  protein: string;
};

export type OrfOptions = {
  code?: number;
  /** Minimum length in nucleotides, stop codon included. */
  minLength?: number;
  startMode?: StartMode;
  strands?: "both" | "plus" | "minus";
};

/** Longest ORF for each stop codon in all frames, like NCBI ORFfinder with nested ORFs ignored. */
export function findOrfs(seq: string, opts: OrfOptions = {}, progress?: Progress): Orf[] {
  const code = geneticCode(opts.code ?? 1);
  const minLength = Math.max(6, opts.minLength ?? 75);
  const mode = opts.startMode ?? "atg";
  const strands = opts.strands ?? "both";
  const L = seq.length;
  const out: Orf[] = [];
  const atg = 2 * 16 + 0 * 4 + 3; // ATG
  const scan = (s: string, strand: 1 | -1) => {
    for (let f = 0; f < 3; f++) {
      let orfStart = -1;
      let afterStop = false;
      for (let i = f; i + 2 < s.length; i += 3) {
        const k = codonIndex(s, i);
        const aa = k >= 0 ? code.aas[k] : "X";
        if (aa === "*") {
          if (orfStart >= 0 && i + 3 - orfStart >= minLength) {
            const a = orfStart;
            const b = i + 3;
            const startCodon = s.slice(a, a + 3);
            out.push({
              strand,
              frame: strand * (f + 1),
              start: strand === 1 ? a + 1 : L - b + 1,
              end: strand === 1 ? b : L - a,
              lengthNt: b - a,
              lengthAa: (b - a) / 3 - 1,
              startCodon,
              protein: translate(s.slice(a, i), code.id, { startAsM: mode !== "any" }),
            });
          }
          orfStart = -1;
          afterStop = true;
          continue;
        }
        if (orfStart >= 0) continue;
        if (mode === "any" ? afterStop : mode === "atg" ? k === atg : k >= 0 && code.starts[k] === "M") orfStart = i;
      }
      progress?.((strand === 1 ? f + 1 : f + 4) / 6);
    }
  };
  if (strands !== "minus") scan(seq, 1);
  if (strands !== "plus") scan(reverseComplement(seq), -1);
  return out.sort((x, y) => x.start - y.start || x.strand - y.strand);
}

// ---------- GC ----------

export type BaseCounts = Record<string, number>;

export function countLetters(seq: string): BaseCounts {
  const n = new Float64Array(128);
  const other: BaseCounts = {};
  for (let i = 0; i < seq.length; i++) {
    const c = seq.charCodeAt(i);
    if (c < 128) n[c]++;
    else other[seq[i]] = (other[seq[i]] || 0) + 1;
  }
  for (let c = 0; c < 128; c++) if (n[c]) other[String.fromCharCode(c)] = n[c];
  return other;
}

/**
 * GC fraction as Biopython's gc_fraction (ambiguous="remove"): G, C and S count as GC, and only
 * A, C, G, T, U, S and W are in the total. N and other codes are left out.
 */
export function gcFraction(seq: string): number {
  let gc = 0;
  let all = 0;
  for (let i = 0; i < seq.length; i++) {
    const c = seq[i];
    if (c === "G" || c === "C" || c === "S") {
      gc++;
      all++;
    } else if (c === "A" || c === "T" || c === "U" || c === "W") all++;
  }
  return all ? gc / all : 0;
}

export type GcWindow = { start: number; end: number; gc: number; skew: number; cumSkew: number };

/** GC percent and GC skew (G-C)/(G+C) in sliding windows. Positions are 1-based. */
export function gcWindows(seq: string, window: number, step: number, progress?: Progress): GcWindow[] {
  const L = seq.length;
  const w = Math.max(1, Math.min(window, L));
  const st = Math.max(1, step);
  // Prefix sums of G, C, S (G or C) and counted bases.
  const g = new Int32Array(L + 1);
  const c = new Int32Array(L + 1);
  const s = new Int32Array(L + 1);
  const n = new Int32Array(L + 1);
  for (let i = 0; i < L; i++) {
    const ch = seq.charCodeAt(i);
    // G=71, C=67, S=83, A=65, T=84, U=85, W=87
    g[i + 1] = g[i] + (ch === 71 ? 1 : 0);
    c[i + 1] = c[i] + (ch === 67 ? 1 : 0);
    s[i + 1] = s[i] + (ch === 83 ? 1 : 0);
    const counted = ch === 65 || ch === 67 || ch === 71 || ch === 84 || ch === 85 || ch === 83 || ch === 87;
    n[i + 1] = n[i] + (counted ? 1 : 0);
  }
  const out: GcWindow[] = [];
  let cum = 0;
  const total = Math.max(1, Math.floor((L - w) / st) + 1);
  for (let a = 0, k = 0; a + w <= L; a += st, k++) {
    const b = a + w;
    const G = g[b] - g[a];
    const C = c[b] - c[a];
    const S = s[b] - s[a];
    const N = n[b] - n[a];
    const skew = G + C ? (G - C) / (G + C) : 0;
    cum += skew;
    out.push({ start: a + 1, end: b, gc: N ? (G + C + S) / N : 0, skew, cumSkew: cum });
    if (progress && k % 5000 === 0) progress(k / total);
  }
  return out;
}

// ---------- Codon usage ----------

export type CodonRow = {
  codon: string;
  aa: string;
  count: number;
  perThousand: number;
  /** Share of this codon among the codons for the same amino acid (0-1). */
  fraction: number;
  /** Relative synonymous codon usage. */
  rscu: number;
};

export type CodonUsage = {
  rows: CodonRow[];
  totalCodons: number;
  sequences: number;
  skippedCodons: number;
  notMultipleOf3: number;
  internalStops: number;
};

/** Codons read in frame 1 of each sequence (coding sequences expected). */
export function codonUsage(records: SeqRecord[], codeId = 1): CodonUsage {
  const code = geneticCode(codeId);
  const counts = new Float64Array(64);
  let skipped = 0;
  let notMul3 = 0;
  let internalStops = 0;
  for (const r of records) {
    const s = r.seq;
    if (s.length % 3) notMul3++;
    const last = s.length - (s.length % 3) - 3;
    for (let i = 0; i + 2 < s.length; i += 3) {
      const k = codonIndex(s, i);
      if (k < 0) {
        skipped++;
        continue;
      }
      counts[k]++;
      if (code.aas[k] === "*" && i < last) internalStops++;
    }
  }
  let total = 0;
  for (let k = 0; k < 64; k++) total += counts[k];
  const byAa: Record<string, { sum: number; n: number }> = {};
  for (let k = 0; k < 64; k++) {
    const aa = code.aas[k];
    byAa[aa] = byAa[aa] || { sum: 0, n: 0 };
    byAa[aa].sum += counts[k];
    byAa[aa].n++;
  }
  const rows: CodonRow[] = CODONS.map((codon, k) => {
    const aa = code.aas[k];
    const fam = byAa[aa];
    return {
      codon,
      aa,
      count: counts[k],
      perThousand: total ? (counts[k] * 1000) / total : 0,
      fraction: fam.sum ? counts[k] / fam.sum : 0,
      rscu: fam.sum ? (counts[k] * fam.n) / fam.sum : 0,
    };
  });
  return { rows, totalCodons: total, sequences: records.length, skippedCodons: skipped, notMultipleOf3: notMul3, internalStops };
}

// ---------- Weights and stats ----------

/** Average masses from Biopython's IUPACData (nucleotide monophosphates and free amino acids). */
const DNA_WEIGHTS: Record<string, number> = { A: 331.2218, C: 307.1971, G: 347.2212, T: 322.2085 };
const RNA_WEIGHTS: Record<string, number> = { A: 347.2212, C: 323.1965, G: 363.2206, U: 324.1813 };
const PROTEIN_WEIGHTS: Record<string, number> = {
  A: 89.0932, C: 121.1582, D: 133.1027, E: 147.1293, F: 165.1891, G: 75.0666, H: 155.1546, I: 131.1729,
  K: 146.1876, L: 131.1729, M: 149.2113, N: 132.1179, O: 255.3134, P: 115.1305, Q: 146.1445, R: 174.201,
  S: 105.0926, T: 119.1192, U: 168.0532, V: 117.1463, W: 204.2252, Y: 181.1885,
};
const WATER = 18.0153;

/** Molecular weight in daltons, or null when the sequence has letters without a known mass. */
export function molecularWeight(seq: string, kind: SeqKind, doubleStranded = false): number | null {
  const table = kind === "protein" ? PROTEIN_WEIGHTS : kind === "rna" ? RNA_WEIGHTS : DNA_WEIGHTS;
  let w = 0;
  let n = 0;
  for (let i = 0; i < seq.length; i++) {
    const c = seq[i];
    if (c === "*" || c === "-") continue;
    const m = table[c];
    if (m === undefined) return null;
    w += m;
    n++;
  }
  if (!n) return 0;
  w -= (n - 1) * WATER;
  if (doubleStranded && kind !== "protein") {
    const other = molecularWeight(reverseComplement(seq, kind === "rna"), kind);
    return other === null ? null : w + other;
  }
  return w;
}

export type RecordStats = {
  id: string;
  length: number;
  gc: number;
  counts: BaseCounts;
  mw: number | null;
};

export type SetStats = {
  kind: SeqKind;
  records: number;
  total: number;
  min: number;
  max: number;
  mean: number;
  n50: number;
  l50: number;
  gc: number;
  counts: BaseCounts;
  perRecord: RecordStats[];
};

/** N50: the length such that sequences this long or longer hold at least half of all bases. */
export function n50(lengths: number[]): { n50: number; l50: number } {
  const sorted = [...lengths].sort((a, b) => b - a);
  const total = sorted.reduce((a, b) => a + b, 0);
  let acc = 0;
  for (let i = 0; i < sorted.length; i++) {
    acc += sorted[i];
    if (acc * 2 >= total) return { n50: sorted[i], l50: i + 1 };
  }
  return { n50: 0, l50: 0 };
}

export function sequenceStats(records: SeqRecord[], kind?: SeqKind, progress?: Progress): SetStats {
  const k = kind ?? guessKind(records[0]?.seq || "");
  const counts: BaseCounts = {};
  const perRecord: RecordStats[] = [];
  let total = 0;
  let gcSum = 0;
  let gcAll = 0;
  records.forEach((r, i) => {
    const c = countLetters(r.seq);
    for (const key in c) counts[key] = (counts[key] || 0) + c[key];
    total += r.seq.length;
    const gcN = (c.G || 0) + (c.C || 0) + (c.S || 0);
    const allN = gcN + (c.A || 0) + (c.T || 0) + (c.U || 0) + (c.W || 0);
    gcSum += gcN;
    gcAll += allN;
    perRecord.push({
      id: r.id,
      length: r.seq.length,
      gc: allN ? gcN / allN : 0,
      counts: c,
      mw: r.seq.length <= 1_000_000 ? molecularWeight(r.seq, k) : null,
    });
    if (progress && i % 200 === 0) progress(i / records.length);
  });
  const lengths = records.map((r) => r.seq.length);
  const nn = n50(lengths);
  return {
    kind: k,
    records: records.length,
    total,
    min: lengths.length ? Math.min(...lengths) : 0,
    max: lengths.length ? Math.max(...lengths) : 0,
    mean: lengths.length ? total / lengths.length : 0,
    n50: nn.n50,
    l50: nn.l50,
    gc: gcAll ? gcSum / gcAll : 0,
    counts,
    perRecord,
  };
}

// ---------- Small helpers for the pages ----------

export function formatBp(n: number, unit = "bp"): string {
  return `${n.toLocaleString("en-US")} ${unit}`;
}

export function pct(x: number, digits = 1): string {
  return `${(x * 100).toFixed(digits)}%`;
}
