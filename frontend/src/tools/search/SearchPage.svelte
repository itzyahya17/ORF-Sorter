<script lang="ts">
  import { onMount } from "svelte";
  import { alphafoldFor, ensemblBySymbols, searchSource } from "./client";
  import { ensemblSpecies, formatLength, parseQuery, SOURCES, type Hit, type ParsedQuery, type SourceId } from "./sources";
  import ResultDetail from "./ResultDetail.svelte";
  import { getTool } from "../../lib/tools";

  // Opened from another tool's "Find online" button: that tool's input is what the user is looking for.
  // The page stays open between visits, so this is read again on every visit.
  const readFor = () => {
    const t = getTool(new URL(location.href).searchParams.get("for") || "");
    return t?.status === "ready" && t.id !== "search" ? t : undefined;
  };
  let forTool = $state(readFor());

  type SourceState = {
    status: "idle" | "loading" | "done" | "error";
    hits: Hit[];
    total: number | null;
    next: string | null;
    error: string;
    note: string;
    more: boolean;
  };

  const EXAMPLES = ["dnaA", "insulin human", "P69905", "1A3N"];

  function blank(): SourceState {
    return { status: "idle", hits: [], total: null, next: null, error: "", note: "", more: false };
  }

  let text = $state("");
  let query = $state<ParsedQuery | null>(null);
  let states = $state<Record<SourceId, SourceState>>(
    Object.fromEntries(SOURCES.map((s) => [s.id, blank()])) as Record<SourceId, SourceState>,
  );
  let filter = $state<"all" | SourceId>("all");
  let selected = $state.raw<Hit | null>(null);
  let controller: AbortController | null = null;
  let input: HTMLInputElement | undefined = $state();

  /** For an ID, the source that owns it comes first. */
  const FIRST: Record<string, SourceId[]> = {
    uniprot: ["uniprot", "alphafold"],
    pdb: ["pdb"],
    ensembl: ["ensembl"],
    accession: ["ncbi-nucleotide", "ncbi-protein", "ncbi-genome"],
  };
  const ordered = $derived.by(() => {
    const first = query ? FIRST[query.kind] || [] : [];
    return [...SOURCES].sort((a, b) => {
      const ia = first.indexOf(a.id);
      const ib = first.indexOf(b.id);
      return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
    });
  });
  const shown = $derived(ordered.filter((s) => filter === "all" || filter === s.id));
  const anyLoading = $derived(SOURCES.some((s) => states[s.id].status === "loading"));
  const totalHits = $derived(SOURCES.reduce((n, s) => n + states[s.id].hits.length, 0));

  function fail(id: SourceId, e: unknown) {
    if (e instanceof DOMException && e.name === "AbortError") return;
    states[id].status = "error";
    states[id].error = e instanceof Error ? e.message : "Something went wrong.";
  }

  async function loadSource(id: SourceId, q: ParsedQuery, signal: AbortSignal) {
    states[id] = { ...blank(), status: "loading" };
    if (id === "ensembl" && q.organism && !q.organism.ensembl) {
      states[id] = { ...blank(), status: "done", total: 0, note: "Ensembl here covers animals, plants and fungi, not bacteria." };
      return;
    }
    try {
      const page = await searchSource(id, q, null, signal);
      if (signal.aborted) return;
      states[id] = { ...blank(), status: "done", hits: page.hits, total: page.total, next: page.next };
      if (id === "ensembl" && !page.hits.length && q.kind === "text") await ensemblFallback(q, signal);
    } catch (e) {
      fail(id, e);
    }
  }

  let geneDone: Promise<void> = Promise.resolve();

  /** Ensembl knows gene symbols (INS), not names (insulin). Try the symbols NCBI Gene found. */
  async function ensemblFallback(q: ParsedQuery, signal: AbortSignal) {
    const species = ensemblSpecies(q);
    const sci = species.replace(/_/g, " ").toLowerCase();
    states.ensembl = { ...blank(), status: "loading" };
    await geneDone;
    if (signal.aborted) return;
    const symbols = states["ncbi-gene"].hits
      .filter((h) => (h.organism || "").toLowerCase().startsWith(sci))
      .map((h) => h.fields.find((f) => f.label === "Symbol")?.value || "");
    try {
      const page = symbols.length ? await ensemblBySymbols(species, symbols, signal) : { hits: [], total: 0, next: null };
      if (signal.aborted) return;
      states.ensembl = { ...blank(), status: "done", hits: page.hits, total: page.total };
      if (page.hits.length) states.ensembl.note = "Matched by the gene symbols NCBI Gene found.";
      else if (!q.organism) states.ensembl.note = "Ensembl searched human genes. Add a species, like dnaA yeast or INS mouse.";
    } catch (e) {
      fail("ensembl", e);
    }
  }

  async function loadAlphafold(q: ParsedQuery, uniprot: Promise<void>, signal: AbortSignal) {
    states.alphafold = { ...blank(), status: "loading" };
    if (q.kind === "uniprot") return loadSource("alphafold", q, signal);
    await uniprot;
    if (signal.aborted) return;
    const up = states.uniprot;
    if (up.status === "error") {
      states.alphafold = { ...blank(), status: "error", error: "AlphaFold results come from UniProt, which did not load." };
      return;
    }
    try {
      const page = await alphafoldFor(
        up.hits.map((h) => h.id),
        signal,
      );
      if (signal.aborted) return;
      states.alphafold = { ...blank(), status: "done", hits: page.hits, total: page.total };
      if (!page.hits.length && up.hits.length) states.alphafold.note = "None of the top UniProt proteins have a model.";
    } catch (e) {
      fail("alphafold", e);
    }
  }

  function run(value: string) {
    const raw = value.trim();
    if (!raw) return;
    controller?.abort();
    controller = new AbortController();
    const signal = controller.signal;
    const q = parseQuery(raw);
    query = q;
    text = raw;
    selected = null;
    const url = new URL(location.href);
    url.searchParams.set("q", raw);
    history.replaceState(history.state, "", url);
    let uniprot: Promise<void> = Promise.resolve();
    for (const s of SOURCES) {
      if (s.id === "alphafold") continue;
      const p = loadSource(s.id, q, signal);
      if (s.id === "uniprot") uniprot = p;
      if (s.id === "ncbi-gene") geneDone = p;
    }
    void loadAlphafold(q, uniprot, signal);
  }

  function retry(id: SourceId) {
    if (!query || !controller) return;
    if (id === "alphafold") void loadAlphafold(query, Promise.resolve(), controller.signal);
    else if (id === "uniprot") {
      const p = loadSource("uniprot", query, controller.signal);
      if (states.alphafold.status === "error") void loadAlphafold(query, p, controller.signal);
    } else void loadSource(id, query, controller.signal);
  }

  async function more(id: SourceId) {
    const st = states[id];
    if (!query || !controller || !st.next) return;
    st.more = true;
    try {
      const page = await searchSource(id, query, st.next, controller.signal);
      st.hits = [...st.hits, ...page.hits];
      st.next = page.next;
    } catch (e) {
      st.error = e instanceof Error ? e.message : "Could not load more.";
    } finally {
      st.more = false;
    }
  }

  function submit(ev: SubmitEvent) {
    ev.preventDefault();
    run(text);
  }

  function count(st: SourceState): string {
    if (st.status === "loading") return "…";
    if (st.status === "error") return "!";
    if (st.total == null) return "";
    if (st.total >= 1_000_000) return `${(st.total / 1_000_000).toFixed(1)}M`;
    if (st.total >= 1000) return `${Math.round(st.total / 100) / 10}k`;
    return String(st.total);
  }

  function totalText(st: SourceState): string {
    if (st.total == null) return "";
    if (!st.hits.length) return "No results";
    const n = st.total.toLocaleString("en-US");
    if (st.total > st.hits.length) return `${st.hits.length} of ${n}`;
    return `${n} result${st.total === 1 ? "" : "s"}`;
  }

  onMount(() => {
    const q = new URL(location.href).searchParams.get("q");
    if (q) run(q);
    else input?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && selected) selected = null;
    };
    window.addEventListener("keydown", onKey);
    const onPop = () => {
      if (location.pathname.startsWith("/tools/search")) forTool = readFor();
    };
    window.addEventListener("popstate", onPop);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("popstate", onPop);
      controller?.abort();
    };
  });
</script>

<div class="search" class:has-detail={!!selected}>
  <div class="main">
    <header>
      <h1>Search</h1>
      <p>NCBI, UniProt, RCSB PDB, AlphaFold DB and Ensembl at the same time.</p>
    </header>

    {#if forTool}
      <div class="for" role="note">
        <img src={forTool.icon} width="28" height="28" alt="" />
        <p><b>Finding input for {forTool.name}.</b> {forTool.section === "Genomes" ? "Search a species with the words complete genome, for example Escherichia coli complete genome. " : ""}Open a result, then press Use in {forTool.name}.</p>
      </div>
    {/if}

    <form class="bar" role="search" onsubmit={submit}>
      <label class="sr-only" for="search-q">Search term</label>
      <input
        id="search-q"
        bind:this={input}
        bind:value={text}
        type="search"
        placeholder="Gene, protein, organism or ID"
        autocomplete="off"
        spellcheck="false"
        enterkeyhint="search"
      />
      <button type="submit" class="primary" disabled={!text.trim()}>Search</button>
    </form>

    {#if !query}
      <div class="start">
        <p>Try one of these:</p>
        <div class="examples">
          {#each EXAMPLES as ex}
            <button type="button" class="chip" onclick={() => run(ex)}>{ex}</button>
          {/each}
        </div>
        <p class="hint">
          Add a species word (human, mouse, yeast, E. coli) to narrow every source. IDs like P69905 or 1A3N go straight
          to that entry.
        </p>
      </div>
    {:else}
      <div class="filters" role="tablist" aria-label="Sources">
        <button type="button" role="tab" class="chip" class:on={filter === "all"} aria-selected={filter === "all"} onclick={() => (filter = "all")}>
          All {#if anyLoading}<span class="spin" aria-label="Loading"></span>{:else}<span class="n">{totalHits}</span>{/if}
        </button>
        {#each ordered as s (s.id)}
          {@const st = states[s.id]}
          <button
            type="button"
            role="tab"
            class="chip"
            class:on={filter === s.id}
            class:err={st.status === "error"}
            class:empty={st.status === "done" && !st.hits.length}
            aria-selected={filter === s.id}
            onclick={() => (filter = s.id)}
          >
            {s.name}
            {#if st.status === "loading"}<span class="spin" aria-label="Loading"></span>{:else}<span class="n">{count(st)}</span>{/if}
          </button>
        {/each}
      </div>

      <div class="results">
        {#each shown as s (s.id)}
          {@const st = states[s.id]}
          <section aria-label={s.name} class:quiet={filter === "all" && st.status === "done" && !st.hits.length}>
            <div class="sec-head">
              <h2>{s.name}</h2>
              <span class="meta">
                {#if st.status === "loading"}Searching…{:else if st.status === "done"}{totalText(st)}{/if}
              </span>
            </div>
            {#if st.status === "loading"}
              <div class="skeleton" aria-hidden="true"><span></span><span></span></div>
            {:else if st.status === "error"}
              <div class="problem" role="alert">
                <span>{st.error}</span>
                <button type="button" class="ghost small" onclick={() => retry(s.id)}>Try again</button>
              </div>
            {:else if st.status === "done" && !st.hits.length}
              <p class="none">{st.note || "No results."}</p>
            {:else}
              {#if st.note}<p class="note">{st.note}</p>{/if}
              <ul>
                {#each st.hits as hit (hit.source + hit.id)}
                  <li>
                    <button type="button" class="hit" class:sel={selected === hit} onclick={() => (selected = hit)}>
                      <span class="title">{hit.title}</span>
                      <span class="sub">
                        {#if hit.organism}<em>{hit.organism}</em>{/if}
                        {#if hit.length}<span>{formatLength(hit.length, hit.unit)}</span>{/if}
                        <span class="id">{hit.id}</span>
                        {#each hit.tags as t}<span class="tag">{t}</span>{/each}
                      </span>
                    </button>
                  </li>
                {/each}
              </ul>
              {#if st.error}<p class="none">{st.error}</p>{/if}
              {#if st.next}
                <button type="button" class="ghost more" disabled={st.more} onclick={() => more(s.id)}>
                  {st.more ? "Loading…" : "Show more"}
                </button>
              {/if}
            {/if}
          </section>
        {/each}
      </div>
    {/if}
  </div>

  {#if selected}
    <ResultDetail hit={selected} onClose={() => (selected = null)} forTool={forTool?.id} />
  {/if}
</div>

<style>
  .for {
    display: flex;
    gap: 12px;
    align-items: center;
    margin: 0 0 12px;
    padding: 10px 12px;
    border: 1px solid color-mix(in srgb, var(--std) 35%, var(--rule));
    border-radius: 12px;
    background: color-mix(in srgb, var(--std) 8%, var(--panel));
  }
  .for p {
    margin: 0;
    font-size: 14px;
    color: var(--ink2);
  }
  .for b {
    color: var(--ink);
  }
  .search {
    height: 100%;
    min-height: 0;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 16px;
  }
  .search.has-detail {
    grid-template-columns: minmax(0, 1fr) minmax(320px, 420px);
  }
  .main {
    min-height: 0;
    overflow: auto;
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding-right: 2px;
  }
  .main > :global(*) {
    flex-shrink: 0;
  }
  h1 {
    margin: 0;
    font-family: var(--disp);
    font-size: 22px;
  }
  header p {
    margin: 4px 0 0;
    color: var(--ink2);
    font-size: 14px;
  }
  .bar {
    display: flex;
    gap: 8px;
    position: sticky;
    top: 0;
    z-index: 2;
    background: var(--bg);
    padding: 2px 0 4px;
  }
  .bar input {
    flex: 1;
    min-width: 0;
    padding: 10px 12px;
    border: 1px solid var(--rule);
    border-radius: 8px;
    background: var(--panel);
    color: var(--ink);
    font-size: 16px;
  }
  .bar input:focus {
    outline: 2px solid var(--std);
    outline-offset: 0;
    border-color: transparent;
  }
  .primary,
  .ghost {
    border-radius: 8px;
    padding: 8px 14px;
    font-weight: 650;
  }
  .primary {
    background: var(--std);
    color: var(--on-std);
    border: 0;
  }
  .primary:disabled {
    opacity: 0.5;
    cursor: default;
  }
  .ghost {
    background: var(--panel);
    border: 1px solid var(--rule);
    color: inherit;
  }
  .small {
    padding: 4px 10px;
    font-size: 13px;
  }
  .start p {
    margin: 4px 0 8px;
    color: var(--ink2);
  }
  .start .hint {
    margin-top: 14px;
    font-size: 13px;
    max-width: 60ch;
  }
  .examples,
  .filters {
    display: flex;
    gap: 6px;
    flex-wrap: wrap;
  }
  .chip {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    border: 1px solid var(--rule);
    background: var(--panel);
    color: var(--ink);
    border-radius: 999px;
    padding: 5px 12px;
    font-size: 13px;
    font-weight: 600;
  }
  .chip.on {
    border-color: var(--std);
    background: color-mix(in srgb, var(--std) 12%, var(--panel));
  }
  .chip.empty {
    color: var(--ink3);
  }
  .chip.err .n {
    background: var(--danger);
    color: var(--on-danger);
  }
  .n {
    min-width: 20px;
    padding: 0 6px;
    border-radius: 999px;
    background: color-mix(in srgb, var(--ink) 8%, transparent);
    font-size: 12px;
    text-align: center;
  }
  .spin {
    width: 12px;
    height: 12px;
    border-radius: 50%;
    border: 2px solid var(--rule);
    border-top-color: var(--std);
    animation: spin 0.8s linear infinite;
  }
  @keyframes spin {
    to {
      transform: rotate(360deg);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .spin {
      animation: none;
    }
  }
  .results {
    display: grid;
    gap: 12px;
    padding-bottom: 16px;
  }
  section {
    background: var(--panel);
    border: 1px solid var(--rule);
    border-radius: var(--radius);
    padding: 12px 14px;
  }
  section.quiet {
    padding: 8px 14px;
  }
  section.quiet .sec-head {
    margin: 0;
  }
  section.quiet .none {
    display: none;
  }
  .sec-head {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: 8px;
    margin-bottom: 6px;
  }
  h2 {
    margin: 0;
    font-size: 15px;
  }
  .meta {
    color: var(--ink3);
    font-size: 12px;
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  li + li {
    border-top: 1px solid var(--rule);
  }
  .hit {
    display: grid;
    gap: 3px;
    width: 100%;
    text-align: left;
    background: none;
    border: 0;
    padding: 9px 6px;
    color: inherit;
    border-radius: 6px;
  }
  .hit:hover,
  .hit.sel {
    background: color-mix(in srgb, var(--std) 8%, transparent);
  }
  .title {
    font-weight: 600;
    font-size: 14px;
    line-height: 1.35;
    overflow-wrap: anywhere;
  }
  .sub {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 10px;
    color: var(--ink2);
    font-size: 12.5px;
  }
  .sub em {
    font-style: italic;
  }
  .id {
    font-family: ui-monospace, "Cascadia Mono", Consolas, monospace;
    font-size: 12px;
  }
  .tag {
    color: var(--std);
    font-weight: 650;
  }
  .none {
    margin: 0;
    color: var(--ink3);
    font-size: 13px;
  }
  .note {
    margin: 0 0 4px;
    color: var(--ink3);
    font-size: 12.5px;
  }
  .problem .ghost {
    color: var(--ink);
  }
  .problem {
    display: flex;
    gap: 10px;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    color: var(--danger);
    font-size: 13px;
  }
  .more {
    margin-top: 8px;
    font-size: 13px;
    padding: 6px 12px;
  }
  .skeleton {
    display: grid;
    gap: 8px;
    padding: 4px 0;
  }
  .skeleton span {
    height: 14px;
    border-radius: 4px;
    background: color-mix(in srgb, var(--ink) 7%, transparent);
  }
  .skeleton span:last-child {
    width: 60%;
  }
  @media (max-width: 860px) {
    .search.has-detail {
      grid-template-columns: minmax(0, 1fr);
    }
    .filters {
      flex-wrap: nowrap;
      overflow-x: auto;
      scrollbar-width: none;
      margin: 0 -2px;
      padding: 0 2px 2px;
    }
    .chip {
      flex: none;
      min-height: 36px;
    }
  }
</style>
