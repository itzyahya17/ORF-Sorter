import type { Component } from "svelte";

/** Lazy page loaders. A ready tool adds one line here; the shell does not change. */
export const toolPages: Record<string, () => Promise<{ default: Component }>> = {
  "orf-sorter": () => import("../tools/orf-sorter/OrfSorterPage.svelte"),
  search: () => import("../tools/search/SearchPage.svelte"),
  "reverse-complement": () => import("../tools/sequences/ReverseComplementPage.svelte"),
  translate: () => import("../tools/sequences/TranslatePage.svelte"),
  "find-orfs": () => import("../tools/sequences/FindOrfsPage.svelte"),
  "gc-content": () => import("../tools/sequences/GcContentPage.svelte"),
  "codon-usage": () => import("../tools/sequences/CodonUsagePage.svelte"),
  "restriction-sites": () => import("../tools/sequences/RestrictionPage.svelte"),
  "primer-design": () => import("../tools/sequences/PrimerPage.svelte"),
  "sequence-stats": () => import("../tools/sequences/StatsPage.svelte"),
  "pairwise-align": () => import("../tools/alignment/PairwisePage.svelte"),
  "multiple-align": () => import("../tools/alignment/MultiplePage.svelte"),
  blast: () => import("../tools/alignment/BlastPage.svelte"),
  tree: () => import("../tools/alignment/TreePage.svelte"),
  structure: () => import("../tools/proteins/StructurePage.svelte"),
  domains: () => import("../tools/proteins/DomainsPage.svelte"),
  "signal-peptide": () => import("../tools/proteins/SignalPage.svelte"),
  "protein-props": () => import("../tools/proteins/PropertiesPage.svelte"),
  "gene-predict": () => import("../tools/genomes/GenePredictPage.svelte"),
  trna: () => import("../tools/genomes/TrnaPage.svelte"),
  crispr: () => import("../tools/genomes/CrisprPage.svelte"),
  resistance: () => import("../tools/genomes/ResistancePage.svelte"),
  "compare-genomes": () => import("../tools/genomes/CompareGenomesPage.svelte"),
};
