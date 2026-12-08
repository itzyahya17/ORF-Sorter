<script lang="ts">
  import { onDestroy } from "svelte";
  import { svgToPng } from "../alignment/treedraw";
  import ResultActions from "../sequences/ResultActions.svelte";
  import SeqTool from "../sequences/SeqTool.svelte";
  import { fmt } from "../sequences/util";
  import type { Feature } from "./features";
  import GenesInput from "./GenesInput.svelte";
  import GenomeMap, { MAP_PRINT } from "./GenomeMap.svelte";
  import { bp, genomeMapSvg, START_COLORS, type View } from "./map";
  import { genomeItem, proteinItem } from "./orfshare";
  import { createGenomeRunner } from "./runner";
  import { START_GROUPS, type SortResult } from "./startsort";

  const runner = createGenomeRunner();
  onDestroy(() => runner.destroy());

  let text = $state("");
  let name = $state("");
  let result = $state.raw<SortResult | null>(null);
  let busy = $state(false);
  let progress = $state(0);
  let phase = $state("");
  let error = $state("");

  let selected = $state.raw<Feature | null>(null);
  let seq = $state("");
  let view = $state<View>({ from: 1, to: 1 });
  let only = $state<"all" | "alt">("all");

  const LANES = ["sfwd", "srev"];
  const stem = $derived((name || "genome").replace(/\.[^.]+$/, "").replace(/[^\w.-]+/g, "_").slice(0, 60));
  const features = $derived<Feature[]>(
    (result?.genes ?? [])
      .filter((g) => only === "all" || g.group === "GTG" || g.group === "TTG" || g.group === "Other")
      .map((g) => ({ seqid: g.seqid, start: g.start, end: g.end, strand: g.strand, kind: "cds", label: g.name || g.id, source: "", attrs: { ID: g.id, group: g.group } })),
  );
  const gene = $derived(selected ? result?.genes.find((g) => g.id === selected!.attrs.ID && g.seqid === selected!.seqid) : undefined);

  const exportMap = () => genomeMapSvg({ features: features.filter((f) => f.seqid === seq), view, width: 1200, lanes: LANES, colors: MAP_PRINT, caption: `${seq}: ${bp(view.from)} to ${bp(view.to)}. Genes coloured by start codon.` });

  const send = $derived(
    result
      ? [
          ...(gene?.protein ? [proteinItem(`${gene.id}.faa`, `${gene.id} protein`, () => `>${gene!.id}\n${gene!.protein}\n`)] : []),
          genomeItem(stem, () => text, result),
        ]
      : [],
  );
</script>

<SeqTool toolId="genome-map" {busy} {progress} note={phase} {error} onCancel={() => { runner.cancel(); busy = false; }}>
  {#snippet controls()}
    <GenesInput {runner} action="Draw the map" bind:text bind:name bind:result bind:busy bind:progress bind:phase bind:error />
  {/snippet}

  {#snippet results()}
    {#if !result}
      {#if !busy}<p class="empty">Open a genome on the left, or try the example, then press Draw the map. Genes are drawn along the genome, coloured by start codon.</p>{/if}
    {:else}
      <div class="panel">
        <div class="head">
          <h2>{fmt(features.length)} genes on {fmt(result.names.length)} {result.names.length === 1 ? "sequence" : "sequences"}</h2>
          <div class="seg" role="group" aria-label="Genes shown">
            <button type="button" aria-pressed={only === "all"} onclick={() => (only = "all")}>All genes</button>
            <button type="button" aria-pressed={only === "alt"} onclick={() => (only = "alt")}>Alternative starts only</button>
          </div>
        </div>
        <GenomeMap names={result.names} lengths={result.lengths} {features} lanes={LANES} bind:selected bind:seq bind:view />
        <ul class="key">
          {#each START_GROUPS as s}<li><i style:background={START_COLORS[s]}></i>{s}</li>{/each}
          <li><i style:background={START_COLORS.Unknown}></i>Start not known (runs off an end)</li>
        </ul>
      </div>
      {#if gene}
        <div class="panel">
          <h2>{gene.id}{gene.name ? ` (${gene.name})` : ""}</h2>
          <p class="note">{gene.product || "No product name"} · {gene.seqid}:{fmt(gene.start)}-{fmt(gene.end)} ({gene.strand}) · {fmt(gene.length)} bp · starts with {gene.startCodon || "an unknown codon"}, ends with {gene.stopCodon}</p>
        </div>
      {:else}
        <p class="note">Tap a gene for its details. Drag to move, scroll or pinch to zoom.</p>
      {/if}
      <ResultActions
        toolId="genome-map"
        outputs={[
          { label: "Map picture (SVG)", filename: `${stem}_start_map.svg`, mime: "image/svg+xml", text: () => exportMap().svg },
          { label: "Map picture (PNG)", filename: `${stem}_start_map.png`, mime: "image/png", text: () => { const p = exportMap(); return svgToPng(p.svg, 1200, p.height); } },
        ]}
        {send}
      />
    {/if}
  {/snippet}
</SeqTool>

<style>
  .head {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    justify-content: space-between;
    align-items: center;
    margin-bottom: 8px;
  }
  .head h2 {
    margin: 0;
  }
  .key {
    list-style: none;
    margin: 8px 0 0;
    padding: 0;
    display: flex;
    flex-wrap: wrap;
    gap: 6px 16px;
    font-size: 12.5px;
    color: var(--ink2);
  }
  .key i {
    display: inline-block;
    width: 12px;
    height: 10px;
    border-radius: 2px;
    margin-right: 6px;
    vertical-align: -1px;
  }
</style>
