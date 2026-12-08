<script lang="ts">
  import { onDestroy, onMount } from "svelte";
  import { svgToPng } from "../alignment/treedraw";
  import { Job } from "../sequences/job.svelte";
  import ResultActions from "../sequences/ResultActions.svelte";
  import SeqTool from "../sequences/SeqTool.svelte";
  import SequenceInput, { type InputSummary } from "../sequences/SequenceInput.svelte";
  import { baseName, fmt } from "../sequences/util";
  import { confColor, dotPlotSvg, RNA_PRINT, rnaScreenColors, structureSvg } from "./draw";
  import { MIR21 } from "./examples";
  import { ENSEMBLE_AUTO, pairTable, toCt, type FoldText, type Parts } from "./rnafold";
  import { createRnaRunner } from "./runner";

  type Out = {
    id: string;
    changed: number;
    fold: FoldText;
    layout: [number, number][];
    probs: { i: number; j: number; p: number }[];
    confidence: number[] | null;
    parts: Parts;
    pairTypes: { gc: number; au: number; gu: number; other: number };
    ms: number;
  };

  const runner = createRnaRunner();
  const job = new Job<Out>(runner, "fold");
  onDestroy(() => runner.destroy());

  let text = $state("");
  let name = $state("");
  let record = $state(0);
  let summary = $state<InputSummary | null>(null);
  let temperature = $state(37);
  let noLP = $state(true);
  let circular = $state(false);
  let ensembleChoice = $state<boolean | null>(null);
  let view = $state<"picture" | "probs" | "text">("picture");
  let picked = $state<number | null>(null);
  let theme = $state(0);

  const length = $derived(summary?.records[Math.min(record, (summary?.records.length || 1) - 1)]?.length || 0);
  // Pair probabilities are on by default for normal lengths; very long RNAs ask first, since they take longer.
  const ensemble = $derived(ensembleChoice ?? length <= ENSEMBLE_AUTO);

  $effect(() => {
    const payload = { text, record, options: { temperature: Number(temperature) || 37, noLP, circular, ensemble } };
    if (!text.trim()) return job.clear();
    job.schedule("fold", payload, 400);
  });

  onMount(() => {
    const mo = new MutationObserver(() => theme++);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    return () => mo.disconnect();
  });

  const res = $derived(job.result);
  const stem = $derived(baseName(name, summary));
  $effect(() => {
    void res;
    picked = null;
  });

  const pic = $derived.by(() => {
    void theme;
    if (!res || !res.layout.length) return null;
    return structureSvg(res.fold.sequence, res.fold.mfe.structure, res.layout, res.confidence, rnaScreenColors());
  });
  const probsPic = $derived.by(() => {
    void theme;
    if (!res || !res.probs.length || view !== "probs") return "";
    return dotPlotSvg(res.fold.sequence, res.fold.mfe.structure, res.probs, rnaScreenColors());
  });

  const pt = $derived(res ? pairTable(res.fold.mfe.structure) : null);
  const info = $derived.by(() => {
    if (picked === null || !res || !pt) return null;
    const k = picked;
    const j = pt[k];
    const c = res.confidence?.[k];
    return {
      pos: k + 1,
      base: res.fold.sequence[k],
      partner: j >= 0 ? { pos: j + 1, base: res.fold.sequence[j] } : null,
      conf: c,
    };
  });

  function tap(e: MouseEvent) {
    const el = (e.target as Element).closest("circle[data-k]");
    if (el) picked = Number(el.getAttribute("data-k"));
  }

  const kcal = (x: number) => `${x.toFixed(2)} kcal/mol`;

  function vienna(): string {
    if (!res) return "";
    const f = res.fold;
    const lines = [`>${res.id}`, f.sequence, `${f.mfe.structure} (${f.mfe.energy.toFixed(2)}) MFE`];
    if (f.ensemble) {
      lines.push(`${f.ensemble.centroid.structure} {${f.ensemble.centroid.energy.toFixed(2)} d=${f.ensemble.centroid.distance}} centroid`);
      if (f.ensemble.mea) lines.push(`${f.ensemble.mea.structure} {${f.ensemble.mea.energy.toFixed(2)} MEA=${f.ensemble.mea.mea}} MEA`);
    }
    return lines.join("\n") + "\n";
  }

  function exportPic() {
    const p = structureSvg(res!.fold.sequence, res!.fold.mfe.structure, res!.layout, res!.confidence, RNA_PRINT, `${res!.id}  ${kcal(res!.fold.mfe.energy)}`);
    return p;
  }

  const outputs = $derived(
    res
      ? [
          { label: "Structure (dot-bracket)", filename: `${stem}_structure.dbn`, text: vienna },
          { label: "Structure (CT file)", filename: `${stem}_structure.ct`, text: () => toCt(res.id, res.fold.sequence, res.fold.mfe.structure, res.fold.mfe.energy) },
          { label: "Picture (SVG)", filename: `${stem}_structure.svg`, mime: "image/svg+xml", text: () => exportPic().svg },
          {
            label: "Picture (PNG)",
            filename: `${stem}_structure.png`,
            mime: "image/png",
            text: () => {
              const p = exportPic();
              return svgToPng(p.svg, p.w, p.h, Math.max(1, Math.min(3, 1600 / p.w)));
            },
          },
          ...(res.probs.length
            ? [
                { label: "Pair probabilities (TSV)", filename: `${stem}_pair_probabilities.tsv`, mime: "text/tab-separated-values", text: () => "i\tj\tprobability\n" + res.probs.map((p) => `${p.i}\t${p.j}\t${p.p.toFixed(5)}`).join("\n") + "\n" },
                { label: "Pair probability plot (SVG)", filename: `${stem}_pair_probabilities.svg`, mime: "image/svg+xml", text: () => dotPlotSvg(res.fold.sequence, res.fold.mfe.structure, res.probs, RNA_PRINT, 800) },
              ]
            : []),
        ]
      : [],
  );
</script>

<SeqTool toolId="rna-structure" busy={job.busy} progress={job.progress} error={job.error} onCancel={() => job.cancel()}>
  {#snippet controls()}
    <SequenceInput {runner} bind:text bind:name bind:record bind:summary pickRecord label="RNA or DNA sequence" example={{ name: "Example", text: MIR21 }} />
    <label class="field">
      <span>Temperature (°C)</span>
      <input type="number" min="0" max="100" step="1" bind:value={temperature} />
    </label>
    <label class="check"><input type="checkbox" bind:checked={noLP} /> No lonely pairs (a pair must stack on another)</label>
    <label class="check"><input type="checkbox" bind:checked={circular} /> Circular RNA</label>
    <label class="check">
      <input type="checkbox" checked={ensemble} onchange={(e) => (ensembleChoice = (e.target as HTMLInputElement).checked)} /> Pair probabilities (how sure each part is)
    </label>
    {#if length > ENSEMBLE_AUTO && ensemble}<p class="note">Long RNA: pair probabilities can take a minute.</p>{/if}
    <p class="note">
      Folds with <a href="https://www.tbi.univie.ac.at/RNA/" target="_blank" rel="noopener">RNAfold</a> from the ViennaRNA Package 2.7.2, running on your device (same
      results as the <a href="http://rna.tbi.univie.ac.at/cgi-bin/RNAWebSuite/RNAfold.cgi" target="_blank" rel="noopener">RNAfold web server</a>). For a 3D model of an RNA, try
      <a href="https://alphafoldserver.com/" target="_blank" rel="noopener">AlphaFold Server</a>.
    </p>
  {/snippet}

  {#snippet results()}
    {#if !text.trim()}
      <p class="empty">Paste an RNA (or DNA) sequence to fold it. T is read as U.</p>
    {:else if res}
      {@const f = res.fold}
      <div class="tiles">
        <div class="tile"><span>Free energy (MFE)</span><strong>{kcal(f.mfe.energy)}</strong></div>
        <div class="tile"><span>Base pairs</span><strong>{fmt(res.parts.pairs)}</strong><small>GC {res.pairTypes.gc}, AU {res.pairTypes.au}, GU {res.pairTypes.gu}</small></div>
        <div class="tile"><span>Parts</span><strong>{res.parts.stems} stems</strong><small>{res.parts.hairpins} hairpin, {res.parts.interior} interior, {res.parts.bulges} bulge, {res.parts.multi} multi loops</small></div>
        {#if f.ensemble}
          <div class="tile"><span>Share of this structure</span><strong>{(f.ensemble.frequency * 100).toFixed(1)}%</strong><small>Ensemble diversity {f.ensemble.diversity.toFixed(2)}</small></div>
        {/if}
      </div>
      {#if res.changed}<p class="note">{res.changed} letters that are not A, C, G, U or T were read as N (never paired).</p>{/if}

      <div class="seg" role="group" aria-label="View">
        <button type="button" aria-pressed={view === "picture"} onclick={() => (view = "picture")}>Structure</button>
        <button type="button" aria-pressed={view === "probs"} disabled={!res.probs.length} onclick={() => (view = "probs")}>Pair probabilities</button>
        <button type="button" aria-pressed={view === "text"} onclick={() => (view = "text")}>Dot-bracket</button>
      </div>

      {#if view === "picture" && pic}
        <div class="panel pic">
          <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
          <div class="svg" onclick={tap}>{@html pic.svg}</div>
          <div class="legend">
            {#if res.confidence}
              <span><i style:background={confColor(1, rnaScreenColors())}></i> Sure (80% or more)</span>
              <span><i style:background={confColor(0.6, rnaScreenColors())}></i> 50 to 80%</span>
              <span><i style:background={confColor(0, rnaScreenColors())}></i> Unsure (under 50%)</span>
            {:else}
              <span><i style:background={rnaScreenColors().high}></i> Paired</span>
              <span><i style:background={rnaScreenColors().muted}></i> Unpaired</span>
            {/if}
          </div>
          {#if info}
            <p class="info" aria-live="polite">
              Base {info.pos} ({info.base}):
              {#if info.partner}paired with {info.partner.pos} ({info.partner.base}){:else}unpaired{/if}{#if info.conf !== undefined}, {(info.conf * 100).toFixed(0)}% sure{/if}.
            </p>
          {:else}
            <p class="info muted">Tap a base to see its partner and how sure the fold is.</p>
          {/if}
        </div>
      {:else if view === "probs"}
        <div class="panel pic">
          <div class="svg square">{@html probsPic}</div>
          <p class="note">Upper right: every possible pair, a bigger box means a likelier pair. Lower left: the pairs in the structure shown.</p>
        </div>
      {:else}
        <div class="panel">
          <pre class="db">{f.sequence}
{f.mfe.structure}  ({f.mfe.energy.toFixed(2)}) lowest free energy{#if f.ensemble}
{f.ensemble.centroid.structure}  ({f.ensemble.centroid.energy.toFixed(2)}) centroid{#if f.ensemble.mea}
{f.ensemble.mea.structure}  ({f.ensemble.mea.energy.toFixed(2)}) maximum expected accuracy{/if}{/if}</pre>
          <p class="note">
            ( and ) are paired bases, dots are unpaired. The lowest free energy (MFE) structure is the single most stable fold; the centroid and MEA structures sum up all likely folds.
            Ensemble free energy: {f.ensemble ? kcal(f.ensemble.energy) : "not worked out"}.
          </p>
        </div>
      {/if}
      <p class="note">Folded {fmt(f.sequence.length)} bases at {temperature} °C in {(res.ms / 1000).toFixed(1)} s.</p>
      <ResultActions toolId="rna-structure" {outputs} send={[{ kind: "dna", name: `${stem}.fasta`, label: "this RNA", text: () => text }]} />
    {/if}
  {/snippet}
</SeqTool>

<style>
  .check {
    display: flex;
    gap: 8px;
    align-items: flex-start;
    font-size: 14px;
  }
  .check input {
    margin-top: 3px;
  }
  .tiles {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
    gap: 8px;
  }
  .tile {
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: 10px 12px;
    border: 1px solid var(--rule);
    border-radius: 10px;
    background: var(--panel);
  }
  .tile span {
    font-size: 12.5px;
    color: var(--ink2);
  }
  .tile strong {
    font-size: 17px;
  }
  .tile small {
    font-size: 12px;
    color: var(--ink2);
  }
  .seg {
    align-self: flex-start;
  }
  .pic .svg {
    display: flex;
    justify-content: center;
  }
  .pic .svg :global(svg) {
    width: 100%;
    height: auto;
    max-height: 70vh;
  }
  .pic .svg :global(circle) {
    cursor: pointer;
  }
  .pic .svg.square :global(svg) {
    max-width: 560px;
  }
  .legend {
    display: flex;
    flex-wrap: wrap;
    gap: 6px 16px;
    font-size: 12.5px;
    color: var(--ink2);
    margin-top: 6px;
  }
  .legend i {
    display: inline-block;
    width: 10px;
    height: 10px;
    border-radius: 50%;
    margin-right: 4px;
    vertical-align: -1px;
  }
  .info {
    margin: 6px 0 0;
    font-size: 14px;
  }
  pre.db {
    margin: 0;
    overflow-x: auto;
    font-size: 12.5px;
    line-height: 1.5;
  }
</style>
