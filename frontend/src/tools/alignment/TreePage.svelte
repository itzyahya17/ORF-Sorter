<script lang="ts">
  import { onDestroy } from "svelte";
  import { Job } from "../sequences/job.svelte";
  import ResultActions from "../sequences/ResultActions.svelte";
  import SeqTool from "../sequences/SeqTool.svelte";
  import SequenceInput, { type InputSummary } from "../sequences/SequenceInput.svelte";
  import { baseName, csv } from "../sequences/util";
  import { phylipNames } from "./align";
  import { GLOBINS } from "./examples";
  import { createAlignRunner } from "./runner";
  import { DISTANCE_MODELS, leaves, looksLikeNewick, midpointRoot, parseNewick, rootOnLeaf, toNewick, type DistanceModel, type TreeNode, type TreeResult } from "./tree";
  import { svgToPng, treeSvg, type DrawOptions } from "./treedraw";

  type Out = TreeResult & { alignment?: string };

  const runner = createAlignRunner();
  const job = new Job<Out>(runner, "main");
  onDestroy(() => runner.destroy());

  let text = $state("");
  let name = $state("");
  let summary = $state<(InputSummary & { aligned?: boolean }) | null>(null);
  let method = $state<"nj" | "upgma">("nj");
  let model = $state<DistanceModel>("p");
  let reps = $state(100);
  let root = $state("midpoint");
  let layout = $state<"phylogram" | "cladogram">("phylogram");
  let showSupport = $state(true);
  let showLengths = $state(false);

  const isNewick = $derived(looksLikeNewick(text));
  const kind = $derived<"dna" | "protein">(summary?.kind === "protein" ? "protein" : "dna");
  const models = $derived(DISTANCE_MODELS.filter((m) => m.kind === "any" || m.kind === kind));
  const needsAlign = $derived(!isNewick && !!summary && !summary.aligned && summary.records.length >= 2);

  $effect(() => {
    if (!models.some((m) => m.id === model)) model = kind === "protein" ? "kimura" : "k2p";
  });

  // Pasted Newick is read here; anything else runs in the worker.
  const newickTree = $derived.by(() => {
    if (!isNewick) return { tree: null as TreeNode | null, error: "" };
    try {
      return { tree: parseNewick(text), error: "" };
    } catch (e) {
      return { tree: null, error: e instanceof Error ? e.message : "Could not read the tree." };
    }
  });

  $effect(() => {
    const payload = {
      text,
      kind,
      options: { model, method, root: "none", bootstrap: reps, seed: 1 },
    };
    if (!text.trim() || isNewick || !summary || summary.records.length < 3) return job.clear();
    job.schedule(needsAlign ? "alignTree" : "tree", payload, 350);
  });

  const built = $derived(isNewick ? null : job.result);
  const baseTree = $derived(isNewick ? newickTree.tree : built ? parseNewick(built.newick) : null);
  const names = $derived(baseTree ? leaves(baseTree).map((l) => l.name).sort((a, b) => a.localeCompare(b)) : []);
  const unrooted = $derived(isNewick || method === "nj");
  const tree = $derived.by(() => {
    if (!baseTree) return null;
    if (!unrooted || root === "none") return baseTree;
    if (root === "midpoint") return midpointRoot(baseTree);
    return rootOnLeaf(baseTree, root.slice(4));
  });
  $effect(() => {
    if (root.startsWith("out:") && !names.includes(root.slice(4))) root = "midpoint";
  });

  // Size and colours of the drawing follow the page.
  let box: HTMLDivElement | undefined = $state();
  let width = $state(640);
  let theme = $state(0);
  $effect(() => {
    if (!box) return;
    const ro = new ResizeObserver(() => (width = Math.max(300, box!.clientWidth - 2)));
    ro.observe(box);
    const mo = new MutationObserver(() => theme++);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme", "class"] });
    return () => {
      ro.disconnect();
      mo.disconnect();
    };
  });
  function screenColors(): DrawOptions["colors"] {
    void theme;
    const cs = getComputedStyle(document.documentElement);
    const v = (n: string, f: string) => cs.getPropertyValue(n).trim() || f;
    return { ink: v("--ink", "#111"), muted: v("--ink3", "#777"), line: v("--ink2", "#444"), accent: v("--std", "#0E7C74"), bg: null };
  }
  const PRINT = { ink: "#111111", muted: "#666666", line: "#333333", accent: "#0E7C74", bg: "#ffffff" };
  const fontSize = $derived(width < 500 ? 12 : 13);
  const drawn = $derived(tree && box ? treeSvg(tree, { width, layout, showSupport, showLengths, fontSize, colors: screenColors() }) : null);
  const exportSvg = () => treeSvg(tree!, { width: Math.max(800, width), layout, showSupport, showLengths, fontSize: 13, colors: PRINT });
  const hasSupport = $derived(!!tree && /\)\d/.test(toNewick(tree)));

  const stem = $derived(baseName(name, summary));
  const error = $derived(job.error || newickTree.error);

  function distancePhylip(r: TreeResult): string {
    const n = r.names.length;
    const lines = [String(n)];
    const short = phylipNames(r.names);
    for (let i = 0; i < n; i++) lines.push(`${short[i].padEnd(10)} ${r.distances.slice(i * n, i * n + n).map((d) => d.toFixed(5)).join(" ")}`);
    return lines.join("\n") + "\n";
  }
  function distanceCsv(r: TreeResult): string {
    const n = r.names.length;
    return csv([["", ...r.names], ...r.names.map((x, i) => [x, ...r.distances.slice(i * n, i * n + n).map((d) => d.toFixed(5))])]);
  }
</script>

<SeqTool toolId="tree" busy={job.busy} progress={job.progress} {error} onCancel={() => job.cancel()}>
  {#snippet controls()}
    <SequenceInput {runner} accept={["alignment", "dna", "protein"]} bind:text bind:name bind:summary example={{ name: "Example", text: GLOBINS }} label="Alignment or tree" />
    {#if isNewick}
      <p class="note">This is a Newick tree. It is drawn as it is.</p>
    {:else if needsAlign}
      <p class="note">These sequences are not aligned yet, so they are aligned in this browser first. For the best alignment, use Multiple align with Clustal Omega and open the result here.</p>
    {/if}
    {#if !isNewick}
      <div class="field">
        <span>Method</span>
        <div class="seg" role="group" aria-label="Method">
          <button type="button" aria-pressed={method === "nj"} onclick={() => (method = "nj")}>Neighbour joining</button>
          <button type="button" aria-pressed={method === "upgma"} onclick={() => (method = "upgma")}>UPGMA</button>
        </div>
      </div>
      <div class="opts">
        <label class="field">
          <span>Distance</span>
          <select bind:value={model}>
            {#each models as m}<option value={m.id}>{m.label}</option>{/each}
          </select>
        </label>
        <label class="field">
          <span>Bootstrap</span>
          <select bind:value={reps}>
            <option value={0}>Off</option>
            <option value={100}>100 replicates</option>
            <option value={500}>500 replicates</option>
            <option value={1000}>1,000 replicates</option>
          </select>
        </label>
      </div>
    {/if}
    {#if unrooted && names.length}
      <label class="field">
        <span>Root</span>
        <select bind:value={root}>
          <option value="midpoint">Midpoint</option>
          <option value="none">{isNewick ? "As written" : "As built (unrooted)"}</option>
          <optgroup label="Outgroup">
            {#each names as n}<option value={`out:${n}`}>{n}</option>{/each}
          </optgroup>
        </select>
      </label>
    {/if}
    <p class="note">Gaps are skipped pair by pair. Bootstrap numbers show how often a group came back when columns were resampled (70 or more is shown in colour).</p>
  {/snippet}

  {#snippet results()}
    {#if !text.trim()}
      <p class="empty">Add an alignment (FASTA, Clustal or PHYLIP) or a Newick tree. Try the example: Twelve globins.</p>
    {:else if summary && !isNewick && summary.records.length < 3}
      <p class="empty">A tree needs at least three sequences.</p>
    {/if}
    {#if tree}
      {#if built}
        <div class="tiles">
          <div class="tile"><span class="k">Sequences</span><span class="v">{built.names.length}</span></div>
          <div class="tile"><span class="k">Columns</span><span class="v">{built.columns.toLocaleString("en-US")}</span></div>
          <div class="tile"><span class="k">Method</span><span class="v small">{method === "nj" ? "NJ" : "UPGMA"}, {DISTANCE_MODELS.find((m) => m.id === model)?.label.split(" (")[0]}</span></div>
        </div>
        {#if built.saturated}
          <p class="note warn">{built.saturated} pairs are too different to measure with this distance, so they were set to 5. Try p-distance, or remove the most distant sequences.</p>
        {/if}
      {/if}
      <div class="row">
        <div class="seg" role="group" aria-label="Layout">
          <button type="button" aria-pressed={layout === "phylogram"} onclick={() => (layout = "phylogram")}>Branch lengths</button>
          <button type="button" aria-pressed={layout === "cladogram"} onclick={() => (layout = "cladogram")}>Tips lined up</button>
        </div>
        {#if hasSupport}<label class="check"><input type="checkbox" bind:checked={showSupport} /> Bootstrap</label>{/if}
        {#if layout === "phylogram"}<label class="check"><input type="checkbox" bind:checked={showLengths} /> Lengths</label>{/if}
      </div>
    {/if}
    <div class="treebox" bind:this={box} class:hidden={!tree} role="img" aria-label="Tree">
      {#if drawn}{@html drawn.svg}{/if}
    </div>
    {#if tree}
      <ResultActions
        toolId="tree"
        outputs={[
          { label: "Newick", filename: `${stem}_tree.nwk`, text: () => toNewick(tree) + "\n" },
          { label: "SVG picture", filename: `${stem}_tree.svg`, mime: "image/svg+xml", text: () => exportSvg().svg },
          { label: "PNG picture", filename: `${stem}_tree.png`, mime: "image/png", text: () => { const e = exportSvg(); return svgToPng(e.svg, e.width, e.height); } },
          ...(built ? [
            { label: "Distances (CSV)", filename: `${stem}_distances.csv`, text: () => distanceCsv(built) },
            { label: "Distances (PHYLIP)", filename: `${stem}_distances.phy`, text: () => distancePhylip(built) },
          ] : []),
          ...(built?.alignment ? [{ label: "Alignment used (FASTA)", filename: `${stem}_aligned.fasta`, text: () => built.alignment! }] : []),
        ]}
      />
    {/if}
  {/snippet}
</SeqTool>

<style>
  .treebox {
    background: var(--panel);
    border: 1px solid var(--rule);
    border-radius: var(--radius);
    overflow: auto;
    max-height: 70vh;
    min-height: 0;
  }
  .treebox.hidden {
    visibility: hidden;
    height: 0;
    border: 0;
  }
  .treebox :global(svg) {
    display: block;
  }
  .row {
    display: flex;
    flex-wrap: wrap;
    gap: 12px;
    align-items: center;
  }
  .v.small {
    font-size: 15px;
  }
</style>
