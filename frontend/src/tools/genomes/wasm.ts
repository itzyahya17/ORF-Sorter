/**
 * Runs the genome programs compiled to WebAssembly (tools/genomes/build_wasm.py).
 * Each run gets a fresh copy of the program, so nothing is left over from the last one.
 * Used only inside the worker.
 */
import createProdigal from "./wasm/prodigal.mjs";
import createAragorn from "./wasm/aragorn.mjs";
import createPilercr from "./wasm/pilercr.mjs";
import prodigalWasm from "./wasm/prodigal.wasm?url";
import aragornWasm from "./wasm/aragorn.wasm?url";
import pilercrWasm from "./wasm/pilercr.wasm?url";
import blastpWasm from "./wasm/blastp.wasm?url";
import amrReportWasm from "./wasm/amr_report.wasm?url";

export type Program = "prodigal" | "aragorn" | "pilercr" | "blastp" | "amr_report";

type Create = (o: object) => Promise<any>;

// BLAST and AMRFinderPlus are only loaded when the Resistance step runs.
const PROGRAMS: Record<Program, { create: () => Promise<Create>; wasm: string }> = {
  prodigal: { create: async () => createProdigal, wasm: prodigalWasm },
  aragorn: { create: async () => createAragorn, wasm: aragornWasm },
  pilercr: { create: async () => createPilercr, wasm: pilercrWasm },
  blastp: { create: () => import("./wasm/blastp.mjs").then((m) => m.default), wasm: blastpWasm },
  amr_report: { create: () => import("./wasm/amr_report.mjs").then((m) => m.default), wasm: amrReportWasm },
};

/** Compiled once per worker; each run only instantiates. */
const compiled = new Map<Program, Promise<WebAssembly.Module>>();

function compile(p: Program): Promise<WebAssembly.Module> {
  let c = compiled.get(p);
  if (!c) {
    c = WebAssembly.compileStreaming(fetch(PROGRAMS[p].wasm));
    compiled.set(p, c);
    c.catch(() => compiled.delete(p));
  }
  return c;
}

export type RunResult = { code: number; files: Record<string, string>; stdout: string; log: string[] };

/**
 * Write `inputs` into the program's own file system, run it with `args`,
 * and read back the `outputs` that exist. `onLog` gets each line the program writes to stderr.
 */
export async function runProgram(
  p: Program,
  args: string[],
  inputs: Record<string, string | Uint8Array>,
  outputs: string[],
  onLog?: (line: string) => void,
): Promise<RunResult> {
  const [module, create] = await Promise.all([compile(p), PROGRAMS[p].create()]);
  let stdout = "";
  const log: string[] = [];
  const mod = await create({
    // amr_report looks up its own path, so give it one that exists.
    thisProgram: `/${p}`,
    instantiateWasm: (imports: WebAssembly.Imports, done: (i: WebAssembly.Instance) => void) => {
      WebAssembly.instantiate(module, imports).then((i) => done(i));
      return {};
    },
    print: (s: string) => (stdout += s + "\n"),
    printErr: (s: string) => {
      log.push(s);
      onLog?.(s);
    },
  });
  mod.FS.writeFile(`/${p}`, "");
  for (const [name, data] of Object.entries(inputs)) mod.FS.writeFile(name, data);
  let code = 0;
  try {
    code = mod.callMain(args) ?? 0;
  } catch (e: any) {
    if (e && typeof e.status === "number") code = e.status;
    else throw new Error(`${p} stopped: ${e?.message || e}. ${log.slice(-2).join(" ")}`.trim());
  }
  const files: Record<string, string> = {};
  for (const f of outputs) {
    try {
      files[f] = mod.FS.readFile(f, { encoding: "utf8" });
    } catch {
      /* Not written. */
    }
  }
  return { code, files, stdout, log };
}
