<script lang="ts">
  import { onDestroy } from "svelte";
  import { Job } from "../sequences/job.svelte";
  import ResultActions from "../sequences/ResultActions.svelte";
  import SeqTool from "../sequences/SeqTool.svelte";
  import SequenceInput, { type InputSummary } from "../sequences/SequenceInput.svelte";
  import { baseName, csv, fmt, PAGE } from "../sequences/util";
  import { svgToPng } from "../alignment/treedraw";
  import { hydroLayout, hydropathySvg, hydrophobicStretches, PRINT_COLORS, screenColors } from "./charts";
  import { HBA_HUMAN } from "./examples";
  import { AA_GROUP, type ProteinProps } from "./protparam";
  import { createProteinRunner } from "./runner";

  type Row = { id: string; length: number; mass: number; pI: number; charge: number; gravy: number; instability: number; ext: number };
  type Out = { id: string; desc: string; seq: string; props: ProteinProps; profile: { pos: number; value: number }[]; table: Row[] };

  const runner = createProteinRunner();
  const job = new Job<Out>(runner, "main");
  onDestroy(() => runner.destroy());

  let text = $state("");
  let name = $state("");
  let record = $state(0);
  let summary = $state<InputSummary | null>(null);
  let windowSize = $state(9);
  let hover = $state<{ pos: number; value: number } | null>(null);
  let page = $state(0);

  const WINDOWS = [
    { v: 5, t: "5" },
    { v: 9, t: "9 (surface)" },
    { v: 13, t: "13" },
    { v: 19, t: "19 (membrane)" },
  ];

  $effect(() => {
    const payload = { text, record, window: windowSize };
    if (!text.trim()) return job.clear();
    job.schedule("props", payload);
  });

  const res = $derived(job.result);
  const p = $derived(res?.props);
  const stem = $derived(baseName(name, summary));
  $effect(() => {
    void res;
    hover = null;
  });
  $effect(() => {
    void text;
    page = 0;
  });

  // Chart size and colours follow the page and theme.
  let W = $state(720);
  const H = 240;
  let theme = $state(0);
  $effect(() => {
    const mo = new MutationObserver(() => theme++);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme", "class"] });
    return () => mo.disconnect();
  });
  const chart = $derived.by(() => {
    void theme;
    if (!res || !res.profile.length) return null;
    return {
      svg: hydropathySvg(res.seq.length, res.profile, windowSize, W, H, screenColors(), `Hydropathy along ${res.id}`),
      layout: hydroLayout(res.seq.length, res.profile, W, H),
    };
  });
  const stretches = $derived(res && windowSize >= 15 ? hydrophobicStretches(res.profile, windowSize, res.seq.length) : []);

  function onPointer(e: PointerEvent) {
    if (!res || !chart) return;
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W;
    const { pad } = chart.layout;
    const f = (px - pad.l) / (W - pad.l - pad.r);
    if (f < 0 || f > 1) return;
    const pos = 1 + f * (res.seq.length - 1);
    let best = res.profile[0];
    for (const q of res.profile) if (Math.abs(q.pos - pos) < Math.abs(best.pos - pos)) best = q;
    hover = best;
  }

  const exportSvg = () => hydropathySvg(res!.seq.length, res!.profile, windowSize, 900, 300, PRINT_COLORS);

  function stability(v: number) {
    return v > 40 ? "Probably unstable (over 40)" : "Probably stable (40 or less)";
  }

  const facts = $derived(
    p
      ? [
          ["Length", `${fmt(p.length)} amino acids`],
          ["Mass (average)", `${fmt(p.massAverage, 2)} Da`],
          ["Mass (monoisotopic)", `${fmt(p.massMono, 4)} Da`],
          ["Isoelectric point (pI)", p.pI.toFixed(2)],
          ["Charge at pH 7", p.chargeAt7.toFixed(2)],
          ["Positive residues (R + K)", fmt(p.positive)],
          ["Negative residues (D + E)", fmt(p.negative)],
          ["Extinction coefficient, cystines formed", `${fmt(p.extinctionCystines)} M⁻¹ cm⁻¹ at 280 nm`],
          ["Extinction coefficient, cysteines reduced", `${fmt(p.extinctionReduced)} M⁻¹ cm⁻¹`],
          ["Absorbance of 1 mg/mL (Abs 0.1%)", p.abs01 === null ? "Not defined (no W, Y or C)" : p.abs01.toFixed(3)],
          ["Instability index", `${p.instability.toFixed(2)}: ${stability(p.instability)}`],
          ["Aliphatic index", p.aliphatic.toFixed(2)],
          ["GRAVY (average hydropathy)", p.gravy.toFixed(3)],
          ["Aromaticity (F + W + Y)", p.aromaticity.toFixed(3)],
          ["Hydrophobic residues (A, I, L, M, F, W, V)", `${p.groups.hydrophobic.toFixed(1)}%`],
          ["Hydrophilic residues (R, N, D, Q, E, H, K, S, T, Y, C)", `${p.groups.hydrophilic.toFixed(1)}%`],
          ["Glycine and proline (G, P)", `${p.groups.other.toFixed(1)}%`],
        ]
      : [],
  );

  const maxPct = $derived(p ? Math.max(1, ...p.composition.map((c) => c.percent)) : 1);
  const shownComp = $derived(p ? p.composition.filter((c, i) => i < 20 || c.count > 0) : []);

  const propsCsv = () => csv([["property", "value"], ...facts.map(([k, v]) => [k, v])]);
  const compCsv = () => csv([["amino_acid", "count", "percent"], ...p!.composition.map((c) => [c.letter, c.count, c.percent.toFixed(3)])]);
  const hydroCsv = () => csv([["residue", `hydropathy_window_${windowSize}`], ...res!.profile.map((q) => [q.pos, q.value.toFixed(4)])]);
  const tableCsv = () =>
    csv([
      ["sequence", "length", "mass_da", "pI", "charge_pH7", "gravy", "instability_index", "extinction_coefficient"],
      ...res!.table.map((r) => [r.id, r.length, r.mass.toFixed(2), r.pI.toFixed(2), r.charge.toFixed(2), r.gravy.toFixed(3), r.instability.toFixed(2), r.ext]),
    ]);
</script>

<SeqTool toolId="protein-props" busy={job.busy} progress={job.progress} error={job.error} onCancel={() => job.cancel()}>
  {#snippet controls()}
    <SequenceInput {runner} accept={["protein"]} bind:text bind:name bind:record bind:summary pickRecord example={{ name: "Example", text: HBA_HUMAN }} label="Protein" />
    <div class="field">
      <span>Hydropathy window</span>
      <div class="seg" role="group" aria-label="Hydropathy window">
        {#each WINDOWS as w}
          <button type="button" aria-pressed={windowSize === w.v} onclick={() => (windowSize = w.v)}>{w.t}</button>
        {/each}
      </div>
      <span class="note">9 shows surface regions. 19 finds stretches long enough to cross a membrane.</span>
    </div>
    <p class="note">Same methods as ExPASy ProtParam. Everything runs on your device.</p>
  {/snippet}

  {#snippet results()}
    {#if !text.trim()}
      <p class="empty">Paste a protein sequence, or try the example: Human haemoglobin alpha.</p>
    {:else if res && p}
      <div class="tiles">
        <div class="tile"><span class="k">Length</span><span class="v">{fmt(p.length)} aa</span></div>
        <div class="tile"><span class="k">Mass</span><span class="v">{(p.massAverage / 1000).toFixed(2)} kDa</span></div>
        <div class="tile"><span class="k">pI</span><span class="v">{p.pI.toFixed(2)}</span></div>
        <div class="tile"><span class="k">GRAVY</span><span class="v">{p.gravy.toFixed(3)}</span></div>
        <div class="tile"><span class="k">Hydrophobic / hydrophilic</span><span class="v">{p.groups.hydrophobic.toFixed(0)}% / {p.groups.hydrophilic.toFixed(0)}%</span></div>
      </div>
      {#if p.unknown || p.trimmedStop}
        <p class="note">
          {#if p.trimmedStop}The stop (*) at the end was left out.{/if}
          {#if p.unknown}{fmt(p.unknown)} letter{p.unknown === 1 ? "" : "s"} ({p.unknownLetters}) {p.unknown === 1 ? "is" : "are"} not standard amino acids and were left out of mass, pI and hydropathy.{/if}
        </p>
      {/if}
      {#if res.table.length}<p class="note">The file has {fmt(res.table.length)} proteins. Details below are for {res.id}; all of them are in the table at the end.</p>{/if}

      <div class="panel">
        <h2>Properties</h2>
        <dl class="facts">
          {#each facts as [k, v]}<dt>{k}</dt><dd>{v}</dd>{/each}
        </dl>
      </div>

      {#if chart}
        <div class="panel" bind:clientWidth={null, (w) => (W = Math.max(300, (w ?? 0) - 28))}>
          <div class="chart-head">
            <h2>Hydropathy (Kyte and Doolittle)</h2>
            <span class="readout" aria-live="polite">
              {#if hover}Residue {fmt(hover.pos)}: <strong>{hover.value.toFixed(2)}</strong>{:else}<span class="muted">Point at the chart to read a value.</span>{/if}
            </span>
          </div>
          <div
            class="chart"
            style:width="{W}px"
            style:height="{H}px"
            role="img"
            aria-label="Hydropathy along {res.id}, window {windowSize}"
            onpointermove={onPointer}
            onpointerdown={onPointer}
            onpointerleave={(e) => e.pointerType === "mouse" && (hover = null)}
          >
            {@html chart.svg}
            {#if hover}
              <svg class="over" width={W} height={H} aria-hidden="true">
                <line x1={chart.layout.x(hover.pos)} x2={chart.layout.x(hover.pos)} y1={chart.layout.pad.t} y2={H - chart.layout.pad.b} class="cursor" />
                <circle cx={chart.layout.x(hover.pos)} cy={chart.layout.y(hover.value)} r="4" class="dot" />
              </svg>
            {/if}
          </div>
          <p class="note">
            Above 0 is water-avoiding, below 0 water-loving. Window {windowSize}.
            {#if windowSize >= 15}
              Dashed line: 1.6. {stretches.length ? `Shaded: ${stretches.length} stretch${stretches.length === 1 ? "" : "es"} above it, possible membrane spans (${stretches.map((s) => `${s.from}-${s.to}`).join(", ")}). A signal peptide near the start can show up too.` : "Nothing stays above it, so no clear membrane span."}
            {/if}
          </p>
        </div>
      {:else}
        <p class="note">The protein is too short for a hydropathy chart.</p>
      {/if}

      <div class="panel">
        <h2>Amino acid composition</h2>
        <div class="comp" role="table" aria-label="Amino acid composition">
          {#each shownComp as c}
            <div class="crow" role="row">
              <span class="aa" role="cell">{c.letter}</span>
              <span class="bar" role="cell"><i class={AA_GROUP[c.letter] || "other"} style:width="{(c.percent / maxPct) * 100}%"></i></span>
              <span class="pct" role="cell">{c.percent.toFixed(1)}%</span>
              <span class="cnt" role="cell">{fmt(c.count)}</span>
            </div>
          {/each}
        </div>
        <p class="note legend">
          <span><i class="hydrophobic"></i>Water-avoiding</span>
          <span><i class="polar"></i>Polar</span>
          <span><i class="positive"></i>Positive</span>
          <span><i class="negative"></i>Negative</span>
          <span><i class="special"></i>G and P</span>
        </p>
      </div>

      <ResultActions
        toolId="protein-props"
        send={[{ kind: "protein", name: `${stem}.faa`, label: "same protein", text: () => text }]}
        outputs={[
          { label: "Properties (CSV)", filename: `${stem}_properties.csv`, mime: "text/csv", text: propsCsv },
          { label: "Composition (CSV)", filename: `${stem}_composition.csv`, mime: "text/csv", text: compCsv },
          ...(chart
            ? [
                { label: "Hydropathy (CSV)", filename: `${stem}_hydropathy_w${windowSize}.csv`, mime: "text/csv", text: hydroCsv },
                { label: "Hydropathy chart (SVG)", filename: `${stem}_hydropathy.svg`, mime: "image/svg+xml", text: exportSvg },
                { label: "Hydropathy chart (PNG)", filename: `${stem}_hydropathy.png`, mime: "image/png", text: () => svgToPng(exportSvg(), 900, 300) },
              ]
            : []),
          ...(res.table.length ? [{ label: "All proteins (CSV)", filename: `${stem}_all_properties.csv`, mime: "text/csv", text: tableCsv }] : []),
        ]}
      />

      {#if res.table.length}
        {@const pages = Math.ceil(res.table.length / PAGE)}
        <div class="panel">
          <h2>All proteins</h2>
          <div class="scroll-x">
            <table class="data">
              <thead>
                <tr><th>Protein</th><th class="num">Length</th><th class="num">Mass (Da)</th><th class="num">pI</th><th class="num">Charge pH 7</th><th class="num">GRAVY</th></tr>
              </thead>
              <tbody>
                {#each res.table.slice(page * PAGE, page * PAGE + PAGE) as r, i}
                  <tr class:picked={page * PAGE + i === record}>
                    <td><button type="button" class="link" onclick={() => (record = page * PAGE + i)}>{r.id}</button></td>
                    <td class="num">{fmt(r.length)}</td>
                    <td class="num">{fmt(r.mass, 1)}</td>
                    <td class="num">{r.pI.toFixed(2)}</td>
                    <td class="num">{r.charge.toFixed(2)}</td>
                    <td class="num">{r.gravy.toFixed(3)}</td>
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
    {/if}
  {/snippet}
</SeqTool>

<style>
  h2 {
    margin: 0 0 10px;
    font-size: 15px;
  }
  .facts {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1.2fr);
    gap: 6px 16px;
    margin: 0;
    font-size: 14px;
  }
  .facts dt {
    color: var(--ink2);
  }
  .facts dd {
    margin: 0;
    font-variant-numeric: tabular-nums;
  }
  .chart-head {
    display: flex;
    gap: 10px;
    align-items: baseline;
    justify-content: space-between;
    flex-wrap: wrap;
  }
  .readout {
    font-size: 13px;
    font-variant-numeric: tabular-nums;
  }
  .chart {
    position: relative;
    touch-action: pan-y;
  }
  .chart :global(svg) {
    display: block;
  }
  .over {
    position: absolute;
    inset: 0;
    pointer-events: none;
  }
  .cursor {
    stroke: var(--ink3);
    stroke-dasharray: 3 3;
  }
  .dot {
    fill: var(--std);
    stroke: var(--panel);
    stroke-width: 2;
  }
  .comp {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
    gap: 4px 20px;
  }
  .crow {
    display: grid;
    grid-template-columns: 18px 1fr 52px 40px;
    gap: 8px;
    align-items: center;
    font-size: 13px;
    font-variant-numeric: tabular-nums;
  }
  .aa {
    font-family: ui-monospace, Consolas, monospace;
    font-weight: 650;
  }
  .bar {
    height: 10px;
    background: color-mix(in srgb, var(--rule) 55%, transparent);
    border-radius: 3px;
    overflow: hidden;
  }
  .bar i,
  .legend i {
    display: block;
    height: 100%;
    border-radius: 3px;
  }
  .pct,
  .cnt {
    text-align: right;
  }
  .cnt {
    color: var(--ink3);
  }
  .legend {
    display: flex;
    flex-wrap: wrap;
    gap: 6px 14px;
    margin-top: 10px;
  }
  .legend span {
    display: inline-flex;
    gap: 6px;
    align-items: center;
  }
  .legend i {
    width: 12px;
    height: 10px;
    display: inline-block;
  }
  .hydrophobic {
    background: #3b82c4;
  }
  .polar {
    background: #2fa36b;
  }
  .positive {
    background: #7a5ec8;
  }
  .negative {
    background: #d0533f;
  }
  .special {
    background: #c9820a;
  }
  .other {
    background: var(--ink3);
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
  @media (max-width: 560px) {
    .facts {
      grid-template-columns: 1fr;
      gap: 2px;
    }
    .facts dd {
      margin-bottom: 6px;
    }
  }
</style>
