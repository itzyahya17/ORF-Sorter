/**
 * Needleman-Wunsch (global) and Smith-Waterman (local) with a linear gap penalty, cell by cell,
 * for teaching. Every cell keeps the three candidate scores so the page can show the working.
 * Same scores as the Pairwise align tool with gap open = gap extend and end gaps counted.
 */
import { makeScorer, pairScore, type Scoring } from "../alignment/align.ts";

export type LearnMode = "global" | "local";

export type Cell = {
  score: number;
  /** Candidate scores: from the diagonal (match or mismatch), from above (gap in b), from the left (gap in a). */
  diag: number | null;
  up: number | null;
  left: number | null;
  /** The pair score used for the diagonal step. */
  pair: number | null;
  /** Arrows that give the best score (several when tied). */
  from: { diag: boolean; up: boolean; left: boolean };
};

export type DpTable = {
  a: string;
  b: string;
  mode: LearnMode;
  gap: number;
  /** (a.length + 1) rows x (b.length + 1) columns. Rows follow a, columns follow b. */
  cells: Cell[][];
  /** Fill order: row by row, skipping row 0 and column 0 (filled at the start). */
  order: [number, number][];
};

export type Traceback = { path: [number, number][]; topA: string; mid: string; bottomB: string; score: number };

export const MAX_LEARN = 20;

export function scorer(matrix: string, match: number, mismatch: number) {
  const s: Scoring = { matrix, match, mismatch, gapOpen: 0, gapExtend: 0 };
  const sc = makeScorer(s);
  return (x: string, y: string) => pairScore(sc, x, y);
}

export function fillTable(a: string, b: string, mode: LearnMode, gap: number, pair: (x: string, y: string) => number): DpTable {
  const n = a.length;
  const m = b.length;
  const local = mode === "local";
  const none = { diag: false, up: false, left: false };
  const cells: Cell[][] = [];
  for (let i = 0; i <= n; i++) {
    const row: Cell[] = [];
    for (let j = 0; j <= m; j++) {
      if (i === 0 && j === 0) row.push({ score: 0, diag: null, up: null, left: null, pair: null, from: none });
      else if (i === 0) row.push({ score: local ? 0 : -gap * j, diag: null, up: null, left: local ? null : -gap * j, pair: null, from: { ...none, left: !local } });
      else if (j === 0) row.push({ score: local ? 0 : -gap * i, diag: null, up: local ? null : -gap * i, left: null, pair: null, from: { ...none, up: !local } });
      else row.push({ score: 0, diag: null, up: null, left: null, pair: null, from: none });
    }
    cells.push(row);
  }
  const order: [number, number][] = [];
  for (let i = 1; i <= n; i++)
    for (let j = 1; j <= m; j++) {
      const p = pair(a[i - 1], b[j - 1]);
      const diag = cells[i - 1][j - 1].score + p;
      const up = cells[i - 1][j].score - gap;
      const left = cells[i][j - 1].score - gap;
      let best = Math.max(diag, up, left);
      if (local) best = Math.max(0, best);
      const c = cells[i][j];
      c.diag = diag;
      c.up = up;
      c.left = left;
      c.pair = p;
      c.score = best;
      // In a local table a cell of 0 starts fresh: no arrow.
      c.from = local && best === 0 ? none : { diag: diag === best, up: up === best, left: left === best };
      order.push([i, j]);
    }
  return { a, b, mode, gap, cells, order };
}

/** One best alignment: diagonal first when tied, then up, then left (as most textbooks do). */
export function traceback(t: DpTable): Traceback {
  const n = t.a.length;
  const m = t.b.length;
  let i = n;
  let j = m;
  if (t.mode === "local") {
    let best = -Infinity;
    for (let x = 0; x <= n; x++)
      for (let y = 0; y <= m; y++)
        if (t.cells[x][y].score > best) {
          best = t.cells[x][y].score;
          i = x;
          j = y;
        }
  }
  const score = t.cells[i][j].score;
  const path: [number, number][] = [[i, j]];
  let topA = "";
  let bottomB = "";
  let mid = "";
  while (i > 0 || j > 0) {
    const c = t.cells[i][j];
    if (t.mode === "local" && c.score === 0) break;
    if (i > 0 && j > 0 && c.from.diag) {
      topA = t.a[i - 1] + topA;
      bottomB = t.b[j - 1] + bottomB;
      mid = (t.a[i - 1].toUpperCase() === t.b[j - 1].toUpperCase() ? "|" : c.pair !== null && c.pair > 0 ? ":" : ".") + mid;
      i--;
      j--;
    } else if (i > 0 && c.from.up) {
      topA = t.a[i - 1] + topA;
      bottomB = "-" + bottomB;
      mid = " " + mid;
      i--;
    } else if (j > 0 && c.from.left) {
      topA = "-" + topA;
      bottomB = t.b[j - 1] + bottomB;
      mid = " " + mid;
      j--;
    } else break;
    path.push([i, j]);
  }
  return { path: path.reverse(), topA, mid, bottomB, score };
}
