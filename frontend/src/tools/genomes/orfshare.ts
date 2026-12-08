import type { SendItem } from "../sequences/ResultActions.svelte";
import { sortedGff, upstreamFasta, UPSTREAM, type SortedGene, type SortResult } from "./startsort";

/** The ORF Sorter tools pass the genome and its genes to each other. */
export const ORF_TOOLS = ["orf-sorter", "start-codons", "genome-map"];

export function genomeItem(stem: string, text: () => string, result: SortResult): SendItem {
  return {
    kind: "dna",
    name: `${stem}.fasta`,
    label: "genome and genes",
    for: [...ORF_TOOLS, "gene-predict", "resistance", "compare-genomes", "trna", "crispr", "gc-content", "sequence-stats"],
    text,
    extra: () => ({ name: `${stem}_genes.gff3`, text: sortedGff(result) }),
  };
}

export function upstreamItem(stem: string, genes: SortedGene[], what: string): SendItem {
  return {
    kind: "dna",
    name: `${stem}_upstream${UPSTREAM}.fasta`,
    label: `${UPSTREAM} bp before ${what}`,
    for: ["sequence-logo"],
    text: () => upstreamFasta(genes),
  };
}

export function proteinItem(name: string, label: string, fasta: () => string): SendItem {
  return { kind: "protein", name, label, for: ["structure", "protein-props", "domains", "signal-peptide", "blast"], text: fasta };
}

export const pctOf = (n: number, total: number) => (total ? `${((n / total) * 100).toFixed(1)}%` : "0%");
