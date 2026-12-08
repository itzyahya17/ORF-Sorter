/**
 * Dot plots, the way EMBOSS dotmatcher draws them: a window slides along every diagonal, and the
 * window is drawn when at least `threshold` of its `window` letter pairs match.
 * With threshold = window and long DNA (more than MAX_CELLS letter pairs), exact words are found
 * with an index instead (like EMBOSS dottup), so whole bacterial genomes still work.
 * Pure functions, used by the worker and the unit tests.
 */
import { reverseComplement } from "../sequences/dna.ts";

export type DotOptions = {
  window: number;
  threshold: number;
  /** DNA only: also compare with the reverse complement of the second sequence. */
  reverse: boolean;
  /** Longest side of the picture grid, in cells. */
  maxGrid?: number;
};

export type DotPlot = {
  /** Grid size; cell (x, y) is at y * w + x. x follows sequence a, y follows sequence b. */
  w: number;
  h: number;
  /** 1 where a window on the same strand is drawn. */
  fwd: Uint8Array;
  /** 1 where a window against the reverse complement is drawn. */
  rev: Uint8Array;
  /** Windows that passed the threshold. */
  hits: number;
  revHits: number;
  method: "windows" | "words";
  /** Words left out because they occur too often (low complexity), words method only. */
  skippedWords: number;
};

/** Letter pairs compared one by one, at most (dotmatcher-style). Above this only exact words. */
export const MAX_CELLS = 400_000_000;
const MAX_WORD_HITS = 1000;

function codes(s: string): Uint8Array {
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i) & 0xdf; // upper case
    // N and X never match anything, so long unknown stretches stay empty.
    out[i] = c === 78 || c === 88 ? 0 : c;
  }
  return out;
}

export function gridSize(n: number, m: number, maxGrid = 800): { w: number; h: number } {
  const big = Math.max(n, m);
  const scale = big > maxGrid ? maxGrid / big : 1;
  return { w: Math.max(1, Math.round(n * scale)), h: Math.max(1, Math.round(m * scale)) };
}

/**
 * Windows along every diagonal of a against b. `mapJ` turns a position in b into the y position
 * drawn (reversed for the reverse complement).
 */
function windows(a: Uint8Array, b: Uint8Array, opt: DotOptions, grid: Uint8Array, w: number, h: number, mapJ: (j: number) => number, progress?: (f: number) => void): number {
  const n = a.length;
  const m = b.length;
  const win = opt.window;
  const thr = opt.threshold;
  const sx = w / n;
  const sy = h / m;
  let hits = 0;
  const diagonals = n + m - 1;
  let done = 0;
  for (let d = -(n - 1); d <= m - 1; d++) {
    const i0 = d < 0 ? -d : 0;
    const j0 = i0 + d;
    const L = Math.min(n - i0, m - j0);
    if (++done % 512 === 0) progress?.(done / diagonals);
    if (L < win) continue;
    let count = 0;
    for (let k = 0; k < win; k++) if (a[i0 + k] && a[i0 + k] === b[j0 + k]) count++;
    let marked = -1; // last offset on this diagonal already drawn
    for (let k = 0; ; k++) {
      if (count >= thr) {
        hits++;
        for (let t = Math.max(k, marked + 1); t < k + win; t++) {
          const x = ((i0 + t) * sx) | 0;
          const y = (mapJ(j0 + t) * sy) | 0;
          grid[y * w + x] = 1;
        }
        marked = k + win - 1;
      }
      if (k + win >= L) break;
      if (a[i0 + k] && a[i0 + k] === b[j0 + k]) count--;
      if (a[i0 + k + win] && a[i0 + k + win] === b[j0 + k + win]) count++;
    }
  }
  return hits;
}

const BASE: Record<number, number> = { 65: 0, 67: 1, 71: 2, 84: 3, 85: 3 };

/** 2-bit codes of every word of length k (up to 15, so a code never equals -1) in s; -1 where the word has another letter. */
function wordKeys(s: Uint8Array, k: number): Int32Array {
  const n = s.length;
  const out = new Int32Array(Math.max(0, n - k + 1)).fill(-1);
  const mask = (1 << (2 * k)) - 1;
  let key = 0;
  let valid = 0;
  for (let i = 0; i < n; i++) {
    const v = BASE[s[i]];
    if (v === undefined) {
      valid = 0;
      key = 0;
      continue;
    }
    key = ((key << 2) | v) & mask;
    valid++;
    if (valid >= k) out[i - k + 1] = key;
  }
  return out;
}

/** Exact words of length `window` (DNA). Words over 15 letters are matched on their first 15, then checked. */
function words(a: Uint8Array, b: Uint8Array, opt: DotOptions, grid: Uint8Array, w: number, h: number, mapJ: (j: number) => number, progress?: (f: number) => void): { hits: number; skipped: number } {
  const k = opt.window;
  const kk = Math.min(15, k);
  const ka = wordKeys(a, kk);
  const kb = wordKeys(b, kk);
  // Positions of b sorted by word.
  // Word code and position packed in one number (exact up to 2^53), so a plain typed sort is enough.
  let cnt = 0;
  for (let j = 0; j < kb.length; j++) if (kb[j] !== -1) cnt++;
  const packed = new Float64Array(cnt);
  const SHIFT = 2 ** 23;
  if (kb.length > SHIFT) throw new Error("The second sequence is too long for a dot plot here (over 8 million letters).");
  cnt = 0;
  for (let j = 0; j < kb.length; j++) if (kb[j] !== -1) packed[cnt++] = kb[j] * SHIFT + j;
  packed.sort();
  const idx = new Uint32Array(cnt);
  const sortedKeys = new Int32Array(cnt);
  for (let t = 0; t < cnt; t++) {
    const key = Math.floor(packed[t] / SHIFT);
    sortedKeys[t] = key;
    idx[t] = packed[t] - key * SHIFT;
  }
  const first = (key: number) => {
    let lo = 0;
    let hi = cnt;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (sortedKeys[mid] < key) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  };
  const sx = w / a.length;
  const sy = h / b.length;
  let hits = 0;
  let skipped = 0;
  for (let i = 0; i < ka.length; i++) {
    if (i % 65536 === 0) progress?.(i / ka.length);
    const key = ka[i];
    if (key === -1 || i + k > a.length) continue;
    let t = first(key);
    let end = t;
    while (end < cnt && sortedKeys[end] === key) end++;
    if (end - t > MAX_WORD_HITS) {
      skipped++;
      continue;
    }
    for (; t < end; t++) {
      const j = idx[t];
      if (j + k > b.length) continue;
      if (k > kk) {
        let same = true;
        for (let q = kk; q < k; q++) if (a[i + q] !== b[j + q]) { same = false; break; }
        if (!same) continue;
      }
      hits++;
      grid[(mapJ(j) * sy | 0) * w + ((i * sx) | 0)] = 1;
      grid[(mapJ(j + k - 1) * sy | 0) * w + (((i + k - 1) * sx) | 0)] = 1;
    }
  }
  return { hits, skipped };
}

export function dotPlot(aSeq: string, bSeq: string, kind: "dna" | "protein", opt: DotOptions, progress?: (f: number) => void): DotPlot {
  const win = Math.max(1, Math.floor(opt.window));
  const thr = Math.min(win, Math.max(1, Math.floor(opt.threshold)));
  const o = { ...opt, window: win, threshold: thr, reverse: kind === "dna" && opt.reverse };
  const a = codes(aSeq);
  const b = codes(bSeq);
  if (a.length < win || b.length < win) throw new Error(`Both sequences must be at least as long as the window (${win}).`);
  const { w, h } = gridSize(a.length, b.length, opt.maxGrid);
  const fwd = new Uint8Array(w * h);
  const rev = new Uint8Array(w * h);
  const cells = a.length * b.length * (o.reverse ? 2 : 1);
  const useWords = cells > MAX_CELLS;
  if (useWords && (kind !== "dna" || thr < win || win < 8)) {
    throw new Error(
      `These sequences are long (${a.length.toLocaleString("en-US")} x ${b.length.toLocaleString("en-US")}). For long DNA, set the threshold equal to the window (exact words) and use a window of 8 or more. Otherwise pick shorter regions.`,
    );
  }
  const n = b.length;
  const part = (f0: number, f1: number) => (f: number) => progress?.(f0 + (f1 - f0) * f);
  const brc = o.reverse ? codes(reverseComplement(bSeq)) : null;
  let hits = 0;
  let revHits = 0;
  let skipped = 0;
  if (useWords) {
    const r1 = words(a, b, o, fwd, w, h, (j) => j, part(0, o.reverse ? 0.5 : 1));
    hits = r1.hits;
    skipped = r1.skipped;
    if (brc) {
      const r2 = words(a, brc, o, rev, w, h, (j) => n - 1 - j, part(0.5, 1));
      revHits = r2.hits;
      skipped += r2.skipped;
    }
  } else {
    hits = windows(a, b, o, fwd, w, h, (j) => j, part(0, brc ? 0.5 : 1));
    if (brc) revHits = windows(a, brc, o, rev, w, h, (j) => n - 1 - j, part(0.5, 1));
  }
  progress?.(1);
  return { w, h, fwd, rev, hits, revHits, method: useWords ? "words" : "windows", skippedWords: skipped };
}
