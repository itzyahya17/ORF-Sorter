// Runs the app's WebAssembly RNAfold from Node, exactly as the RNA structure tool does.
// Usage: node tools/rna/run_wasm.mjs <in.fasta> <out.txt> [RNAfold arguments...]
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

const [, , fasta, outPath, ...args] = process.argv;
const wasmDir = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "frontend", "src", "tools", "rna", "wasm");
const { default: create } = await import(pathToFileURL(path.join(wasmDir, "rnafold.mjs")).href);
let out = "";
const m = await create({ wasmBinary: readFileSync(path.join(wasmDir, "rnafold.wasm")), print: (s) => (out += s + "\n"), printErr: () => {} });
m.FS.writeFile("/in.fa", readFileSync(fasta, "utf8").replace(/\r/g, ""));
m.callMain([...args, "-i", "/in.fa"]);
writeFileSync(outPath, out);
