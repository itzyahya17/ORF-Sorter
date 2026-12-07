import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { AMR_DB_FILES, featuresGff, fivePrimeCut, parseAmrReport, parseAragorn, parsePilercr, parseProdigalGff, type Feature, type ProdigalGene } from "../src/tools/genomes/features.ts";
import { genomeMapSvg, niceStep } from "../src/tools/genomes/map.ts";
import createProdigal from "../src/tools/genomes/wasm/prodigal.mjs";
import createBlastp from "../src/tools/genomes/wasm/blastp.mjs";
import createAmrReport from "../src/tools/genomes/wasm/amr_report.mjs";

const fixture = (name: string) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8");
const PRINT = { ink: "#111", muted: "#555", grid: "#ddd", bg: "#fff", select: "#000" };

test("Prodigal GFF: genes, model and cut ends (M. tuberculosis)", () => {
  const { genes, models } = parseProdigalGff(fixture("prodigal_mtb_head.gff"));
  assert.equal(models[0].gc, 65.63);
  assert.equal(models[0].table, 11);
  assert.equal(models[0].usesSd, true);
  const dnaA = genes[0];
  assert.deepEqual([dnaA.start, dnaA.end, dnaA.strand, dnaA.partial, dnaA.startCodon], [1, 1524, "+", "10", "Edge"]);
  assert.equal(fivePrimeCut(dnaA), true);
  const g2 = genes[1];
  assert.deepEqual([g2.start, g2.end, g2.startCodon, g2.attrs.ID], [2052, 3260, "ATG", "1_2"]);
  assert.equal(fivePrimeCut(g2), false);
});

test("ARAGORN: 52 tRNAs and the tmRNA of M. tuberculosis", () => {
  const f = parseAragorn(fixture("aragorn_mtb.txt"), ["NZ_CP154657.1"]);
  assert.equal(f.filter((x) => x.kind === "trna").length, 52);
  const tm = f.find((x) => x.kind === "tmrna")!;
  assert.deepEqual([tm.start, tm.end, tm.strand, tm.attrs.tag_peptide], [3480477, 3480843, "-", "ADSHQRDYALAA*"]);
  const first = f[0];
  assert.deepEqual([first.label, first.start, first.end, first.strand, first.seqid], ["tRNA-Ile (gat)", 10887, 10961, "+", "NZ_CP154657.1"]);
});

test("PILER-CR: the CRISPR arrays of M. tuberculosis", () => {
  const f = parsePilercr(fixture("pilercr_mtb.txt"), ["NZ_CP154657.1"]);
  assert.equal(f.length, 3);
  assert.deepEqual([f[0].start, f[0].end, f[0].attrs.repeats, f[0].attrs.repeat_length], [3130894, 3132041, "16", "36"]);
  assert.equal(f[0].attrs.consensus, "GTTTCCGTCCCCTCTCGGGGTTTTGGGTCTGACGAC");
  assert.equal(f[1].seqid, "NZ_CP154657.1");
});

test("GFF3 of all features is valid and sorted", () => {
  const genes = parseProdigalGff(fixture("prodigal_mtb_head.gff")).genes;
  const rnas = parseAragorn(fixture("aragorn_mtb.txt"), ["NZ_CP154657.1"]);
  const gff = featuresGff([...rnas, ...genes], { "NZ_CP154657.1": 4431121 });
  const rows = gff.split("\n").filter((l) => l && !l.startsWith("#")).map((l) => l.split("\t"));
  assert.ok(rows.every((r) => r.length === 9));
  for (let i = 1; i < rows.length; i++) assert.ok(Number(rows[i][3]) >= Number(rows[i - 1][3]));
  assert.ok(gff.includes("\ttRNA\t10887\t10961\t.\t+\t.\tID=trna_1;Name=tRNA-Ile (gat);anticodon=gat"));
});

test("map: ruler steps and every label inside its bar", () => {
  assert.equal(niceStep(4_431_121, 8), 1_000_000);
  const rnas = parseAragorn(fixture("aragorn_mtb.txt"), ["NZ_CP154657.1"]);
  const crispr = parsePilercr(fixture("pilercr_mtb.txt"), ["NZ_CP154657.1"]);
  const all: Feature[] = [...rnas, ...crispr];
  for (const width of [360, 1200]) {
    for (const view of [{ from: 1, to: 4431121 }, { from: 3125000, to: 3145000 }]) {
      const m = genomeMapSvg({ features: all, view, width, lanes: ["rna", "crispr"], colors: PRINT });
      for (const h of m.hits) assert.ok(h.x0 >= 0 && h.x1 <= width + 1 && h.y + h.h <= m.height, `bar at ${width}`);
      // Labels are written only when they fit in the bar.
      const labels = [...m.svg.matchAll(/<text x="([\d.]+)" y="[\d.]+" font-size="10.5" fill="#fff">([^<]+)</g)];
      for (const [, x, text] of labels) {
        const bar = m.hits.find((h) => Math.abs(h.x0 + 4 - Number(x)) < 0.2)!;
        assert.ok(bar && Number(x) + text.length * 6.3 < bar.x1, `label ${text} at ${width}`);
      }
    }
  }
});

test("the WebAssembly Prodigal runs and finds the genes of a 60 kb piece", async () => {
  const genome = fixture("../../../sample_data/NZ_CP154657.1_Mycobacterium_tuberculosis_TDR188.fasta");
  const seq = genome.split("\n").slice(1).join("").slice(0, 60000);
  const mod = await createProdigal({ print: () => {}, printErr: () => {} });
  mod.FS.writeFile("/in.fa", `>piece\n${seq}\n`);
  mod.callMain(["-i", "/in.fa", "-o", "/out.gff", "-f", "gff", "-p", "meta", "-q"]);
  const { genes } = parseProdigalGff(mod.FS.readFile("/out.gff", { encoding: "utf8" }));
  assert.ok(genes.length > 40 && genes.length < 80, String(genes.length));
  // gyrB (Rv0005) starts at 5240 on the plus strand in this genome.
  assert.ok(genes.some((g) => g.strand === "+" && g.end > 7200 && g.end < 7300), "gyrB");
});

/** Genes as Prodigal names them, read from its protein FASTA headers. */
function genesFromFaa(faa: string): ProdigalGene[] {
  return [...faa.matchAll(/^>(\S+)_(\d+) # (\d+) # (\d+) # (-?1) # ID=([^;]+)/gm)].map(
    ([, seqid, , start, end, strand, id]) =>
      ({ seqid, start: Number(start), end: Number(end), strand: strand === "1" ? "+" : "-", kind: "cds", label: id, source: "Prodigal", attrs: { ID: id } }) as ProdigalGene,
  );
}

test("AMR report: calls are placed on their genes", () => {
  const faa = fixture("amr_mtb_proteins.faa");
  const f = parseAmrReport(fixture("amr_mtb_report.tsv"), genesFromFaa(faa));
  assert.deepEqual(
    f.map((x) => [x.label, x.attrs.method, x.attrs.class]),
    [["aac(2')-Ic", "EXACTP", "AMINOGLYCOSIDE"], ["erm(37)", "PARTIALP", "LINCOSAMIDE/MACROLIDE"], ["blaC", "EXACTP", "BETA-LACTAM"]],
  );
  const blaC = f[2];
  assert.deepEqual([blaC.seqid, blaC.strand, blaC.attrs.gene, blaC.attrs.identity], ["NZ_CP154657.1", "-", "1_2191", "100.00"]);
});

test("the WebAssembly BLAST and AMRFinderPlus give the same report as the native programs", async () => {
  const wasm = (name: string) => readFileSync(new URL(`../src/tools/genomes/wasm/${name}`, import.meta.url));
  // Text files may have CRLF after a Windows checkout; the worker turns them back to LF the same way.
  const lf = (f: string, b: Buffer) => (f.startsWith("AMRProt.fa.") ? b : Buffer.from(b.toString("utf8").replace(/\r\n/g, "\n")));
  const db = Object.fromEntries(AMR_DB_FILES.map((f) => [f, lf(f, readFileSync(new URL(`../public/amr/${f}`, import.meta.url)))]));
  const load = (create: (o: object) => Promise<any>, file: string, prog: string, out: string[]) =>
    create({
      thisProgram: prog,
      print: (s: string) => out.push(s),
      printErr: () => {},
      instantiateWasm: (imports: WebAssembly.Imports, done: (i: WebAssembly.Instance) => void) => {
        WebAssembly.instantiate(wasm(file), imports).then((r) => done(r.instance));
        return {};
      },
    });
  const blast = await load(createBlastp, "blastp.wasm", "/blastp", []);
  for (const f of AMR_DB_FILES) if (f.startsWith("AMRProt.fa.")) blast.FS.writeFile(`/${f}`, db[f]);
  blast.FS.writeFile("/q.faa", fixture("amr_mtb_proteins.faa"));
  blast.callMain(["-query", "/q.faa", "-db", "/AMRProt.fa", "-comp_based_stats", "0", "-seg", "no", "-max_target_seqs", "10000", "-dbsize", "10000", "-evalue", "1e-10", "-word_size", "5", "-task", "blastp-fast", "-outfmt", "6 sseqid qseqid sstart send slen qstart qend qlen sseq qseq", "-out", "/hits.tsv"]);
  const hits = blast.FS.readFile("/hits.tsv", { encoding: "utf8" });
  assert.ok(hits.split("\n").length > 3);

  const lines: string[] = [];
  const amr = await load(createAmrReport, "amr_report.wasm", "/amr_report", lines);
  amr.FS.writeFile("/amr_report", "");
  for (const f of ["fam.tsv", "AMRProt-mutation.tsv", "AMRProt-susceptible.tsv"]) amr.FS.writeFile(`/${f}`, db[f]);
  amr.FS.writeFile("/hits.tsv", hits);
  amr.FS.writeFile("/none", "");
  let code = 0;
  try {
    code = amr.callMain(["-fam", "/fam.tsv", "-blastp", "/hits.tsv", "-hmmsearch", "/none", "-hmmdom", "/none", "-organism", "", "-mutation", "/AMRProt-mutation.tsv", "-susceptible", "/AMRProt-susceptible.tsv", "-core", "-coverage_min", "0.5", "-name", ""]) ?? 0;
  } catch (e: any) {
    code = e?.status ?? 1;
  }
  assert.equal(code, 0);
  assert.equal(lines.join("\n") + "\n", fixture("amr_mtb_report.tsv").replace(/\r\n/g, "\n"));
});
