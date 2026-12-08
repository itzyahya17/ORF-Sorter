<script lang="ts">
  import { onDestroy } from "svelte";
  import { Job } from "../sequences/job.svelte";
  import ResultActions from "../sequences/ResultActions.svelte";
  import SeqTool from "../sequences/SeqTool.svelte";
  import SequenceInput, { type InputSummary } from "../sequences/SequenceInput.svelte";
  import { baseName, fmt } from "../sequences/util";
  import { DEFAULT_DNA, DEFAULT_PROTEIN, PROTEIN_MATRICES, type Mode, type PairwiseResult, scoreWorking } from "./align";
  import { HBA_HUMAN, HBB_HUMAN } from "./examples";
  import PairBlocks, { pairRows } from "./PairBlocks.svelte";
  import { createAlignRunner, lineWidth } from "./runner";

  type Out = PairwiseResult & { aId: string; bId: string; aLength: number; bLength: number };

  const runner = createAlignRunner();
  const job = new Job<Out>(runner, "main");
  onDestroy(() => runner.destroy());

  let aText = $state("");
  let aName = $state("");
  let aRecord = $state(0);
  let aSum = $state<InputSummary | null>(null);
  let bText = $state("");
  let bName = $state("");
  let bRecord = $state(0);
  let bSum = $state<InputSummary | null>(null);

  let mode = $state<Mode>("global");
  let endGaps = $state(false);
  let matrix = $state(DEFAULT_PROTEIN.matrix);
  let match = $state(DEFAULT_DNA.match);
  let mismatch = $state(DEFAULT_DNA.mismatch);
  let gapOpen = $state(10);
  let gapExtend = $state(0.5);

  const kind = $derived<"dna" | "protein">(aSum?.kind === "protein" || bSum?.kind === "protein" ? "protein" : "dna");
  const mixed = $derived(!!aSum && !!bSum && (aSum.kind === "protein") !== (bSum.kind === "protein"));
  const matrices = $derived(kind === "protein" ? PROTEIN_MATRICES : ["NUC.4.4", "simple"]);

  // The matrix follows the kind of sequence.
  $effect(() => {
    if (!matrices.includes(matrix)) matrix = kind === "protein" ? DEFAULT_PROTEIN.matrix : DEFAULT_DNA.matrix;
  });

  $effect(() => {
    const payload = {
      a: aText,
      b: bText,
      aRecord,
      bRecord,
      options: { mode, endGaps, matrix, match, mismatch, gapOpen: Math.max(0, gapOpen || 0), gapExtend: Math.max(0, gapExtend || 0) },
    };
    if (!aText.trim() || !bText.trim() || mixed) return job.clear();
    job.schedule("pairwise", payload, 300);
  });

  function example() {
    aText = HBA_HUMAN;
    aName = "Example";
    bText = HBB_HUMAN;
    bName = "Example";
  }

  const res = $derived(job.result);
  const width = lineWidth();
  const rows = $derived(res ? pairRows(res.a, res.markup, res.b, res.aStart, res.bStart, width) : []);
  const pct = (x: number, n: number) => (n ? `${((100 * x) / n).toFixed(1)}%` : "0%");

  function report(r: Out): string {
    const lines = [
      `# Program: BioLoom Pairwise align (${r.mode === "global" ? "global, Needleman-Wunsch" : "local, Smith-Waterman"} with affine gaps)`,
      `# 1: ${r.aId}`,
      `# 2: ${r.bId}`,
      `# Matrix: ${matrix === "simple" ? `match ${match}, mismatch ${mismatch}` : matrix}`,
      `# Gap penalty: ${gapOpen} open, ${gapExtend} extend${r.mode === "global" ? `, end gaps ${endGaps ? "counted" : "free"}` : ""}`,
      `#`,
      `# Length:     ${r.length}`,
      `# Identity:   ${r.identity}/${r.length} (${pct(r.identity, r.length)})`,
      `# Similarity: ${r.similarity}/${r.length} (${pct(r.similarity, r.length)})`,
      `# Gaps:       ${r.gaps}/${r.length} (${pct(r.gaps, r.length)})`,
      `# Score:      ${r.score}`,
      "",
    ];
    const w = Math.max(r.aId.length, r.bId.length, 6);
    for (const row of pairRows(r.a, r.markup, r.b, r.aStart, r.bStart, 50)) {
      lines.push(
        `${r.aId.padEnd(w)} ${String(row.aStart).padStart(6)} ${row.a} ${row.aEnd}`,
        `${"".padEnd(w)} ${"".padStart(6)} ${row.m}`,
        `${r.bId.padEnd(w)} ${String(row.bStart).padStart(6)} ${row.b} ${row.bEnd}`,
        "",
      );
    }
    return lines.join("\n");
  }
</script>

<SeqTool toolId="pairwise-align" busy={job.busy} progress={job.progress} error={job.error} onCancel={() => job.cancel()}>
  {#snippet controls()}
    <div class="top">
      <button type="button" class="btn small" onclick={example}>Example pair</button>
    </div>
    <SequenceInput compact {runner} accept={["dna", "protein"]} bind:text={aText} bind:name={aName} bind:record={aRecord} bind:summary={aSum} pickRecord label="Sequence A" />
    <SequenceInput compact {runner} accept={["dna", "protein"]} bind:text={bText} bind:name={bName} bind:record={bRecord} bind:summary={bSum} pickRecord second label="Sequence B" />

    <div class="field">
      <span>Alignment</span>
      <div class="seg" role="group" aria-label="Alignment">
        <button type="button" aria-pressed={mode === "global"} onclick={() => (mode = "global")}>Global (whole length)</button>
        <button type="button" aria-pressed={mode === "local"} onclick={() => (mode = "local")}>Local (best region)</button>
      </div>
    </div>
    <div class="opts">
      <label class="field">
        <span>Scoring</span>
        <select bind:value={matrix}>
          {#each matrices as m}<option value={m}>{m === "simple" ? "Match and mismatch" : m === "NUC.4.4" ? "NUC.4.4 (EDNAFULL)" : m}</option>{/each}
        </select>
      </label>
      {#if matrix === "simple"}
        <label class="field"><span>Match</span><input type="number" step="1" bind:value={match} /></label>
        <label class="field"><span>Mismatch</span><input type="number" step="1" bind:value={mismatch} /></label>
      {/if}
      <label class="field"><span>Gap open</span><input type="number" min="0" step="0.5" bind:value={gapOpen} /></label>
      <label class="field"><span>Gap extend</span><input type="number" min="0" step="0.1" bind:value={gapExtend} /></label>
    </div>
    {#if mode === "global"}
      <label class="check"><input type="checkbox" bind:checked={endGaps} /> Count gaps at the ends</label>
    {/if}
    <p class="note">Defaults match EMBOSS needle and water: {kind === "protein" ? "BLOSUM62" : "NUC.4.4"}, gap open 10, extend 0.5.</p>
  {/snippet}

  {#snippet results()}
    {#if mixed}
      <p class="empty">One sequence is DNA and the other is protein. Translate the DNA first, or use BLAST (blastx).</p>
    {:else if !aText.trim() || !bText.trim()}
      <p class="empty">Add two sequences to align them. Try the example pair: human hemoglobin alpha and beta.</p>
    {:else if res}
      <div class="tiles">
        <div class="tile"><span class="k">Score</span><span class="v">{res.score}</span></div>
        <div class="tile"><span class="k">Identity</span><span class="v">{pct(res.identity, res.length)}</span><span class="muted">{res.identity} of {res.length}</span></div>
        <div class="tile"><span class="k">Similarity</span><span class="v">{pct(res.similarity, res.length)}</span><span class="muted">{res.similarity} of {res.length}</span></div>
        <div class="tile"><span class="k">Gaps</span><span class="v">{pct(res.gaps, res.length)}</span><span class="muted">{res.gaps} of {res.length}</span></div>
      </div>
      {#if res.length === 0}
        <p class="empty">No similar region found.</p>
      {:else}
        <p class="note">
          {res.aId}: {res.aStart.toLocaleString("en-US")} to {res.aEnd.toLocaleString("en-US")} of {res.aLength.toLocaleString("en-US")}.
          {res.bId}: {res.bStart.toLocaleString("en-US")} to {res.bEnd.toLocaleString("en-US")} of {res.bLength.toLocaleString("en-US")}.
          <span class="muted">| same, : similar, . different.</span>
        </p>
        <PairBlocks {rows} aName={res.aId} bName={res.bId} />
        {@const sw = scoreWorking(res.a, res.b, { mode: res.mode, endGaps, matrix, match, mismatch, gapOpen: Math.max(0, gapOpen || 0), gapExtend: Math.max(0, gapExtend || 0) })}
        {#if Math.abs(sw.total - res.score) < 1e-6}
          <details class="work">
            <summary>Show the working</summary>
            <p>
              Score = sum of pair scores − gap costs<br />
              = {sw.pairSum} ({fmt(sw.pairs)} pairs from {matrix === "simple" ? `match ${match}, mismatch ${mismatch}` : matrix}, {fmt(sw.identical)} of them identical)
              − {fmt(sw.opens)} gaps opened × {gapOpen} − {fmt(sw.extends)} gap extensions × {gapExtend}<br />
              = <strong>{sw.total}</strong>{#if sw.freeEnds}. {fmt(sw.freeEnds)} gap positions at the ends cost nothing (end gaps free).{/if}
            </p>
            <p>The first columns:</p>
            <div class="cols">
              {#each sw.columns as c}
                <span class="col"><b>{c.a}<br />{c.b}</b><i>{c.what === "free" ? "0" : c.score > 0 ? `+${c.score}` : `${c.score}`}</i></span>
              {/each}
            </div>
            <p class="note">A gap costs {gapOpen} for its first position and {gapExtend} for each one after it (affine gaps, as in EMBOSS needle and water).</p>
          </details>
        {/if}
        <ResultActions
          toolId="pairwise-align"
          outputs={[
            { label: "Alignment report", filename: `${baseName(aName, aSum)}_vs_${baseName(bName, bSum)}_${res.mode}.txt`, text: () => report(res) },
            { label: "Aligned FASTA", filename: `${baseName(aName, aSum)}_vs_${baseName(bName, bSum)}_${res.mode}.fasta`, text: () => `>${res.aId}\n${res.a}\n>${res.bId}\n${res.b}\n` },
          ]}
          send={[
            { kind: "alignment", name: `${baseName(aName, aSum)}_vs_${baseName(bName, bSum)}.fasta`, label: "the aligned pair", text: () => `>${res.aId}\n${res.a}\n>${res.bId}\n${res.b}\n` },
            { kind: aSum?.kind === "protein" ? "protein" : "dna", name: aName || "Sequence A", label: "both sequences", text: () => aText, second: () => ({ name: bName || "Sequence B", text: bText }) },
          ]}
        />
      {/if}
    {/if}
  {/snippet}
</SeqTool>

<style>
  .work {
    font-size: 14px;
  }
  .work summary {
    cursor: pointer;
    font-weight: 600;
  }
  .work p {
    margin: 6px 0;
  }
  .cols {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
  }
  .col {
    display: inline-flex;
    flex-direction: column;
    align-items: center;
    min-width: 30px;
    padding: 3px;
    border: 1px solid var(--rule);
    border-radius: 6px;
    font-family: var(--mono, ui-monospace, Consolas, monospace);
    font-size: 12.5px;
    line-height: 1.25;
  }
  .col i {
    font-style: normal;
    font-weight: 700;
    color: var(--ink2);
  }
  .top {
    display: flex;
    justify-content: flex-end;
    margin-bottom: -6px;
  }
</style>
