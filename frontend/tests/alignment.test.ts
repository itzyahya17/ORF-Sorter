import assert from "node:assert/strict";
import { test } from "node:test";
import {
  alignMultiple,
  alignPair,
  conservationLine,
  DEFAULT_PROTEIN,
  parseAlignment,
  scoreAlignment,
  toClustal,
  toPhylip,
  type PairwiseOptions,
} from "../src/tools/alignment/align.ts";
import { alignmentsText, hitsCsv, hspRows, parseEbiJson, parseNcbiJson } from "../src/tools/alignment/blast.ts";
import { GLOBINS, HBA_HUMAN, HBB_HUMAN } from "../src/tools/alignment/examples.ts";
import { parsePut, parseSearchInfo, ebiErrorText } from "../src/tools/alignment/jobs.ts";
import {
  bootstrap,
  buildTree,
  distanceMatrix,
  leaves,
  midpointRoot,
  neighbourJoining,
  parseNewick,
  rootOnLeaf,
  toNewick,
  type TreeNode,
} from "../src/tools/alignment/tree.ts";
import { treeSvg } from "../src/tools/alignment/treedraw.ts";

const seqOf = (fasta: string) => fasta.split("\n").slice(1).join("");
const HBA = seqOf(HBA_HUMAN);
const HBB = seqOf(HBB_HUMAN);

test("pairwise scores match Biopython (BLOSUM62, open 10, extend 0.5)", () => {
  // Biopython 1.88 PairwiseAligner gives 292.5 (global, free or counted end gaps) and 293.5 (local).
  const cases: [PairwiseOptions["mode"], boolean, number][] = [
    ["global", false, 292.5],
    ["global", true, 292.5],
    ["local", false, 293.5],
  ];
  for (const [mode, endGaps, want] of cases) {
    const opt = { ...DEFAULT_PROTEIN, mode, endGaps };
    const r = alignPair(HBA, HBB, opt);
    assert.equal(r.score, want);
    assert.equal(scoreAlignment(r.a, r.b, opt), want, "the rows score the same when re-scored");
    assert.equal(r.a.replace(/-/g, ""), mode === "global" ? HBA : HBA.slice(r.aStart - 1, r.aEnd));
  }
});

test("local DNA alignment finds the shared region", () => {
  const opt: PairwiseOptions = { matrix: "simple", match: 2, mismatch: -3, gapOpen: 5, gapExtend: 2, mode: "local", endGaps: false };
  const r = alignPair("TTTTTTACGTACGTGGGG", "CCACGTACGTCC", opt);
  assert.equal(r.a, "ACGTACGT");
  assert.equal(r.score, 16);
  assert.equal(r.aStart, 7);
  assert.equal(r.bStart, 3);
});

test("multiple alignment keeps every sequence and lines them up", () => {
  const recs = GLOBINS.split(/^>/m).slice(1).map((c) => ({ id: c.split(/\s/)[0], desc: "", seq: c.split("\n").slice(1).join("") }));
  const r = alignMultiple(recs, { kind: "protein", refine: true });
  const L = r.records[0].seq.length;
  r.records.forEach((x, i) => {
    assert.equal(x.seq.length, L);
    assert.equal(x.seq.replace(/-/g, ""), recs[i].seq);
  });
  // The invariant distal histidine of all globins (HBA H58 / HBB H63) must land in one column.
  const col = (k: number, pos: number) => {
    let n = 0;
    for (let c = 0; c < L; c++) if (r.records[k].seq[c] !== "-" && ++n === pos) return c;
    return -1;
  };
  assert.equal(col(0, 59), col(3, 64)); // 1-based with the initiator Met.
  assert.match(r.tree, /;$/);
});

test("reads and writes Clustal, PHYLIP and FASTA alignments", () => {
  const recs = [
    { id: "a", desc: "", seq: "MK-LV" },
    { id: "b", desc: "", seq: "MKALV" },
  ];
  assert.deepEqual(parseAlignment(toClustal(recs, "protein")).records.map((r) => r.seq), ["MK-LV", "MKALV"]);
  assert.deepEqual(parseAlignment(toPhylip(recs)).records.map((r) => r.seq), ["MK-LV", "MKALV"]);
  assert.equal(parseAlignment(">a\nMK.LV\n>b\nMKALV\n").records[0].seq, "MK-LV");
  const long = toPhylip([{ id: "NZ_CP154657.1_a", desc: "", seq: "AC" }, { id: "NZ_CP154657.1_b", desc: "", seq: "AC" }]);
  assert.deepEqual(long.split("\n").slice(1, 3).map((l) => l.slice(0, 10)), ["NZ_CP15465", "NZ_CP15462"]);
  assert.equal(conservationLine(["MKSLV", "MKTLI"], "protein"), "**:*:");
});

test("neighbour joining gives the textbook branch lengths", () => {
  // Saitou and Nei style example (the one on Wikipedia's neighbour joining page).
  const names = ["a", "b", "c", "d", "e"];
  const m = [
    [0, 5, 9, 9, 8],
    [5, 0, 10, 10, 9],
    [9, 10, 0, 8, 7],
    [9, 10, 8, 0, 3],
    [8, 9, 7, 3, 0],
  ];
  const t = neighbourJoining(Float64Array.from(m.flat()), names);
  const len = Object.fromEntries(leaves(t).map((l) => [l.name, l.length]));
  assert.deepEqual(len, { a: 2, b: 3, c: 4, d: 2, e: 1 });
  // Inner branches are 3 and 2, so the whole tree is 17 long.
  const total = (n: TreeNode): number => n.length + n.children.reduce((a, c) => a + total(c), 0);
  assert.equal(total(t), 17);
});

test("Newick round trip, rooting and quoted names", () => {
  const t = parseNewick("((A:0.1,'B c':0.2)95:0.05,(C:0.3,D:0.4)80:0.1);");
  assert.equal(leaves(t).map((l) => l.name).join(","), "A,B c,C,D");
  assert.equal(toNewick(t), "((A:0.1,'B c':0.2)95:0.05,(C:0.3,D:0.4)80:0.1);");
  const total = (n: TreeNode): number => n.length + n.children.reduce((a, c) => a + total(c), 0);
  const r = rootOnLeaf(t, "D");
  assert.ok(Math.abs(total(r) - total(t)) < 1e-9, "rooting keeps the total branch length");
  assert.throws(() => parseNewick("((A,B);"), /not closed/);
});

test("distances and bootstrap", () => {
  const rows = ["ACGTACGTAC", "ACGTACGTAA", "TCGTACCTAA", "TCGAACCTAA"];
  const { d } = distanceMatrix(rows, "p");
  assert.equal(d[1], 0.1);
  const jc = distanceMatrix(rows, "jc69").d[1];
  assert.ok(Math.abs(jc - -0.75 * Math.log(1 - (4 / 3) * 0.1)) < 1e-12);
  const t = neighbourJoining(d, ["w", "x", "y", "z"]);
  bootstrap(t, rows, ["w", "x", "y", "z"], "p", "nj", 50, 7);
  const sup = (n: TreeNode): number[] => [...(n.support !== undefined ? [n.support] : []), ...n.children.flatMap(sup)];
  const a = sup(t);
  assert.ok(a.length >= 1 && a.every((x) => x >= 0 && x <= 100));
  const t2 = neighbourJoining(d, ["w", "x", "y", "z"]);
  bootstrap(t2, rows, ["w", "x", "y", "z"], "p", "nj", 50, 7);
  assert.deepEqual(sup(t2), a, "same seed, same numbers");
});

test("buildTree on the globins groups alpha and beta chains", () => {
  const recs = GLOBINS.split(/^>/m).slice(1).map((c) => ({ id: c.split(/\s/)[0], desc: "", seq: c.split("\n").slice(1).join("") }));
  const aln = alignMultiple(recs, { kind: "protein", refine: true });
  const r = buildTree(aln.records, { model: "kimura", method: "nj", root: { outgroup: "GLB5_PETMA" }, bootstrap: 0, seed: 1 });
  const t = parseNewick(r.newick);
  const clade = (n: TreeNode, want: string[]): boolean => {
    const names = leaves(n).map((l) => l.name).sort();
    if (names.join() === [...want].sort().join()) return true;
    return n.children.some((c) => clade(c, want));
  };
  assert.ok(clade(t, ["HBA_HUMAN", "HBA_MOUSE", "HBA_HORSE"]));
  assert.ok(clade(t, ["MYG_HUMAN", "MYG_PHYMC"]));
});

test("exported tree pictures keep every label inside the picture", () => {
  // Long names, support values right at the root, a very short inner branch, both layouts.
  const t = midpointRoot(parseNewick("((Mycobacterium_tuberculosis_H37Rv_long_name:0.4,B:0.001)100:0.0001,(C:0.2,(D:0.1,E:0.1)87:0.3)100:0.2,F:0.5);"));
  for (const layout of ["phylogram", "cladogram"] as const) {
    for (const width of [300, 800]) {
      const { svg, width: W, height: H } = treeSvg(t, { width, layout, showSupport: true, showLengths: true, fontSize: 13, colors: { ink: "#000", muted: "#666", line: "#333", accent: "#0a0", bg: "#fff" } });
      assert.match(svg, new RegExp(`viewBox="0 0 ${W} ${H}"`));
      for (const m of svg.matchAll(/<text x="([\d.-]+)" y="([\d.-]+)" font-size="(\d+)"[^>]*?(?:text-anchor="(\w+)")?>(?:<title>[^<]*<\/title>)?([^<]*)</g)) {
        const [, xs, ys, fs, anchor = "start", label] = m;
        const x = +xs;
        const w = label.length * +fs * 0.6;
        const x0 = anchor === "end" ? x - w : anchor === "middle" ? x - w / 2 : x;
        assert.ok(x0 >= 0 && x0 + w <= W + 0.5, `"${label}" runs past the edge (${layout}, ${width}px)`);
        assert.ok(+ys - +fs >= 0 && +ys <= H, `"${label}" runs past the top or bottom`);
      }
    }
  }
});

test("a two-way root shows its one support value once", () => {
  const t = parseNewick("((A:1,B:1)90:1,(C:1,D:1)90:1);");
  const { svg } = treeSvg(t, { width: 500, layout: "phylogram", showSupport: true, showLengths: false, fontSize: 13, colors: { ink: "#000", muted: "#666", line: "#333", accent: "#0a0", bg: null } });
  assert.equal((svg.match(/>90</g) || []).length, 1);
});

test("NCBI and EBI BLAST replies", () => {
  assert.deepEqual(parsePut("<!--QBlastInfoBegin\n    RID = ABC123XYZ01R\n    RTOE = 18\nQBlastInfoEnd\n-->"), { rid: "ABC123XYZ01R", rtoe: 18 });
  assert.throws(() => parsePut("<html>nothing</html>"), /did not accept/);
  assert.deepEqual(parseSearchInfo("QBlastInfoBegin\n Status=READY\nQBlastInfoEnd\n ThereAreHits=yes"), { status: "READY", hits: true });
  assert.equal(ebiErrorText("<error>\n <description>Please enter a valid email address</description>\n</error>"), "Please enter a valid email address");

  const ncbi = JSON.stringify({
    BlastOutput2: [{ report: { program: "blastp", search_target: { db: "swissprot" }, results: { search: {
      query_id: "Query_1", query_title: "HBA", query_len: 142,
      hits: [{ num: 1, description: [{ accession: "P69905", title: "Hemoglobin subunit alpha", sciname: "Homo sapiens" }], len: 142,
        hsps: [{ num: 1, bit_score: 290.4, score: 742, evalue: 1.2e-99, identity: 142, positive: 142, query_from: 1, query_to: 142, hit_from: 1, hit_to: 142, align_len: 142, gaps: 0, qseq: HBA, hseq: HBA, midline: HBA }] }],
      stat: { db_num: 482697, db_len: 182000000 } } } } }],
  });
  const r = parseNcbiJson(ncbi);
  assert.equal(r.hits[0].accession, "P69905");
  assert.equal(r.hits[0].cover, 100);
  assert.equal(r.hits[0].identityPct, 100);
  assert.equal(r.hits[0].url, "https://www.ncbi.nlm.nih.gov/protein/P69905");
  assert.match(alignmentsText(r), /Identities = 142\/142 \(100%\)/);
  assert.equal(hitsCsv(r)[1][0], "P69905");

  const ebi = JSON.stringify({ program: "blastp", query_len: 142, query_def: "hba", hits: [{
    hit_acc: "P01942", hit_id: "SP:HBA_MOUSE", hit_desc: "Hemoglobin subunit alpha", hit_os: "Mus musculus", hit_db: "SP", hit_len: 142,
    hit_hsps: [{ hsp_score: 680, hsp_bit_score: 266.2, hsp_expect: 3e-90, hsp_identity: 86.6, hsp_positive: 93.0, hsp_gaps: 0, hsp_align_len: 142,
      hsp_query_from: 1, hsp_query_to: 142, hsp_hit_from: 1, hsp_hit_to: 142, hsp_qseq: HBA, hsp_mseq: HBA, hsp_hseq: HBA }] }] });
  const e = parseEbiJson(ebi);
  assert.equal(e.hits[0].hsps[0].identity, 123);
  assert.equal(e.hits[0].url, "https://www.uniprot.org/uniprotkb/P01942");
});

test("HSP rows step by 3 for translated searches", () => {
  const s = { bits: 1, score: 1, evalue: 1, identity: 2, positive: 2, gaps: 0, alignLen: 4, qFrom: 1, qTo: 12, hFrom: 5, hTo: 8, qseq: "MKLV", hseq: "MKLV", midline: "MKLV" };
  const [row] = hspRows(s, 60, "blastx");
  assert.deepEqual([row.qStart, row.qEnd, row.hStart, row.hEnd], [1, 12, 5, 8]);
  const [minus] = hspRows({ ...s, qFrom: 12, qTo: 1 }, 60, "blastx");
  assert.deepEqual([minus.qStart, minus.qEnd], [12, 1]);
});

test("EBI jobs use the address saved in Settings, or the app's default", async () => {
  const { ebiEmail, EBI_DEFAULT_EMAIL, setEbiEmail, isEmail } = await import("../src/lib/config.ts");
  const store = new Map<string, string>();
  (globalThis as { localStorage?: unknown }).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  };
  try {
    assert.equal(ebiEmail(), EBI_DEFAULT_EMAIL);
    setEbiEmail("  lab@example.org ");
    assert.equal(ebiEmail(), "lab@example.org");
    store.set("bioloom-ebi-email", "not an email");
    assert.equal(ebiEmail(), EBI_DEFAULT_EMAIL);
    setEbiEmail("");
    assert.equal(store.has("bioloom-ebi-email"), false);
    assert.equal(isEmail("a@b"), false);
  } finally {
    delete (globalThis as { localStorage?: unknown }).localStorage;
  }
});
