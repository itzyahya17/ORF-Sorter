/**
 * Reading what RNAfold (ViennaRNA) writes: its text output, the layout in the structure plot
 * (_ss.ps) and the base pair probabilities (_dp.ps). Pure functions, unit tested.
 */

export type FoldOptions = { temperature: number; noLP: boolean; circular: boolean; ensemble: boolean };

export const MAX_RNA = 4000;
/** Above this length the pair probabilities take long, so they are off until asked for. */
export const ENSEMBLE_AUTO = 1500;

export function rnafoldArgs(o: FoldOptions): string[] {
  const a = ["-i", "/in.fa", "-T", String(o.temperature)];
  if (o.noLP) a.push("--noLP");
  if (o.circular) a.push("--circ");
  if (o.ensemble) a.push("-p", "--MEA");
  return a;
}

export type FoldText = {
  sequence: string;
  mfe: { structure: string; energy: number };
  ensemble?: {
    /** Dot-bracket with ,|{}  marks for weakly paired and unpaired bases, as RNAfold prints it. */
    pf: string;
    energy: number;
    centroid: { structure: string; energy: number; distance: number };
    mea?: { structure: string; energy: number; mea: number };
    frequency: number;
    diversity: number;
  };
};

const num = (s: string | undefined) => Number(String(s).trim());

export function parseRnafold(out: string): FoldText {
  const lines = out.replace(/\r/g, "").split("\n").filter((l) => l.trim() && !l.startsWith(">"));
  const sequence = (lines[0] || "").trim();
  const m = lines[1]?.match(/^(\S+)\s+\(\s*(-?[\d.]+)\)/);
  if (!sequence || !m) throw new Error("RNAfold gave no structure.");
  const res: FoldText = { sequence, mfe: { structure: m[1], energy: num(m[2]) } };
  const pf = lines[2]?.match(/^(\S+)\s+\[\s*(-?[\d.]+)\]/);
  const cen = lines[3]?.match(/^(\S+)\s+\{\s*(-?[\d.]+)\s+d=([\d.]+)\}/);
  const mea = lines[4]?.match(/^(\S+)\s+\{\s*(-?[\d.]+)\s+MEA=([\d.]+)\}/);
  const fr = out.match(/frequency of mfe structure in ensemble ([\d.e+-]+); ensemble diversity ([\d.]+)/);
  if (pf && cen && fr) {
    res.ensemble = {
      pf: pf[1],
      energy: num(pf[2]),
      centroid: { structure: cen[1], energy: num(cen[2]), distance: num(cen[3]) },
      mea: mea ? { structure: mea[1], energy: num(mea[2]), mea: num(mea[3]) } : undefined,
      frequency: num(fr[1]),
      diversity: num(fr[2]),
    };
  }
  return res;
}

/** Base coordinates of the structure plot (RNAfold uses the NAView layout). */
export function parseLayout(ps: string): [number, number][] {
  const block = ps.match(/\/coor \[([\s\S]*?)\] def/)?.[1] || "";
  return [...block.matchAll(/\[(-?[\d.]+)\s+(-?[\d.]+)\]/g)].map((x) => [Number(x[1]), Number(x[2])]);
}

/** Base pair probabilities from the dot plot file: `i j sqrt(p) ubox` lines. */
export function parsePairProbs(ps: string): { i: number; j: number; p: number }[] {
  const out: { i: number; j: number; p: number }[] = [];
  for (const x of ps.matchAll(/^(\d+)\s+(\d+)\s+([\d.e-]+)\s+ubox$/gm)) {
    const s = Number(x[3]);
    out.push({ i: Number(x[1]), j: Number(x[2]), p: s * s });
  }
  return out;
}

/** The partner of each base (0-based), or -1. */
export function pairTable(db: string): Int32Array {
  const t = new Int32Array(db.length).fill(-1);
  const stack: number[] = [];
  for (let k = 0; k < db.length; k++) {
    const c = db[k];
    if (c === "(") stack.push(k);
    else if (c === ")") {
      const o = stack.pop();
      if (o === undefined) throw new Error("Unbalanced structure.");
      t[o] = k;
      t[k] = o;
    }
  }
  if (stack.length) throw new Error("Unbalanced structure.");
  return t;
}

/**
 * How sure the fold is of each base: the probability of its pair in the shown structure, or of
 * being unpaired when it has none (as in the coloured RNAfold plots).
 */
export function baseConfidence(db: string, probs: { i: number; j: number; p: number }[]): Float64Array {
  const n = db.length;
  const t = pairTable(db);
  const paired = new Float64Array(n);
  const pairP = new Map<number, number>();
  for (const { i, j, p } of probs) {
    paired[i - 1] += p;
    paired[j - 1] += p;
    pairP.set((i - 1) * n + (j - 1), p);
  }
  const conf = new Float64Array(n);
  for (let k = 0; k < n; k++) {
    const q = t[k];
    conf[k] = q < 0 ? Math.max(0, 1 - paired[k]) : pairP.get(Math.min(k, q) * n + Math.max(k, q)) || 0;
  }
  return conf;
}

/** Counts of structure parts, in words people know from textbooks. */
export type Parts = { pairs: number; stems: number; hairpins: number; bulges: number; interior: number; multi: number };

export function structureParts(db: string): Parts {
  const t = pairTable(db);
  const n = t.length;
  let pairs = 0;
  let stems = 0;
  let hairpins = 0;
  let bulges = 0;
  let interior = 0;
  let multi = 0;
  for (let i = 0; i < n; i++) {
    const j = t[i];
    if (j <= i) continue;
    pairs++;
    // A stem starts where the pair (i-1, j+1) does not exist.
    if (!(i > 0 && t[i - 1] === j + 1)) stems++;
    // Look at the loop closed by (i, j): the branches inside it.
    let k = i + 1;
    let branches = 0;
    let unpaired = 0;
    let left = 0;
    let first = true;
    while (k < j) {
      if (t[k] > k) {
        branches++;
        if (first) left = unpaired;
        first = false;
        k = t[k] + 1;
      } else {
        unpaired++;
        k++;
      }
    }
    if (branches === 0) hairpins++;
    else if (branches === 1) {
      const right = unpaired - left;
      if (unpaired === 0) {
        // Stacked pair: part of a stem.
      } else if (left === 0 || right === 0) bulges++;
      else interior++;
    } else multi++;
  }
  return { pairs, stems, hairpins, bulges, interior, multi };
}

/** Pair counts by type. */
export function pairTypes(seq: string, db: string): { gc: number; au: number; gu: number; other: number } {
  const t = pairTable(db);
  const r = { gc: 0, au: 0, gu: 0, other: 0 };
  for (let i = 0; i < t.length; i++) {
    if (t[i] <= i) continue;
    const p = [seq[i], seq[t[i]]].map((c) => c.toUpperCase().replace("T", "U")).sort().join("");
    if (p === "CG") r.gc++;
    else if (p === "AU") r.au++;
    else if (p === "GU") r.gu++;
    else r.other++;
  }
  return r;
}

/** CT (connect) format, read by RNAstructure, mfold and most structure viewers. */
export function toCt(name: string, seq: string, db: string, energy: number): string {
  const t = pairTable(db);
  const n = seq.length;
  const lines = [`${String(n).padStart(5)}  ENERGY = ${energy.toFixed(2)}  ${name}`];
  for (let k = 0; k < n; k++) lines.push(`${String(k + 1).padStart(5)} ${seq[k]} ${String(k).padStart(5)} ${String(k + 2 > n ? 0 : k + 2).padStart(5)} ${String(t[k] + 1).padStart(5)} ${String(k + 1).padStart(5)}`);
  return lines.join("\n") + "\n";
}

/** Clean an RNA or DNA sequence for folding: letters only, T as U. */
export function cleanRna(seq: string): { seq: string; changed: number } {
  const up = seq.toUpperCase().replace(/[^A-Z]/g, "");
  let changed = 0;
  const out = up.replace(/[^ACGU]/g, (c) => {
    if (c === "T") return "U";
    changed++;
    return "N";
  });
  return { seq: out, changed };
}
