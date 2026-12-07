import { createRunner, type Runner } from "../sequences/runner";

/** A runner for the Proteins worker. */
export function createProteinRunner(): Runner {
  return createRunner(() => new Worker(new URL("./proteins.worker.ts", import.meta.url), { type: "module" }));
}
