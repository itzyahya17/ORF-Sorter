<script lang="ts">
  import { onDestroy } from "svelte";
  import { DNAA } from "./examples";
  import { Job } from "./job.svelte";
  import ResultActions from "./ResultActions.svelte";
  import { createRunner } from "./runner";
  import SeqTool from "./SeqTool.svelte";
  import SequenceInput, { type InputSummary } from "./SequenceInput.svelte";
  import { baseName } from "./util";

  type Out = { fasta: string; preview: string; total: number; records: number };

  const runner = createRunner();
  const job = new Job<Out>(runner, "main");
  onDestroy(() => runner.destroy());

  let text = $state("");
  let name = $state("");
  let summary = $state<InputSummary | null>(null);
  let mode = $state<"rc" | "r" | "c">("rc");
  let rna = $state(false);

  const MODES = [
    { id: "rc", label: "Reverse complement" },
    { id: "r", label: "Reverse" },
    { id: "c", label: "Complement" },
  ] as const;

  $effect(() => {
    const payload = { text, mode, rna };
    if (!text.trim()) return job.clear();
    job.schedule("revcomp", payload);
  });

  const suffix = $derived(mode === "rc" ? "revcomp" : mode === "r" ? "reverse" : "complement");
  const res = $derived(job.result);
</script>

<SeqTool toolId="reverse-complement" busy={job.busy} progress={job.progress} error={job.error}>
  {#snippet controls()}
    <SequenceInput {runner} bind:text bind:name bind:summary example={{ name: "Example", text: DNAA }} />
    <div class="field">
      <span>Output</span>
      <div class="seg" role="group" aria-label="Output">
        {#each MODES as m}
          <button type="button" aria-pressed={mode === m.id} onclick={() => (mode = m.id)}>{m.label}</button>
        {/each}
      </div>
    </div>
    <label class="check"><input type="checkbox" bind:checked={rna} /> Write RNA (U instead of T)</label>
    <p class="note">IUPAC codes are complemented too (R and Y, K and M, B and V, D and H).</p>
  {/snippet}

  {#snippet results()}
    {#if !text.trim()}
      <p class="empty">Paste a DNA sequence or load a file to see the result here.</p>
    {:else if res}
      <div class="panel">
        <h2>
          {MODES.find((m) => m.id === mode)?.label}
          <span class="muted">· {res.total.toLocaleString("en-US")} {rna ? "nt" : "bp"}{res.records > 1 ? ` in ${res.records} sequences` : ""}</span>
        </h2>
        <pre class="mono out">{res.preview}</pre>
        {#if res.preview.length < (res.records > 1 ? res.fasta.length : res.total)}
          <p class="note">Showing the start of the result. Download or save it for the full sequence.</p>
        {/if}
      </div>
      <ResultActions
        toolId="reverse-complement"
        outputs={[{ label: "FASTA", filename: `${baseName(name, summary)}_${suffix}.fasta`, text: () => res.fasta }]}
        open={{ kind: "dna", label: "the result", name: `${baseName(name, summary)}_${suffix}.fasta`, text: () => res.fasta }}
      />
    {/if}
  {/snippet}
</SeqTool>

<style>
  .out {
    max-height: 60vh;
    overflow: auto;
  }
</style>
