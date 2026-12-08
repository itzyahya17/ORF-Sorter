<script lang="ts">
  import { onDestroy } from "svelte";
  import { overhang, type EnzymeHits } from "./enzymes";
  import { REGION_3K } from "./examples";
  import { Job } from "./job.svelte";
  import ResultActions from "./ResultActions.svelte";
  import { createRunner } from "./runner";
  import SeqTool from "./SeqTool.svelte";
  import SequenceInput, { type InputSummary } from "./SequenceInput.svelte";
  import { baseName, csv, fmt } from "./util";

  type Out = { hits: EnzymeHits[]; length: number; id: string };
  type Filter = "1" | "2" | "all" | "none";

  const runner = createRunner();
  const job = new Job<Out>(runner, "main");
  onDestroy(() => runner.destroy());

  let text = $state("");
  let name = $state("");
  let record = $state(0);
  let summary = $state<InputSummary | null>(null);
  let circular = $state(false);
  let filter = $state<Filter>("1");
  let find = $state("");
  let picked = $state<Set<string>>(new Set());

  $effect(() => {
    const payload = { text, record, circular };
    if (!text.trim()) return job.clear();
    job.schedule("sites", payload);
  });

  const res = $derived(job.result);
  const stem = $derived(baseName(name, summary));
  $effect(() => {
    void res;
    picked = new Set();
  });

  const FILTERS: { id: Filter; label: string }[] = [
    { id: "1", label: "Cut once" },
    { id: "2", label: "Cut once or twice" },
    { id: "all", label: "All that cut" },
    { id: "none", label: "Do not cut" },
  ];

  const list = $derived.by(() => {
    if (!res) return [];
    const q = find.trim().toLowerCase();
    return res.hits.filter((h) => {
      const n = h.cuts.length;
      const ok = filter === "1" ? n === 1 : filter === "2" ? n >= 1 && n <= 2 : filter === "all" ? n > 0 : n === 0;
      return ok && (!q || h.enzyme.name.toLowerCase().includes(q) || h.enzyme.site.toLowerCase().includes(q));
    });
  });

  /** Enzymes drawn on the map: the ones ticked, else the filtered list when it is short. */
  const onMap = $derived.by(() => {
    if (!res) return [];
    if (picked.size) return res.hits.filter((h) => picked.has(h.enzyme.name));
    return list.filter((h) => h.cuts.length).slice(0, 24);
  });

  function toggle(name: string) {
    const next = new Set(picked);
    if (next.has(name)) next.delete(name);
    else next.add(name);
    picked = next;
  }

  // Map layout: labels stacked in rows so they do not overlap.
  let W = $state(900);
  const marks = $derived.by(() => {
    if (!res) return { items: [], rows: 0 };
    const L = res.length;
    const all = onMap.flatMap((h) => h.cuts.map((c) => ({ name: h.enzyme.name, pos: c, x: 20 + (c / L) * (W - 40) })));
    all.sort((a, b) => a.x - b.x);
    const rowEnd: number[] = [];
    const items = all.slice(0, 400).map((m) => {
      const w = m.name.length * 7.2 + 10;
      let row = rowEnd.findIndex((end) => end < m.x - w / 2);
      if (row < 0) {
        row = rowEnd.length;
        rowEnd.push(0);
      }
      rowEnd[row] = m.x + w / 2;
      return { ...m, row };
    });
    return { items, rows: rowEnd.length };
  });
  const mapH = $derived(54 + marks.rows * 16);

  const table = () =>
    csv([
      ["enzyme", "site", "ends", "cuts", "cut_after_base", "fragments_bp"],
      ...res!.hits.map((h) => [h.enzyme.name, h.enzyme.site, overhang(h.enzyme), h.cuts.length, h.cuts.join(" "), h.cuts.length ? h.fragments.join(" ") : ""]),
    ]);
</script>

<SeqTool toolId="restriction-sites" busy={job.busy} progress={job.progress} error={job.error}>
  {#snippet controls()}
    <SequenceInput {runner} bind:text bind:name bind:record bind:summary pickRecord example={{ name: "Example", text: REGION_3K }} />
    <label class="check"><input type="checkbox" bind:checked={circular} /> Circular (plasmid)</label>
    <div class="field">
      <span>Show enzymes that</span>
      <div class="seg" role="group" aria-label="Show enzymes that">
        {#each FILTERS as f}<button type="button" aria-pressed={filter === f.id} onclick={() => (filter = f.id)}>{f.label}</button>{/each}
      </div>
    </div>
    <label class="field">
      <span>Find an enzyme</span>
      <input type="search" placeholder="Name or site, for example EcoRI or GGATCC" bind:value={find} />
    </label>
    <p class="note">{res ? res.hits.length : 61} common enzymes, both strands. Positions are where the top strand is cut ("cuts after base N").</p>
  {/snippet}

  {#snippet results()}
    {#if !text.trim()}
      <p class="empty">Paste DNA or load a plasmid to find restriction sites.</p>
    {:else if res}
      {#if onMap.length}
        <div class="panel" bind:clientWidth={null, (w) => (W = Math.max(280, (w ?? 0) - 28))}>
          <svg class="map" width={W} height={mapH} viewBox="0 0 {W} {mapH}" role="img" aria-label="Restriction map of {res.id}">
            <rect x="20" y={mapH - 30} width={W - 40} height="8" rx="4" class="dna" />
            {#each marks.items as m}
              <line x1={m.x} x2={m.x} y1={mapH - 34} y2={mapH - 18} class="cut" />
              <line x1={m.x} x2={m.x} y1={10 + m.row * 16 + 4} y2={mapH - 34} class="lead" />
              <text x={m.x} y={10 + m.row * 16} text-anchor="middle" class="lab">{m.name}</text>
            {/each}
            <text x="20" y={mapH - 4} class="tick">1</text>
            <text x={W - 20} y={mapH - 4} text-anchor="end" class="tick">{fmt(res.length)} bp{circular ? ", circular" : ""}</text>
          </svg>
          <p class="note">{picked.size ? "Showing the enzymes you ticked." : "Tick enzymes in the table to choose what the map shows."}</p>
        </div>
      {/if}

      <div class="panel tablewrap">
        {#if list.length}
          <div class="scroll-x">
            <table class="data">
              <thead>
                <tr><th><span class="sr-only">On map</span></th><th>Enzyme</th><th>Site</th><th>Ends</th><th class="num">Cuts</th><th>Cut after base</th><th>Fragments (bp)</th></tr>
              </thead>
              <tbody>
                {#each list as h (h.enzyme.name)}
                  <tr class:sel={picked.has(h.enzyme.name)}>
                    <td>
                      {#if h.cuts.length}
                        <input type="checkbox" aria-label="Show {h.enzyme.name} on the map" checked={picked.has(h.enzyme.name)} onchange={() => toggle(h.enzyme.name)} />
                      {/if}
                    </td>
                    <td><strong>{h.enzyme.name}</strong></td>
                    <td class="site">
                      {#if h.enzyme.cut > h.enzyme.site.length}{h.enzyme.site}<span class="caret">({h.enzyme.cut - h.enzyme.site.length}/{h.enzyme.cut2 - h.enzyme.site.length})</span>{:else}{h.enzyme.site.slice(0, h.enzyme.cut)}<span class="caret">^</span>{h.enzyme.site.slice(h.enzyme.cut)}{/if}
                    </td>
                    <td>{overhang(h.enzyme)}</td>
                    <td class="num">{h.cuts.length}</td>
                    <td class="pos">{h.cuts.slice(0, 12).map((c) => fmt(c)).join(", ")}{h.cuts.length > 12 ? `, … (${fmt(h.cuts.length - 12)} more)` : ""}</td>
                    <td class="pos">{h.cuts.length ? h.fragments.slice(0, 8).map((f) => fmt(f)).join(", ") + (h.fragments.length > 8 ? ", …" : "") : ""}</td>
                  </tr>
                {/each}
              </tbody>
            </table>
          </div>
        {:else}
          <p class="empty">No enzymes match.</p>
        {/if}
      </div>
      {@const shownWork = list.find((h) => picked.has(h.enzyme.name) && h.cuts.length) || list.find((h) => h.cuts.length && h.cuts.length <= 6)}
      {#if shownWork}
        {@const c = shownWork.cuts.slice(0, 6)}
        <details class="work">
          <summary>Show the working: Fragment sizes for {shownWork.enzyme.name}</summary>
          <p>{shownWork.enzyme.name} cuts after base {c.map((x) => fmt(x)).join(", ")}{shownWork.cuts.length > 6 ? ", …" : ""}. Each fragment is the gap between two cuts:</p>
          <ul>
            {#if circular}
              {#each c as x, k}
                {#if k + 1 < shownWork.cuts.length}
                  <li>{fmt(shownWork.cuts[k + 1])} − {fmt(x)} = <strong>{fmt(shownWork.cuts[k + 1] - x)} bp</strong></li>
                {:else}
                  <li>Round the circle: ({fmt(res.length)} − {fmt(x)}) + {fmt(shownWork.cuts[0])} = <strong>{fmt(res.length - x + shownWork.cuts[0])} bp</strong></li>
                {/if}
              {/each}
            {:else}
              <li>{fmt(c[0])} − 0 = <strong>{fmt(c[0])} bp</strong> (from the start)</li>
              {#each c.slice(1) as x, k}<li>{fmt(x)} − {fmt(c[k])} = <strong>{fmt(x - c[k])} bp</strong></li>{/each}
              {#if shownWork.cuts.length <= 6}<li>{fmt(res.length)} − {fmt(c[c.length - 1])} = <strong>{fmt(res.length - c[c.length - 1])} bp</strong> (to the end)</li>{/if}
            {/if}
          </ul>
          <p class="note">The sizes add up to the whole {circular ? "circle" : "sequence"}, {fmt(res.length)} bp. Tick an enzyme in the table to see its working.</p>
        </details>
      {/if}
      <ResultActions toolId="restriction-sites" outputs={[{ label: "Table (CSV)", filename: `${stem}_restriction_sites.csv`, mime: "text/csv", text: table }]} send={[{ kind: "dna", name: `${stem}.fasta`, label: "same sequence", text: () => text }]} />
    {/if}
  {/snippet}
</SeqTool>

<style>
  .map {
    width: 100%;
    height: auto;
    display: block;
  }
  .dna {
    fill: color-mix(in srgb, var(--std) 30%, var(--panel));
  }
  .cut {
    stroke: var(--ink);
    stroke-width: 1.5;
  }
  .lead {
    stroke: var(--ink3);
    stroke-width: 0.75;
    stroke-dasharray: 2 2;
  }
  .lab {
    font-size: 12px;
    font-weight: 650;
    fill: var(--ink);
  }
  .tick {
    font-size: 11px;
    fill: var(--ink2);
  }
  .tablewrap {
    padding: 0;
    overflow: hidden;
  }
  .site {
    font-family: ui-monospace, "Cascadia Mono", Consolas, monospace;
    white-space: nowrap;
  }
  .caret {
    color: var(--alt);
    font-weight: 700;
  }
  .pos {
    min-width: 140px;
  }
  td:nth-child(4) {
    white-space: nowrap;
  }
  td input[type="checkbox"] {
    width: 18px;
    height: 18px;
    min-height: 0;
    accent-color: var(--std);
  }
  .work {
    font-size: 14px;
  }
  .work summary {
    cursor: pointer;
    font-weight: 600;
  }
  .work p,
  .work ul {
    margin: 6px 0;
    font-variant-numeric: tabular-nums;
  }
</style>
