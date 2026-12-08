<script lang="ts">
  import { onDestroy, onMount } from "svelte";
  import ResultActions from "../sequences/ResultActions.svelte";
  import SeqTool from "../sequences/SeqTool.svelte";
  import { csv } from "../sequences/util";
  import { ncbiJson, ncbiText } from "./client";
  import { authorLine, citation, parseAbstract, parsePubmedSearch, parsePubmedSummary, pubmedAbstractUrl, pubmedSearchUrl, pubmedSummaryUrl, toRis, type Abstract, type Article } from "./ncbi";

  const SIZE = 20;
  const NOW = new Date().getFullYear();

  let term = $state(new URLSearchParams(location.search).get("q") || "");
  let from = $state<number | null>(null);
  let to = $state<number | null>(null);
  let sort = $state<"relevance" | "date">("relevance");

  let ran = $state("");
  let list = $state<Article[]>([]);
  let total = $state(0);
  let busy = $state(false);
  let error = $state("");
  let open = $state<string | null>(null);
  let abstracts = $state<Record<string, Abstract | "loading" | "error">>({});
  let controller: AbortController | null = null;
  onDestroy(() => controller?.abort());

  const years = $derived.by(() => {
    const f = from && from > 1800 ? Math.floor(from) : undefined;
    const t = to && to > 1800 ? Math.floor(to) : undefined;
    return { from: f, to: t };
  });

  async function page(start: number, signal: AbortSignal): Promise<{ items: Article[]; total: number }> {
    const s = parsePubmedSearch(await ncbiJson(pubmedSearchUrl({ term: ran, ...years, sort, start, size: SIZE }), signal));
    if (!s.ids.length) return { items: [], total: s.total };
    return { items: parsePubmedSummary(await ncbiJson(pubmedSummaryUrl(s.ids), signal), s.ids), total: s.total };
  }

  async function run(e?: Event) {
    e?.preventDefault();
    if (!term.trim()) return;
    controller?.abort();
    const c = new AbortController();
    controller = c;
    ran = term.trim();
    busy = true;
    error = "";
    list = [];
    open = null;
    const url = new URL(location.href);
    url.searchParams.set("q", ran);
    history.replaceState(history.state, "", url);
    try {
      const r = await page(0, c.signal);
      list = r.items;
      total = r.total;
    } catch (err) {
      if (!c.signal.aborted) error = err instanceof Error ? err.message : "PubMed did not answer.";
    } finally {
      if (!c.signal.aborted) busy = false;
    }
  }

  async function more() {
    const c = controller || new AbortController();
    busy = true;
    try {
      const r = await page(list.length, c.signal);
      list = [...list, ...r.items];
    } catch (err) {
      if (!c.signal.aborted) error = err instanceof Error ? err.message : "PubMed did not answer.";
    } finally {
      busy = false;
    }
  }

  async function toggle(a: Article) {
    open = open === a.pmid ? null : a.pmid;
    if (!open || abstracts[a.pmid]) return;
    abstracts[a.pmid] = "loading";
    try {
      abstracts[a.pmid] = parseAbstract(await ncbiText(pubmedAbstractUrl(a.pmid), (controller || new AbortController()).signal));
    } catch {
      abstracts[a.pmid] = "error";
    }
  }

  const fmt = (n: number) => n.toLocaleString("en-US");
  const stem = $derived(`pubmed_${ran.replace(/[^A-Za-z0-9]+/g, "_").slice(0, 40)}`);

  function listCsv(): string {
    return csv([
      ["pmid", "title", "authors", "journal", "year", "volume", "issue", "pages", "doi", "pmc"],
      ...list.map((a) => [a.pmid, a.title, a.authors.join("; "), a.journal, a.year, a.volume, a.issue, a.pages, a.doi, a.pmc]),
    ]);
  }

  // A search given in the link runs at once.
  onMount(() => {
    if (term) run();
  });
</script>

<SeqTool toolId="pubmed" {busy} {error} onCancel={() => (controller?.abort(), (busy = false))}>
  {#snippet controls()}
    <form class="q" onsubmit={run}>
      <label class="field">
        <span>Search PubMed</span>
        <input type="search" bind:value={term} placeholder="For example: CRISPR Cas9 bacteria" autocomplete="off" />
      </label>
      <div class="opts">
        <label class="field"><span>From year</span><input type="number" min="1800" max={NOW} placeholder="Any" bind:value={from} /></label>
        <label class="field"><span>To year</span><input type="number" min="1800" max={NOW} placeholder="Any" bind:value={to} /></label>
      </div>
      <div class="field">
        <span>Order</span>
        <div class="seg" role="group" aria-label="Order">
          <button type="button" aria-pressed={sort === "relevance"} onclick={() => (sort = "relevance")}>Best match</button>
          <button type="button" aria-pressed={sort === "date"} onclick={() => (sort = "date")}>Newest first</button>
        </div>
      </div>
      <button type="submit" class="btn primary start" disabled={!term.trim()}>Search</button>
    </form>
    <div class="panel tips">
      <h2>Search tips</h2>
      <ul>
        <li>Author: <code>Hyatt D[Author]</code>. Journal: <code>Nucleic Acids Res[Journal]</code>.</li>
        <li>Words in the title only: <code>prodigal[Title]</code>.</li>
        <li>Reviews only: add <code>AND review[Publication Type]</code>.</li>
      </ul>
      <p class="note">Same search as <a href="https://pubmed.ncbi.nlm.nih.gov/" target="_blank" rel="noopener">PubMed</a>, through NCBI's E-utilities.</p>
    </div>
  {/snippet}

  {#snippet results()}
    {#if !ran}
      <p class="empty">Search millions of articles from life science journals. Tap an article to read its abstract.</p>
    {:else if !busy || list.length}
      <p class="sum" aria-live="polite">
        {fmt(total)} articles for <strong>{ran}</strong>{years.from || years.to ? `, ${years.from || "any year"} to ${years.to || "now"}` : ""}. Showing {fmt(list.length)}.
      </p>
      {#if list.length}
        <ol class="arts">
          {#each list as a (a.pmid)}
            {@const ab = abstracts[a.pmid]}
            <li class="panel">
              <button type="button" class="t" aria-expanded={open === a.pmid} onclick={() => toggle(a)}>{a.title}</button>
              <p class="who">{authorLine(a.authors)}</p>
              <p class="where"><em>{a.journal}</em> {a.year}{#if a.types.includes("Review")} · Review{/if}</p>
              {#if open === a.pmid}
                <div class="ab">
                  {#if ab === "loading"}<p class="muted">Loading the abstract…</p>
                  {:else if ab === "error"}<p class="bad">Could not load the abstract.</p>
                  {:else if ab && ab.sections.length}
                    {#each ab.sections as s}<p>{#if s.label}<strong>{s.label[0] + s.label.slice(1).toLowerCase()}:</strong> {/if}{s.text}</p>{/each}
                    {#if ab.keywords.length}<p class="muted">Keywords: {ab.keywords.join(", ")}</p>{/if}
                  {:else if ab}<p class="muted">This article has no abstract in PubMed.</p>{/if}
                  <p class="cite">{citation(a)}</p>
                </div>
              {/if}
              <p class="links">
                <a href={`https://pubmed.ncbi.nlm.nih.gov/${a.pmid}/`} target="_blank" rel="noopener">PMID {a.pmid}</a>
                {#if a.doi}<a href={`https://doi.org/${a.doi}`} target="_blank" rel="noopener">DOI</a>{/if}
                {#if a.pmc}<a href={`https://pmc.ncbi.nlm.nih.gov/articles/${a.pmc}/`} target="_blank" rel="noopener">Free full text (PMC)</a>{/if}
              </p>
            </li>
          {/each}
        </ol>
        {#if list.length < total}
          <button type="button" class="btn" disabled={busy} onclick={more}>{busy ? "Loading…" : `Show ${Math.min(SIZE, total - list.length)} more`}</button>
        {/if}
        <ResultActions
          toolId="pubmed"
          outputs={[
            { label: "Articles shown (CSV)", filename: `${stem}.csv`, mime: "text/csv", text: listCsv },
            { label: "For reference managers (RIS)", filename: `${stem}.ris`, mime: "application/x-research-info-systems", text: () => toRis(list) },
            { label: "Reference list (text)", filename: `${stem}.txt`, text: () => list.map((a, k) => `${k + 1}. ${citation(a)}`).join("\n") + "\n" },
          ]}
        />
      {:else}
        <p class="empty">No articles found. Try fewer words or a wider year range.</p>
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
    margin: 0 0 6px;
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
  .arts {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .t {
    all: unset;
    cursor: pointer;
    font-weight: 650;
    font-size: 15px;
    line-height: 1.35;
    color: var(--std);
  }
  .t:focus-visible {
    outline: 2px solid var(--std);
    outline-offset: 2px;
  }
  .who,
  .where,
  .links {
    margin: 4px 0 0;
    font-size: 13px;
    color: var(--ink2);
  }
  .links {
    display: flex;
    gap: 14px;
    flex-wrap: wrap;
  }
  .ab {
    margin-top: 8px;
    padding-top: 8px;
    border-top: 1px solid var(--rule);
    font-size: 14px;
    line-height: 1.55;
  }
  .ab p {
    margin: 0 0 8px;
  }
  .cite {
    font-size: 12.5px;
    color: var(--ink2);
  }
  .muted {
    color: var(--ink3);
  }
  .bad {
    color: var(--danger);
  }
</style>
