/**
 * Protein properties, the same methods and values as ExPASy ProtParam and Biopython's ProteinAnalysis:
 * mass, isoelectric point (Bjellqvist pK values), charge, extinction coefficient, instability index,
 * aliphatic index, GRAVY and a Kyte-Doolittle hydropathy profile.
 */
import { AA, AVERAGE_MASS, DIWV, KYTE_DOOLITTLE, MONO_MASS, WATER_AVERAGE, WATER_MONO } from "./protparam-data.ts";

const AA_INDEX: Record<string, number> = Object.fromEntries([...AA].map((a, i) => [a, i]));

/** Letters that have a mass: the 20 standard ones plus selenocysteine (U) and pyrrolysine (O). */
const WITH_MASS = /[ACDEFGHIKLMNPQRSTVWYUO]/;

export type Composition = { letter: string; count: number; percent: number }[];

export type ProteinProps = {
  length: number;
  /** Letters left out because they are not standard (X, B, Z, J and others). */
  unknown: number;
  unknownLetters: string;
  /** True when a stop (*) was cut off the end. */
  trimmedStop: boolean;
  massAverage: number;
  massMono: number;
  pI: number;
  chargeAt7: number;
  positive: number;
  negative: number;
  extinctionReduced: number;
  extinctionCystines: number;
  /** Absorbance of a 1 mg/mL solution (0.1%), cystines formed. */
  abs01: number | null;
  instability: number;
  aliphatic: number;
  gravy: number;
  aromaticity: number;
  /** Shares of the sequence, in percent: water-avoiding (A I L M F W V), water-loving (R N D Q E H K S T Y C) and G and P. */
  groups: { hydrophobic: number; hydrophilic: number; other: number };
  composition: Composition;
};

export const HYDROPHOBIC = "AILMFWV";
export const HYDROPHILIC = "RNDQEHKSTYC";

/** Percent of each group; letters that are not amino acids count in none of them. */
export function residueGroups(c: Record<string, number>, n: number): { hydrophobic: number; hydrophilic: number; other: number } {
  const sum = (set: string) => [...set].reduce((a, k) => a + (c[k] || 0), 0);
  const pct = (x: number) => (n ? (100 * x) / n : 0);
  return { hydrophobic: pct(sum(HYDROPHOBIC)), hydrophilic: pct(sum(HYDROPHILIC)), other: pct(sum("GP")) };
}

/** Upper case, no spaces or digits; one stop at the very end is removed. */
export function cleanProtein(seq: string): { seq: string; trimmedStop: boolean } {
  let s = seq.toUpperCase().replace(/[^A-Z*]/g, "");
  const trimmedStop = s.endsWith("*");
  if (trimmedStop) s = s.slice(0, -1);
  return { seq: s, trimmedStop };
}

export function counts(seq: string): Record<string, number> {
  const c: Record<string, number> = {};
  for (const ch of seq) c[ch] = (c[ch] || 0) + 1;
  return c;
}

export function molecularWeight(seq: string, mono = false): number {
  const table = mono ? MONO_MASS : AVERAGE_MASS;
  const water = mono ? WATER_MONO : WATER_AVERAGE;
  let w = 0;
  let n = 0;
  for (const ch of seq) {
    const m = table[ch];
    if (m === undefined) continue;
    w += m;
    n++;
  }
  return n ? w - (n - 1) * water : 0;
}

// Bjellqvist pK values, as in ExPASy and Biopython.
const POS: Record<string, number> = { Nterm: 7.5, K: 10.0, R: 12.0, H: 5.98 };
const NEG: Record<string, number> = { Cterm: 3.55, D: 4.05, E: 4.45, C: 9.0, Y: 10.0 };
const PK_C: Record<string, number> = { D: 4.55, E: 4.75 };
const PK_N: Record<string, number> = { A: 7.59, M: 7.0, S: 6.93, P: 8.36, T: 6.82, V: 7.44, E: 7.7 };

function pkTables(seq: string) {
  const pos = { ...POS };
  const neg = { ...NEG };
  if (seq && PK_N[seq[0]] !== undefined) pos.Nterm = PK_N[seq[0]];
  if (seq && PK_C[seq[seq.length - 1]] !== undefined) neg.Cterm = PK_C[seq[seq.length - 1]];
  return { pos, neg };
}

export function chargeAt(seq: string, pH: number, c = counts(seq)): number {
  const { pos, neg } = pkTables(seq);
  let plus = 0;
  for (const [k, pk] of Object.entries(pos)) plus += (k === "Nterm" ? 1 : c[k] || 0) / (10 ** (pH - pk) + 1);
  let minus = 0;
  for (const [k, pk] of Object.entries(neg)) minus += (k === "Cterm" ? 1 : c[k] || 0) / (10 ** (pk - pH) + 1);
  return plus - minus;
}

/** Bisection between pH 4.05 and 12, the same steps as Biopython, so the answers agree to the last digit. */
export function isoelectricPoint(seq: string, c = counts(seq)): number {
  let lo = 4.05;
  let hi = 12;
  let pH = 7.775;
  while (hi - lo > 0.0001) {
    if (chargeAt(seq, pH, c) > 0) lo = pH;
    else hi = pH;
    pH = (lo + hi) / 2;
  }
  return pH;
}

export function instabilityIndex(seq: string): number {
  let score = 0;
  let pairs = 0;
  for (let i = 0; i < seq.length - 1; i++) {
    const a = AA_INDEX[seq[i]];
    const b = AA_INDEX[seq[i + 1]];
    if (a === undefined || b === undefined) continue;
    score += DIWV[a][b];
    pairs++;
  }
  // Biopython divides by the full length; with unknown letters we divide by the pairs we could score, plus one.
  const n = pairs === seq.length - 1 ? seq.length : pairs + 1;
  return n ? (10 / n) * score : 0;
}

/** Ikai (1980): A + 2.9 V + 3.9 (I + L), as mole percents. */
export function aliphaticIndex(c: Record<string, number>, n: number): number {
  if (!n) return 0;
  const p = (k: string) => (100 * (c[k] || 0)) / n;
  return p("A") + 2.9 * p("V") + 3.9 * (p("I") + p("L"));
}

export function gravy(seq: string): number {
  let s = 0;
  let n = 0;
  for (const ch of seq) {
    const v = KYTE_DOOLITTLE[ch];
    if (v === undefined) continue;
    s += v;
    n++;
  }
  return n ? s / n : 0;
}

/**
 * Hydropathy along the sequence: the mean Kyte-Doolittle value in a window centred on each residue,
 * like ExPASy ProtScale with equal weights. Returns the residue number (1-based) of each window centre.
 * Windows with an unknown letter use the known letters only.
 */
export function hydropathy(seq: string, window = 9): { pos: number; value: number }[] {
  const w = Math.max(3, Math.min(window | 0, seq.length));
  const half = Math.floor(w / 2);
  const out: { pos: number; value: number }[] = [];
  let sum = 0;
  let known = 0;
  const val = (i: number) => KYTE_DOOLITTLE[seq[i]];
  for (let i = 0; i < w; i++) {
    const v = val(i);
    if (v !== undefined) {
      sum += v;
      known++;
    }
  }
  for (let start = 0; start + w <= seq.length; start++) {
    if (start > 0) {
      const gone = val(start - 1);
      const added = val(start + w - 1);
      if (gone !== undefined) {
        sum -= gone;
        known--;
      }
      if (added !== undefined) {
        sum += added;
        known++;
      }
    }
    out.push({ pos: start + half + 1, value: known ? sum / known : 0 });
  }
  return out;
}

export function proteinProps(raw: string): ProteinProps {
  const { seq, trimmedStop } = cleanProtein(raw);
  const c = counts(seq);
  const n = seq.length;
  const unknownSet = new Set<string>();
  let unknown = 0;
  for (const ch of seq) {
    if (!WITH_MASS.test(ch)) {
      unknown++;
      unknownSet.add(ch);
    }
  }
  const massAverage = molecularWeight(seq);
  const extinctionReduced = (c.W || 0) * 5500 + (c.Y || 0) * 1490;
  const extinctionCystines = extinctionReduced + Math.floor((c.C || 0) / 2) * 125;
  const composition = [...AA, ...[...Object.keys(c)].filter((k) => !AA.includes(k)).sort()].map((letter) => ({
    letter,
    count: c[letter] || 0,
    percent: n ? (100 * (c[letter] || 0)) / n : 0,
  }));
  return {
    length: n,
    unknown,
    unknownLetters: [...unknownSet].join(""),
    trimmedStop,
    massAverage,
    massMono: molecularWeight(seq, true),
    pI: n ? isoelectricPoint(seq, c) : 0,
    chargeAt7: n ? chargeAt(seq, 7, c) : 0,
    positive: (c.R || 0) + (c.K || 0),
    negative: (c.D || 0) + (c.E || 0),
    extinctionReduced,
    extinctionCystines,
    abs01: extinctionCystines && massAverage ? extinctionCystines / massAverage : null,
    instability: instabilityIndex(seq),
    aliphatic: aliphaticIndex(c, n),
    gravy: gravy(seq),
    aromaticity: n ? ((c.F || 0) + (c.W || 0) + (c.Y || 0)) / n : 0,
    groups: residueGroups(c, n),
    composition,
  };
}

/** The amino acid groups used to colour the composition chart. */
export const AA_GROUP: Record<string, "hydrophobic" | "polar" | "positive" | "negative" | "special"> = {
  A: "hydrophobic", V: "hydrophobic", I: "hydrophobic", L: "hydrophobic", M: "hydrophobic", F: "hydrophobic", W: "hydrophobic",
  S: "polar", T: "polar", N: "polar", Q: "polar", Y: "polar", C: "polar",
  K: "positive", R: "positive", H: "positive",
  D: "negative", E: "negative",
  G: "special", P: "special",
};
