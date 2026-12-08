<script lang="ts">
  import { onDestroy } from "svelte";
  import type { GcWindow, SetStats } from "./dna";
  import { REGION_20K } from "./examples";
  import { Job } from "./job.svelte";
  import ResultActions from "./ResultActions.svelte";
  import { createRunner } from "./runner";
  import SeqTool from "./SeqTool.svelte";
  import SequenceInput, { type InputSummary } from "./SequenceInput.svelte";
  import { baseName, csv, fmt, PAGE } from "./util";

  type Out = { stats: SetStats; windows: GcWindow[]; id: string; length: number };
  type Metric = "gc" | "skew" | "cumSkew";

  const runner = createRunner();
  const job = new Job<Out>(runner, "main");
  onDestroy(() => runner.destroy());

  let text = $state("");
  let name = $state("");
  let record = $state(0);
  let summary = $state<InputSummary | null>(null);
  let auto = $state(true);
  let windowSize = $state(500);
  let step = $state(250);
  let metric = $state<Metric>("gc");
  let hover = $state<GcWindow | null>(null);
  let page = $state(0);

  /** A window that gives about 400 points along the sequence, rounded to a tidy number. */
  function autoWindow(len: number): number {
    const raw = Math.max(20, len / 400);
    const mag = 10 ** Math.floor(Math.log10(raw));
    const n = [1, 2, 5, 10].map((m) => m * mag).find((v) => v >= raw) || raw;
    return Math.min(n, Math.max(1, len));
  }

  const recLen = $derived(summary?.records[Math.min(record, (summary?.records.length || 1) - 1)]?.length || 0);
  $effect(() => {
    if (auto && recLen) {
      windowSize = autoWindow(recLen);
      step = Math.max(1, Math.round(windowSize / 2));
    }
  });

  $effect(() => {
    const payload = { text, record, window: Math.max(1, windowSize || 1), step: Math.max(1, step || 1) };
    if (!text.trim()) return job.clear();
    job.schedule("gc", payload);
  });

  const res = $derived(job.result);
  const stem = $derived(baseName(name, summary));
  $effect(() => {
    void res;
    hover = null;
    page = 0;
  });

  // Chart geometry.
  let W = $state(800);
  const H = 240;
  const PAD = { l: 44, r: 10, t: 12, b: 28 };
  const plot = $derived.by(() => {
    if (!res || !res.windows.length) return null;
    const ws = res.windows;
    const val = (w: GcWindow) => (metric === "gc" ? w.gc * 100 : metric === "skew" ? w.skew : w.cumSkew);
    let lo = Infinity;
    let hi = -Infinity;
    for (const w of ws) {
      const v = val(w);
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
    if (metric === "gc") {
      lo = Math.max(0, Math.floor((lo - 2) / 5) * 5);
      hi = Math.min(100, Math.ceil((hi + 2) / 5) * 5);
    } else if (metric === "skew") {
      const m = Math.max(Math.abs(lo), Math.abs(hi), 0.05);
      lo = -m;
      hi = m;
    }
    if (hi === lo) hi = lo + 1;
    const L = Math.max(1, res.length);
    const x = (pos: number) => PAD.l + ((pos - 1) / L) * (W - PAD.l - PAD.r);
    const y = (v: number) => PAD.t + (1 - (v - lo) / (hi - lo)) * (H - PAD.t - PAD.b);
    // At most about 1600 points: keep the lowest and highest value in each pixel bucket.
    const bucket = Math.max(1, Math.ceil(ws.length / 800));
    const pts: string[] = [];
    for (let i = 0; i < ws.length; i += bucket) {
      let a = ws[i];
      let b = ws[i];
      for (let j = i; j < Math.min(ws.length, i + bucket); j++) {
        if (val(ws[j]) < val(a)) a = ws[j];
        if (val(ws[j]) > val(b)) b = ws[j];
      }
      const first = a.start <= b.start ? a : b;
      const second = first === a ? b : a;
      for (const w of first === second ? [first] : [first, second]) pts.push(`${x((w.start + w.end) / 2).toFixed(1)},${y(val(w)).toFixed(1)}`);
    }
    const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => lo + f * (hi - lo));
    const xt = [0, 0.25, 0.5, 0.75, 1].map((f) => Math.round(1 + f * (L - 1)));
    const mean = metric === "gc" ? res.stats.perRecord[Math.min(record, res.stats.perRecord.length - 1)]?.gc * 100 : metric === "skew" ? 0 : null;
    return { pts: pts.join(" "), ticks, xt, x, y, lo, hi, mean, val };
  });

  function onPointer(e: PointerEvent) {
    if (!res || !plot) return;
    const svg = e.currentTarget as SVGSVGElement;
    const r = svg.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W;
    const f = (px - PAD.l) / (W - PAD.l - PAD.r);
    if (f < 0 || f > 1) return;
    const pos = 1 + f * (res.length - 1);
    const ws = res.windows;
    let lo = 0;
    let hi = ws.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if ((ws[mid].start + ws[mid].end) / 2 < pos) lo = mid + 1;
      else hi = mid;
    }
    hover = ws[lo];
  }

  function label(v: number) {
    return metric === "gc" ? `${v.toFixed(0)}%` : v.toFixed(metric === "skew" ? 2 : 1);
  }

  const METRICS: { id: Metric; label: string }[] = [
    { id: "gc", label: "GC %" },
    { id: "skew", label: "GC skew" },
    { id: "cumSkew", label: "Cumulative skew" },
  ];

  const windowsCsv = () =>
    csv([
      ["start", "end", "gc_percent", "gc_skew", "cumulative_skew"],
      ...res!.windows.map((w) => [w.start, w.end, (w.gc * 100).toFixed(3), w.skew.toFixed(5), w.cumSkew.toFixed(5)]),
    ]);
  const recordsCsv = () =>
    csv([["sequence", "length", "gc_percent"], ...res!.stats.perRecord.map((r) => [r.id, r.length, (r.gc * 100).toFixed(3)])]);
  function chartSvg(): string {
    const p = plot!;
    const colour = metric === "gc" ? "#0E7C74" : "#C9820A";
    const grid = p.ticks
      .map((t) => `<line x1="${PAD.l}" x2="${W - PAD.r}" y1="${p.y(t)}" y2="${p.y(t)}" stroke="#dde3ea"/><text x="${PAD.l - 6}" y="${p.y(t) + 4}" text-anchor="end" font-size="11" fill="#4a5866">${label(t)}</text>`)
      .join("");
    const xt = p.xt
      .map((v, i) => `<text x="${p.x(v)}" y="${H - 8}" text-anchor="${i === 0 ? "start" : i === p.xt.length - 1 ? "end" : "middle"}" font-size="11" fill="#4a5866">${fmt(v)}</text>`)
      .join("");
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" font-family="Segoe UI, sans-serif"><rect width="${W}" height="${H}" fill="#fff"/>${grid}${xt}<polyline points="${p.pts}" fill="none" stroke="${colour}" stroke-width="1.5"/></svg>\n`;
  }
  const multi = $derived((res?.stats.records || 0) > 1);
</script>

<SeqTool toolId="gc-content" busy={job.busy} progress={job.progress} error={job.error}>
  {#snippet controls()}
    <SequenceInput {runner} bind:text bind:name bind:record bind:summary pickRecord example={{ name: "Example", text: REGION_20K }} />
    <div class="opts">
      <label class="field">
        <span>Window (bp)</span>
        <input type="number" min="1" bind:value={windowSize} oninput={() => (auto = false)} />
      </label>
      <label class="field">
        <span>Step (bp)</span>
        <input type="number" min="1" bind:value={step} oninput={() => (auto = false)} />
      </label>
    </div>
    <label class="check"><input type="checkbox" bind:checked={auto} /> Pick window size for me</label>
    <p class="note">GC skew is (G - C) / (G + C). In many bacteria the cumulative skew is lowest near the origin of replication and highest near the terminus.</p>
  {/snippet}

  {#snippet results()}
    {#if !text.trim()}
      <p class="empty">Paste DNA or load a genome to see its GC content.</p>
    {:else if res}
      <div class="tiles">
        <div class="tile"><span class="k">GC</span><span class="v">{(res.stats.gc * 100).toFixed(2)}%</span></div>
        <div class="tile"><span class="k">AT</span><span class="v">{res.stats.total ? (100 - res.stats.gc * 100).toFixed(2) : "0"}%</span></div>
        <div class="tile"><span class="k">Length</span><span class="v">{fmt(res.stats.total)} bp</span></div>
        <div class="tile"><span class="k">N and other codes</span><span class="v">{fmt(res.stats.total - ["A", "C", "G", "T", "U"].reduce((a, k) => a + (res.stats.counts[k] || 0), 0))}</span></div>
      </div>
      {#if multi}<p class="note">GC over all {fmt(res.stats.records)} sequences. The chart shows {res.id}.</p>{/if}
      {@const n = (k: string) => res.stats.counts[k] || 0}
      {@const gcN = n("G") + n("C") + n("S")}
      {@const allN = gcN + n("A") + n("T") + n("U") + n("W")}
      <details class="work">
        <summary>Show the working</summary>
        <p>
          GC % = (G + C) ÷ (A + C + G + T) × 100<br />
          = ({fmt(n("G"))} + {fmt(n("C"))}{n("S") ? ` + ${fmt(n("S"))} S` : ""}) ÷ ({fmt(n("A"))} + {fmt(n("C"))} + {fmt(n("G"))} + {fmt(n("T") + n("U"))}{n("S") || n("W") ? ` + ${fmt(n("S") + n("W"))} S/W` : ""}) × 100<br />
          = {fmt(gcN)} ÷ {fmt(allN)} × 100 = <strong>{(res.stats.gc * 100).toFixed(2)}%</strong>
        </p>
        <p class="note">N and other letters that could be either are left out. S (G or C) counts as GC and W (A or T) as AT.</p>
      </details>

      {#if plot}
        <div class="panel" bind:clientWidth={null, (w) => (W = Math.max(280, (w ?? 0) - 28))}>
          <div class="chart-head">
            <div class="seg" role="group" aria-label="Chart">
              {#each METRICS as m}
                <button type="button" aria-pressed={metric === m.id} onclick={() => (metric = m.id)}>{m.label}</button>
              {/each}
            </div>
            <span class="readout" aria-live="polite">
              {#if hover}
                {fmt(hover.start)} to {fmt(hover.end)}: <strong>{metric === "gc" ? `${(hover.gc * 100).toFixed(1)}%` : (metric === "skew" ? hover.skew : hover.cumSkew).toFixed(3)}</strong>
              {:else}
                <span class="muted">Point at the chart to read a window.</span>
              {/if}
            </span>
          </div>
          <svg
            class="chart"
            width={W}
            height={H}
            viewBox="0 0 {W} {H}"
            role="img"
            aria-label="{METRICS.find((m) => m.id === metric)?.label} along the sequence, {fmt(res.windows.length)} windows"
            onpointermove={onPointer}
            onpointerdown={onPointer}
            onpointerleave={(e) => e.pointerType === "mouse" && (hover = null)}
          >
            {#each plot.ticks as t}
              <line x1={PAD.l} x2={W - PAD.r} y1={plot.y(t)} y2={plot.y(t)} class="grid" />
              <text x={PAD.l - 6} y={plot.y(t) + 4} text-anchor="end" class="tick">{label(t)}</text>
            {/each}
            {#each plot.xt as v, i}
              <text x={plot.x(v)} y={H - 8} text-anchor={i === 0 ? "start" : i === plot.xt.length - 1 ? "end" : "middle"} class="tick">{fmt(v)}</text>
            {/each}
            {#if plot.mean !== null && plot.mean !== undefined}
              <line x1={PAD.l} x2={W - PAD.r} y1={plot.y(plot.mean)} y2={plot.y(plot.mean)} class="mean" />
            {/if}
            <polyline points={plot.pts} class="line" class:skew={metric !== "gc"} />
            {#if hover}
              <line x1={plot.x((hover.start + hover.end) / 2)} x2={plot.x((hover.start + hover.end) / 2)} y1={PAD.t} y2={H - PAD.b} class="cursor" />
              <circle cx={plot.x((hover.start + hover.end) / 2)} cy={plot.y(plot.val(hover))} r="4" class="dot" />
            {/if}
          </svg>
          <p class="note">{fmt(res.windows.length)} windows of {fmt(windowSize)} bp, step {fmt(step)} bp.{plot.mean !== null && metric === "gc" ? " Dashed line: Average." : ""}</p>
        </div>
      {:else}
        <p class="note">The sequence is shorter than one window.</p>
      {/if}

      {#if multi}
        {@const pages = Math.ceil(res.stats.perRecord.length / PAGE)}
        <div class="panel">
          <h2>GC per sequence</h2>
          <div class="scroll-x">
            <table class="data">
              <thead><tr><th>Sequence</th><th class="num">Length</th><th class="num">GC</th></tr></thead>
              <tbody>
                {#each res.stats.perRecord.slice(page * PAGE, page * PAGE + PAGE) as r}
                  <tr><td>{r.id}</td><td class="num">{fmt(r.length)} bp</td><td class="num">{(r.gc * 100).toFixed(2)}%</td></tr>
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

      <ResultActions
        toolId="gc-content"
        outputs={[
          { label: "Windows (CSV)", filename: `${stem}_gc_windows.csv`, mime: "text/csv", text: windowsCsv },
          ...(plot ? [{ label: "Chart (SVG)", filename: `${stem}_${metric}.svg`, mime: "image/svg+xml", text: chartSvg }] : []),
          ...(multi ? [{ label: "GC per sequence (CSV)", filename: `${stem}_gc_per_sequence.csv`, mime: "text/csv", text: recordsCsv }] : []),
        ]}
        send={[{ kind: "dna", name: `${stem}.fasta`, label: "same sequence", text: () => text }]}
      />
    {/if}
  {/snippet}
</SeqTool>

<style>
  .chart-head {
    display: flex;
    gap: 10px;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    margin-bottom: 8px;
  }
  .readout {
    font-size: 13px;
    font-variant-numeric: tabular-nums;
  }
  .chart {
    display: block;
    touch-action: pan-y;
  }
  .grid {
    stroke: var(--rule);
  }
  .tick {
    font-size: 11px;
    fill: var(--ink2);
  }
  .line {
    fill: none;
    stroke: var(--std);
    stroke-width: 1.5;
    stroke-linejoin: round;
  }
  .line.skew {
    stroke: var(--alt);
  }
  .mean {
    stroke: var(--ink3);
    stroke-dasharray: 5 4;
  }
  .cursor {
    stroke: var(--ink3);
  }
  .dot {
    fill: var(--panel);
    stroke: var(--ink);
    stroke-width: 2;
  }
  .pager {
    display: flex;
    gap: 10px;
    align-items: center;
    justify-content: center;
    padding-top: 10px;
    font-size: 13px;
  }
  .work {
    font-size: 14px;
  }
  .work summary {
    cursor: pointer;
    font-weight: 600;
  }
  .work p {
    margin: 6px 0;
    font-variant-numeric: tabular-nums;
  }
</style>
