<script lang="ts">
  import type { Snippet } from "svelte";
  import { getTool } from "../../lib/tools";

  let {
    toolId,
    controls,
    results,
    busy = false,
    progress = -1,
    note = "",
    error = "",
    onCancel,
  }: {
    toolId: string;
    controls: Snippet;
    results: Snippet;
    busy?: boolean;
    /** 0 to 1, or below 0 when the time left is not known (a job at a web service, for example). */
    progress?: number;
    /** What the job is doing now, shown next to the bar. */
    note?: string;
    error?: string;
    onCancel?: () => void;
  } = $props();

  const tool = $derived(getTool(toolId));
  // Show the bar only for jobs that take a moment, so quick ones do not flicker.
  let showBar = $state(false);
  $effect(() => {
    if (!busy) {
      showBar = false;
      return;
    }
    const t = setTimeout(() => (showBar = true), 250);
    return () => clearTimeout(t);
  });

  // Workers report progress in steps (Prodigal, for example, says nothing for a while between steps).
  // The bar moves smoothly to each reported value, then creeps a little towards the next step so it
  // never looks stuck, but never goes more than 10 points past what the job last reported.
  const known = $derived(progress >= 0);
  let shown = $state(0);
  $effect(() => {
    if (!busy) {
      shown = 0;
      return;
    }
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const target = Math.min(1, Math.max(0, progress));
      if (shown < target) shown = Math.min(target, shown + Math.max(0.004, (target - shown) * 8 * dt));
      else {
        const cap = Math.min(0.97, target + 0.1);
        if (shown < cap) shown += (cap - shown) * 0.12 * dt;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  });
  const pct = $derived(Math.floor(shown * 100));
</script>

<div class="seqtool">
  <section class="controls" aria-label="Input and options">
    <header>
      {#if tool}<img src={tool.icon} width="34" height="34" alt="" />{/if}
      <div>
        <h1>{tool?.name}</h1>
        <p>{tool?.blurb}</p>
        {#if tool?.like?.length}
          <p class="like">
            Like:
            {#each tool.like as l, i}<a href={l.url} target="_blank" rel="noopener">{l.name}</a>{i < tool.like.length - 1 ? ", " : ""}{/each}
          </p>
        {/if}
      </div>
    </header>
    {@render controls()}
  </section>

  <section class="results" aria-label="Results" aria-busy={busy}>
    {#if showBar}
      <div class="progress" role="progressbar" aria-label={note || "Working"} aria-valuemin="0" aria-valuemax="100" aria-valuenow={known ? pct : undefined}>
        <div class="ptop">
          <span class="spin" aria-hidden="true"></span>
          <span class="ptext">{note || "Working"}…</span>
          {#if known}<span class="pct">{pct}%</span>{/if}
          {#if onCancel}<button type="button" class="btn small" onclick={onCancel}>Cancel</button>{/if}
        </div>
        <div class="bar" class:unknown={!known}><span style:width={known ? `${Math.max(2, shown * 100)}%` : undefined}></span></div>
      </div>
    {/if}
    {#if error}<p class="error" role="alert">{error}</p>{/if}
    {@render results()}
  </section>
</div>

<style>
  .seqtool {
    display: grid;
    grid-template-columns: minmax(300px, 380px) minmax(0, 1fr);
    gap: 18px;
    height: 100%;
    min-height: 0;
  }
  .controls,
  .results {
    min-height: 0;
    overflow: auto;
    display: flex;
    flex-direction: column;
    gap: 14px;
    padding: 2px;
    /* Hidden labels (sr-only) are placed inside the column, so they never stretch the page. */
    position: relative;
  }
  .controls > :global(*),
  .results > :global(*) {
    flex-shrink: 0;
  }
  header {
    display: flex;
    gap: 10px;
    align-items: flex-start;
  }
  header img {
    margin-top: 1px;
    flex-shrink: 0;
  }
  h1 {
    margin: 0;
    font-family: var(--disp);
    font-size: 22px;
  }
  header p {
    margin: 2px 0 0;
    color: var(--ink2);
    font-size: 14px;
  }
  header p.like {
    font-size: 12.5px;
  }
  .progress {
    position: sticky;
    top: 0;
    z-index: 2;
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 12px 14px;
    background: var(--panel);
    border: 1px solid var(--rule);
    border-radius: 12px;
    box-shadow: var(--shadow);
  }
  .ptop {
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
  }
  .ptext {
    flex: 1;
    min-width: 0;
    font-size: 13.5px;
    font-weight: 600;
    color: var(--ink);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .pct {
    font-size: 13.5px;
    font-weight: 700;
    color: var(--std);
    font-variant-numeric: tabular-nums;
    min-width: 3.2em;
    text-align: right;
  }
  .spin {
    flex: 0 0 auto;
    width: 16px;
    height: 16px;
    border-radius: 50%;
    border: 2px solid var(--rule);
    border-top-color: var(--std);
    animation: spin 0.8s linear infinite;
  }
  .bar {
    height: 8px;
    border-radius: 4px;
    background: var(--rule);
    overflow: hidden;
    position: relative;
  }
  .bar span {
    display: block;
    height: 100%;
    border-radius: 4px;
    background: linear-gradient(90deg, var(--std), color-mix(in srgb, var(--std) 70%, #fff));
  }
  .bar.unknown span {
    position: absolute;
    width: 35%;
    animation: slide 1.3s ease-in-out infinite;
  }
  @keyframes spin {
    to {
      transform: rotate(360deg);
    }
  }
  @keyframes slide {
    from {
      left: -35%;
    }
    to {
      left: 100%;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .spin,
    .bar.unknown span {
      animation-duration: 3s;
    }
  }
  .error {
    margin: 0;
    color: var(--danger);
  }

  /* Shared look for every Sequences tool. */
  .seqtool :global(.btn) {
    border-radius: 8px;
    padding: 7px 13px;
    font-weight: 650;
    background: var(--panel);
    border: 1px solid var(--rule);
    color: var(--ink);
  }
  .seqtool :global(.btn.small) {
    padding: 4px 10px;
    font-size: 13px;
  }
  .seqtool :global(.btn.start) {
    align-self: flex-start;
  }
  .seqtool :global(.btn.primary) {
    background: var(--std);
    border-color: var(--std);
    color: var(--on-std);
  }
  .seqtool :global(.btn:disabled) {
    opacity: 0.5;
    cursor: default;
  }
  .seqtool :global(.btn.on) {
    border-color: var(--std);
    background: color-mix(in srgb, var(--std) 12%, var(--panel));
  }
  .seqtool :global(.opts) {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
    gap: 10px;
  }
  .seqtool :global(.field) {
    display: flex;
    flex-direction: column;
    gap: 4px;
    font-size: 13px;
    font-weight: 600;
    min-width: 0;
  }
  .seqtool :global(.field.wide) {
    grid-column: 1 / -1;
  }
  .seqtool :global(select),
  .seqtool :global(input[type="number"]),
  .seqtool :global(input[type="text"]),
  .seqtool :global(input[type="search"]) {
    padding: 7px 9px;
    border: 1px solid var(--rule);
    border-radius: 8px;
    background: var(--panel);
    color: var(--ink);
    font-weight: 400;
    min-width: 0;
    width: 100%;
  }
  .seqtool :global(.check) {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 14px;
  }
  .seqtool :global(.check input) {
    width: 18px;
    height: 18px;
    min-height: 0;
    accent-color: var(--std);
  }
  .seqtool :global(.seg) {
    display: inline-flex;
    border: 1px solid var(--rule);
    border-radius: 8px;
    overflow: hidden;
    background: var(--panel);
    flex-wrap: wrap;
  }
  .seqtool :global(.seg button) {
    flex: 1 1 auto;
    text-align: center;
    border: 0;
    background: none;
    color: var(--ink);
    padding: 6px 12px;
    font-size: 13px;
    font-weight: 600;
  }
  .seqtool :global(.seg button + button) {
    border-left: 1px solid var(--rule);
  }
  .seqtool :global(.seg button[aria-pressed="true"]) {
    background: var(--std);
    color: var(--on-std);
  }
  .seqtool :global(.tiles) {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
    gap: 10px;
  }
  .seqtool :global(.tile) {
    background: var(--panel);
    border: 1px solid var(--rule);
    border-radius: var(--radius);
    padding: 10px 12px;
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }
  .seqtool :global(.tile .k) {
    font-size: 12px;
    color: var(--ink2);
    font-weight: 600;
  }
  .seqtool :global(.tile .v) {
    font-family: var(--disp);
    font-size: 20px;
    font-weight: 650;
    font-variant-numeric: tabular-nums;
    overflow-wrap: anywhere;
  }
  .seqtool :global(.panel) {
    background: var(--panel);
    border: 1px solid var(--rule);
    border-radius: var(--radius);
    padding: 12px 14px;
    min-width: 0;
  }
  .seqtool :global(h2) {
    margin: 0 0 8px;
    font-size: 15px;
    font-family: var(--disp);
  }
  .seqtool :global(.mono) {
    font: 13px/1.5 ui-monospace, "Cascadia Mono", Consolas, monospace;
    word-break: break-all;
    white-space: pre-wrap;
    margin: 0;
  }
  .seqtool :global(.muted) {
    color: var(--ink3);
  }
  .seqtool :global(.note) {
    font-size: 13px;
    color: var(--ink2);
    margin: 0;
  }
  .seqtool :global(.warn) {
    color: var(--alt);
  }
  .seqtool :global(.empty) {
    color: var(--ink2);
    margin: 24px 0;
    text-align: center;
  }
  .seqtool :global(table.data) {
    width: 100%;
    border-collapse: collapse;
    font-size: 13px;
    font-variant-numeric: tabular-nums;
  }
  .seqtool :global(table.data th) {
    text-align: left;
    font-weight: 650;
    color: var(--ink2);
    border-bottom: 1px solid var(--rule);
    padding: 6px 8px;
    position: sticky;
    top: 0;
    background: var(--panel);
    white-space: nowrap;
  }
  .seqtool :global(table.data td) {
    border-bottom: 1px solid var(--rule);
    padding: 6px 8px;
  }
  .seqtool :global(table.data td.num),
  .seqtool :global(table.data th.num) {
    text-align: right;
  }
  .seqtool :global(table.data tr.sel td) {
    background: color-mix(in srgb, var(--std) 12%, var(--panel));
  }
  .seqtool :global(table.data tbody tr.click) {
    cursor: pointer;
  }
  .seqtool :global(table.data tbody tr.click:hover td) {
    background: color-mix(in srgb, var(--std) 6%, var(--panel));
  }
  .seqtool :global(.scroll-x) {
    overflow-x: auto;
  }

  @media (max-width: 960px) {
    .seqtool {
      grid-template-columns: minmax(0, 1fr);
      height: auto;
      min-height: auto;
      flex-shrink: 0;
    }
    .controls,
    .results {
      overflow: visible;
      min-height: auto;
    }
    /* Wide tables scroll sideways inside their box instead of poking out of it. */
    .results :global(.panel) {
      overflow-x: auto;
    }
  }
</style>
