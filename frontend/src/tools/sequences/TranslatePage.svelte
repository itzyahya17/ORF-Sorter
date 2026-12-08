<script lang="ts">
  import { onDestroy } from "svelte";
  import { DNAA } from "./examples";
  import { Job } from "./job.svelte";
  import ResultActions from "./ResultActions.svelte";
  import { createRunner } from "./runner";
  import SeqTool from "./SeqTool.svelte";
  import SequenceInput, { type InputSummary } from "./SequenceInput.svelte";
  import { baseName, CODE_OPTIONS, fmt } from "./util";

  type Out = { frames: { frame: string; protein: string; length: number; stops?: number }[]; fasta: string };

  const runner = createRunner();
  const job = new Job<Out>(runner, "main");
  onDestroy(() => runner.destroy());

  let text = $state("");
  let name = $state("");
  let record = $state(0);
  let summary = $state<InputSummary | null>(null);
  let code = $state(1);
  let cds = $state(false);

  $effect(() => {
    const payload = { text, code, cds, record };
    if (!text.trim()) return job.clear();
    job.schedule("translate", payload);
  });

  const res = $derived(job.result);
  const stem = $derived(baseName(name, summary));

  /** Split a protein so stop codons can be marked. */
  function parts(p: string): { t: string; stop: boolean }[] {
    const out: { t: string; stop: boolean }[] = [];
    let cur = "";
    for (const c of p) {
      if (c === "*") {
        if (cur) out.push({ t: cur, stop: false });
        out.push({ t: "*", stop: true });
        cur = "";
      } else cur += c;
    }
    if (cur) out.push({ t: cur, stop: false });
    return out;
  }
</script>

<SeqTool toolId="translate" busy={job.busy} progress={job.progress} error={job.error}>
  {#snippet controls()}
    <SequenceInput {runner} bind:text bind:name bind:record bind:summary pickRecord example={{ name: "Example", text: DNAA }} />
    <label class="field">
      <span>Genetic code</span>
      <select bind:value={code}>
        {#each CODE_OPTIONS as c}<option value={c.id}>{c.label}</option>{/each}
      </select>
    </label>
    <div class="field">
      <span>Read as</span>
      <div class="seg" role="group" aria-label="Read as">
        <button type="button" aria-pressed={!cds} onclick={() => (cds = false)}>All 6 frames</button>
        <button type="button" aria-pressed={cds} onclick={() => (cds = true)}>Coding sequence</button>
      </div>
    </div>
    <p class="note">
      {#if cds}
        Frame +1 only. An alternative start codon at the start becomes M, and the protein ends at the first stop.
      {:else}
        +1 to +3 read the sequence as given. -1 to -3 read the reverse complement. Stops show as *.
      {/if}
    </p>
  {/snippet}

  {#snippet results()}
    {#if !text.trim()}
      <p class="empty">Paste a DNA sequence or load a file to see the translation here.</p>
    {:else if res}
      <div class="frames">
        {#each res.frames as f (f.frame)}
          <div class="panel">
            <h2>
              {f.frame === "CDS" ? "Protein" : `Frame ${f.frame}`}
              <span class="muted">· {fmt(f.length)} aa{f.stops !== undefined ? `, ${fmt(f.stops)} stops` : ""}</span>
            </h2>
            <p class="mono prot">{#each parts(f.protein) as p}{#if p.stop}<mark>*</mark>{:else}{p.t}{/if}{/each}</p>
            {#if f.protein.length < f.length}<p class="note">Showing the first {fmt(f.protein.length)} aa. Download for all of it.</p>{/if}
          </div>
        {/each}
      </div>
      <ResultActions
        toolId="translate"
        outputs={[{ label: "Protein FASTA", filename: `${stem}_${cds ? "protein" : "6frames"}.fasta`, text: () => res.fasta }]}
        open={{ kind: "protein", label: "the protein", name: `${stem}_protein.fasta`, text: () => res.fasta }}
      />
    {/if}
  {/snippet}
</SeqTool>

<style>
  .frames {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .prot {
    max-height: 9.5em;
    overflow: auto;
  }
  mark {
    background: color-mix(in srgb, var(--alt) 30%, transparent);
    color: var(--ink);
    font-weight: 700;
    border-radius: 2px;
  }
</style>
