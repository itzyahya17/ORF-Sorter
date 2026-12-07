import { createRunner, type Runner } from "../sequences/runner";

/** A runner for the Genomes worker (Prodigal, ARAGORN and PILER-CR in WebAssembly). */
export function createGenomeRunner(): Runner {
  return createRunner(() => new Worker(new URL("./genomes.worker.ts", import.meta.url), { type: "module" }));
}

/** The sample genome that ships with ORF Sorter (M. tuberculosis TDR188, NCBI RefSeq). */
export const SAMPLE_GENOME = {
  url: "/sample_data/NZ_CP154657.1_Mycobacterium_tuberculosis_TDR188.fasta",
  name: "NZ_CP154657.1_Mycobacterium_tuberculosis_TDR188.fasta",
  size: "4.5 MB",
};
