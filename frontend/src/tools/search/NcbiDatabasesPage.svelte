<script lang="ts">
  import { onDestroy, onMount } from "svelte";
  import { navigate } from "../../lib/router";
  import SeqTool from "../sequences/SeqTool.svelte";
  import ResultActions from "../sequences/ResultActions.svelte";
  import { csv } from "../sequences/util";
  import { ncbiJson } from "./client";
  import { countUrl, NCBI_DBS, ncbiSiteUrl, parseCount } from "./ncbi";

  type Row = { count: number | null; error: string };

  let term = $state(new URLSearchParams(location.search).get("q") || "");
  let ran = $state("");
  let rows = $state<Record<string, Row>>({});
  let busy = $state(false);
  let controller: AbortController | null = null;
  onDestroy(() => controller?.abort());

  const GROUPS = [...new Set(NCBI_DBS.map((d) => d.group))];
  const done = $derived(Object.values(rows).filter((r) => r.count !== null || r.error).length);
  const failed = $derived(Object.values(rows).filter((r) => r.error).length);
  const max = $derived(Math.max(1, ...Object.values(rows).map((r) => r.count || 0)));
  const total = $derived(Object.values(rows).reduce((a, r) => a + (r.count || 0), 0));

  async function run(e?: Event) {
    e?.preventDefault();
    const q = term.trim();
    if (!q) return;
    controller?.abort();
    const c = new AbortController();
    controller = c;
    ran = q;
    busy = true;
    rows = Object.fromEntries(NCBI_DBS.map((d) => [d.db, { count: null, error: "" }]));
    const url = new URL(location.href);
    url.searchParams.set("q", q);
    history.replaceState(history.state, "", url);
    // One call per database, spaced by the shared NCBI queue. The busiest databases come first.
    await Promise.all(
      NCBI_DBS.map(async (d) => {
        try {
          const n = parseCount(await ncbiJson(countUrl(d.db, q), c.signal));
          if (!c.signal.aborted) rows[d.db] = { count: n, error: "" };
        } catch (err) {
          if (!c.signal.aborted) rows[d.db] = { count: null, error: err instanceof Error ? err.message : "Failed" };
        }
      }),
    );
    // NCBI sometimes turns a call away when it is busy. Ask again for those, one at a time.
    for (const d of NCBI_DBS) {
      if (c.signal.aborted || !rows[d.db].error) continue;
      try {
        await new Promise((r) => setTimeout(r, 700));
        const n = parseCount(await ncbiJson(countUrl(d.db, q), c.signal));
        if (!c.signal.aborted) rows[d.db] = { count: n, error: "" };
      } catch {
        // Stays marked as failed.
      }
    }
    if (!c.signal.aborted) busy = false;
  }

  function cancel() {
    controller?.abort();
    busy = false;
  }

  /** Where the same search continues inside BioLoom. */
  function inApp(db: string): { label: string; go: () => void } | null {
    if (db === "pubmed") return { label: "Open in PubMed tool", go: () => navigate(`/tools/pubmed?q=${encodeURIComponent(ran)}`) };
    if (db === "gene" || db === "protein" || db === "nuccore" || db === "structure" || db === "assembly")
      return { label: "Open in Search", go: () => navigate(`/tools/search?q=${encodeURIComponent(ran)}`) };
    return null;
  }

  const fmt = (n: number) => n.toLocaleString("en-US");
  const width = (n: number) => `${Math.max(2, (100 * Math.log10(n + 1)) / Math.log10(max + 1))}%`;

  function countsCsv(): string {
    return csv([["database", "name", "count", "link"], ...NCBI_DBS.map((d) => [d.db, d.name, rows[d.db]?.count ?? "", ncbiSiteUrl(d.db, ran)])]);
  }

  // A search given in the link runs at once.
  onMount(() => {
    if (term) run();
  });
</script>

<SeqTool toolId="ncbi-databases" {busy} progress={NCBI_DBS.length ? done / NCBI_DBS.length : 0} onCancel={cancel}>
  {#snippet controls()}
    <form class="q" onsubmit={run}>
      <label class="field">
        <span>Search all NCBI databases</span>
        <input type="search" bind:value={term} placeholder="For example: BRCA1, dnaA E. coli, insulin" autocomplete="off" />
      </label>
      <button type="submit" class="btn primary start" disabled={!term.trim()}>Count hits</button>
    </form>
    <p class="note">
      Shows how many records each NCBI database has for your words, the way the "All databases" page on the NCBI site does. Uses NCBI's
      <a href="https://www.ncbi.nlm.nih.gov/books/NBK25499/" target="_blank" rel="noopener">E-utilities</a>. Searches go straight from your device to NCBI.
    </p>
    <div class="panel tips">
      <h2>Search tips</h2>
      <ul>
        <li>Add a field in brackets: <code>dnaA[Gene Name]</code>, <code>Escherichia coli[Organism]</code>.</li>
        <li>Join words with AND, OR, NOT: <code>insulin AND human[Organism]</code>.</li>
        <li>Use quotes for an exact phrase: <code>"heat shock protein"</code>.</li>
      </ul>
    </div>
  {/snippet}

  {#snippet results()}
    {#if !ran}
      <p class="empty">Type a gene, protein, disease or any words to see the number of hits in every NCBI database.</p>
    {:else}
      <p class="sum" aria-live="polite">
        {#if busy}Counting… {done} of {NCBI_DBS.length} databases.{:else}{fmt(total)} records in {Object.values(rows).filter((r) => r.count).length} of {NCBI_DBS.length} databases for <strong>{ran}</strong>.{#if failed} NCBI did not answer for {failed}; try again in a minute.{/if}{/if}
      </p>
      {#each GROUPS as g}
        <div class="panel">
          <h2>{g}</h2>
          <ul class="dbs">
            {#each NCBI_DBS.filter((d) => d.group === g) as d (d.db)}
              {@const r = rows[d.db]}
              {@const app = inApp(d.db)}
              <li class:zero={r?.count === 0}>
                <div class="name">
                  <a href={ncbiSiteUrl(d.db, ran)} target="_blank" rel="noopener">{d.name}</a>
                  <span class="about">{d.about}</span>
                </div>
                <div class="bar" aria-hidden="true">{#if r?.count}<span style:width={width(r.count)}></span>{/if}</div>
                <div class="n">
                  {#if r?.error}<span class="bad" title={r.error}>Failed</span>{:else if r?.count === null || !r}<span class="spin" aria-label="Loading"></span>{:else}{fmt(r.count)}{/if}
                </div>
                <div class="go">{#if app && r?.count}<button type="button" class="btn small" onclick={app.go}>{app.label}</button>{/if}</div>
              </li>
            {/each}
          </ul>
        </div>
      {/each}
      {#if !busy}
        <ResultActions toolId="ncbi-databases" outputs={[{ label: "Counts (CSV)", filename: `ncbi_counts_${ran.replace(/[^A-Za-z0-9]+/g, "_").slice(0, 40)}.csv`, mime: "text/csv", text: countsCsv }]} />
      {/if}
    {/if}
  {/snippet}
</SeqTool>

<style>
  .q {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .tips h2 {
    font-size: 14px;
  }
  .tips ul {
    margin: 0;
    padding-left: 18px;
    font-size: 13.5px;
  }
  code {
    font-size: 12.5px;
  }
  .sum {
    margin: 0;
    font-size: 14px;
  }
  .dbs {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .dbs li {
    display: grid;
    grid-template-columns: minmax(0, 1.4fr) minmax(60px, 1fr) 90px 150px;
    gap: 10px;
    align-items: center;
    padding: 7px 0;
    border-top: 1px solid var(--rule);
    font-size: 14px;
  }
  .dbs li:first-child {
    border-top: 0;
  }
  .dbs li.zero {
    opacity: 0.6;
  }
  .name {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }
  .name a {
    font-weight: 650;
  }
  .about {
    font-size: 12.5px;
    color: var(--ink2);
  }
  .bar {
    height: 8px;
    border-radius: 4px;
    background: color-mix(in srgb, var(--rule) 60%, transparent);
    overflow: hidden;
  }
  .bar span {
    display: block;
    height: 100%;
    background: var(--std);
    border-radius: 4px;
  }
  .n {
    text-align: right;
    font-variant-numeric: tabular-nums;
    font-weight: 600;
  }
  .go {
    text-align: right;
  }
  .bad {
    color: var(--danger);
    font-weight: 600;
  }
  .spin {
    display: inline-block;
    width: 14px;
    height: 14px;
    border: 2px solid var(--rule);
    border-top-color: var(--std);
    border-radius: 50%;
    animation: spin 0.8s linear infinite;
  }
  @keyframes spin {
    to {
      transform: rotate(360deg);
    }
  }
  @media (max-width: 640px) {
    .dbs li {
      grid-template-columns: minmax(0, 1fr) 80px;
    }
    .bar {
      grid-column: 1 / -1;
      grid-row: 2;
    }
    .go {
      grid-column: 1 / -1;
    }
    .go:empty {
      display: none;
    }
  }
</style>
