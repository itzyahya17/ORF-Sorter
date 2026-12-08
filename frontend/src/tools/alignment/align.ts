/**
 * Alignment science for the Alignment tools. Pure functions only (no DOM), so they run in the
 * worker and in unit tests. Checked against Biopython: see tools/alignment/crosscheck.py.
 */
import { MATRICES, type Matrix } from "./matrices.ts";

export type Progress = (fraction: number) => void;
export type AlignRecord = { id: string; desc: string; seq: string };

// ---------- Scoring ----------

export type Scoring = {
  /** A matrix name from MATRICES, or "simple" for match and mismatch scores (DNA). */
  matrix: string;
  match: number;
  mismatch: number;
  /** Penalties are positive numbers: a gap of length L costs open + (L - 1) * extend, like EMBOSS. */
  gapOpen: number;
  gapExtend: number;
};

export const PROTEIN_MATRICES = ["BLOSUM62", "BLOSUM45", "BLOSUM80", "PAM30", "PAM70", "PAM250"];

export const DEFAULT_PROTEIN: Scoring = { matrix: "BLOSUM62", match: 1, mismatch: -1, gapOpen: 10, gapExtend: 0.5 };
export const DEFAULT_DNA: Scoring = { matrix: "NUC.4.4", match: 5, mismatch: -4, gapOpen: 10, gapExtend: 0.5 };

/** A scoring matrix made ready for fast lookups: letters become small numbers. */
export type Scorer = {
  alphabet: string;
  size: number;
  /** Letter code (0..127) to index in the alphabet. */
  index: Int16Array;
  /** size x size scores, row major. */
  table: Float64Array;
};

export function makeScorer(s: Scoring): Scorer {
  let m: Matrix;
  if (s.matrix === "simple") {
    const alphabet = "ACGTN";
    const scores: number[] = [];
    for (const x of alphabet) for (const y of alphabet) scores.push(x === "N" || y === "N" ? 0 : x === y ? s.match : s.mismatch);
    m = { name: "simple", alphabet, scores };
  } else {
    m = MATRICES[s.matrix];
    if (!m) throw new Error(`Unknown scoring matrix ${s.matrix}.`);
  }
  const size = m.alphabet.length;
  const index = new Int16Array(128);
  const nucleic = !m.alphabet.includes("L");
  const fallback = m.alphabet.indexOf(nucleic ? "N" : "X");
  index.fill(fallback < 0 ? 0 : fallback);
  for (let i = 0; i < size; i++) {
    const c = m.alphabet.charCodeAt(i);
    index[c] = i;
    index[c + 32 < 128 ? c + 32 : c] = i; // lower case
  }
  if (nucleic) {
    const t = m.alphabet.indexOf("T");
    if (t >= 0) index["U".charCodeAt(0)] = index["u".charCodeAt(0)] = t;
  }
  return { alphabet: m.alphabet, size, index, table: Float64Array.from(m.scores) };
}

export function pairScore(sc: Scorer, a: string, b: string): number {
  return sc.table[sc.index[a.charCodeAt(0) & 127] * sc.size + sc.index[b.charCodeAt(0) & 127]];
}

// ---------- Dynamic programming core (Gotoh) ----------

export type Mode = "global" | "local";

export type CoreOptions = {
  mode: Mode;
  gapOpen: number;
  gapExtend: number;
  /** Global only: when false, gaps at either end cost nothing (EMBOSS needle's default). */
  endGaps: boolean;
  /**
   * Optional scale for gap costs (profile alignment): xScale[i] scales a gap placed against
   * item i of a, yScale[j] one against item j of b. Columns that are mostly gaps already get
   * cheap gaps, as in Clustal and MUSCLE.
   */
  xScale?: ArrayLike<number>;
  yScale?: ArrayLike<number>;
};

/**
 * The path through the matrix: "M" pairs a[i] with b[j], "X" puts a[i] against a gap,
 * "Y" puts b[j] against a gap. For local mode, aStart/bStart are where the path begins (0-based).
 */
export type CorePath = { score: number; ops: string; aStart: number; aEnd: number; bStart: number; bEnd: number };

/** Biggest matrix we fill: the trace takes one byte per cell. */
export const MAX_CELLS = 60_000_000;

const NEG = -1e300;
const FROM_M = 0;
const FROM_X = 1;
const FROM_Y = 2;
const START = 3;

/**
 * Affine gap alignment of two things of length n and m. `rowScores(i)` returns the scores of
 * item i of a (0-based) against every item of b, as an array indexed by j (0-based).
 * Gaps may follow gaps on the other sequence, so the score is the true best (as in Biopython).
 */
export function gotoh(
  n: number,
  m: number,
  rowScores: (i: number) => ArrayLike<number>,
  opt: CoreOptions,
  progress?: Progress,
): CorePath {
  if ((n + 1) * (m + 1) > MAX_CELLS) {
    throw new Error(`These sequences are too long to align here (${n.toLocaleString("en-US")} x ${m.toLocaleString("en-US")}). Pick shorter regions, or use BLAST.`);
  }
  const local = opt.mode === "local";
  const free = !local && !opt.endGaps;
  const o = opt.gapOpen;
  const e = opt.gapExtend;
  const W = m + 1;
  const trace = new Uint8Array((n + 1) * W);
  let Mp = new Float64Array(W);
  let Xp = new Float64Array(W);
  let Yp = new Float64Array(W);
  let Mc = new Float64Array(W);
  let Xc = new Float64Array(W);
  let Yc = new Float64Array(W);

  // Row 0.
  Mp[0] = 0;
  Xp[0] = NEG;
  Yp[0] = NEG;
  {
    const ro = free ? 0 : o;
    const re = free ? 0 : e;
    for (let j = 1; j <= m; j++) {
      Mp[j] = local ? 0 : NEG;
      Xp[j] = NEG;
      Yp[j] = local ? NEG : j === 1 ? -ro : Yp[j - 1] - re;
      trace[j] = (local ? START : FROM_M) | ((j === 1 ? FROM_M : FROM_Y) << 4);
    }
  }
  let best = local ? 0 : NEG;
  let bi = 0;
  let bj = 0;
  const step = Math.max(1, Math.floor(n / 100));

  const xScaleArr = opt.xScale;
  const yScaleArr = opt.yScale;
  for (let i = 1; i <= n; i++) {
    const s = rowScores(i - 1);
    const lastRow = i === n;
    const xf = xScaleArr ? xScaleArr[i - 1] : 1;
    const rowOpenBase = free && lastRow ? 0 : o;
    const rowExtBase = free && lastRow ? 0 : e;
    const base = i * W;
    // Column 0.
    {
      const co = free ? 0 : o;
      const ce = free ? 0 : e;
      Mc[0] = local ? 0 : NEG;
      Yc[0] = NEG;
      Xc[0] = local ? NEG : i === 1 ? -co : Xp[0] - ce;
      trace[base] = (local ? START : FROM_M) | ((i === 1 ? FROM_M : FROM_X) << 2);
    }
    for (let j = 1; j <= m; j++) {
      // Match state.
      let mv = Mp[j - 1];
      let ms = FROM_M;
      if (Xp[j - 1] > mv) {
        mv = Xp[j - 1];
        ms = FROM_X;
      }
      if (Yp[j - 1] > mv) {
        mv = Yp[j - 1];
        ms = FROM_Y;
      }
      if (local && mv < 0) {
        mv = 0;
        ms = START;
      }
      mv += s[j - 1];
      // Gap in b (consume a[i]). The last column is an end gap.
      const co = free && j === m ? 0 : o * xf;
      const ce = free && j === m ? 0 : e * xf;
      let xv = Mp[j] - co;
      let xs = FROM_M;
      if (Xp[j] - ce > xv) {
        xv = Xp[j] - ce;
        xs = FROM_X;
      }
      if (Yp[j] - co > xv) {
        xv = Yp[j] - co;
        xs = FROM_Y;
      }
      // Gap in a (consume b[j]). The last row is an end gap.
      const yf = yScaleArr ? yScaleArr[j - 1] : 1;
      const rowOpen = rowOpenBase * yf;
      const rowExt = rowExtBase * yf;
      let yv = Mc[j - 1] - rowOpen;
      let ys = FROM_M;
      if (Yc[j - 1] - rowExt > yv) {
        yv = Yc[j - 1] - rowExt;
        ys = FROM_Y;
      }
      if (Xc[j - 1] - rowOpen > yv) {
        yv = Xc[j - 1] - rowOpen;
        ys = FROM_X;
      }
      Mc[j] = mv;
      Xc[j] = xv;
      Yc[j] = yv;
      trace[base + j] = ms | (xs << 2) | (ys << 4);
      if (local && mv > best) {
        best = mv;
        bi = i;
        bj = j;
      }
    }
    let t = Mp;
    Mp = Mc;
    Mc = t;
    t = Xp;
    Xp = Xc;
    Xc = t;
    t = Yp;
    Yp = Yc;
    Yc = t;
    if (progress && i % step === 0) progress(i / n);
  }

  // Where the path ends.
  let i: number;
  let j: number;
  let state: number;
  if (local) {
    i = bi;
    j = bj;
    state = FROM_M;
    if (best <= 0) return { score: 0, ops: "", aStart: 0, aEnd: 0, bStart: 0, bEnd: 0 };
  } else {
    i = n;
    j = m;
    best = Mp[m];
    state = FROM_M;
    if (Xp[m] > best) {
      best = Xp[m];
      state = FROM_X;
    }
    if (Yp[m] > best) {
      best = Yp[m];
      state = FROM_Y;
    }
    if (n === 0 || m === 0) best = n === 0 ? Yp[m] : Xp[m];
    if (n === 0 && m === 0) best = 0;
    if (n === 0) state = FROM_Y;
    if (m === 0) state = FROM_X;
  }
  const aEnd = i;
  const bEnd = j;
  const ops: string[] = [];
  while (i > 0 || j > 0) {
    const t = trace[i * W + j];
    if (state === FROM_M) {
      if (i === 0 || j === 0) break;
      ops.push("M");
      const src = t & 3;
      i--;
      j--;
      if (src === START) break;
      state = src;
    } else if (state === FROM_X) {
      ops.push("X");
      state = (t >> 2) & 3;
      i--;
    } else {
      ops.push("Y");
      state = (t >> 4) & 3;
      j--;
    }
  }
  return { score: best, ops: ops.reverse().join(""), aStart: i, aEnd, bStart: j, bEnd };
}

// ---------- Pairwise alignment ----------

export type PairwiseOptions = Scoring & { mode: Mode; endGaps: boolean };

export type PairwiseResult = {
  score: number;
  mode: Mode;
  a: string;
  b: string;
  /** EMBOSS style middle line: | identical, : similar (positive score), . other, space for gaps. */
  markup: string;
  /** 1-based positions of the aligned region in each sequence. */
  aStart: number;
  aEnd: number;
  bStart: number;
  bEnd: number;
  length: number;
  identity: number;
  similarity: number;
  gaps: number;
};

export function encode(seq: string, sc: Scorer): Uint8Array {
  const out = new Uint8Array(seq.length);
  for (let i = 0; i < seq.length; i++) out[i] = sc.index[seq.charCodeAt(i) & 127];
  return out;
}

export function alignPair(a: string, b: string, opt: PairwiseOptions, progress?: Progress): PairwiseResult {
  const sc = makeScorer(opt);
  const ea = encode(a, sc);
  const eb = encode(b, sc);
  // One row of scores per alphabet letter (a "query profile"), so the inner loop is a lookup.
  const rows: Float64Array[] = [];
  for (let c = 0; c < sc.size; c++) {
    const r = new Float64Array(b.length);
    for (let j = 0; j < b.length; j++) r[j] = sc.table[c * sc.size + eb[j]];
    rows.push(r);
  }
  const p = gotoh(a.length, b.length, (i) => rows[ea[i]], { mode: opt.mode, gapOpen: opt.gapOpen, gapExtend: opt.gapExtend, endGaps: opt.endGaps }, progress);
  let ai = p.aStart;
  let bj = p.bStart;
  const A: string[] = [];
  const B: string[] = [];
  const K: string[] = [];
  let identity = 0;
  let similarity = 0;
  let gaps = 0;
  for (const op of p.ops) {
    if (op === "M") {
      const x = a[ai++];
      const y = b[bj++];
      A.push(x);
      B.push(y);
      const s = pairScore(sc, x, y);
      if (x === y) {
        identity++;
        similarity++;
        K.push("|");
      } else if (s > 0) {
        similarity++;
        K.push(":");
      } else K.push(".");
    } else if (op === "X") {
      A.push(a[ai++]);
      B.push("-");
      K.push(" ");
      gaps++;
    } else {
      A.push("-");
      B.push(b[bj++]);
      K.push(" ");
      gaps++;
    }
  }
  return {
    score: p.score,
    mode: opt.mode,
    a: A.join(""),
    b: B.join(""),
    markup: K.join(""),
    aStart: p.aStart + 1,
    aEnd: p.aEnd,
    bStart: p.bStart + 1,
    bEnd: p.bEnd,
    length: p.ops.length,
    identity,
    similarity,
    gaps,
  };
}

/** Score a finished pairwise alignment again from its two rows (used by tests and the cross-check). */
export function scoreAlignment(a: string, b: string, opt: PairwiseOptions): number {
  const sc = makeScorer(opt);
  let total = 0;
  let gapA = false;
  let gapB = false;
  // Positions of the first and last pair, to find end gaps.
  let first = -1;
  let last = -1;
  for (let k = 0; k < a.length; k++) if (a[k] !== "-" && b[k] !== "-") {
    if (first < 0) first = k;
    last = k;
  }
  for (let k = 0; k < a.length; k++) {
    const end = opt.mode === "global" && !opt.endGaps && (k < first || k > last || first < 0);
    if (a[k] === "-") {
      if (!end) total -= gapA ? opt.gapExtend : opt.gapOpen;
      gapA = true;
      gapB = false;
    } else if (b[k] === "-") {
      if (!end) total -= gapB ? opt.gapExtend : opt.gapOpen;
      gapB = true;
      gapA = false;
    } else {
      total += pairScore(sc, a[k], b[k]);
      gapA = gapB = false;
    }
  }
  return total;
}

export type ScoreWorking = {
  /** Aligned pairs: count and sum of their matrix scores. */
  pairs: number;
  pairSum: number;
  identical: number;
  identicalSum: number;
  opens: number;
  extends: number;
  /** Gap positions at the ends that cost nothing (global mode with free end gaps). */
  freeEnds: number;
  total: number;
  /** The first columns with their part of the score, for the worked example. */
  columns: { a: string; b: string; score: number; what: "pair" | "open" | "extend" | "free" }[];
};

/** The score of a finished alignment taken apart: pair scores minus gap costs (same rules as scoreAlignment). */
export function scoreWorking(a: string, b: string, opt: PairwiseOptions, maxColumns = 12): ScoreWorking {
  const sc = makeScorer(opt);
  const w: ScoreWorking = { pairs: 0, pairSum: 0, identical: 0, identicalSum: 0, opens: 0, extends: 0, freeEnds: 0, total: 0, columns: [] };
  let gapA = false;
  let gapB = false;
  let first = -1;
  let last = -1;
  for (let k = 0; k < a.length; k++)
    if (a[k] !== "-" && b[k] !== "-") {
      if (first < 0) first = k;
      last = k;
    }
  for (let k = 0; k < a.length; k++) {
    const end = opt.mode === "global" && !opt.endGaps && (k < first || k > last || first < 0);
    let col: ScoreWorking["columns"][number];
    if (a[k] === "-" || b[k] === "-") {
      const extend = a[k] === "-" ? gapA : gapB;
      gapA = a[k] === "-";
      gapB = b[k] === "-";
      if (end) {
        w.freeEnds++;
        col = { a: a[k], b: b[k], score: 0, what: "free" };
      } else if (extend) {
        w.extends++;
        col = { a: a[k], b: b[k], score: -opt.gapExtend, what: "extend" };
      } else {
        w.opens++;
        col = { a: a[k], b: b[k], score: -opt.gapOpen, what: "open" };
      }
    } else {
      const v = pairScore(sc, a[k], b[k]);
      w.pairs++;
      w.pairSum += v;
      if (a[k].toUpperCase() === b[k].toUpperCase()) {
        w.identical++;
        w.identicalSum += v;
      }
      gapA = gapB = false;
      col = { a: a[k], b: b[k], score: v, what: "pair" };
    }
    if (w.columns.length < maxColumns) w.columns.push(col);
  }
  w.total = w.pairSum - w.opens * opt.gapOpen - w.extends * opt.gapExtend;
  return w;
}

// ---------- Multiple alignment (progressive, in the browser) ----------

export type MsaOptions = {
  kind: "dna" | "protein";
  /** Re-align once with distances from the first alignment (like Clustal Omega and MUSCLE do). */
  refine: boolean;
  /** For tuning and tests only: gap costs and the smallest gap cost share in gappy columns. */
  tuning?: { gapOpen: number; gapExtend: number; floor: number };
};

export type MsaResult = { records: AlignRecord[]; tree: string };

/** Limits for the in-browser aligner. Bigger jobs go to EBI. */
export const MSA_MAX_SEQS = 500;
export const MSA_MAX_LEN = 10_000;


const MSA_SCORING = {
  // Tuned against FAMSA (globins, DnaA, RecA) and simulated DNA; checked on held-out sets in
  // tools/alignment/crosscheck.py (FtsZ and a second simulated family).
  protein: { matrix: "BLOSUM62", gapOpen: 14, gapExtend: 1, floor: 0.1 },
  dna: { matrix: "NUC.4.4", gapOpen: 16, gapExtend: 4, floor: 0.1 },
};

/** Fraction of shared k-mers turned into a distance. Fast, and good enough for a guide tree. */
export function kmerDistances(seqs: string[], kind: "dna" | "protein"): Float64Array {
  const k = kind === "dna" ? 4 : 2;
  const letters = kind === "dna" ? "ACGT" : "ACDEFGHIKLMNPQRSTVWY";
  const code = new Int16Array(128).fill(-1);
  for (let i = 0; i < letters.length; i++) code[letters.charCodeAt(i)] = i;
  if (kind === "dna") code["U".charCodeAt(0)] = 3;
  const A = letters.length;
  const dim = A ** k;
  const counts = seqs.map((s) => {
    const v = new Uint16Array(dim);
    for (let i = 0; i + k <= s.length; i++) {
      let h = 0;
      let ok = true;
      for (let t = 0; t < k; t++) {
        const c = code[s.charCodeAt(i + t) & 127];
        if (c < 0) {
          ok = false;
          break;
        }
        h = h * A + c;
      }
      if (ok && v[h] < 65535) v[h]++;
    }
    return v;
  });
  const n = seqs.length;
  const d = new Float64Array(n * n);
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const a = counts[i];
      const b = counts[j];
      let shared = 0;
      for (let h = 0; h < dim; h++) shared += a[h] < b[h] ? a[h] : b[h];
      const denom = Math.max(1, Math.min(seqs[i].length, seqs[j].length) - k + 1);
      d[i * n + j] = d[j * n + i] = 1 - Math.min(1, shared / denom);
    }
  }
  return d;
}

/** Guide tree node: a leaf has `leaf` set. */
type Guide = { leaf?: number; left?: Guide; right?: Guide; height: number; size: number };

export function upgma(d: Float64Array, n: number): Guide {
  const nodes: (Guide | null)[] = [];
  for (let i = 0; i < n; i++) nodes.push({ leaf: i, height: 0, size: 1 });
  const dist = Float64Array.from(d);
  let alive = n;
  while (alive > 1) {
    let bi = -1;
    let bj = -1;
    let bd = Infinity;
    for (let i = 0; i < n; i++) {
      if (!nodes[i]) continue;
      for (let j = i + 1; j < n; j++) {
        if (!nodes[j]) continue;
        const v = dist[i * n + j];
        if (v < bd) {
          bd = v;
          bi = i;
          bj = j;
        }
      }
    }
    const a = nodes[bi]!;
    const b = nodes[bj]!;
    const merged: Guide = { left: a, right: b, height: bd / 2, size: a.size + b.size };
    for (let k = 0; k < n; k++) {
      if (!nodes[k] || k === bi || k === bj) continue;
      const v = (dist[bi * n + k] * a.size + dist[bj * n + k] * b.size) / (a.size + b.size);
      dist[bi * n + k] = dist[k * n + bi] = v;
    }
    nodes[bi] = merged;
    nodes[bj] = null;
    alive--;
  }
  return nodes.find((x) => x)!;
}

function guideNewick(g: Guide, ids: string[], parentHeight: number): string {
  const len = Math.max(0, parentHeight - g.height).toFixed(5);
  if (g.leaf !== undefined) return `${newickName(ids[g.leaf])}:${len}`;
  return `(${guideNewick(g.left!, ids, g.height)},${guideNewick(g.right!, ids, g.height)}):${len}`;
}

export function newickName(s: string): string {
  return /[\s(),:;'[\]]/.test(s) ? `'${s.replace(/'/g, "''")}'` : s;
}

type Profile = { members: number[]; rows: string[] };

type ProfilePair = {
  La: number;
  Lb: number;
  rowScores: (i: number) => Float64Array;
  xScale: Float64Array;
  yScale: Float64Array;
};

/** Column scores and gap scales for aligning profile A against profile B. */
function profilePair(A: Profile, B: Profile, sc: Scorer, floor: number): ProfilePair {
  const K = sc.size;
  const La = A.rows[0].length;
  const Lb = B.rows[0].length;
  // Frequencies of each letter per column (gaps lower the total, so gappy columns score less).
  const freq = (p: Profile, L: number) => {
    const f = new Float64Array(L * K);
    const w = 1 / p.rows.length;
    for (const r of p.rows) for (let c = 0; c < L; c++) {
      const ch = r.charCodeAt(c);
      if (ch !== 45) f[c * K + sc.index[ch & 127]] += w;
    }
    return f;
  };
  const fa = freq(A, La);
  const fb = freq(B, Lb);
  // For A, fold the matrix in: pa[i][c] = sum_x fa[i][x] * S(x, c).
  const pa = new Float64Array(La * K);
  for (let i = 0; i < La; i++) for (let x = 0; x < K; x++) {
    const f = fa[i * K + x];
    if (!f) continue;
    for (let c = 0; c < K; c++) pa[i * K + c] += f * sc.table[x * K + c];
  }
  // Letters actually used in B's columns, so the inner sum skips zeros.
  const used: number[][] = [];
  for (let j = 0; j < Lb; j++) {
    const u: number[] = [];
    for (let c = 0; c < K; c++) if (fb[j * K + c]) u.push(c);
    used.push(u);
  }
  // Share of rows with a letter in each column: a gap against a gappy column costs less.
  const filled = (p: Profile, L: number) => {
    const f = new Float64Array(L);
    for (const r of p.rows) for (let c = 0; c < L; c++) if (r.charCodeAt(c) !== 45) f[c]++;
    for (let c = 0; c < L; c++) f[c] = floor + (1 - floor) * (f[c] / p.rows.length);
    return f;
  };
  const row = new Float64Array(Lb);
  const rowScores = (i: number) => {
    const off = i * K;
    for (let j = 0; j < Lb; j++) {
      let s = 0;
      const u = used[j];
      for (let t = 0; t < u.length; t++) s += pa[off + u[t]] * fb[j * K + u[t]];
      row[j] = s;
    }
    return row;
  };
  return { La, Lb, rowScores, xScale: filled(A, La), yScale: filled(B, Lb) };
}

function mergeRows(A: Profile, B: Profile, ops: string): Profile {
  const outA = A.rows.map(() => [] as string[]);
  const outB = B.rows.map(() => [] as string[]);
  let i = 0;
  let j = 0;
  for (const op of ops) {
    if (op === "M") {
      A.rows.forEach((r, k) => outA[k].push(r[i]));
      B.rows.forEach((r, k) => outB[k].push(r[j]));
      i++;
      j++;
    } else if (op === "X") {
      A.rows.forEach((r, k) => outA[k].push(r[i]));
      B.rows.forEach((_, k) => outB[k].push("-"));
      i++;
    } else {
      A.rows.forEach((_, k) => outA[k].push("-"));
      B.rows.forEach((r, k) => outB[k].push(r[j]));
      j++;
    }
  }
  return { members: [...A.members, ...B.members], rows: [...outA.map((x) => x.join("")), ...outB.map((x) => x.join(""))] };
}

/** Align two profiles (groups of already aligned rows) and return the merged group. */
function alignProfiles(A: Profile, B: Profile, sc: Scorer, open: number, ext: number, floor: number): Profile {
  const pp = profilePair(A, B, sc, floor);
  const path = gotoh(pp.La, pp.Lb, pp.rowScores, { mode: "global", gapOpen: open, gapExtend: ext, endGaps: false, xScale: pp.xScale, yScale: pp.yScale });
  return mergeRows(A, B, path.ops);
}

function progressive(seqs: string[], guide: Guide, sc: Scorer, open: number, ext: number, floor: number, tick: () => void): string[] {
  const walk = (g: Guide): Profile => {
    if (g.leaf !== undefined) return { members: [g.leaf], rows: [seqs[g.leaf]] };
    const a = walk(g.left!);
    const b = walk(g.right!);
    const p = alignProfiles(a, b, sc, open, ext, floor);
    tick();
    return p;
  };
  const p = walk(guide);
  const out: string[] = new Array(seqs.length);
  p.members.forEach((m, k) => (out[m] = p.rows[k]));
  return out;
}

/** Distances from aligned rows: share of differing letters over columns where both have a letter. */
export function alignedDistances(rows: string[]): Float64Array {
  const n = rows.length;
  const d = new Float64Array(n * n);
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
    let same = 0;
    let both = 0;
    const a = rows[i];
    const b = rows[j];
    for (let c = 0; c < a.length; c++) {
      if (a[c] === "-" || b[c] === "-") continue;
      both++;
      if (a[c] === b[c]) same++;
    }
    d[i * n + j] = d[j * n + i] = both ? 1 - same / both : 1;
  }
  return d;
}

export function alignMultiple(records: AlignRecord[], opt: MsaOptions, progress?: Progress): MsaResult {
  if (records.length < 2) throw new Error("Add at least two sequences.");
  if (records.length > MSA_MAX_SEQS) throw new Error(`The in-browser aligner takes up to ${MSA_MAX_SEQS} sequences. Use Clustal Omega at EBI for more.`);
  const seqs = records.map((r) => r.seq.replace(/[-.*]/g, "").toUpperCase());
  const longest = Math.max(...seqs.map((s) => s.length));
  if (longest > MSA_MAX_LEN) throw new Error(`The in-browser aligner takes sequences up to ${MSA_MAX_LEN.toLocaleString("en-US")} letters. Use Clustal Omega at EBI for longer ones.`);
  if (seqs.some((s) => !s.length)) throw new Error("One of the sequences is empty.");
  const cfg = { ...MSA_SCORING[opt.kind], ...(opt.tuning || {}) };
  const floor = opt.tuning?.floor ?? MSA_SCORING[opt.kind].floor;
  const sc = makeScorer({ matrix: cfg.matrix, match: 1, mismatch: -1, gapOpen: cfg.gapOpen, gapExtend: cfg.gapExtend });
  const merges = seqs.length - 1;
  const total = opt.refine ? merges * 2 : merges;
  let done = 0;
  const tick = () => progress?.(Math.min(0.99, ++done / total));
  const ids = records.map((r) => r.id);
  let guide = upgma(kmerDistances(seqs, opt.kind), seqs.length);
  let rows = progressive(seqs, guide, sc, cfg.gapOpen, cfg.gapExtend, floor, tick);
  if (opt.refine && seqs.length > 2) {
    const d = alignedDistances(rows);
    // Corrected distances keep distant pairs apart (Kimura for protein, Jukes-Cantor for DNA).
    for (let k = 0; k < d.length; k++) d[k] = opt.kind === "dna" ? jukesCantor(d[k]) : kimuraProtein(d[k]);
    guide = upgma(d, seqs.length);
    rows = progressive(seqs, guide, sc, cfg.gapOpen, cfg.gapExtend, floor, tick);
  }
  progress?.(1);
  return {
    records: records.map((r, i) => ({ id: r.id, desc: r.desc, seq: rows[i] })),
    tree: `${guideNewick(guide, ids, guide.height).replace(/:[\d.]+$/, "")};`,
  };
}

function jukesCantor(p: number): number {
  const x = 1 - (4 / 3) * p;
  return x > 0.001 ? -0.75 * Math.log(x) : 5;
}

function kimuraProtein(p: number): number {
  const x = 1 - p - 0.2 * p * p;
  return x > 0.001 ? -Math.log(x) : 7;
}

// ---------- Reading and writing alignments ----------

export type AlignmentFormat = "fasta" | "clustal" | "phylip";

/** Aligned FASTA, Clustal (.aln) or PHYLIP. Gaps (- or .) are kept. */
export function parseAlignment(text: string): { records: AlignRecord[]; format: AlignmentFormat | "unknown" } {
  const t = text.replace(/^﻿/, "").replace(/\r/g, "");
  if (/^\s*>/.test(t)) {
    const records: AlignRecord[] = [];
    for (const chunk of t.split(/^>/m).slice(1)) {
      const nl = chunk.indexOf("\n");
      const header = (nl < 0 ? chunk : chunk.slice(0, nl)).trim();
      const seq = (nl < 0 ? "" : chunk.slice(nl + 1)).replace(/[^A-Za-z*.\-]/g, "").replace(/\./g, "-").toUpperCase();
      const sp = header.search(/\s/);
      records.push({ id: sp < 0 ? header || `seq${records.length + 1}` : header.slice(0, sp), desc: sp < 0 ? "" : header.slice(sp + 1).trim(), seq });
    }
    return { records: records.filter((r) => r.seq.length), format: "fasta" };
  }
  if (/^\s*(CLUSTAL|MUSCLE|PROBCONS)/i.test(t)) {
    const order: string[] = [];
    const seqs = new Map<string, string[]>();
    for (const line of t.split("\n").slice(1)) {
      if (!line.trim() || /^\s/.test(line)) continue; // blank or conservation line
      const m = line.match(/^(\S+)\s+([A-Za-z*.\-]+)(\s+\d+)?\s*$/);
      if (!m) continue;
      if (!seqs.has(m[1])) {
        seqs.set(m[1], []);
        order.push(m[1]);
      }
      seqs.get(m[1])!.push(m[2]);
    }
    return { records: order.map((id) => ({ id, desc: "", seq: seqs.get(id)!.join("").replace(/\./g, "-").toUpperCase() })), format: "clustal" };
  }
  const head = t.match(/^\s*(\d+)\s+(\d+)\s*$/m);
  if (head && t.trimStart().startsWith(head[0].trim())) {
    const n = +head[1];
    const lines = t.trim().split("\n").slice(1).filter((l) => l.trim());
    const records: AlignRecord[] = [];
    for (let i = 0; i < lines.length; i++) {
      if (i < n) {
        const m = lines[i].match(/^(\S+)\s+(.*)$/);
        if (m) records.push({ id: m[1], desc: "", seq: m[2].replace(/[^A-Za-z*.\-]/g, "") });
      } else if (records.length) records[i % n].seq += lines[i].replace(/[^A-Za-z*.\-]/g, "");
    }
    return { records: records.map((r) => ({ ...r, seq: r.seq.replace(/\./g, "-").toUpperCase() })), format: "phylip" };
  }
  return { records: [], format: "unknown" };
}

export function isAligned(records: AlignRecord[]): boolean {
  return records.length > 1 && records.every((r) => r.seq.length === records[0].seq.length);
}

export function toAlignedFasta(records: AlignRecord[], width = 60): string {
  return records
    .map((r) => {
      const lines: string[] = [];
      for (let i = 0; i < r.seq.length; i += width) lines.push(r.seq.slice(i, i + width));
      return `>${r.id}${r.desc ? ` ${r.desc}` : ""}\n${lines.join("\n")}`;
    })
    .join("\n") + "\n";
}

export function toClustal(records: AlignRecord[], kind: "dna" | "protein", width = 60): string {
  const nameW = Math.min(30, Math.max(...records.map((r) => r.id.length))) + 4;
  const L = records[0]?.seq.length || 0;
  const cons = conservationLine(records.map((r) => r.seq), kind);
  const pos = records.map(() => 0);
  const out = ["CLUSTAL format alignment by BioLoom", "", ""];
  for (let s = 0; s < L; s += width) {
    records.forEach((r, k) => {
      const part = r.seq.slice(s, s + width);
      pos[k] += part.replace(/-/g, "").length;
      out.push(`${r.id.slice(0, nameW - 4).padEnd(nameW)}${part}      ${pos[k]}`);
    });
    out.push(`${" ".repeat(nameW)}${cons.slice(s, s + width)}`);
    out.push("");
  }
  return out.join("\n") + "\n";
}

/** PHYLIP allows 10 characters per name. Cut names stay unique: a repeat ends in a number. */
export function phylipNames(ids: string[]): string[] {
  const used = new Set<string>();
  return ids.map((id) => {
    const clean = id.replace(/[\s():;,[\]]/g, "_");
    let name = clean.slice(0, 10);
    for (let k = 2; used.has(name); k++) name = clean.slice(0, 10 - String(k).length) + k;
    used.add(name);
    return name;
  });
}

export function toPhylip(records: AlignRecord[]): string {
  const L = records[0]?.seq.length || 0;
  const names = phylipNames(records.map((r) => r.id));
  return `${records.length} ${L}\n` + records.map((r, i) => `${names[i].padEnd(10)} ${r.seq}`).join("\n") + "\n";
}

// Clustal's strong and weak groups for the : and . marks under protein columns.
const STRONG = ["STA", "NEQK", "NHQK", "NDEQ", "QHRK", "MILV", "MILF", "HY", "FYW"];
const WEAK = ["CSA", "ATV", "SAG", "STNK", "STPA", "SGND", "SNDEQK", "NDEQHK", "NEQHRK", "FVLIM", "HFY"];

/** Clustal's line under the alignment: * all the same, : strong group, . weak group. */
export function conservationLine(rows: string[], kind: "dna" | "protein"): string {
  const L = rows[0]?.length || 0;
  const out: string[] = [];
  for (let c = 0; c < L; c++) {
    const set = new Set<string>();
    let gap = false;
    for (const r of rows) {
      const ch = r[c];
      if (ch === "-") gap = true;
      else set.add(ch);
    }
    if (gap || set.size === 0) out.push(" ");
    else if (set.size === 1) out.push("*");
    else if (kind === "protein") {
      const letters = [...set];
      if (STRONG.some((g) => letters.every((x) => g.includes(x)))) out.push(":");
      else if (WEAK.some((g) => letters.every((x) => g.includes(x)))) out.push(".");
      else out.push(" ");
    } else out.push(" ");
  }
  return out.join("");
}

/** Per column: share of rows with the most common letter (gaps count as rows without it). */
export function columnConservation(rows: string[]): Float32Array {
  const L = rows[0]?.length || 0;
  const out = new Float32Array(L);
  const counts = new Map<string, number>();
  for (let c = 0; c < L; c++) {
    counts.clear();
    let top = 0;
    for (const r of rows) {
      const ch = r[c];
      if (ch === "-") continue;
      const v = (counts.get(ch) || 0) + 1;
      counts.set(ch, v);
      if (v > top) top = v;
    }
    out[c] = rows.length ? top / rows.length : 0;
  }
  return out;
}

export function consensus(rows: string[], threshold = 0.5): string {
  const L = rows[0]?.length || 0;
  const out: string[] = [];
  const counts = new Map<string, number>();
  for (let c = 0; c < L; c++) {
    counts.clear();
    for (const r of rows) counts.set(r[c], (counts.get(r[c]) || 0) + 1);
    let best = "-";
    let top = 0;
    for (const [k, v] of counts) if (v > top) {
      top = v;
      best = k;
    }
    out.push(top / rows.length >= threshold ? best : best === "-" ? "-" : "X");
  }
  return out.join("");
}

/** Percent identity of every pair, over columns where both have a letter. */
export function identityMatrix(rows: string[]): number[][] {
  const d = alignedDistances(rows);
  const n = rows.length;
  return rows.map((_, i) => rows.map((__, j) => (i === j ? 100 : (1 - d[i * n + j]) * 100)));
}
