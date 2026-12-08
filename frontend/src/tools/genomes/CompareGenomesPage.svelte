<script lang="ts">
  import { onDestroy } from "svelte";
  import { svgToPng } from "../alignment/treedraw";
  import ResultActions from "../sequences/ResultActions.svelte";
  import SeqTool from "../sequences/SeqTool.svelte";
  import SequenceInput, { type InputSummary } from "../sequences/SequenceInput.svelte";
  import { csv, fmt, PAGE } from "../sequences/util";
  import { Cancelled } from "../sequences/runner";
  import { MAP_PRINT, mapScreenColors } from "./GenomeMap.svelte";
  import { startKey, STARTS, type CGene, type Pair } from "./compare";
  import { comparisonSvg, SAME_COLOR, TURNED_COLOR, UNIQUE_COLOR } from "./comparemap";
  import type { CompareResult } from "./genomes.worker";
  import { bp } from "./map";
  import { createGenomeRunner } from "./runner";

  const TOOL = "compare-genomes";
  const MAX_GENOMES = 6;
  const runner = createGenomeRunner();
  onDestroy(() => runner.destroy());

  type Slot = { key: number; text: string; name: string; summary: InputSummary | null; gff: string; gffName: string };
  let nextKey = 0;
  const slot = (): Slot => ({ key: nextKey++, text: "", name: "", summary: null, gff: "", gffName: "" });
  let slots = $state<Slot[]>([slot(), slot()]);
  let table = $state(11);
  let minIdentity = $state(50);

  let busy = $state(false);
  let progress = $state(0);
  let phase = $state("");
  let error = $state("");
  let result = $state.raw<CompareResult | null>(null);

  let filter = $state("all");
  let page = $state(0);
  let pairPick = $state(0);
  let width = $state(700);
  let theme = $state(0);

  $effect(() => {
    const mo = new MutationObserver(() => theme++);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme", "class"] });
    return () => mo.disconnect();
  });

  // File name, else the first sequence's name, else "Genome 1". Two genomes never share a name.
  const baseLabel = (s: Slot, k: number) =>
    s.name && s.name !== "Pasted text" ? s.name.replace(/\.(fa|fasta|fna|fsa|gb|gbk|genbank|txt)$/i, "") : s.summary?.records[0]?.id || `Genome ${k + 1}`;
  const label = (s: Slot, k: number) => {
    const b = baseLabel(s, k);
    return slots.some((t, j) => j !== k && baseLabel(t, j) === b) ? `${b} (${k + 1})` : b;
  };
  const ready = $derived(slots.filter((s) => s.summary && s.summary.total > 0 && s.summary.kind !== "protein").length);
  const canRun = $derived(ready === slots.length && slots.length >= 2 && !busy);

  async function loadGff(s: Slot, e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const f = input.files?.[0];
    input.value = "";
    if (!f) return;
    const text = await f.text();
    if (!/\tCDS\t/.test(text)) {
      error = `${f.name} has no CDS lines. Use a GFF3 file from NCBI or Prodigal.`;
      return;
    }
    error = "";
    s.gff = text;
    s.gffName = f.name;
  }

  async function run() {
    busy = true;
    progress = 0;
    phase = "Starting";
    error = "";
    try {
      const r = await runner.run<CompareResult>(
        "compare",
        "compare",
        { genomes: slots.map((s, k) => ({ name: label(s, k), text: s.text, gff: s.gff || undefined })), table, minIdentity, minCoverage: 60 },
        (f, note) => {
          progress = f;
          if (note) phase = note;
        },
      );
      result = r;
      filter = "all";
      page = 0;
      pairPick = 0;
    } catch (e) {
      if (!(e instanceof Cancelled)) error = e instanceof Error ? e.message : String(e);
    } finally {
      busy = false;
    }
  }

  function cancel() {
    runner.cancel();
    busy = false;
  }

  /* ---------- Derived views of the result ---------- */

  const n = $derived(result?.genomes.length || 0);
  // Pair of each gene with each other genome: key "g|i|h" gives the pair to genome h.
  const pairOf = $derived.by(() => {
    const m = new Map<string, Pair>();
    for (const set of result?.sets || [])
      for (const p of set.pairs) {
        m.set(`${set.ga}|${p.a}|${set.gb}`, p);
        m.set(`${set.gb}|${p.b}|${set.ga}`, { ...p, a: p.b, b: p.a, shift: -p.shift });
      }
    return m;
  });
  const unique = $derived(result ? result.genomes.map((_, g) => result!.families.filter((f) => f.present === 1 && f.genes[g].length).flatMap((f) => f.genes[g])) : []);

  type Row = { k: number; genes: CGene[][]; present: number; startsDiffer: boolean; moved: boolean; identity: number | null };
  const rows = $derived.by<Row[]>(() => {
    if (!result) return [];
    const out: Row[] = result.families.map((f, k) => {
      const genes = f.genes.map((list, g) => list.map((i) => result!.genomes[g].genes[i]));
      const complete = genes.flat().filter((x) => !x.partial);
      const startsDiffer = new Set(complete.map((x) => startKey(x.startCodon))).size > 1;
      let moved = false;
      let identity: number | null = null;
      if (n === 2 && genes[0].length === 1 && genes[1].length === 1) {
        const p = pairOf.get(`0|${genes[0][0].i}|1`);
        if (p) {
          identity = p.identity;
          moved = p.shift !== 0 && !genes[0][0].partial && !genes[1][0].partial;
        }
      } else {
        for (const x of genes.flat()) for (let h = 0; h < n; h++) if (!x.partial && (pairOf.get(`${x.g}|${x.i}|${h}`)?.shift ?? 0) !== 0) moved = true;
      }
      return { k, genes, present: f.present, startsDiffer, moved, identity };
    });
    // In genome 1's order, then the rest in their own genome's order.
    const firstPos = (r: Row) => {
      const g = r.genes.findIndex((l) => l.length);
      return g * 1e7 + r.genes[g][0].i;
    };
    return out.sort((a, b) => firstPos(a) - firstPos(b)).map((r, k) => ({ ...r, k: k + 1 }));
  });
  const listed = $derived(
    filter === "all"
      ? rows
      : filter === "core"
        ? rows.filter((r) => r.present === n)
        : filter === "some"
          ? rows.filter((r) => r.present > 1 && r.present < n)
          : filter === "starts"
            ? rows.filter((r) => r.present > 1 && r.startsDiffer)
            : filter === "moved"
              ? rows.filter((r) => r.present > 1 && r.moved)
              : rows.filter((r) => r.present === 1 && r.genes[Number(filter.slice(5))].length),
  );
  const pages = $derived(Math.max(1, Math.ceil(listed.length / PAGE)));
  const counts = $derived({
    starts: rows.filter((r) => r.present > 1 && r.startsDiffer).length,
    moved: rows.filter((r) => r.present > 1 && r.moved).length,
  });

  const pic = $derived.by(() => {
    void theme;
    if (!result) return null;
    return comparisonSvg({ genomes: result.genomes, blocks: result.blocks, unique, width, colors: mapScreenColors() });
  });
  const exportPic = () => comparisonSvg({ genomes: result!.genomes, blocks: result!.blocks, unique, width: 1200, colors: MAP_PRINT, caption: "Genome comparison" });

  const geneText = (x: CGene) => (x.name ? `${x.name} (${x.id})` : x.id);
  const pct = (a: number, b: number) => (b ? `${((100 * a) / b).toFixed(1)}%` : "0%");

  function familiesCsv(): string {
    const names = result!.genomes.map((g) => g.name);
    const head = ["family", "found_in", ...names.flatMap((nm) => [`${nm}_gene`, `${nm}_name`, `${nm}_product`, `${nm}_start`, `${nm}_end`, `${nm}_strand`, `${nm}_start_codon`])];
    if (n === 2) head.push("identity");
    const out: (string | number)[][] = [head];
    for (const r of rows) {
      const line: (string | number)[] = [r.k, r.present];
      for (const list of r.genes) {
        const j = (f: (x: CGene) => string | number) => list.map(f).join(";");
        line.push(j((x) => x.id), j((x) => x.name), j((x) => x.product), j((x) => x.start), j((x) => x.end), j((x) => x.strand), j((x) => (x.partial ? "cut" : x.startCodon)));
      }
      if (n === 2) line.push(r.identity === null ? "" : r.identity.toFixed(1));
      out.push(line);
    }
    return csv(out);
  }

  function startsCsv(): string {
    const out: (string | number)[][] = [["genome", "complete_genes", ...STARTS.map((s) => `${s}`), ...STARTS.map((s) => `${s}_percent`)]];
    result!.genomes.forEach((g, k) => {
      const c = result!.starts[k];
      const tot = STARTS.reduce((a, s) => a + c[s], 0);
      out.push([g.name, tot, ...STARTS.map((s) => c[s]), ...STARTS.map((s) => (tot ? ((100 * c[s]) / tot).toFixed(2) : "0"))]);
    });
    return csv(out);
  }

  function proteinsFasta(pick: (r: Row) => CGene[]): string {
    const parts: string[] = [];
    for (const r of rows) for (const x of pick(r)) parts.push(`>${result!.genomes[x.g].name.replace(/\s+/g, "_")}|${x.id}${x.name ? ` ${x.name}` : ""}${x.product ? ` ${x.product}` : ""}\n${x.protein.replace(/(.{60})/g, "$1\n")}\n`);
    return parts.join("");
  }
</script>

<SeqTool toolId={TOOL} {busy} {progress} {error} onCancel={cancel}>
  {#snippet controls()}
    {#each slots as s, k (s.key)}
      <div class="slot">
        <SequenceInput compact {runner} accept={["dna"]} bind:text={s.text} bind:name={s.name} bind:summary={s.summary} label={`Genome ${k + 1}`} />
        <div class="gff">
          {#if s.gffName}
            <span class="file">Genes from {s.gffName}</span>
            <button type="button" class="btn small" onclick={() => ((s.gff = ""), (s.gffName = ""))}>Use Prodigal instead</button>
          {:else}
            <span class="file muted">Genes: Found with Prodigal</span>
            <label class="btn small">Load gene file (GFF3)<input type="file" accept=".gff,.gff3,.txt" onchange={(e) => loadGff(s, e)} hidden /></label>
          {/if}
          {#if slots.length > 2}<button type="button" class="btn small" onclick={() => (slots = slots.filter((x) => x !== s))}>Remove</button>{/if}
        </div>
      </div>
    {/each}
    {#if slots.length < MAX_GENOMES}
      <button type="button" class="btn small add" onclick={() => (slots = [...slots, slot()])}>Add a genome</button>
    {/if}
    <div class="opts">
      <label class="field">
        <span>Genetic code</span>
        <select bind:value={table}>
          <option value={11}>11. Bacteria, archaea and plastids</option>
          <option value={4}>4. Mycoplasma and Spiroplasma</option>
        </select>
      </label>
      <label class="field">
        <span>Same gene when proteins are at least</span>
        <select bind:value={minIdentity}>
          <option value={30}>30% identical (distant species)</option>
          <option value={50}>50% identical</option>
          <option value={70}>70% identical</option>
          <option value={90}>90% identical (strains)</option>
        </select>
      </label>
    </div>
    <button type="button" class="btn primary start" disabled={!canRun} onclick={run}>Compare genomes</button>
    <p class="note">
      Two genes are the same gene when their proteins are each other's best BLAST match, over at least 60% of their length. Everything runs on your device. Two E. coli genomes take about half a minute.
    </p>
  {/snippet}

  {#snippet results()}
    {#if busy && phase}<p class="phase" role="status">{phase}…</p>{/if}
    {#if !result && !busy}
      <p class="empty">Add two to six genomes (FASTA or GenBank). Genes are found with Prodigal, or loaded from a GFF3 file from NCBI or Prodigal.</p>
    {:else if result}
      <div class="tiles">
        <div class="tile"><span class="k">{n === 2 ? "In both" : `In all ${n}`}</span><span class="v">{fmt(result.summary.core)}</span></div>
        {#if n > 2}<div class="tile"><span class="k">In some</span><span class="v">{fmt(result.summary.shared)}</span></div>{/if}
        {#each result.genomes as g, k}
          <div class="tile"><span class="k" title={g.name}>Only in {g.name}</span><span class="v">{fmt(result.summary.unique[k])}</span></div>
        {/each}
      </div>
      <p class="note">Gene families. A family is one gene, or genes in different genomes that match each other.</p>

      <div class="panel">
        <div class="pic" bind:clientWidth={null, (w) => (width = Math.max(300, w ?? 0))}>
          {@html pic?.svg}
        </div>
        <ul class="key">
          <li><i style:background={SAME_COLOR} style:opacity="0.5"></i>Genes in the same order</li>
          <li><i style:background={TURNED_COLOR} style:opacity="0.6"></i>Same genes, turned round</li>
          <li><i style:background={UNIQUE_COLOR}></i>Genes found in no other genome</li>
        </ul>
        <p class="note">Bands join stretches of genes that keep their order between one genome and the next. All genomes are drawn on one scale.</p>
      </div>

      <div class="panel">
        <h2>Start codons</h2>
        <div class="scroll-x">
          <table class="data">
            <thead><tr><th>Genome</th><th class="num">Genes</th>{#each STARTS as s}<th class="num">{s}</th>{/each}</tr></thead>
            <tbody>
              {#each result.genomes as g, k}
                {@const c = result.starts[k]}
                {@const tot = STARTS.reduce((a, s) => a + c[s], 0)}
                <tr><td class="nm">{g.name}</td><td class="num">{fmt(tot)}</td>{#each STARTS as s}<td class="num">{pct(c[s], tot)}</td>{/each}</tr>
              {/each}
            </tbody>
          </table>
        </div>
        <p class="note">Complete genes only. Genes cut by a sequence end have no known start.</p>
        {#if result.sets.length > 1}
          <label class="field inline">
            <span>Shared genes of</span>
            <select bind:value={pairPick}>
              {#each result.sets as set, k}<option value={k}>{result.genomes[set.ga].name} and {result.genomes[set.gb].name}</option>{/each}
            </select>
          </label>
        {/if}
        {#if result.matrices[pairPick]}
          {@const mx = result.matrices[pairPick]}
          {@const set = result.sets[pairPick]}
          <div class="scroll-x">
            <table class="data matrix">
              <thead>
                <tr><th class="corner">Rows: {result.genomes[set.ga].name}<br />Columns: {result.genomes[set.gb].name}</th>{#each STARTS as s}<th class="num">{s}</th>{/each}</tr>
              </thead>
              <tbody>
                {#each STARTS as a}
                  <tr><th>{a}</th>{#each STARTS as b}<td class="num" class:same={a === b}>{fmt(mx.m[a][b])}</td>{/each}</tr>
                {/each}
              </tbody>
            </table>
          </div>
          <p class="note">
            {fmt(mx.pairs)} shared genes, both complete. The protein starts at the same place in {fmt(mx.sameStart)} ({pct(mx.sameStart, mx.pairs)}) and at a different place in {fmt(mx.moved)}, which usually means a different start codon was picked.
          </p>
        {/if}
      </div>

      <ResultActions
        toolId={TOOL}
        send={[{ kind: "protein", name: "unique_genes.faa", label: "genes in one genome only", text: () => proteinsFasta((r) => (r.present === 1 ? r.genes.flat() : [])) }]}
        outputs={[
          { label: "Gene families (CSV)", filename: "gene_families.csv", mime: "text/csv", text: familiesCsv },
          { label: "Start codons (CSV)", filename: "start_codons.csv", mime: "text/csv", text: startsCsv },
          { label: "Genes found in one genome only (protein FASTA)", filename: "unique_genes.faa", mime: "text/plain", text: () => proteinsFasta((r) => (r.present === 1 ? r.genes.flat() : [])) },
          { label: "Genes in all genomes (protein FASTA, first genome)", filename: "core_genes.faa", mime: "text/plain", text: () => proteinsFasta((r) => (r.present === n ? r.genes[0].slice(0, 1) : [])) },
          { label: "Comparison picture (SVG)", filename: "genome_comparison.svg", mime: "image/svg+xml", text: () => exportPic().svg },
          { label: "Comparison picture (PNG)", filename: "genome_comparison.png", mime: "image/png", text: () => { const p = exportPic(); return svgToPng(p.svg, 1200, p.height); } },
        ]}
      />

      <div class="panel">
        <div class="head">
          <h2>Gene families</h2>
          <label class="field inline">
            <span>Show</span>
            <select bind:value={filter} onchange={() => (page = 0)}>
              <option value="all">Everything ({fmt(rows.length)})</option>
              <option value="core">{n === 2 ? "In both" : `In all ${n}`} ({fmt(result.summary.core)})</option>
              {#if n > 2}<option value="some">In some ({fmt(result.summary.shared)})</option>{/if}
              {#each result.genomes as g, k}<option value={`only-${k}`}>Only in {g.name} ({fmt(result.summary.unique[k])})</option>{/each}
              <option value="starts">Different start codons ({fmt(counts.starts)})</option>
              <option value="moved">Protein starts at a different place ({fmt(counts.moved)})</option>
            </select>
          </label>
        </div>
        {#if !listed.length}
          <p class="empty small">Nothing here.</p>
        {:else}
          <div class="scroll-x">
            <table class="data">
              <thead>
                <tr><th class="num">#</th>{#each result.genomes as g}<th>{g.name}</th>{/each}{#if n === 2}<th class="num">Identity</th>{/if}</tr>
              </thead>
              <tbody>
                {#each listed.slice(page * PAGE, page * PAGE + PAGE) as r (r.k)}
                  <tr>
                    <td class="num">{r.k}</td>
                    {#each r.genes as list}
                      <td class="gene">
                        {#if !list.length}<span class="muted">Not found</span>{/if}
                        {#each list as x}
                          <div>
                            <span class="nm">{geneText(x)}</span>
                            <span class="muted">{fmt(x.start)} to {fmt(x.end)} {x.strand}, {x.partial ? "cut" : x.startCodon}</span>
                            {#if x.product}<span class="prod">{x.product}</span>{/if}
                          </div>
                        {/each}
                      </td>
                    {/each}
                    {#if n === 2}<td class="num">{r.identity === null ? "" : `${r.identity.toFixed(1)}%`}</td>{/if}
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
        {/if}
      </div>
      <p class="note muted">
        {result.genomes.some((g) => g.source === "prodigal") ? "Prodigal: Hyatt et al., BMC Bioinformatics 2010. " : ""}BLAST: Camacho et al., BMC Bioinformatics 2009. Genome sizes: {result.genomes.map((g) => `${g.name} ${bp(g.total)}`).join(", ")}.
      </p>
    {/if}
  {/snippet}
</SeqTool>

<style>
  .slot {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding-bottom: 12px;
    border-bottom: 1px solid var(--rule);
  }
  .gff {
    display: flex;
    gap: 8px;
    align-items: center;
    flex-wrap: wrap;
    font-size: 13px;
  }
  .gff .file {
    margin-right: auto;
  }
  .muted {
    color: var(--ink2);
  }
  .add {
    align-self: flex-start;
  }
  .phase {
    margin: 0 0 8px;
    font-size: 13px;
    color: var(--ink2);
  }
  h2 {
    margin: 0 0 8px;
    font-size: 15px;
  }
  .pic :global(svg) {
    display: block;
  }
  .key {
    list-style: none;
    margin: 8px 0 0;
    padding: 0;
    display: flex;
    flex-wrap: wrap;
    gap: 6px 16px;
    font-size: 12.5px;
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
  .tile .k {
    max-width: 16em;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  table.data.matrix th.corner {
    max-width: 14em;
    font-weight: 500;
    font-size: 12px;
    white-space: normal;
    overflow-wrap: anywhere;
  }
  td.nm {
    min-width: 8em;
    max-width: 14em;
    overflow-wrap: anywhere;
  }
  .matrix td.same {
    font-weight: 600;
  }
  .head {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 10px;
    flex-wrap: wrap;
    margin-bottom: 6px;
  }
  .field.inline {
    flex-direction: row;
    align-items: center;
    gap: 6px;
    margin: 8px 0;
  }
  .gene div {
    display: flex;
    flex-direction: column;
  }
  .gene .nm {
    white-space: nowrap;
  }
  .gene .muted,
  .gene .prod {
    font-size: 12px;
  }
  .prod {
    color: var(--ink2);
  }
  .empty.small {
    font-size: 14px;
    padding: 8px 0;
  }
</style>
