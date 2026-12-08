<script lang="ts">
  import { onDestroy } from "svelte";
  import { svgToPng } from "../alignment/treedraw";
  import ResultActions from "../sequences/ResultActions.svelte";
  import SeqTool from "../sequences/SeqTool.svelte";
  import { csv, fmt } from "../sequences/util";
  import GenesInput from "./GenesInput.svelte";
  import { START_COLORS } from "./map";
  import { genomeItem, pctOf, upstreamItem } from "./orfshare";
  import { createGenomeRunner } from "./runner";
  import { START_GROUPS, STOPS, type GroupStats, type SortResult } from "./startsort";

  const runner = createGenomeRunner();
  onDestroy(() => runner.destroy());

  let text = $state("");
  let name = $state("");
  let result = $state.raw<SortResult | null>(null);
  let busy = $state(false);
  let progress = $state(0);
  let phase = $state("");
  let error = $state("");

  const stem = $derived((name || "genome").replace(/\.[^.]+$/, "").replace(/[^\w.-]+/g, "_").slice(0, 60));
  const known = $derived(result ? result.genes.length - result.counts.Unknown : 0);
  const groups = $derived<[string, GroupStats][]>(result ? [["ATG", result.standard], ["Alternative (GTG, TTG, other)", result.alternative]] : []);
  const maxBin = $derived(result ? Math.max(1, ...result.lengthBins.map((b) => Math.max(pctN(b.atg, result!.standard.genes), pctN(b.alt, result!.alternative.genes)))) : 1);

  function pctN(n: number, total: number) {
    return total ? (n / total) * 100 : 0;
  }

  /** Gene length picture: share of each group's genes per 300 bp bin, side by side. */
  function lengthSvg(width = 640, forFile = false): string {
    if (!result) return "";
    const h = 220;
    const pad = { l: 40, r: 10, t: 14, b: 40 };
    const bins = result.lengthBins;
    const bw = (width - pad.l - pad.r) / bins.length;
    const y = (v: number) => pad.t + (h - pad.t - pad.b) * (1 - v / maxBin);
    const ink = forFile ? "#111" : "currentColor";
    let s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${h}" width="${width}" height="${h}" font-family="Segoe UI, sans-serif" font-size="11">`;
    if (forFile) s += `<rect width="${width}" height="${h}" fill="#fff"/>`;
    for (const t of [0, maxBin / 2, maxBin]) s += `<line x1="${pad.l}" x2="${width - pad.r}" y1="${y(t)}" y2="${y(t)}" stroke="${ink}" stroke-opacity="0.15"/><text x="${pad.l - 6}" y="${y(t) + 4}" text-anchor="end" fill="${ink}" fill-opacity="0.7">${t.toFixed(0)}%</text>`;
    bins.forEach((b, i) => {
      const x = pad.l + i * bw;
      const a = pctN(b.atg, result!.standard.genes);
      const c = pctN(b.alt, result!.alternative.genes);
      s += `<rect x="${x + 3}" y="${y(a)}" width="${bw / 2 - 4}" height="${y(0) - y(a)}" rx="2" fill="${START_COLORS.ATG}"/>`;
      s += `<rect x="${x + bw / 2 + 1}" y="${y(c)}" width="${bw / 2 - 4}" height="${y(0) - y(c)}" rx="2" fill="${START_COLORS.GTG}"/>`;
      s += `<text x="${x + bw / 2}" y="${h - pad.b + 14}" text-anchor="middle" fill="${ink}" fill-opacity="0.7">${i === bins.length - 1 ? `${b.from / 1000}k+` : b.from >= 1000 ? `${b.from / 1000}k` : b.from}</text>`;
    });
    s += `<text x="${(width + pad.l) / 2}" y="${h - 6}" text-anchor="middle" fill="${ink}">Gene length (bp)</text></svg>`;
    return s;
  }

  function statsCsv(): string {
    return csv([
      ["group", "genes", "mean_length_bp", "median_length_bp", "gc_percent", ...STOPS.map((s) => `stop_${s}`)],
      ...groups.map(([g, st]) => [g, st.genes, st.meanLength.toFixed(0), st.medianLength.toFixed(0), (st.gc * 100).toFixed(2), ...STOPS.map((s) => st.stops[s])]),
      ...START_GROUPS.map((s) => [`start_${s}`, result!.counts[s], "", "", "", "", "", ""]),
    ]);
  }

  const send = $derived(
    result
      ? [
          genomeItem(stem, () => text, result),
          upstreamItem(stem, result.genes.filter((g) => g.group === "GTG" || g.group === "TTG" || g.group === "Other"), "alternative starts"),
        ]
      : [],
  );
</script>

<SeqTool toolId="start-codons" {busy} {progress} note={phase} {error} onCancel={() => { runner.cancel(); busy = false; }}>
  {#snippet controls()}
    <GenesInput {runner} action="Count codons" bind:text bind:name bind:result bind:busy bind:progress bind:phase bind:error />
  {/snippet}

  {#snippet results()}
    {#if !result}
      {#if !busy}<p class="empty">Open a genome on the left, or try the example, then press Count codons. You get start and stop codon use, and how genes with ATG and alternative starts differ in length and GC.</p>{/if}
    {:else}
      <div class="two">
        <div class="panel">
          <h2>Start codon use</h2>
          {#each START_GROUPS as s}
            <div class="hrow">
              <span class="lab"><i style:background={START_COLORS[s]}></i>{s}</span>
              <span class="track"><span style:width={`${pctN(result.counts[s], known)}%`} style:background={START_COLORS[s]}></span></span>
              <span class="val">{fmt(result.counts[s])} <span class="muted">{pctOf(result.counts[s], known)}</span></span>
            </div>
          {/each}
        </div>
        <div class="panel">
          <h2>Stop codon use</h2>
          {#each STOPS as s}
            {@const n = result.standard.stops[s] + result.alternative.stops[s]}
            <div class="hrow">
              <span class="lab mono">{s}</span>
              <span class="track"><span style:width={`${pctN(n, known)}%`} style:background="var(--ink2)"></span></span>
              <span class="val">{fmt(n)} <span class="muted">{pctOf(n, known)}</span></span>
            </div>
          {/each}
        </div>
      </div>

      <div class="panel">
        <h2>ATG genes and alternative start genes side by side</h2>
        <div class="scroll-x">
          <table class="data">
            <thead><tr><th>Start</th><th class="num">Genes</th><th class="num">Mean length</th><th class="num">Median length</th><th class="num">GC</th>{#each STOPS as s}<th class="num">Ends {s}</th>{/each}</tr></thead>
            <tbody>
              {#each groups as [g, st]}
                <tr>
                  <td><b>{g}</b></td>
                  <td class="num">{fmt(st.genes)}</td>
                  <td class="num">{fmt(st.meanLength)} bp</td>
                  <td class="num">{fmt(st.medianLength)} bp</td>
                  <td class="num">{(st.gc * 100).toFixed(1)}%</td>
                  {#each STOPS as s}<td class="num">{pctOf(st.stops[s], st.genes)}</td>{/each}
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
      </div>

      <div class="panel">
        <h2>Gene length by start group</h2>
        <p class="note"><i style:background={START_COLORS.ATG}></i> ATG genes <i style:background={START_COLORS.GTG}></i> Alternative start genes. Each bar is the share of that group's genes in a 300 bp step.</p>
        <div class="chart">{@html lengthSvg()}</div>
      </div>

      <ResultActions
        toolId="start-codons"
        outputs={[
          { label: "Numbers (CSV)", filename: `${stem}_codon_stats.csv`, mime: "text/csv", text: statsCsv },
          { label: "Length chart (SVG)", filename: `${stem}_lengths.svg`, mime: "image/svg+xml", text: () => lengthSvg(800, true) },
          { label: "Length chart (PNG)", filename: `${stem}_lengths.png`, mime: "image/png", text: () => svgToPng(lengthSvg(800, true), 800, 220) },
        ]}
        {send}
      />
    {/if}
  {/snippet}
</SeqTool>

<style>
  .two {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
    gap: 12px;
  }
  .hrow {
    display: grid;
    grid-template-columns: 70px 1fr 110px;
    gap: 10px;
    align-items: center;
    font-size: 13.5px;
    padding: 4px 0;
  }
  .lab {
    font-weight: 650;
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }
  .track {
    height: 12px;
    border-radius: 6px;
    background: var(--bg);
    overflow: hidden;
    display: block;
  }
  .track span {
    display: block;
    height: 100%;
    border-radius: 6px;
  }
  .val {
    text-align: right;
    font-variant-numeric: tabular-nums;
  }
  i {
    display: inline-block;
    width: 11px;
    height: 11px;
    border-radius: 3px;
    vertical-align: -1px;
    margin: 0 2px 0 6px;
  }
  .lab i {
    margin: 0;
  }
  .chart :global(svg) {
    width: 100%;
    height: auto;
    color: var(--ink);
  }
</style>
