<script lang="ts">
  import { onDestroy } from "svelte";
  import type { CodonRow, CodonUsage } from "./dna";
  import { GENES_12 } from "./examples";
  import { Job } from "./job.svelte";
  import ResultActions from "./ResultActions.svelte";
  import { createRunner } from "./runner";
  import SeqTool from "./SeqTool.svelte";
  import SequenceInput, { type InputSummary } from "./SequenceInput.svelte";
  import { baseName, CODE_OPTIONS, csv, fmt } from "./util";

  type Show = "perThousand" | "count" | "fraction" | "rscu";

  const runner = createRunner();
  const job = new Job<CodonUsage>(runner, "main");
  onDestroy(() => runner.destroy());

  let text = $state("");
  let name = $state("");
  let summary = $state<InputSummary | null>(null);
  let code = $state(11);
  let show = $state<Show>("perThousand");

  $effect(() => {
    const payload = { text, code };
    if (!text.trim()) return job.clear();
    job.schedule("codons", payload);
  });

  const res = $derived(job.result);
  const stem = $derived(baseName(name, summary));
  const B = ["T", "C", "A", "G"];
  const byCodon = $derived(new Map((res?.rows || []).map((r) => [r.codon, r])));

  const SHOW: { id: Show; label: string }[] = [
    { id: "perThousand", label: "Per 1000" },
    { id: "count", label: "Count" },
    { id: "fraction", label: "Fraction" },
    { id: "rscu", label: "RSCU" },
  ];

  function value(r: CodonRow): string {
    if (show === "count") return fmt(r.count);
    if (show === "perThousand") return r.perThousand.toFixed(1);
    if (show === "fraction") return r.fraction.toFixed(2);
    return r.rscu.toFixed(2);
  }

  const table = () =>
    csv([
      ["codon", "amino_acid", "count", "per_thousand", "fraction", "rscu"],
      ...res!.rows.map((r) => [r.codon, r.aa, r.count, r.perThousand.toFixed(3), r.fraction.toFixed(4), r.rscu.toFixed(4)]),
    ]);
</script>

<SeqTool toolId="codon-usage" busy={job.busy} progress={job.progress} error={job.error}>
  {#snippet controls()}
    <SequenceInput {runner} bind:text bind:name bind:summary label="Coding sequences" example={{ name: "Example", text: GENES_12 }} />
    <label class="field">
      <span>Genetic code</span>
      <select bind:value={code}>
        {#each CODE_OPTIONS as c}<option value={c.id}>{c.label}</option>{/each}
      </select>
    </label>
    <p class="note">Paste one or more coding sequences (for example the genes FASTA from ORF Sorter). Each is read in frame from its first base. The example has 12 genes from M. tuberculosis.</p>
  {/snippet}

  {#snippet results()}
    {#if !text.trim()}
      <p class="empty">Paste coding sequences or load a FASTA file to count codons.</p>
    {:else if res}
      <div class="tiles">
        <div class="tile"><span class="k">Codons</span><span class="v">{fmt(res.totalCodons)}</span></div>
        <div class="tile"><span class="k">Sequences</span><span class="v">{fmt(res.sequences)}</span></div>
        <div class="tile"><span class="k">GC at 3rd position</span><span class="v">{res.totalCodons ? ((res.rows.filter((r) => r.codon[2] === "G" || r.codon[2] === "C").reduce((a, r) => a + r.count, 0) * 100) / res.totalCodons).toFixed(1) : "0"}%</span></div>
      </div>
      {#if res.notMultipleOf3 || res.internalStops || res.skippedCodons}
        <p class="note warn">
          {#if res.notMultipleOf3}{fmt(res.notMultipleOf3)} sequence{res.notMultipleOf3 === 1 ? " is" : "s are"} not a multiple of 3 long. {/if}
          {#if res.internalStops}{fmt(res.internalStops)} stop codon{res.internalStops === 1 ? "" : "s"} inside sequences: check the frame. {/if}
          {#if res.skippedCodons}{fmt(res.skippedCodons)} codon{res.skippedCodons === 1 ? "" : "s"} with N or other codes skipped.{/if}
        </p>
      {/if}

      <div class="panel">
        <div class="head">
          <div class="seg" role="group" aria-label="Show">
            {#each SHOW as s}<button type="button" aria-pressed={show === s.id} onclick={() => (show = s.id)}>{s.label}</button>{/each}
          </div>
          <span class="muted small">Darker cells are used more among codons for the same amino acid.</span>
        </div>
        <div class="scroll-x">
          <table class="grid">
            <thead>
              <tr><th></th>{#each B as b2}<th>{b2}</th>{/each}</tr>
            </thead>
            <tbody>
              {#each B as b1}
                {#each B as b3, k}
                  <tr class:block={k === 0}>
                    {#if k === 0}<th rowspan="4">{b1}</th>{/if}
                    {#each B as b2}
                      {@const r = byCodon.get(b1 + b2 + b3)}
                      {#if r}
                        <td style:--f={r.fraction} class:stop={r.aa === "*"}>
                          <span class="cod">{r.codon}</span>
                          <span class="aa">{r.aa === "*" ? "Stop" : r.aa}</span>
                          <span class="val">{value(r)}</span>
                        </td>
                      {/if}
                    {/each}
                  </tr>
                {/each}
              {/each}
            </tbody>
          </table>
        </div>
        <p class="note">Rows: First and third base. Columns: Second base. RSCU is 1 when all codons for an amino acid are used equally.</p>
      </div>
      <ResultActions toolId="codon-usage" outputs={[{ label: "Table (CSV)", filename: `${stem}_codon_usage.csv`, mime: "text/csv", text: table }]} send={[{ kind: "dna", name: `${stem}.fasta`, label: "same sequence", text: () => text }]} />
    {/if}
  {/snippet}
</SeqTool>

<style>
  .head {
    display: flex;
    gap: 10px;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    margin-bottom: 10px;
  }
  .small {
    font-size: 12px;
  }
  .grid {
    border-collapse: separate;
    border-spacing: 3px;
    width: 100%;
    min-width: 460px;
    font-variant-numeric: tabular-nums;
  }
  .grid th {
    font-size: 13px;
    color: var(--ink2);
    padding: 2px 6px;
  }
  .grid td {
    background: color-mix(in srgb, var(--std) calc(var(--f) * 55%), var(--panel));
    border: 1px solid var(--rule);
    border-radius: 6px;
    padding: 4px 6px;
    font-size: 13px;
    display: table-cell;
    white-space: nowrap;
  }
  .grid td.stop {
    background: color-mix(in srgb, var(--alt) calc(var(--f) * 45%), var(--panel));
  }
  .grid tr.block td,
  .grid tr.block th {
    border-top-width: 1px;
  }
  .cod {
    font-family: ui-monospace, "Cascadia Mono", Consolas, monospace;
    font-weight: 600;
  }
  .aa {
    color: var(--ink2);
    margin: 0 4px;
  }
  .val {
    float: right;
    font-weight: 600;
  }
</style>
