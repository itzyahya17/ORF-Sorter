// Runs one of the app's WebAssembly genome tools from Node, exactly as the browser worker does.
// Usage: node tools/genomes/run_wasm.mjs <prodigal|aragorn|pilercr|amr> <genome.fasta> <output file>
// "amr" runs Prodigal, BLAST and AMRFinderPlus like the Resistance tool, and also writes the
// proteins to <output file>.faa.
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

const ARGS = {
  prodigal: ["-i", "/in.fa", "-o", "/out.txt", "-f", "gff"],
  aragorn: ["-l", "-gc11", "-w", "-o", "/out.txt", "/in.fa"],
  pilercr: ["-in", "/in.fa", "-out", "/out.txt", "-noinfo", "-quiet"],
};

const [, , tool, fasta, out] = process.argv;
if (!ARGS[tool] && tool !== "amr") throw new Error(`Unknown tool ${tool}`);
const here = path.dirname(fileURLToPath(import.meta.url));
const wasmDir = path.join(here, "..", "..", "frontend", "src", "tools", "genomes", "wasm");
const amrDir = path.join(here, "..", "..", "frontend", "public", "amr");

/** A fresh program, with its WebAssembly read from disk (biowasm's blastp cannot fetch it in Node). */
async function load(name, onPrint = () => {}) {
  const { default: create } = await import(pathToFileURL(path.join(wasmDir, `${name}.mjs`)).href);
  const mod = await create({
    thisProgram: `/${name}`,
    print: onPrint,
    printErr: () => {},
    instantiateWasm: (imports, done) => {
      WebAssembly.instantiate(readFileSync(path.join(wasmDir, `${name}.wasm`)), imports).then((r) => done(r.instance));
      return {};
    },
  });
  mod.FS.writeFile(`/${name}`, "");
  return mod;
}

function call(mod, args) {
  try {
    return mod.callMain(args) ?? 0;
  } catch (e) {
    if (typeof e?.status === "number") return e.status;
    throw e;
  }
}

if (tool !== "amr") {
  const mod = await load(tool);
  mod.FS.writeFile("/in.fa", readFileSync(fasta));
  call(mod, ARGS[tool]);
  writeFileSync(out, mod.FS.readFile("/out.txt", { encoding: "utf8" }));
} else {
  // The same steps and settings as the Resistance tool (genomes.worker.ts).
  const prodigal = await load("prodigal");
  prodigal.FS.writeFile("/in.fa", readFileSync(fasta));
  call(prodigal, ["-i", "/in.fa", "-o", "/genes.gff", "-f", "gff", "-a", "/proteins.faa", "-g", "11"]);
  const proteins = prodigal.FS.readFile("/proteins.faa", { encoding: "utf8" });
  writeFileSync(`${out}.faa`, proteins);
  const blastp = await load("blastp");
  for (const f of readdirSync(amrDir)) if (f.startsWith("AMRProt.fa.")) blastp.FS.writeFile(`/${f}`, readFileSync(path.join(amrDir, f)));
  blastp.FS.writeFile("/q.faa", proteins);
  call(blastp, ["-query", "/q.faa", "-db", "/AMRProt.fa", "-comp_based_stats", "0", "-seg", "no", "-max_target_seqs", "10000", "-dbsize", "10000", "-evalue", "1e-10", "-word_size", "5", "-task", "blastp-fast", "-outfmt", "6 sseqid qseqid sstart send slen qstart qend qlen sseq qseq", "-out", "/hits.tsv"]);
  const lines = [];
  const amr = await load("amr_report", (s) => lines.push(s));
  // LF, as in the worker, even if a Windows checkout made the text files CRLF.
  for (const f of ["fam.tsv", "AMRProt-mutation.tsv", "AMRProt-susceptible.tsv"]) amr.FS.writeFile(`/${f}`, readFileSync(path.join(amrDir, f), "utf8").replace(/\r\n/g, "\n"));
  amr.FS.writeFile("/hits.tsv", blastp.FS.readFile("/hits.tsv"));
  amr.FS.writeFile("/none", "");
  const code = call(amr, ["-fam", "/fam.tsv", "-blastp", "/hits.tsv", "-hmmsearch", "/none", "-hmmdom", "/none", "-organism", "", "-mutation", "/AMRProt-mutation.tsv", "-susceptible", "/AMRProt-susceptible.tsv", "-core", "-coverage_min", "0.5", "-name", ""]);
  if (code !== 0) throw new Error(`amr_report exit ${code}`);
  writeFileSync(out, lines.join("\n") + "\n");
}
