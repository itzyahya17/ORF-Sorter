import { createRunner, type Runner } from "../sequences/runner";

/** A runner for the RNA worker (RNAfold in WebAssembly). */
export function createRnaRunner(): Runner {
  return createRunner(() => new Worker(new URL("./rna.worker.ts", import.meta.url), { type: "module" }));
}
