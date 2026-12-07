import { createRunner, type Runner } from "../sequences/runner";

/** A runner for the Alignment worker. */
export function createAlignRunner(): Runner {
  return createRunner(() => new Worker(new URL("./align.worker.ts", import.meta.url), { type: "module" }));
}

/** Narrow screens show 30 letters per alignment line, wide ones 60. */
export function lineWidth(): number {
  return typeof matchMedia !== "undefined" && matchMedia("(max-width: 640px)").matches ? 30 : 60;
}
