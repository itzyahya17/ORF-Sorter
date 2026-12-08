<script lang="ts">
  import { onDestroy } from "svelte";
  import { ebiResult, ebiSubmit, ebiWait } from "../alignment/jobs";
  import { RemoteJob } from "../alignment/remote.svelte";
  import { svgToPng } from "../alignment/treedraw";
  import ResultActions from "../sequences/ResultActions.svelte";
  import SeqTool from "../sequences/SeqTool.svelte";
  import SequenceInput, { type InputSummary } from "../sequences/SequenceInput.svelte";
  import { baseName, fmt, PAGE } from "../sequences/util";
  import { PRINT_COLORS, screenColors } from "./charts";
  import EbiStatus from "./EbiStatus.svelte";
  import { GLPA_HUMAN } from "./examples";
  import { describe, parsePhobius, topologyGff, topologySvg, topologyTsv, type Topology } from "./phobius";
  import { createProteinRunner } from "./runner";

  /** Phobius at EBI takes a batch; more than this is better run with InterProScan or locally. */
  const MAX = 100;

  const runner = createProteinRunner();
  const remote = new RemoteJob();
  onDestroy(() => {
    runner.destroy();
    remote.cancel();
  });

  let text = $state("");
  let name = $state("");
  let summary = $state<InputSummary | null>(null);
  let topo = $state.raw<Topology[]>([]);
  let pick = $state(0);
  let page = $state(0);
  let note = $state("");

  const count = $derived(summary?.records.length || 0);

  $effect(() => {
    if (!text.trim()) {
      topo = [];
      remote.cancel();
    }
  });

  async function run() {
    const p = await runner.run<{ fasta: string; count: number; total: number }>("plain", "plainAll", { text, max: MAX });
    if (!p.count) return;
    const out = await remote.run(async (signal) => {
      const id = await ebiSubmit("phobius", { sequence: p.fasta, format: "long", stype: "protein" }, signal);
      remote.jobId = id;
      remote.phase = "waiting";
      await ebiWait("phobius", id, signal, (u) => {
        remote.status = u.status;
        remote.nextCheckAt = Date.now() + u.nextCheck;
      });
      remote.phase = "fetching";
      return ebiResult("phobius", id, "out", signal);
    });
    if (out === null) return;
    topo = parsePhobius(out);
    pick = 0;
    page = 0;
    note = p.total > p.count ? `Only the first ${MAX} of ${fmt(p.total)} proteins were sent.` : "";
  }

  let W = $state(720);
  let theme = $state(0);
  $effect(() => {
    const mo = new MutationObserver(() => theme++);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme", "class"] });
    return () => mo.disconnect();
  });
  const current = $derived(topo[Math.min(pick, topo.length - 1)]);
  const pic = $derived.by(() => {
    void theme;
    return current ? topologySvg(current, W, screenColors(), `Topology of ${current.id}`) : null;
  });
  const exportPic = () => topologySvg(current!, 1000, PRINT_COLORS);
  const stem = $derived(baseName(name, summary));
  const withSignal = $derived(topo.filter((t) => t.signal).length);
  const withTm = $derived(topo.filter((t) => t.helices).length);
</script>

<SeqTool toolId="signal-peptide" error={remote.error} onCancel={() => remote.cancel()}>
  {#snippet controls()}
    <SequenceInput {runner} accept={["protein"]} bind:text bind:name bind:summary example={{ name: "Example", text: GLPA_HUMAN }} label="Proteins" />
    {#if count > MAX}<p class="note warn">Up to {MAX} proteins at a time. The first {MAX} will be sent.</p>{/if}
    <button type="button" class="btn primary start" disabled={!count || remote.busy || summary?.kind !== "protein"} onclick={run}>Predict</button>
    <p class="note">
      Uses Phobius at EBI. It finds signal peptides and membrane helices together, so the two are not mixed up.
      It usually takes under a minute. Your sequences are sent to EBI.
    </p>
  {/snippet}

  {#snippet results()}
    <EbiStatus {remote} what="Phobius" />
    {#if !text.trim()}
      <p class="empty">Paste one or more protein sequences, or try the example: Glycophorin A, which has a signal peptide and one membrane helix.</p>
    {:else if !topo.length && !remote.busy && !remote.error}
      <p class="empty">Press Predict to find signal peptides and membrane helices.</p>
    {:else if current && pic}
      {#if topo.length > 1}
        <div class="tiles">
          <div class="tile"><span class="k">Proteins</span><span class="v">{fmt(topo.length)}</span></div>
          <div class="tile"><span class="k">With a signal peptide</span><span class="v">{fmt(withSignal)}</span></div>
          <div class="tile"><span class="k">With membrane helices</span><span class="v">{fmt(withTm)}</span></div>
        </div>
      {/if}
      {#if note}<p class="note">{note}</p>{/if}
      <div class="panel" bind:clientWidth={null, (w) => (W = Math.max(300, (w ?? 0) - 28))}>
        <h2>{current.id}</h2>
        <p class="lead">{describe(current)}</p>
        <div role="img" aria-label="Membrane topology of {current.id}">{@html pic.svg}</div>
        <div class="scroll-x">
          <table class="data">
            <thead><tr><th>Part</th><th class="num">From</th><th class="num">To</th><th class="num">Length</th></tr></thead>
            <tbody>
              {#if current.signal?.n}<tr><td>Signal peptide, n-region</td><td class="num">{current.signal.n[0]}</td><td class="num">{current.signal.n[1]}</td><td class="num">{current.signal.n[1] - current.signal.n[0] + 1}</td></tr>{/if}
              {#if current.signal?.h}<tr><td>Signal peptide, h-region (water-avoiding core)</td><td class="num">{current.signal.h[0]}</td><td class="num">{current.signal.h[1]}</td><td class="num">{current.signal.h[1] - current.signal.h[0] + 1}</td></tr>{/if}
              {#if current.signal?.c}<tr><td>Signal peptide, c-region (cut site)</td><td class="num">{current.signal.c[0]}</td><td class="num">{current.signal.c[1]}</td><td class="num">{current.signal.c[1] - current.signal.c[0] + 1}</td></tr>{/if}
              {#each current.regions.filter((r) => r.kind !== "signal") as r}
                <tr>
                  <td>{r.kind === "membrane" ? "Membrane helix" : r.kind === "inside" ? "Inside the cell" : "Outside the cell"}</td>
                  <td class="num">{r.start}</td><td class="num">{r.end}</td><td class="num">{r.end - r.start + 1}</td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
      </div>

      <ResultActions
        toolId="signal-peptide"
        send={[{ kind: "protein", name: `${stem}.faa`, label: "same protein", text: () => text }]}
        outputs={[
          { label: "Summary (TSV)", filename: `${stem}_phobius.tsv`, mime: "text/tab-separated-values", text: () => topologyTsv(topo) },
          { label: "Regions (GFF3)", filename: `${stem}_phobius.gff3`, mime: "text/plain", text: () => topologyGff(topo) },
          { label: "Picture (SVG)", filename: `${current.id.replace(/[^\w.-]+/g, "_")}_topology.svg`, mime: "image/svg+xml", text: () => exportPic().svg },
          { label: "Picture (PNG)", filename: `${current.id.replace(/[^\w.-]+/g, "_")}_topology.png`, mime: "image/png", text: () => { const p = exportPic(); return svgToPng(p.svg, 1000, p.height); } },
        ]}
      />

      {#if topo.length > 1}
        {@const pages = Math.ceil(topo.length / PAGE)}
        <div class="panel">
          <h2>All proteins</h2>
          <div class="scroll-x">
            <table class="data">
              <thead><tr><th>Protein</th><th class="num">Length</th><th>Signal peptide</th><th class="num">Membrane helices</th></tr></thead>
              <tbody>
                {#each topo.slice(page * PAGE, page * PAGE + PAGE) as t, i}
                  <tr class:picked={page * PAGE + i === pick}>
                    <td><button type="button" class="link" onclick={() => (pick = page * PAGE + i)}>{t.id}</button></td>
                    <td class="num">{fmt(t.length)}</td>
                    <td>{t.signal ? `1-${t.signal.end}` : "None"}</td>
                    <td class="num">{t.helices}</td>
                  </tr>
                {/each}
              </tbody>
            </table>
          </div>
          {#if pages > 1}
            <div class="pager">
              <button type="button" class="btn small" disabled={page === 0} onclick={() => (page -= 1)}>Previous</button>
              <span>Page {page + 1} of {pages}</span>
              <button type="button" class="btn small" disabled={page >= pages - 1} onclick={() => (page += 1)}>Next</button>
            </div>
          {/if}
        </div>
      {/if}
      <p class="note muted">Phobius: Käll, Krogh and Sonnhammer, J. Mol. Biol. 2004. Predictions, not lab results.</p>
    {/if}
  {/snippet}
</SeqTool>

<style>
  h2 {
    margin: 0 0 6px;
    font-size: 15px;
  }
  .lead {
    margin: 0 0 10px;
    font-size: 14px;
  }
  .warn {
    color: var(--danger);
  }
  .link {
    background: none;
    border: 0;
    padding: 0;
    color: var(--std);
    cursor: pointer;
    font: inherit;
    text-align: left;
  }
  tr.picked td {
    background: color-mix(in srgb, var(--std) 10%, transparent);
  }
</style>
