<script lang="ts">
  import { onDestroy } from "svelte";
  import GenesInput from "../genomes/GenesInput.svelte";
  import { START_COLORS } from "../genomes/map";
  import { genomeItem, pctOf, proteinItem, upstreamItem } from "../genomes/orfshare";
  import { createGenomeRunner } from "../genomes/runner";
  import { sortedGff, START_GROUPS, type SortedGene, type SortResult } from "../genomes/startsort";
  import ResultActions from "../sequences/ResultActions.svelte";
  import SeqTool from "../sequences/SeqTool.svelte";
  import { csv, fmt, PAGE } from "../sequences/util";

  const runner = createGenomeRunner();
  onDestroy(() => runner.destroy());

  let text = $state("");
  let name = $state("");
  let result = $state.raw<SortResult | null>(null);
  let busy = $state(false);
  let progress = $state(0);
  let phase = $state("");
  let error = $state("");

  type Filter = "all" | "ATG" | "GTG" | "TTG" | "Other" | "alt" | "named";
  let filter = $state<Filter>("alt");
  let query = $state("");
  let page = $state(0);
  let picked = $state.raw<SortedGene | null>(null);

  const stem = $derived((name || "genome").replace(/\.[^.]+$/, "").replace(/[^\w.-]+/g, "_").slice(0, 60));
  const genes = $derived(result?.genes ?? []);
  const known = $derived(genes.filter((g) => g.group !== "Unknown").length);
  const alt = $derived(result ? result.counts.GTG + result.counts.TTG + result.counts.Other : 0);
  const named = $derived(genes.filter((g) => g.name && g.group !== "ATG" && g.group !== "Unknown"));

  const shown = $derived.by(() => {
    const q = query.trim().toLowerCase();
    return genes.filter((g) => {
      if (filter === "alt" && !(g.group === "GTG" || g.group === "TTG" || g.group === "Other")) return false;
      if (filter === "named" && !(g.name && g.group !== "ATG" && g.group !== "Unknown")) return false;
      if (filter !== "all" && filter !== "alt" && filter !== "named" && g.group !== filter) return false;
      return !q || g.id.toLowerCase().includes(q) || g.name.toLowerCase().includes(q) || g.product.toLowerCase().includes(q);
    });
  });
  const pages = $derived(Math.max(1, Math.ceil(shown.length / PAGE)));
  const rows = $derived(shown.slice(page * PAGE, (page + 1) * PAGE));
  const filterName = $derived(
    { all: "all genes", ATG: "ATG genes", GTG: "GTG genes", TTG: "TTG genes", Other: "genes with other starts", alt: "alternative start genes", named: "named alternative start genes" }[filter],
  );

  $effect(() => {
    void result;
    picked = null;
    page = 0;
    filter = "alt";
  });

  function setFilter(f: Filter) {
    filter = f;
    page = 0;
  }

  const loc = (g: SortedGene) => `${g.seqid}:${fmt(g.start)}-${fmt(g.end)}`;

  function tableCsv(): string {
    return csv([
      ["gene", "name", "product", "sequence", "start", "end", "strand", "start_codon", "group", "stop_codon", "length_bp", "gc_percent", "protein_aa"],
      ...shown.map((g) => [g.id, g.name, g.product, g.seqid, g.start, g.end, g.strand, g.startCodon, g.group, g.stopCodon, g.length, (g.gc * 100).toFixed(1), g.protein.length]),
    ]);
  }
  const proteins = (list: SortedGene[]) => list.filter((g) => g.protein).map((g) => `>${g.id}${g.name ? ` ${g.name}` : ""} start=${g.startCodon || "unknown"}\n${g.protein.replace(/(.{60})/g, "$1\n")}\n`).join("");

  const send = $derived(
    result
      ? [
          ...(picked?.protein ? [proteinItem(`${picked.id}.faa`, `${picked.id} protein`, () => proteins([picked!]))] : [{ ...proteinItem(`${stem}_${filter}.faa`, `proteins of ${filterName}`, () => proteins(shown)), for: ["protein-props", "domains", "signal-peptide"] }]),
          genomeItem(stem, () => text, result),
          upstreamItem(stem, shown, filterName),
        ]
      : [],
  );
</script>

<SeqTool toolId="orf-sorter" {busy} {progress} note={phase} {error} onCancel={() => { runner.cancel(); busy = false; }}>
  {#snippet controls()}
    <GenesInput {runner} action="Sort genes" bind:text bind:name bind:result bind:busy bind:progress bind:phase bind:error />
  {/snippet}

  {#snippet results()}
    {#if !result}
      {#if !busy}
        <div class="empty-card">
          <img src="/brand/icons/orf-sorter.svg" width="56" height="56" alt="" />
          <h2>Sort a genome's genes by start codon</h2>
          <p>Most bacterial genes start with ATG. Some start with GTG, TTG or another codon. Open a genome on the left (or try the example), then press Sort genes.</p>
          <ol>
            <li>Genes come from Prodigal, or from your own gene file (NCBI, GeneMark, Prodigal).</li>
            <li>See how many genes use each start codon, and list the alternative ones.</li>
            <li>Go on to start and stop codon numbers, the genome map, a sequence logo or a 3D structure.</li>
          </ol>
        </div>
      {/if}
    {:else}
      <div class="tiles">
        <div class="tile"><span class="k">Genes</span><span class="v">{fmt(genes.length)}</span></div>
        <div class="tile"><span class="k">ATG starts</span><span class="v">{pctOf(result.counts.ATG, known)}</span><span class="s">{fmt(result.counts.ATG)} genes</span></div>
        <div class="tile alt"><span class="k">Alternative starts</span><span class="v">{pctOf(alt, known)}</span><span class="s">{fmt(alt)} genes</span></div>
        {#if named.length}<div class="tile"><span class="k">Named alternative genes</span><span class="v">{fmt(named.length)}</span></div>{/if}
      </div>

      <div class="panel">
        <h2>Start codons</h2>
        <div class="bar" role="img" aria-label={START_GROUPS.map((s) => `${s} ${result!.counts[s]}`).join(", ")}>
          {#each START_GROUPS as s}
            {#if result.counts[s]}<span style:flex={result.counts[s]} style:background={START_COLORS[s]}></span>{/if}
          {/each}
        </div>
        <div class="legend">
          {#each START_GROUPS as s}
            <button type="button" class="lg" class:on={filter === s} onclick={() => setFilter(s)}>
              <i style:background={START_COLORS[s]}></i><b>{s}</b> {fmt(result.counts[s])} <span class="muted">({pctOf(result.counts[s], known)})</span>
            </button>
          {/each}
          {#if result.counts.Unknown}<span class="note">{result.counts.Unknown === 1 ? "1 gene runs" : `${fmt(result.counts.Unknown)} genes run`} off a sequence end, so their start is not known.</span>{/if}
        </div>
      </div>

      <ResultActions
        toolId="orf-sorter"
        outputs={[
          { label: `Table of ${filterName} (CSV)`, filename: `${stem}_${filter}_genes.csv`, mime: "text/csv", text: tableCsv },
          { label: `Proteins of ${filterName} (FASTA)`, filename: `${stem}_${filter}_proteins.faa`, text: () => proteins(shown) },
          { label: "All genes (GFF3)", filename: `${stem}_genes.gff3`, text: () => sortedGff(result!) },
        ]}
        {send}
      />

      <div class="panel">
        <div class="head">
          <div class="seg" role="group" aria-label="Which genes">
            <button type="button" aria-pressed={filter === "alt"} onclick={() => setFilter("alt")}>Alternative</button>
            <button type="button" aria-pressed={filter === "ATG"} onclick={() => setFilter("ATG")}>ATG</button>
            {#if named.length}<button type="button" aria-pressed={filter === "named"} onclick={() => setFilter("named")}>Named alternative</button>{/if}
            <button type="button" aria-pressed={filter === "all"} onclick={() => setFilter("all")}>All</button>
          </div>
          <label class="search"><span class="sr-only">Find a gene</span><input type="search" placeholder="Find a gene, name or product" bind:value={query} oninput={() => (page = 0)} /></label>
        </div>
        <p class="note">{fmt(shown.length)} {filterName}{query ? ` matching "${query}"` : ""}. Tap a gene to pick it for the next step.</p>
        <div class="scroll-x tablebox">
          <table class="data">
            <thead><tr><th>Gene</th><th>Name and product</th><th>Location</th><th>Start</th><th>Stop</th><th class="num">Length</th><th class="num">GC</th></tr></thead>
            <tbody>
              {#each rows as g (g.seqid + g.id + g.start)}
                <tr class="click" class:sel={picked === g} onclick={() => (picked = picked === g ? null : g)}>
                  <td>{g.id}</td>
                  <td class="prod">{#if g.name}<b>{g.name}</b> {/if}<span class="muted">{g.product}</span></td>
                  <td>{loc(g)} ({g.strand})</td>
                  <td><i class="dot" style:background={START_COLORS[g.group]}></i>{g.startCodon || "?"}</td>
                  <td>{g.stopCodon}</td>
                  <td class="num">{fmt(g.length)}</td>
                  <td class="num">{(g.gc * 100).toFixed(1)}%</td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
        {#if pages > 1}
          <div class="pager">
            <button type="button" class="btn small" disabled={page === 0} onclick={() => page--}>Previous</button>
            <span class="note">Page {page + 1} of {pages}</span>
            <button type="button" class="btn small" disabled={page >= pages - 1} onclick={() => page++}>Next</button>
          </div>
        {/if}
      </div>
      {#if picked}
        <div class="panel">
          <h2>{picked.id}{picked.name ? ` (${picked.name})` : ""}</h2>
          <p class="note">{picked.product || "No product name"} · {loc(picked)} on the {picked.strand === "+" ? "forward" : "reverse"} strand · starts with {picked.startCodon || "an unknown codon"}, ends with {picked.stopCodon} · {fmt(picked.protein.length)} amino acids</p>
          {#if picked.upstream}<p class="mono up"><span class="muted">{picked.upstream.slice(0, -3)}</span><b>{picked.upstream.slice(-3)}</b></p>{/if}
          <p class="note">The Next step buttons above now send this gene's protein. Tap the gene again to go back to the list.</p>
        </div>
      {/if}
    {/if}
  {/snippet}
</SeqTool>

<style>
  .empty-card {
    margin: auto;
    max-width: 520px;
    text-align: left;
    background: var(--panel);
    border: 1px solid var(--rule);
    border-radius: var(--radius);
    padding: 22px 24px;
  }
  .empty-card h2 {
    margin: 10px 0 6px;
    font-size: 18px;
  }
  .empty-card p,
  .empty-card li {
    color: var(--ink2);
    font-size: 14px;
  }
  .empty-card ol {
    padding-left: 20px;
    margin: 8px 0 0;
    display: grid;
    gap: 4px;
  }
  .tile .s {
    font-size: 12px;
    color: var(--ink2);
  }
  .tile.alt .v {
    color: var(--alt);
  }
  .bar {
    display: flex;
    height: 16px;
    border-radius: 8px;
    overflow: hidden;
    gap: 2px;
  }
  .legend {
    display: flex;
    flex-wrap: wrap;
    gap: 6px 14px;
    margin-top: 10px;
    align-items: center;
  }
  .lg {
    background: none;
    border: 1px solid transparent;
    border-radius: 8px;
    padding: 3px 8px;
    color: var(--ink);
    font-size: 13px;
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }
  .lg.on,
  .lg:hover {
    border-color: var(--rule);
    background: var(--bg);
  }
  i {
    display: inline-block;
    width: 11px;
    height: 11px;
    border-radius: 3px;
  }
  .dot {
    margin-right: 6px;
    vertical-align: -1px;
  }
  .head {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    justify-content: space-between;
    align-items: center;
    margin-bottom: 6px;
  }
  .search input {
    min-width: 220px;
  }
  .tablebox {
    max-height: 420px;
    overflow: auto;
    margin-top: 6px;
  }
  .prod {
    max-width: 340px;
  }
  .pager {
    display: flex;
    gap: 10px;
    align-items: center;
    justify-content: center;
    margin-top: 8px;
  }
  .up {
    letter-spacing: 0.06em;
  }
  @media (max-width: 600px) {
    .search,
    .search input {
      width: 100%;
      min-width: 0;
    }
  }
</style>
