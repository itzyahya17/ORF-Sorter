/**
 * Distance trees: distances from an alignment, neighbour joining, UPGMA, Newick in and out,
 * rooting and bootstrap. Pure functions, checked against Biopython (tools/alignment/crosscheck.py).
 */
import { newickName, type AlignRecord, type Progress } from "./align.ts";

export type TreeNode = { name: string; length: number; children: TreeNode[]; support?: number };

// ---------- Distances ----------

export type DistanceModel = "p" | "jc69" | "k2p" | "poisson" | "kimura";

export const DISTANCE_MODELS: { id: DistanceModel; label: string; kind: "dna" | "protein" | "any" }[] = [
  { id: "p", label: "p-distance (share of differences)", kind: "any" },
  { id: "jc69", label: "Jukes-Cantor", kind: "dna" },
  { id: "k2p", label: "Kimura 2-parameter", kind: "dna" },
  { id: "poisson", label: "Poisson", kind: "protein" },
  { id: "kimura", label: "Kimura (protein)", kind: "protein" },
];

/** Distances above this are shown as saturated: the sequences are too different to measure. */
export const MAX_DISTANCE = 5;

const PURINE = new Set(["A", "G"]);
const PYRIMIDINE = new Set(["C", "T", "U"]);

export type DistanceResult = { d: Float64Array; n: number; saturated: number };

/**
 * Pairwise deletion: a column counts for a pair when both have a letter there.
 * `columns` picks the columns to use (for bootstrap); by default all of them.
 */
export function distanceMatrix(rows: string[], model: DistanceModel, columns?: Int32Array): DistanceResult {
  const n = rows.length;
  const L = rows[0]?.length || 0;
  const cols = columns || Int32Array.from({ length: L }, (_, i) => i);
  const d = new Float64Array(n * n);
  let saturated = 0;
  // Letters as codes once, so the pair loop is quick.
  const codes = rows.map((r) => {
    const a = new Uint8Array(L);
    for (let i = 0; i < L; i++) {
      const ch = r[i];
      const unknown = ch === "-" || ch === "?" || ch === "X" && (model === "poisson" || model === "kimura") || ch === "N" && (model === "jc69" || model === "k2p");
      a[i] = unknown ? 0 : r.charCodeAt(i);
    }
    return a;
  });
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
    const a = codes[i];
    const b = codes[j];
    let both = 0;
    let diff = 0;
    let ts = 0;
    for (let k = 0; k < cols.length; k++) {
      const c = cols[k];
      const x = a[c];
      const y = b[c];
      if (!x || !y) continue;
      both++;
      if (x !== y) {
        diff++;
        if (model === "k2p") {
          const X = String.fromCharCode(x);
          const Y = String.fromCharCode(y);
          if ((PURINE.has(X) && PURINE.has(Y)) || (PYRIMIDINE.has(X) && PYRIMIDINE.has(Y))) ts++;
        }
      }
    }
    let v: number;
    if (!both) v = MAX_DISTANCE;
    else {
      const p = diff / both;
      v = correct(model, p, ts / both, (diff - ts) / both);
    }
    if (!Number.isFinite(v) || v > MAX_DISTANCE) {
      v = MAX_DISTANCE;
      saturated++;
    }
    d[i * n + j] = d[j * n + i] = v;
  }
  return { d, n, saturated };
}

function correct(model: DistanceModel, p: number, P: number, Q: number): number {
  switch (model) {
    case "p":
      return p;
    case "jc69": {
      const x = 1 - (4 / 3) * p;
      return x > 0 ? -0.75 * Math.log(x) : Infinity;
    }
    case "k2p": {
      const x = 1 - 2 * P - Q;
      const y = 1 - 2 * Q;
      return x > 0 && y > 0 ? -0.5 * Math.log(x) - 0.25 * Math.log(y) : Infinity;
    }
    case "poisson":
      return p < 1 ? -Math.log(1 - p) : Infinity;
    case "kimura": {
      const x = 1 - p - 0.2 * p * p;
      return x > 0 ? -Math.log(x) : Infinity;
    }
  }
}

// ---------- Tree building ----------

/** Neighbour joining (Saitou and Nei 1987, with Studier and Keppler's formulas). Unrooted: the last three join at the top. */
export function neighbourJoining(dist: Float64Array, names: string[], negativeToZero = true): TreeNode {
  const n = names.length;
  if (n === 1) return { name: names[0], length: 0, children: [] };
  if (n === 2) {
    const h = dist[1] / 2;
    return { name: "", length: 0, children: [leaf(names[0], h), leaf(names[1], h)] };
  }
  const D = Float64Array.from(dist);
  const nodes: (TreeNode | null)[] = names.map((x) => leaf(x, 0));
  const active: number[] = names.map((_, i) => i);
  const R = new Float64Array(n);
  const fix = (x: number) => (negativeToZero && x < 0 ? 0 : x);
  while (active.length > 3) {
    const r = active.length;
    for (const i of active) {
      let s = 0;
      for (const j of active) if (i !== j) s += D[i * n + j];
      R[i] = s;
    }
    let bi = -1;
    let bj = -1;
    let bq = Infinity;
    for (let x = 0; x < active.length; x++) {
      const i = active[x];
      for (let y = x + 1; y < active.length; y++) {
        const j = active[y];
        const q = (r - 2) * D[i * n + j] - R[i] - R[j];
        if (q < bq - 1e-12) {
          bq = q;
          bi = i;
          bj = j;
        }
      }
    }
    const dij = D[bi * n + bj];
    const li = dij / 2 + (R[bi] - R[bj]) / (2 * (r - 2));
    const lj = dij - li;
    const a = nodes[bi]!;
    const b = nodes[bj]!;
    a.length = fix(li);
    b.length = fix(lj);
    const u: TreeNode = { name: "", length: 0, children: [a, b] };
    for (const k of active) {
      if (k === bi || k === bj) continue;
      const v = (D[bi * n + k] + D[bj * n + k] - dij) / 2;
      D[bi * n + k] = D[k * n + bi] = v;
    }
    nodes[bi] = u;
    nodes[bj] = null;
    active.splice(active.indexOf(bj), 1);
  }
  // Last three meet at one node.
  const [i, j, k] = active;
  const dij = D[i * n + j];
  const dik = D[i * n + k];
  const djk = D[j * n + k];
  nodes[i]!.length = fix((dij + dik - djk) / 2);
  nodes[j]!.length = fix((dij + djk - dik) / 2);
  nodes[k]!.length = fix((dik + djk - dij) / 2);
  return { name: "", length: 0, children: [nodes[i]!, nodes[j]!, nodes[k]!] };
}

/** UPGMA: assumes a molecular clock, gives a rooted tree. */
export function upgmaTree(dist: Float64Array, names: string[]): TreeNode {
  const n = names.length;
  const D = Float64Array.from(dist);
  const nodes: ({ node: TreeNode; height: number; size: number } | null)[] = names.map((x) => ({ node: leaf(x, 0), height: 0, size: 1 }));
  let alive = n;
  while (alive > 1) {
    let bi = -1;
    let bj = -1;
    let bd = Infinity;
    for (let i = 0; i < n; i++) {
      if (!nodes[i]) continue;
      for (let j = i + 1; j < n; j++) if (nodes[j] && D[i * n + j] < bd) {
        bd = D[i * n + j];
        bi = i;
        bj = j;
      }
    }
    const a = nodes[bi]!;
    const b = nodes[bj]!;
    const h = bd / 2;
    a.node.length = Math.max(0, h - a.height);
    b.node.length = Math.max(0, h - b.height);
    for (let k = 0; k < n; k++) {
      if (!nodes[k] || k === bi || k === bj) continue;
      const v = (D[bi * n + k] * a.size + D[bj * n + k] * b.size) / (a.size + b.size);
      D[bi * n + k] = D[k * n + bi] = v;
    }
    nodes[bi] = { node: { name: "", length: 0, children: [a.node, b.node] }, height: h, size: a.size + b.size };
    nodes[bj] = null;
    alive--;
  }
  return nodes.find((x) => x)!.node;
}

function leaf(name: string, length: number): TreeNode {
  return { name, length, children: [] };
}

// ---------- Bootstrap ----------

/** Leaf sets as sorted index strings, with the side that holds leaf 0 flipped away, so unrooted splits compare. */
function splitKey(members: number[], n: number): string {
  const set = new Set(members);
  const side = set.has(0) ? Array.from({ length: n }, (_, i) => i).filter((i) => !set.has(i)) : [...members].sort((a, b) => a - b);
  return side.join(",");
}

function collectSplits(t: TreeNode, index: Map<string, number>, n: number, out: Set<string>): number[] {
  if (!t.children.length) return [index.get(t.name)!];
  const all: number[] = [];
  for (const c of t.children) all.push(...collectSplits(c, index, n, out));
  if (all.length > 1 && all.length < n - 1) out.add(splitKey(all, n));
  return all;
}

/** Simple pseudo-random numbers with a seed, so a bootstrap run can be repeated exactly. */
export function seededRandom(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 4294967296;
  };
}

/**
 * Felsenstein's bootstrap: resample columns, rebuild, count how often each group of the main
 * tree comes back. Sets `support` (0 to 100) on the inner nodes of `tree`.
 */
export function bootstrap(
  tree: TreeNode,
  rows: string[],
  names: string[],
  model: DistanceModel,
  method: "nj" | "upgma",
  replicates: number,
  seed = 1,
  progress?: Progress,
): void {
  const n = names.length;
  const L = rows[0].length;
  const index = new Map(names.map((x, i) => [x, i]));
  const counts = new Map<string, number>();
  const rand = seededRandom(seed);
  for (let r = 0; r < replicates; r++) {
    const cols = new Int32Array(L);
    for (let k = 0; k < L; k++) cols[k] = Math.floor(rand() * L);
    const { d } = distanceMatrix(rows, model, cols);
    const t = method === "nj" ? neighbourJoining(d, names) : upgmaTree(d, names);
    const s = new Set<string>();
    collectSplits(t, index, n, s);
    for (const k of s) counts.set(k, (counts.get(k) || 0) + 1);
    progress?.((r + 1) / replicates);
  }
  const mark = (t: TreeNode): number[] => {
    if (!t.children.length) return [index.get(t.name)!];
    const all: number[] = [];
    for (const c of t.children) all.push(...mark(c));
    if (all.length > 1 && all.length < n - 1) t.support = Math.round((100 * (counts.get(splitKey(all, n)) || 0)) / replicates);
    return all;
  };
  mark(tree);
}

// ---------- Rooting ----------

type Edge = { to: number; length: number; support?: number };

/** Undirected copy of the tree, so it can be rooted anywhere. */
function toGraph(t: TreeNode): { names: string[]; adj: Edge[][] } {
  const names: string[] = [];
  const adj: Edge[][] = [];
  const add = (node: TreeNode, parent: number): number => {
    const id = names.length;
    names.push(node.children.length ? "" : node.name);
    adj.push([]);
    if (parent >= 0) {
      adj[id].push({ to: parent, length: node.length, support: node.support });
      adj[parent].push({ to: id, length: node.length, support: node.support });
    }
    for (const c of node.children) add(c, id);
    return id;
  };
  add(t, -1);
  return { names, adj };
}

function fromGraph(g: { names: string[]; adj: Edge[][] }, root: number): TreeNode {
  const build = (v: number, from: number, length: number, support?: number): TreeNode => {
    const kids = g.adj[v].filter((e) => e.to !== from).map((e) => build(e.to, v, e.length, e.support));
    // A node with one child left (the old root) is folded into its child.
    if (kids.length === 1 && from >= 0) {
      return { ...kids[0], length: kids[0].length + length };
    }
    const node: TreeNode = { name: g.names[v], length, children: kids };
    if (support !== undefined && kids.length) node.support = support;
    return node;
  };
  return build(root, -1, 0);
}

/** Root the tree in the middle of the longest path between two leaves. */
export function midpointRoot(t: TreeNode): TreeNode {
  const g = toGraph(t);
  const leaves = g.names.map((x, i) => (g.adj[i].length === 1 ? i : -1)).filter((i) => i >= 0);
  if (leaves.length < 3) return t;
  const far = (start: number) => {
    const dist = new Float64Array(g.names.length).fill(-1);
    const prev = new Int32Array(g.names.length).fill(-1);
    const stack = [start];
    dist[start] = 0;
    while (stack.length) {
      const v = stack.pop()!;
      for (const e of g.adj[v]) if (dist[e.to] < 0) {
        dist[e.to] = dist[v] + e.length;
        prev[e.to] = v;
        stack.push(e.to);
      }
    }
    let best = start;
    for (const l of leaves) if (dist[l] > dist[best]) best = l;
    return { best, dist, prev };
  };
  const a = far(leaves[0]).best;
  const { best: b, dist, prev } = far(a);
  const half = dist[b] / 2;
  if (half <= 0) return t;
  // Walk back from b until we pass the middle, then split that edge.
  let v = b;
  while (prev[v] >= 0 && dist[prev[v]] > half) v = prev[v];
  const u = prev[v];
  if (u < 0) return t;
  const edge = g.adj[v].find((e) => e.to === u)!;
  const toV = dist[v] - half;
  const toU = edge.length - toV;
  const root = g.names.length;
  g.names.push("");
  g.adj.push([
    { to: u, length: toU, support: edge.support },
    { to: v, length: toV, support: edge.support },
  ]);
  g.adj[u] = g.adj[u].map((e) => (e.to === v ? { to: root, length: toU, support: e.support } : e));
  g.adj[v] = g.adj[v].map((e) => (e.to === u ? { to: root, length: toV, support: e.support } : e));
  return fromGraph(g, root);
}

/** Root on the branch above a leaf (an outgroup). */
export function rootOnLeaf(t: TreeNode, name: string): TreeNode {
  const g = toGraph(t);
  const v = g.names.indexOf(name);
  if (v < 0 || g.adj[v].length !== 1) return t;
  const e = g.adj[v][0];
  const u = e.to;
  const root = g.names.length;
  g.names.push("");
  const half = e.length / 2;
  g.adj.push([
    { to: v, length: half },
    { to: u, length: half, support: e.support },
  ]);
  g.adj[v] = [{ to: root, length: half }];
  g.adj[u] = g.adj[u].map((x) => (x.to === v ? { to: root, length: half, support: x.support } : x));
  return fromGraph(g, root);
}

// ---------- Newick ----------

export function toNewick(t: TreeNode, withSupport = true): string {
  const fmtLen = (x: number) => (Math.abs(x) < 1e-12 ? "0" : Number(x.toPrecision(6)).toString());
  const walk = (node: TreeNode, top: boolean): string => {
    let s = node.children.length ? `(${node.children.map((c) => walk(c, false)).join(",")})` : "";
    if (node.children.length) {
      if (withSupport && node.support !== undefined) s += String(node.support);
      else if (node.name) s += newickName(node.name);
    } else s += newickName(node.name);
    if (!top) s += `:${fmtLen(node.length)}`;
    return s;
  };
  return `${walk(t, true)};`;
}

/** Read a Newick tree. Numbers on inner nodes are read as support values. */
export function parseNewick(text: string): TreeNode {
  const s = text.replace(/\[[^\]]*\]/g, "").trim();
  let i = 0;
  const fail = (msg: string): never => {
    throw new Error(`This Newick tree could not be read: ${msg} (near character ${i + 1}).`);
  };
  const ws = () => {
    while (i < s.length && /\s/.test(s[i])) i++;
  };
  const label = (): string => {
    ws();
    if (s[i] === "'") {
      let out = "";
      i++;
      while (i < s.length) {
        if (s[i] === "'" && s[i + 1] === "'") {
          out += "'";
          i += 2;
        } else if (s[i] === "'") {
          i++;
          return out;
        } else out += s[i++];
      }
      return fail("a quote is not closed");
    }
    const start = i;
    while (i < s.length && !/[(),:;\s]/.test(s[i])) i++;
    return s.slice(start, i);
  };
  const node = (): TreeNode => {
    ws();
    const n: TreeNode = { name: "", length: 0, children: [] };
    if (s[i] === "(") {
      i++;
      n.children.push(node());
      ws();
      while (s[i] === ",") {
        i++;
        n.children.push(node());
        ws();
      }
      if (s[i] !== ")") fail("a bracket is not closed");
      i++;
      const lab = label();
      if (lab && /^\d+(\.\d+)?$/.test(lab)) n.support = Number(lab);
      else n.name = lab;
    } else n.name = label();
    ws();
    if (s[i] === ":") {
      i++;
      ws();
      const m = s.slice(i).match(/^[-+]?\d*\.?\d+([eE][-+]?\d+)?/);
      if (!m) fail("a branch length is not a number");
      n.length = Number(m![0]);
      i += m![0].length;
    }
    return n;
  };
  if (!s.startsWith("(") && !s.includes(";")) fail("it should start with (");
  const t = node();
  ws();
  if (s[i] !== ";" && i < s.length) fail("unexpected text");
  if (!leaves(t).length) fail("there are no leaves");
  return t;
}

export function leaves(t: TreeNode): TreeNode[] {
  if (!t.children.length) return [t];
  return t.children.flatMap(leaves);
}

/** Total path length from the root to the farthest leaf. */
export function treeDepth(t: TreeNode): number {
  return t.length + (t.children.length ? Math.max(...t.children.map(treeDepth)) : 0);
}

export function looksLikeNewick(text: string): boolean {
  const t = text.trim();
  return t.startsWith("(") && t.includes(")") && /;\s*$/.test(t);
}

/** Full pipeline used by the Tree tool. */
export type TreeOptions = {
  model: DistanceModel;
  method: "nj" | "upgma";
  root: "midpoint" | "none" | { outgroup: string };
  bootstrap: number;
  seed: number;
};

export type TreeResult = {
  newick: string;
  names: string[];
  distances: number[];
  saturated: number;
  columns: number;
};

export function buildTree(records: AlignRecord[], opt: TreeOptions, progress?: Progress): TreeResult {
  if (records.length < 3) throw new Error("A tree needs at least three sequences.");
  const names = uniqueNames(records.map((r) => r.id));
  const rows = records.map((r) => r.seq.toUpperCase());
  const { d, saturated } = distanceMatrix(rows, opt.model);
  let t = opt.method === "nj" ? neighbourJoining(d, names) : upgmaTree(d, names);
  if (opt.bootstrap > 0) bootstrap(t, rows, names, opt.model, opt.method, opt.bootstrap, opt.seed, progress);
  if (opt.method === "nj") {
    if (opt.root === "midpoint") t = midpointRoot(t);
    else if (typeof opt.root === "object") t = rootOnLeaf(t, opt.root.outgroup);
  }
  return { newick: toNewick(t), names, distances: Array.from(d), saturated, columns: rows[0].length };
}

/** Trees need distinct leaf names: repeats get _2, _3. */
export function uniqueNames(ids: string[]): string[] {
  const seen = new Map<string, number>();
  return ids.map((id) => {
    const k = (seen.get(id) || 0) + 1;
    seen.set(id, k);
    return k === 1 ? id : `${id}_${k}`;
  });
}
