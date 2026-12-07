// Runs one of the app's WebAssembly genome tools from Node, exactly as the browser worker does.
// Usage: node tools/genomes/run_wasm.mjs <prodigal|aragorn|pilercr> <genome.fasta> <output file>
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

const ARGS = {
  prodigal: ["-i", "/in.fa", "-o", "/out.txt", "-f", "gff"],
  aragorn: ["-l", "-gc11", "-w", "-o", "/out.txt", "/in.fa"],
  pilercr: ["-in", "/in.fa", "-out", "/out.txt", "-noinfo", "-quiet"],
};

const [, , tool, fasta, out] = process.argv;
if (!ARGS[tool]) throw new Error(`Unknown tool ${tool}`);
const here = path.dirname(fileURLToPath(import.meta.url));
const mjs = path.join(here, "..", "..", "frontend", "src", "tools", "genomes", "wasm", `${tool}.mjs`);
const { default: create } = await import(pathToFileURL(mjs).href);
const mod = await create({ print: () => {}, printErr: () => {} });
mod.FS.writeFile("/in.fa", readFileSync(fasta));
mod.callMain(ARGS[tool]);
writeFileSync(out, mod.FS.readFile("/out.txt", { encoding: "utf8" }));
