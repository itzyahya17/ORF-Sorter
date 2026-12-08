<script lang="ts">
  import { onDestroy } from "svelte";
  import ResultActions from "../sequences/ResultActions.svelte";
  import SeqTool from "../sequences/SeqTool.svelte";
  import { csv } from "../sequences/util";
  import { ensemblJson } from "./client";
  import { assemblyUrl, DIVISIONS, ensemblSite, geneLookupUrl, parseAssembly, parseGene, parseSpecies, speciesUrl, type AssemblyStats, type EnsGene, type Species } from "./ensembl";
  import { formatLength as fl } from "./sources";

  const formatLength = (n: number, u: "bp") => (n >= 1e9 ? `${(n / 1e9).toFixed(2)} Gb` : fl(n, u));

  let division = $state<string>("EnsemblVertebrates");
  let species = $state<Species[]>([]);
  let filter = $state("");
  let picked = $state<Species | null>(null);
  let stats = $state<AssemblyStats | null>(null);
  let busy = $state(false);
  let error = $state("");
  let geneQ = $state("");
  let gene = $state<EnsGene | null>(null);
  let geneErr = $state("");
  let geneBusy = $state(false);
  let ctl: AbortController | null = null;
  onDestroy(() => ctl?.abort());

  const signal = () => {
    ctl?.abort();
    ctl = new AbortController();
    return ctl.signal;
  };

  $effect(() => {
    const d = division;
    const s = signal();
    species = [];
    error = "";
    ensemblJson(speciesUrl(d), s)
      .then((j) => {
        species = parseSpecies(j);
        // Also pick again when switching groups stopped the last species from loading.
        if (!picked || picked.division !== d || !stats) pick(species.find((x) => x.name === "homo_sapiens") || species.find((x) => x.name === "arabidopsis_thaliana") || species.find((x) => x.name === "saccharomyces_cerevisiae") || species[0]);
      })
      .catch((e) => {
        if (!s.aborted) error = e instanceof Error ? e.message : "Ensembl did not answer.";
      });
  });

  const shown = $derived.by(() => {
    const f = filter.trim().toLowerCase();
    const list = f ? species.filter((s) => s.display.toLowerCase().includes(f) || s.common.toLowerCase().includes(f) || s.name.includes(f.replace(/\s+/g, "_"))) : species;
    return list.slice(0, 60);
  });

  async function pick(s: Species | undefined) {
    if (!s) return;
    picked = s;
    gene = null;
    geneErr = "";
    stats = null;
    busy = true;
    error = "";
    const sig = signal();
    try {
      stats = parseAssembly(await ensemblJson(assemblyUrl(s.name), sig));
    } catch (e) {
      if (!sig.aborted) error = e instanceof Error ? e.message : "Ensembl did not answer.";
    } finally {
      if (!sig.aborted) busy = false;
    }
  }

  async function findGene(e: Event) {
    e.preventDefault();
    if (!picked || !geneQ.trim()) return;
    geneBusy = true;
    geneErr = "";
    gene = null;
    try {
      gene = parseGene(await ensemblJson(geneLookupUrl(picked.name, geneQ), new AbortController().signal));
    } catch (err) {
      geneErr = err instanceof Error && /not found/i.test(err.message) ? `No gene called ${geneQ.trim()} in ${picked.display}.` : err instanceof Error ? err.message : "Lookup failed.";
    } finally {
      geneBusy = false;
    }
  }

  const fmt = (n: number) => n.toLocaleString("en-US");
  const rowsDrawn = $derived(stats ? (stats.chromosomes.length ? [...stats.chromosomes, ...stats.organelles] : []) : []);

  /** Chromosome bars, longest = full width. The same SVG is shown and saved. */
  function chartSvg(w: number, print: boolean): string {
    if (!stats) return "";
    const rows = rowsDrawn;
    const ink = print ? "#14201F" : "currentColor";
    const H = 20;
    const left = 56;
    const right = 76;
    const max = Math.max(...rows.map((r) => r.length));
    const scale = (w - left - right) / max;
    const out: string[] = [];
    const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
    rows.forEach((r, k) => {
      const y = 8 + k * H;
      const bw = Math.max(2, r.length * scale);
      out.push(`<text x="${left - 8}" y="${y + 11}" text-anchor="end" font-size="11.5" fill="${ink}">${esc(r.name.length > 7 ? r.name.slice(0, 6) + "…" : r.name)}</text>`);
      out.push(`<rect x="${left}" y="${y + 2}" width="${bw.toFixed(1)}" height="11" rx="5.5" fill="${stats!.organelles.includes(r) ? "#C9820A" : "#0E7C74"}" fill-opacity="0.8"/>`);
      out.push(`<text x="${(left + bw + 6).toFixed(1)}" y="${y + 11}" font-size="11" fill="${ink}" fill-opacity="0.7">${formatLength(r.length, "bp")}</text>`);
      if (gene && gene.region === r.name) {
        const gx = left + ((gene.start + gene.end) / 2) * scale;
        out.push(`<path d="M${gx.toFixed(1)},${y} l-5,-6 h10 z" fill="#D0533F"/><rect x="${(gx - 1).toFixed(1)}" y="${y}" width="2" height="15" fill="#D0533F"/>`);
      }
    });
    const h = 12 + rows.length * H;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" font-family="Segoe UI, Roboto, Helvetica, Arial, sans-serif"><title>Chromosomes of ${esc(picked?.display || "")}</title>${print ? `<rect width="${w}" height="${h}" fill="#fff"/>` : ""}${out.join("")}</svg>`;
  }

  let width = $state(600);
  const svg = $derived(chartSvg(Math.max(300, width), false));

  function tableCsv(): string {
    return csv([["sequence", "length_bp", "kind"], ...rowsDrawn.map((r) => [r.name, r.length, stats!.organelles.includes(r) ? "organelle" : r.kind])]);
  }
</script>

<SeqTool toolId="species-genomes" {busy} {error}>
  {#snippet controls()}
    <label class="field">
      <span>Group</span>
      <select bind:value={division}>
        {#each DIVISIONS as d}<option value={d.id}>{d.name}</option>{/each}
      </select>
    </label>
    <label class="field">
      <span>Species ({fmt(species.length)})</span>
      <input type="search" bind:value={filter} placeholder="Type a name, for example mouse or Zea mays" autocomplete="off" />
    </label>
    <ul class="species" aria-label="Species">
      {#each shown as s (s.name)}
        <li>
          <button type="button" class:on={picked?.name === s.name} aria-pressed={picked?.name === s.name} onclick={() => pick(s)}>
            <span>{s.display}</span><span class="muted">{[s.common && s.common.toLowerCase() !== s.display.toLowerCase() ? s.common : "", s.assembly].filter(Boolean).join(" · ")}</span>
          </button>
        </li>
      {/each}
      {#if !species.length && !error}<li class="muted pad">Loading the species…</li>{/if}
    </ul>
    <p class="note">From the <a href="https://rest.ensembl.org/" target="_blank" rel="noopener">Ensembl REST API</a>. Bacteria are not in this Ensembl list; use Search or NCBI Genome for them.</p>
  {/snippet}

  {#snippet results()}
    {#if picked && stats}
      <div class="head">
        <h2>{picked.display}{#if picked.common && picked.common.toLowerCase() !== picked.display.toLowerCase()} <span class="muted">({picked.common})</span>{/if}</h2>
        <a href={`${ensemblSite(picked.division)}${picked.name[0].toUpperCase() + picked.name.slice(1)}/Info/Index`} target="_blank" rel="noopener">View on Ensembl ↗</a>
      </div>
      <div class="tiles">
        <div class="tile"><span class="k">Chromosomes</span><span class="v">{stats.chromosomes.length ? fmt(stats.chromosomes.length) : "None named"}</span></div>
        <div class="tile"><span class="k">Genome size</span><span class="v">{formatLength(stats.total, "bp")}</span></div>
        <div class="tile"><span class="k">Top-level sequences</span><span class="v">{fmt(stats.regions)}</span></div>
        <div class="tile"><span class="k">N50</span><span class="v">{formatLength(stats.n50, "bp")}</span></div>
      </div>
      <p class="note">
        Assembly {stats.assembly}{stats.accession ? ` (${stats.accession})` : ""}{stats.date ? `, from ${stats.date}` : ""}.
        {#if stats.largest && stats.smallest}Largest chromosome {stats.largest.name} ({formatLength(stats.largest.length, "bp")}), smallest {stats.smallest.name} ({formatLength(stats.smallest.length, "bp")}).{/if}
        {#if stats.organelles.length}Also {stats.organelles.map((o) => `${o.name} (${formatLength(o.length, "bp")})`).join(", ")}.{/if}
      </p>

      <div class="panel">
        <form class="gene" onsubmit={findGene}>
          <label class="field">
            <span>Find a gene</span>
            <input type="search" bind:value={geneQ} placeholder="Symbol or Ensembl ID, for example BRCA2" autocomplete="off" />
          </label>
          <button type="submit" class="btn" disabled={geneBusy || !geneQ.trim()}>{geneBusy ? "Looking…" : "Find"}</button>
        </form>
        {#if geneErr}<p class="bad">{geneErr}</p>{/if}
        {#if gene}
          <dl>
            <dt>Gene</dt><dd><strong>{gene.symbol}</strong> {gene.description}</dd>
            <dt>Ensembl ID</dt><dd><a href={`${ensemblSite(picked.division)}${picked.name[0].toUpperCase() + picked.name.slice(1)}/Gene/Summary?g=${gene.id}`} target="_blank" rel="noopener">{gene.id}</a></dd>
            <dt>Location</dt><dd>Chromosome {gene.region}: {fmt(gene.start)} to {fmt(gene.end)} ({gene.strand > 0 ? "forward" : "reverse"} strand){gene.assembly ? `, ${gene.assembly}` : ""}</dd>
            <dt>Length</dt><dd>{formatLength(gene.end - gene.start + 1, "bp")}</dd>
            <dt>Type</dt><dd>{gene.biotype}</dd>
            {#if gene.transcript}<dt>Main transcript</dt><dd>{gene.transcript}</dd>{/if}
          </dl>
        {/if}
      </div>

      {#if rowsDrawn.length}
        <div class="panel">
          <h2>Chromosome sizes</h2>
          <div class="chart" bind:clientWidth={null, (w) => (width = w ?? 600)}>{@html svg}</div>
          {#if gene && !rowsDrawn.some((r) => r.name === gene!.region)}<p class="note">{gene.symbol} is on {gene.region}, which is not a named chromosome.</p>{/if}
        </div>
      {:else}
        <p class="note">This assembly has no named chromosomes; it is made of {fmt(stats.regions)} scaffolds or contigs.</p>
      {/if}
      <ResultActions
        toolId="species-genomes"
        outputs={[
          { label: "Chromosome sizes (CSV)", filename: `${picked.name}_chromosomes.csv`, mime: "text/csv", text: tableCsv },
          { label: "Chromosome picture (SVG)", filename: `${picked.name}_chromosomes.svg`, mime: "image/svg+xml", text: () => chartSvg(900, true) },
        ]}
      />
    {:else if !error}
      <p class="empty">Pick a species to see its chromosomes and genome size.</p>
    {/if}
  {/snippet}
</SeqTool>

<style>
  .species {
    list-style: none;
    margin: 0;
    padding: 0;
    max-height: 340px;
    overflow: auto;
    border: 1px solid var(--rule);
    border-radius: 8px;
  }
  .species button {
    all: unset;
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    width: 100%;
    padding: 7px 10px;
    cursor: pointer;
    font-size: 14px;
    border-bottom: 1px solid var(--rule);
    min-height: 44px;
    justify-content: center;
  }
  .species button.on {
    background: color-mix(in srgb, var(--std) 14%, transparent);
    font-weight: 650;
  }
  .species button:focus-visible {
    outline: 2px solid var(--std);
    outline-offset: -2px;
  }
  .muted {
    color: var(--ink3);
    font-size: 12.5px;
    font-weight: 400;
  }
  .pad {
    padding: 10px;
  }
  .head {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: 10px;
    flex-wrap: wrap;
  }
  .head h2 {
    margin: 0;
    font-size: 18px;
  }
  .gene {
    display: flex;
    gap: 8px;
    align-items: flex-end;
    flex-wrap: wrap;
  }
  .gene .field {
    flex: 1;
    min-width: 200px;
  }
  dl {
    display: grid;
    grid-template-columns: max-content minmax(0, 1fr);
    gap: 4px 12px;
    margin: 12px 0 0;
    font-size: 14px;
  }
  dt {
    color: var(--ink3);
  }
  dd {
    margin: 0;
    overflow-wrap: anywhere;
  }
  .chart :global(svg) {
    display: block;
    color: var(--ink);
  }
  .bad {
    color: var(--danger);
    margin: 8px 0 0;
  }
</style>
