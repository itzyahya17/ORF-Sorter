import type { Component } from "svelte";

/** Lazy page loaders. A ready tool adds one line here; the shell does not change. */
export const toolPages: Record<string, () => Promise<{ default: Component }>> = {
  "orf-sorter": () => import("../tools/orf-sorter/OrfSorterPage.svelte"),
  search: () => import("../tools/search/SearchPage.svelte"),
};
