<script lang="ts">
  import { onDestroy } from "svelte";
  import type { SetStats } from "./dna";
  import { DNAA, PROTEIN_EXAMPLE } from "./examples";
  import { Job } from "./job.svelte";
  import ResultActions from "./ResultActions.svelte";
  import { createRunner } from "./runner";
  import SeqTool from "./SeqTool.svelte";
  import SequenceInput, { type InputSummary } from "./SequenceInput.svelte";
  import { baseName, csv, fmt, PAGE } from "./util";

  const runner = createRunner();
  const job = new Job<SetStats>(runner, "main");
  onDestroy(() => runner.destroy());

  let text = $state("");
  let name = $state("");
  let summary = $state<InputSummary | null>(null);
  let page = $state(0);

  $effect(() => {
    const payload = { text };
    if (!text.trim()) return job.clear();
    job.schedule("stats", payload);
  });

  const res = $derived(job.result);
  const stem = $derived(baseName(name, summary));
  const protein = $derived(res?.kind === "protein");
  const unit = $derived(protein ? "aa" : "bp");
  $effect(() => {
    void res;
    page = 0;
  });

  const NUC = ["A", "C", "G", "T", "U"];
  const comp = $derived.by(() => {
    if (!res || !res.total) return [];
    const entries = Object.entries(res.counts).filter(([, n]) => n > 0);
    if (protein) entries.sort((a, b) => a[0].localeCompare(b[0]));
    else entries.sort((a, b) => (NUC.indexOf(a[0]) + 1 || 99) - (NUC.indexOf(b[0]) + 1 || 99) || a[0].localeCompare(b[0]));
    const max = Math.max(...entries.map(([, n]) => n));
    return entries.map(([k, n]) => ({ k, n, f: n / res.total, w: n / max }));
  });

  function mass(d: number | null) {
    if (d === null) return "Not known";
    return d >= 1e6 ? `${(d / 1e6).toFixed(3)} MDa` : d >= 1e3 ? `${(d / 1e3).toFixed(2)} kDa` : `${d.toFixed(1)} Da`;
  }

  const one = $derived(res?.records === 1 ? res.perRecord[0] : null);

  const table = () =>
    csv([
      ["sequence", "length", ...(protein ? [] : ["gc_percent"]), "mass_da"],
      ...res!.perRecord.map((r) => [r.id, r.length, ...(protein ? [] : [(r.gc * 100).toFixed(3)]), r.mw === null ? "" : r.mw.toFixed(2)]),
    ]);
  const compCsv = () => csv([["letter", "count", "percent"], ...comp.map((c) => [c.k, c.n, (c.f * 100).toFixed(3)])]);
</script>

<SeqTool toolId="sequence-stats" busy={job.busy} progress={job.progress} error={job.error}>
  {#snippet controls()}
    <SequenceInput {runner} accept={["dna", "protein"]} bind:text bind:name bind:summary example={{ name: "Example", text: DNAA }} />
    <button type="button" class="btn small start" onclick={() => ((text = PROTEIN_EXAMPLE), (name = "Example"))}>Protein example</button>
    <p class="note">DNA, RNA or protein, one sequence or many. For many sequences (contigs, for example) you also get N50 and the length range.</p>
  {/snippet}

  {#snippet results()}
    {#if !text.trim()}
      <p class="empty">Paste a sequence or load a file to see its length, composition and mass.</p>
    {:else if res && res.total}
      <div class="tiles">
        {#if res.records > 1}
          <div class="tile"><span class="k">Sequences</span><span class="v">{fmt(res.records)}</span></div>
          <div class="tile"><span class="k">Total length</span><span class="v">{fmt(res.total)} {unit}</span></div>
          <div class="tile"><span class="k">Shortest</span><span class="v">{fmt(res.min)} {unit}</span></div>
          <div class="tile"><span class="k">Longest</span><span class="v">{fmt(res.max)} {unit}</span></div>
          <div class="tile"><span class="k">Mean</span><span class="v">{fmt(Math.round(res.mean))} {unit}</span></div>
          <div class="tile"><span class="k">N50</span><span class="v">{fmt(res.n50)} {unit}</span></div>
          <div class="tile"><span class="k">L50</span><span class="v">{fmt(res.l50)}</span></div>
        {:else}
          <div class="tile"><span class="k">Length</span><span class="v">{fmt(res.total)} {unit}</span></div>
        {/if}
        {#if !protein}
          <div class="tile"><span class="k">GC</span><span class="v">{(res.gc * 100).toFixed(2)}%</span></div>
        {/if}
        {#if one}
          <div class="tile"><span class="k">{protein ? "Mass" : "Mass (single strand)"}</span><span class="v">{mass(one.mw)}</span></div>
        {/if}
      </div>

      <div class="panel">
        <h2>Composition</h2>
        <div class="bars" class:wide={protein}>
          {#each comp as c}
            <div class="bar-row">
              <span class="letter">{c.k}</span>
              <span class="track"><span class="fill" class:odd={!protein && !NUC.includes(c.k)} style:width={`${c.w * 100}%`}></span></span>
              <span class="num">{fmt(c.n)}</span>
              <span class="num pct">{(c.f * 100).toFixed(1)}%</span>
            </div>
          {/each}
        </div>
        {#if one && one.mw === null}
          <p class="note">Mass needs plain letters only ({protein ? "the 20 amino acids plus U and O" : "A, C, G and T"}).</p>
        {:else if one}
          <p class="note">Average mass{protein ? " of the unmodified chain" : ""}, the same as Biopython's molecular_weight.</p>
        {/if}
      </div>

      {#if res.records > 1}
        {@const pages = Math.ceil(res.perRecord.length / PAGE)}
        <div class="panel tablewrap">
          <div class="scroll-x">
            <table class="data">
              <thead><tr><th>Sequence</th><th class="num">Length</th>{#if !protein}<th class="num">GC</th>{/if}<th class="num">Mass</th></tr></thead>
              <tbody>
                {#each res.perRecord.slice(page * PAGE, page * PAGE + PAGE) as r}
                  <tr>
                    <td>{r.id}</td>
                    <td class="num">{fmt(r.length)} {unit}</td>
                    {#if !protein}<td class="num">{(r.gc * 100).toFixed(2)}%</td>{/if}
                    <td class="num">{mass(r.mw)}</td>
                  </tr>
                {/each}
              </tbody>
            </table>
          </div>
          {#if pages > 1}
            <div class="pager">
              <button type="button" class="btn small" disabled={page === 0} onclick={() => (page -= 1)}>Previous</button>
              <span>Page {page + 1} of {fmt(pages)}</span>
              <button type="button" class="btn small" disabled={page >= pages - 1} onclick={() => (page += 1)}>Next</button>
            </div>
          {/if}
        </div>
      {/if}

      <ResultActions
        toolId="sequence-stats"
        outputs={[
          { label: "Per sequence (CSV)", filename: `${stem}_stats.csv`, mime: "text/csv", text: table },
          { label: "Composition (CSV)", filename: `${stem}_composition.csv`, mime: "text/csv", text: compCsv },
        ]}
        send={[{ kind: summary?.kind === "protein" ? "protein" : "dna", name: `${stem}.fasta`, label: "same sequence", text: () => text }]}
      />
    {/if}
  {/snippet}
</SeqTool>

<style>
  .bars {
    display: grid;
    gap: 4px;
  }
  .bars.wide {
    grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
    column-gap: 20px;
  }
  .bar-row {
    display: grid;
    grid-template-columns: 22px 1fr 76px 52px;
    gap: 8px;
    align-items: center;
    font-size: 13px;
    font-variant-numeric: tabular-nums;
  }
  .letter {
    font-family: ui-monospace, "Cascadia Mono", Consolas, monospace;
    font-weight: 700;
  }
  .track {
    height: 10px;
    background: var(--rule);
    border-radius: 5px;
    overflow: hidden;
  }
  .fill {
    display: block;
    height: 100%;
    background: var(--std);
  }
  .fill.odd {
    background: var(--alt);
  }
  .num {
    text-align: right;
  }
  .pct {
    color: var(--ink2);
  }
  .tablewrap {
    padding: 0;
    overflow: hidden;
  }
  .pager {
    display: flex;
    gap: 10px;
    align-items: center;
    justify-content: center;
    padding: 10px;
    font-size: 13px;
  }
</style>
