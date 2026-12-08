import assert from "node:assert/strict";
import { test } from "node:test";
import { alignPair } from "../src/tools/alignment/align.ts";
import { dotPlot, MAX_CELLS } from "../src/tools/alignment/dotplot.ts";
import { reverseComplement } from "../src/tools/sequences/dna.ts";
import { fillTable, scorer, traceback } from "../src/tools/learn/dp.ts";

function rand(n: number, alphabet: string, seed: number): string {
  let x = seed;
  let s = "";
  for (let i = 0; i < n; i++) {
    x = (x * 1103515245 + 12345) & 0x7fffffff;
    s += alphabet[(x >>> 16) % alphabet.length];
  }
  return s;
}

test("step-by-step tables give the same scores as Pairwise align", () => {
  for (let k = 0; k < 40; k++) {
    const protein = k % 2 === 0;
    const al = protein ? "ARNDCQEGHILKMFPSTWYV" : "ACGT";
    const a = rand(5 + (k % 9), al, 7 + k);
    const b = rand(4 + ((k * 3) % 11), al, 99 + k);
    const matrix = protein ? "BLOSUM62" : "simple";
    const gap = protein ? 4 : 2;
    for (const mode of ["global", "local"] as const) {
      const t = fillTable(a, b, mode, gap, scorer(matrix, 1, -1));
      const tb = traceback(t);
      const ref = alignPair(a, b, { matrix, match: 1, mismatch: -1, gapOpen: gap, gapExtend: gap, mode, endGaps: true });
      assert.equal(tb.score, ref.score, `${mode} ${a} ${b}`);
      // The alignment written out re-scores to the same number.
      let s = 0;
      const pair = scorer(matrix, 1, -1);
      for (let q = 0; q < tb.topA.length; q++) s += tb.topA[q] === "-" || tb.bottomB[q] === "-" ? -gap : pair(tb.topA[q], tb.bottomB[q]);
      assert.equal(s, tb.score);
    }
  }
});

test("textbook example: GATTACA against GCATGCU", () => {
  const t = fillTable("GATTACA", "GCATGCU", "global", 1, scorer("simple", 1, -1));
  assert.equal(t.cells[7][7].score, 0);
  assert.deepEqual([t.cells[1][1].diag, t.cells[1][1].up, t.cells[1][1].left], [1, -2, -2]);
});

test("dot plot: a sequence against itself is one diagonal, its reverse complement the other", () => {
  const s = rand(400, "ACGT", 3);
  const p = dotPlot(s, s, "dna", { window: 10, threshold: 10, reverse: false });
  assert.equal(p.w, 400);
  for (let i = 0; i < 400; i++) assert.equal(p.fwd[i * 400 + i], 1);
  const r = dotPlot(s, reverseComplement(s), "dna", { window: 10, threshold: 10, reverse: true });
  for (let i = 0; i < 400; i++) assert.equal(r.rev[(399 - i) * 400 + i], 1);
});

test("dot plot: exact words give the same picture as windows with threshold = window", () => {
  const a = rand(3000, "ACGT", 11);
  const b = a.slice(500, 1500) + rand(800, "ACGT", 12) + reverseComplement(a.slice(2000, 2600));
  const win = dotPlot(a, b, "dna", { window: 12, threshold: 12, reverse: true, maxGrid: 300 });
  // Force the word index by asking for more than MAX_CELLS (temporarily long b made of N).
  const pad = "N".repeat(Math.ceil(MAX_CELLS / a.length));
  const words = dotPlot(a, b + pad, "dna", { window: 12, threshold: 12, reverse: false, maxGrid: 300 });
  assert.equal(words.method, "words");
  assert.equal(win.method, "windows");
  // Same windows in the first part (scale differs, so compare counts of exact hits).
  assert.equal(words.hits, win.hits);
});

test("dot plot: long protein without exact words is refused with a clear message", () => {
  const a = rand(30000, "ARNDCQEGHILKMFPSTWYV", 1);
  assert.throws(() => dotPlot(a, a, "protein", { window: 10, threshold: 6, reverse: false }), /shorter regions/);
});
