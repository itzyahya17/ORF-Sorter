<script lang="ts">
  import { onDestroy } from "svelte";
  import SeqTool from "../sequences/SeqTool.svelte";
  import { fillTable, MAX_LEARN, scorer, traceback, type LearnMode } from "./dp";

  const MATS = ["BLOSUM62", "BLOSUM45", "BLOSUM80", "PAM30", "PAM70", "PAM250"];

  let aIn = $state("GATTACA");
  let bIn = $state("GCATGCT");
  let mode = $state<LearnMode>("global");
  let match = $state(1);
  let mismatch = $state(-1);
  let gap = $state(2);
  let matrix = $state("BLOSUM62");
  let step = $state(0);
  let playing = $state(false);
  let arrows = $state(true);

  const clean = (s: string) => s.toUpperCase().replace(/[^A-Z]/g, "").slice(0, MAX_LEARN);
  const a = $derived(clean(aIn));
  const b = $derived(clean(bIn));
  const protein = $derived(/[EFIJLOPQZ]/.test(a + b));
  const pair = $derived(protein ? scorer(matrix, 1, -1) : scorer("simple", match, mismatch));
  const table = $derived(a && b ? fillTable(a, b, mode, Math.max(0, gap || 0), pair) : null);
  const total = $derived(table?.order.length || 0);
  const done = $derived(step >= total);
  const tb = $derived(table && done ? traceback(table) : null);
  const onPath = $derived(new Set(tb?.path.map(([i, j]) => `${i},${j}`) || []));
  const current = $derived(table && !done && step > 0 ? table.order[step - 1] : null);
  const filled = (i: number, j: number) => i === 0 || j === 0 || (table ? (i - 1) * table.b.length + j <= step : false);

  // A new input starts the table again.
  $effect(() => {
    void a;
    void b;
    void mode;
    void gap;
    void pair;
    step = 0;
    playing = false;
  });

  let timer: ReturnType<typeof setInterval> | undefined;
  $effect(() => {
    clearInterval(timer);
    if (!playing) return;
    timer = setInterval(() => {
      if (step >= total) playing = false;
      else step++;
    }, 450);
    return () => clearInterval(timer);
  });
  onDestroy(() => clearInterval(timer));

  const cur = $derived(current && table ? table.cells[current[0]][current[1]] : null);
  const n = (x: number | null) => (x === null ? "" : x < 0 ? `(${x})` : String(x));
  const arrowOf = (i: number, j: number) => {
    if (!table) return "";
    const f = table.cells[i][j].from;
    return (f.diag ? "↖" : "") + (f.up ? "↑" : "") + (f.left ? "←" : "");
  };
  const isSource = (i: number, j: number) => current && ((i === current[0] - 1 && j === current[1] - 1) || (i === current[0] - 1 && j === current[1]) || (i === current[0] && j === current[1] - 1));
</script>

<SeqTool toolId="align-algorithms">
  {#snippet controls()}
    <label class="field">
      <span>Sequence 1 (down the side, up to {MAX_LEARN} letters)</span>
      <input type="text" bind:value={aIn} spellcheck="false" autocomplete="off" />
    </label>
    <label class="field">
      <span>Sequence 2 (across the top)</span>
      <input type="text" bind:value={bIn} spellcheck="false" autocomplete="off" />
    </label>
    <div class="field">
      <span>Method</span>
      <div class="seg" role="group" aria-label="Method">
        <button type="button" aria-pressed={mode === "global"} onclick={() => (mode = "global")}>Global (Needleman-Wunsch)</button>
        <button type="button" aria-pressed={mode === "local"} onclick={() => (mode = "local")}>Local (Smith-Waterman)</button>
      </div>
    </div>
    <div class="opts">
      {#if protein}
        <label class="field">
          <span>Matrix</span>
          <select bind:value={matrix}>{#each MATS as x}<option value={x}>{x}</option>{/each}</select>
        </label>
      {:else}
        <label class="field"><span>Match</span><input type="number" bind:value={match} /></label>
        <label class="field"><span>Mismatch</span><input type="number" bind:value={mismatch} /></label>
      {/if}
      <label class="field"><span>Gap penalty</span><input type="number" min="0" bind:value={gap} /></label>
    </div>
    <div class="buttons">
      <button type="button" class="btn small primary" disabled={!table || done} onclick={() => (step += 1)}>Next cell</button>
      <button type="button" class="btn small" disabled={!table || done} onclick={() => (playing = !playing)}>{playing ? "Pause" : "Play"}</button>
      <button type="button" class="btn small" disabled={!table || done} onclick={() => ((step = total), (playing = false))}>Fill all</button>
      <button type="button" class="btn small" disabled={!table || step === 0} onclick={() => ((step = 0), (playing = false))}>Start again</button>
    </div>
    <label class="check"><input type="checkbox" bind:checked={arrows} /> Show arrows</label>
    <div class="panel learn">
      {#if mode === "global"}
        <p><strong>Global</strong> aligns the whole of both sequences. The first row and column hold the cost of starting with a gap. The score is in the bottom right cell.</p>
      {:else}
        <p><strong>Local</strong> finds the best matching part. No cell goes below 0, and the score is the highest cell anywhere.</p>
      {/if}
      <p>Each cell takes the best of three moves: From the diagonal (pair the two letters), from above or from the left (a gap). The arrows remember which move won; following them back gives the alignment.</p>
      <p class="note">The Pairwise align tool uses the same method with separate gap open and extend penalties (Gotoh), like EMBOSS needle and water.</p>
    </div>
  {/snippet}

  {#snippet results()}
    {#if !table}
      <p class="empty">Type two short sequences to fill the scoring table step by step.</p>
    {:else}
      <div class="panel" aria-live="polite">
        {#if cur && current}
          {@const [i, j] = current}
          <p class="work">
            Cell for <strong>{table.a[i - 1]}</strong> (row {i}) and <strong>{table.b[j - 1]}</strong> (column {j}):<br />
            Diagonal: {table.cells[i - 1][j - 1].score} + score({table.a[i - 1]}, {table.b[j - 1]}) = {table.cells[i - 1][j - 1].score} + {n(cur.pair)} = <strong>{cur.diag}</strong><br />
            From above: {table.cells[i - 1][j].score} − {table.gap} = <strong>{cur.up}</strong><br />
            From the left: {table.cells[i][j - 1].score} − {table.gap} = <strong>{cur.left}</strong><br />
            Best{mode === "local" ? " (and at least 0)" : ""}: <strong>{cur.score}</strong>
          </p>
        {:else if done && tb}
          <p class="work">
            Done. {mode === "global" ? "Score in the bottom right cell" : "Highest cell"}: <strong>{tb.score}</strong>. Follow the arrows back (highlighted) to read the alignment:
          </p>
          <pre class="mono aln">{tb.topA}
{tb.mid}
{tb.bottomB}</pre>
          <p class="note">| same letter, : positive score, . negative score, - gap. Where two arrows tie, more than one best alignment exists; this one prefers the diagonal.</p>
        {:else}
          <p class="work">Row 0 and column 0 are filled: {mode === "global" ? `Each step along them is one more gap, so −${table.gap} each time` : "A local alignment may start anywhere, so they are all 0"}. Press Next cell or Play.</p>
        {/if}
        <p class="note">Cell {Math.min(step, total)} of {total}.</p>
      </div>
      <div class="panel">
        <div class="scroll-x">
          <table class="dp">
            <thead>
              <tr>
                <th></th><th></th>
                {#each table.b as c}<th>{c}</th>{/each}
              </tr>
            </thead>
            <tbody>
              {#each table.cells as row, i}
                <tr>
                  <th>{i ? table.a[i - 1] : ""}</th>
                  {#each row as cell, j}
                    <td
                      class:cur={current && current[0] === i && current[1] === j}
                      class:src={isSource(i, j)}
                      class:path={onPath.has(`${i},${j}`)}
                    >
                      {#if filled(i, j)}
                        {#if arrows && (i || j)}<span class="arr" aria-hidden="true">{arrowOf(i, j)}</span>{/if}
                        <span class="v">{cell.score}</span>
                      {/if}
                    </td>
                  {/each}
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
      </div>
    {/if}
  {/snippet}
</SeqTool>

<style>
  .buttons {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
  }
  .learn p {
    margin: 0 0 6px;
    font-size: 14px;
  }
  .work {
    margin: 0 0 6px;
    font-size: 14.5px;
    line-height: 1.6;
  }
  .aln {
    font-family: ui-monospace, Consolas, "Cascadia Mono", monospace;
    font-weight: 400;
    white-space: pre;
    font-size: 15px;
    margin: 4px 0 6px;
  }
  .dp {
    border-collapse: collapse;
    font-variant-numeric: tabular-nums;
    font-size: 13px;
  }
  .dp th {
    color: var(--ink2);
    font-weight: 650;
    padding: 2px 6px;
    font-family: ui-monospace, Consolas, monospace;
  }
  .dp td {
    border: 1px solid var(--rule);
    width: 40px;
    min-width: 40px;
    height: 34px;
    text-align: right;
    vertical-align: bottom;
    padding: 1px 4px;
    position: relative;
  }
  .dp .arr {
    position: absolute;
    left: 2px;
    top: 0;
    font-size: 10px;
    color: var(--ink2);
    letter-spacing: -1px;
  }
  .dp td.src {
    background: color-mix(in srgb, #d98e0f 22%, transparent);
  }
  .dp td.cur {
    background: color-mix(in srgb, #0e7c74 30%, transparent);
    outline: 2px solid #0e7c74;
    outline-offset: -2px;
  }
  .dp td.path {
    background: color-mix(in srgb, #0e7c74 22%, transparent);
    font-weight: 700;
  }
</style>
