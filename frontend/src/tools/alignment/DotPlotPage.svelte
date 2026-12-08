<script lang="ts">
  import { onDestroy } from "svelte";
  import { Job } from "../sequences/job.svelte";
  import ResultActions from "../sequences/ResultActions.svelte";
  import SeqTool from "../sequences/SeqTool.svelte";
  import SequenceInput, { type InputSummary } from "../sequences/SequenceInput.svelte";
  import { baseName } from "../sequences/util";
  import { DOT_PRINT, dotScreenColors, drawDotPlot } from "./dotdraw";
  import type { DotPlot } from "./dotplot";
  import { HBA_HUMAN, HBB_HUMAN } from "./examples";
  import { createAlignRunner } from "./runner";

  type Out = DotPlot & { kind: "dna" | "protein"; aId: string; bId: string; aLength: number; bLength: number; self: boolean };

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

  let windowSize = $state(10);
  let threshold = $state(5);
  let reverse = $state(true);
  let touched = $state(false);

  let width = $state(600);
  let theme = $state(0);
  let canvas = $state<HTMLCanvasElement | null>(null);
  let area = $state({ x: 0, y: 0, w: 0, h: 0, cssH: 0 });
  let pointed = $state<{ a: number; b: number } | null>(null);

  const kind = $derived<"dna" | "protein">(aSum?.kind === "protein" || bSum?.kind === "protein" ? "protein" : "dna");
  const longest = $derived(Math.max(aSum?.total || 0, bSum?.total || 0));

  // Suggested settings follow the kind and size of the sequences until the user changes them.
  $effect(() => {
    if (touched) return;
    if (kind === "protein") [windowSize, threshold] = [10, 5];
    else if (longest > 200_000) [windowSize, threshold] = [20, 20];
    else if (longest > 20_000) [windowSize, threshold] = [15, 15];
    else [windowSize, threshold] = [15, 11];
  });

  $effect(() => {
    const mo = new MutationObserver(() => theme++);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    return () => mo.disconnect();
  });

  // The grid matches the screen's pixels, so every dot is sharp and none is lost.
  const ratio = typeof devicePixelRatio === "number" ? Math.min(3, Math.max(1, devicePixelRatio)) : 1;
  const maxGrid = $derived(Math.min(1600, Math.max(300, Math.round(Math.min(width, 900) * ratio))));

  $effect(() => {
    const payload = {
      a: aText,
      b: bText,
      aRecord,
      bRecord,
      options: { window: Math.max(1, Math.min(100, Math.floor(windowSize || 1))), threshold: Math.max(1, Math.floor(threshold || 1)), reverse, maxGrid },
    };
    if (!aText.trim()) return job.clear();
    job.schedule("dotplot", payload, 400);
  });

  const res = $derived(job.result);
  const info = $derived(res ? { aName: res.aId, bName: res.self ? `${res.bId} (itself)` : res.bId, aLength: res.aLength, bLength: res.bLength } : null);

  $effect(() => {
    void theme;
    if (!canvas || !res || !info) return;
    const cssW = Math.max(280, Math.min(width, 900));
    const drawn = drawDotPlot(canvas, res, info, cssW, ratio, dotScreenColors());
    canvas.style.width = `${cssW}px`;
    canvas.style.height = `${drawn.cssH}px`;
    area = drawn;
  });

  function point(e: PointerEvent) {
    if (!res || !canvas) return;
    const r = canvas.getBoundingClientRect();
    const x = e.clientX - r.left - area.x;
    const y = e.clientY - r.top - area.y;
    if (x < 0 || y < 0 || x > area.w || y > area.h) return (pointed = null);
    pointed = { a: Math.max(1, Math.round((x / area.w) * res.aLength)), b: Math.max(1, Math.round((y / area.h) * res.bLength)) };
  }

  async function png(): Promise<Blob> {
    const c = new OffscreenCanvas(10, 10);
    drawDotPlot(c, res!, info!, 1000, 2, DOT_PRINT);
    return c.convertToBlob({ type: "image/png" });
  }

  function example() {
    aText = HBA_HUMAN;
    aName = "Example";
    bText = HBB_HUMAN;
    bName = "Example";
  }

  const unit = $derived(kind === "protein" ? "aa" : "bp");
  const fmt = (n: number) => n.toLocaleString("en-US");
</script>

<SeqTool toolId="dot-plot" busy={job.busy} progress={job.progress} error={job.error} onCancel={() => job.cancel()}>
  {#snippet controls()}
    <SequenceInput compact {runner} accept={["dna", "protein"]} bind:text={aText} bind:name={aName} bind:record={aRecord} bind:summary={aSum} pickRecord label="Sequence 1 (across the top)" />
    <SequenceInput compact {runner} accept={["dna", "protein"]} bind:text={bText} bind:name={bName} bind:record={bRecord} bind:summary={bSum} pickRecord second label="Sequence 2 (down the side)" />
    <p class="note">Leave sequence 2 empty to compare sequence 1 with itself. That shows repeats.</p>
    <button type="button" class="btn small" onclick={example}>Example: Human haemoglobin alpha and beta</button>
    <div class="opts">
      <label class="field">
        <span>Window ({unit})</span>
        <input type="number" min="1" max="100" bind:value={windowSize} oninput={() => (touched = true)} />
      </label>
      <label class="field">
        <span>Threshold (matches in the window)</span>
        <input type="number" min="1" max={windowSize} bind:value={threshold} oninput={() => (touched = true)} />
      </label>
    </div>
    {#if kind === "dna"}
      <label class="check"><input type="checkbox" bind:checked={reverse} /> Both strands (reverse complement in amber)</label>
    {/if}
    {#if touched}<button type="button" class="btn small" onclick={() => (touched = false)}>Use the suggested settings</button>{/if}
    <p class="note">
      A window slides along every diagonal. It is drawn when at least the threshold of its letters match. A larger window and a higher threshold hide noise. Same method as
      <a href="https://www.bioinformatics.nl/cgi-bin/emboss/help/dotmatcher" target="_blank" rel="noopener">EMBOSS dotmatcher</a>. Long DNA uses exact words, like EMBOSS dottup.
    </p>
  {/snippet}

  {#snippet results()}
    {#if !aText.trim()}
      <p class="empty">Add one or two sequences (DNA or protein) to draw a dot plot. Runs on your device.</p>
    {:else if res}
      <div class="panel">
        <div class="wrap" bind:clientWidth={null, (w) => (width = Math.max(280, w ?? 0))}>
          <canvas
            bind:this={canvas}
            aria-label={`Dot plot of ${res.aId} against ${res.self ? "itself" : res.bId}`}
            onpointerdown={point}
            onpointermove={(e) => e.buttons && point(e)}
          ></canvas>
        </div>
        <p class="note" aria-live="polite">
          {#if pointed}At {res.aId} {fmt(pointed.a)}, {res.bId} {fmt(pointed.b)}.{:else}Tap or click the plot to read the positions.{/if}
        </p>
        <ul class="key">
          <li><i class="fwd"></i>Same strand: {fmt(res.hits)} windows</li>
          {#if res.kind === "dna" && reverse}<li><i class="rev"></i>Reverse complement: {fmt(res.revHits)} windows</li>{/if}
        </ul>
        {#if res.method === "words"}
          <p class="note">These sequences are long, so exact words of {windowSize} letters were used.{#if res.skippedWords} {fmt(res.skippedWords)} words that occur over 1,000 times were left out (simple repeats).{/if}</p>
        {/if}
      </div>
      <details class="panel help">
        <summary>How to read a dot plot</summary>
        <ul>
          <li>A line from top left to bottom right: The two sequences match there, in the same order.</li>
          <li>A break in the line, or a step sideways: An insertion or deletion.</li>
          <li>A line in the other direction (amber): An inverted stretch, on the other strand.</li>
          <li>Short parallel lines next to the main one: Repeats. A square block of dots: A low complexity region.</li>
        </ul>
      </details>
      <ResultActions toolId="dot-plot" outputs={[{ label: "Dot plot (PNG)", filename: `${baseName(aName, aSum)}_dotplot.png`, mime: "image/png", text: png }]}
        send={[{ kind: aSum?.kind === "protein" ? "protein" : "dna", name: aName || "Sequence 1", label: "both sequences", text: () => aText, second: () => (bText.trim() ? { name: bName || "Sequence 2", text: bText } : undefined) }]}
      />
    {/if}
  {/snippet}
</SeqTool>

<style>
  canvas {
    display: block;
    touch-action: pan-y;
    max-width: 100%;
  }
  .key {
    list-style: none;
    margin: 6px 0 0;
    padding: 0;
    display: flex;
    flex-wrap: wrap;
    gap: 6px 16px;
    font-size: 13px;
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
  .key .fwd {
    background: #0e7c74;
  }
  .key .rev {
    background: #c9820a;
  }
  .help summary {
    cursor: pointer;
    font-weight: 600;
  }
  .help ul {
    margin: 8px 0 0;
    padding-left: 20px;
    font-size: 14px;
  }
</style>
