<script lang="ts">
  import type { Handoff } from "../../lib/handoff";
  import SequenceInput, { type InputSummary } from "../sequences/SequenceInput.svelte";
  import { Cancelled, type Runner } from "../sequences/runner";
  import { fmt } from "../sequences/util";
  import { SAMPLE_GENOME } from "./runner";
  import type { SortResult } from "./startsort";

  /**
   * Shared input for the ORF Sorter tools: a genome, and its genes from Prodigal or from a gene file.
   * The same genome and gene file pass from one of these tools to the next.
   */
  let {
    runner,
    action,
    text = $bindable(""),
    name = $bindable(""),
    genes = $bindable(""),
    genesName = $bindable(""),
    result = $bindable(null),
    busy = $bindable(false),
    progress = $bindable(0),
    error = $bindable(""),
  }: {
    runner: Runner;
    /** Text of the main button, for example "Sort genes". */
    action: string;
    text?: string;
    name?: string;
    genes?: string;
    genesName?: string;
    result?: SortResult | null;
    busy?: boolean;
    progress?: number;
    error?: string;
  } = $props();

  let summary = $state<InputSummary | null>(null);
  let source = $state<"prodigal" | "file">("prodigal");
  let table = $state(11);
  let phase = $state("");
  let loadingExample = $state(false);
  let fileInput: HTMLInputElement | undefined = $state();

  const isDna = $derived(!!summary && summary.kind !== "protein" && summary.total > 0);
  const ready = $derived(isDna && (source === "prodigal" || !!genes.trim()));

  $effect(() => {
    if (!text.trim()) result = null;
  });

  function onHandoff(h: Handoff) {
    if (h.extra) {
      genes = h.extra.text;
      genesName = h.extra.name;
      source = "file";
    }
    // Data from another ORF Sorter tool starts at once, so the user sees results straight away.
    queueMicrotask(() => {
      if (h.extra || h.fromTool === "gene-predict") void run();
    });
  }

  async function loadExample() {
    loadingExample = true;
    error = "";
    try {
      const r = await fetch(SAMPLE_GENOME.url);
      if (!r.ok) throw new Error(`The example could not be loaded (${r.status}).`);
      text = await r.text();
      name = SAMPLE_GENOME.name;
      source = "prodigal";
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
    } finally {
      loadingExample = false;
    }
  }

  async function onGeneFile(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const f = input.files?.[0];
    input.value = "";
    if (!f) return;
    genes = await f.text();
    genesName = f.name;
    source = "file";
  }

  export async function run() {
    if (!text.trim()) return;
    busy = true;
    progress = 0;
    error = "";
    phase = "Starting";
    try {
      result = await runner.run<SortResult>("sort", "sort", { text, genes: source === "file" ? genes : "", table }, (f, note) => {
        progress = f;
        if (note) phase = note;
      });
    } catch (e) {
      if (!(e instanceof Cancelled)) error = e instanceof Error ? e.message : String(e);
    } finally {
      busy = false;
    }
  }
</script>

<SequenceInput {runner} accept={["dna"]} bind:text bind:name bind:summary label="Genome" {onHandoff} />
<button type="button" class="btn small ex" disabled={loadingExample || busy} onclick={loadExample}>
  {loadingExample ? "Loading the example…" : `Example genome: M. tuberculosis (${SAMPLE_GENOME.size})`}
</button>

<div class="field">
  <span>Genes</span>
  <div class="seg" role="group" aria-label="Where the genes come from">
    <button type="button" aria-pressed={source === "prodigal"} onclick={() => (source = "prodigal")}>Find them (Prodigal)</button>
    <button type="button" aria-pressed={source === "file"} onclick={() => (source = "file")}>My gene file</button>
  </div>
</div>
{#if source === "file"}
  <div class="genefile">
    <button type="button" class="btn small" onclick={() => fileInput?.click()}>{genes ? "Choose another file" : "Open a gene file"}</button>
    <input bind:this={fileInput} type="file" hidden accept=".gff,.gff3,.gtf,.lst,.txt" onchange={onGeneFile} />
    {#if genes}
      <span class="note">{genesName || "Gene file"} · {fmt(genes.split("\n").length)} lines
        <button type="button" class="linkish" onclick={() => { genes = ""; genesName = ""; }}>Clear</button></span>
    {:else}
      <span class="note">GFF3 from NCBI, Prodigal or GeneMark, or a GeneMark list (.lst).</span>
    {/if}
  </div>
{/if}
<label class="field">
  <span>Genetic code</span>
  <select bind:value={table}>
    <option value={11}>11. Bacteria, archaea and plastids</option>
    <option value={4}>4. Mycoplasma and Spiroplasma</option>
  </select>
</label>
<button type="button" class="btn primary start" disabled={!ready || busy} onclick={() => run()}>{action}</button>
{#if busy && phase}<p class="note" role="status">{phase}…</p>{/if}
<p class="note">
  {#if source === "prodigal"}Prodigal finds the genes on your device. A 4 Mb genome takes about 10 to 20 seconds.{:else}The gene file is read on your device.{/if}
  Nothing is uploaded.
</p>

<style>
  .ex {
    align-self: flex-start;
  }
  .genefile {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
  }
  .linkish {
    background: none;
    border: 0;
    padding: 0 0 0 6px;
    color: var(--std);
    text-decoration: underline;
    font: inherit;
  }
</style>
