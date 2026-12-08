<script lang="ts">
  import { onDestroy, onMount } from "svelte";
  import { setHandoff } from "../../lib/handoff";
  import { navigate } from "../../lib/router";
  import { ensemblJson, plainJson } from "../search/client";
  import SeqTool from "../sequences/SeqTool.svelte";
  import ResultActions from "../sequences/ResultActions.svelte";
  import { csv } from "../sequences/util";
  import { ensemblRnaUrl, mirbaseLink, ncrnaSearchUrl, parseEnsemblRna, parseNcrnaSearch, POPULAR_SPECIES, rfamLink, RNA_TYPES, rnacentralLink, type NcrnaHit } from "./ncrna";

  const SIZE = 20;
  const params = new URLSearchParams(location.search);
  let term = $state(params.get("q") || "");
  let type = $state("");
  let taxon = $state("");
  let ran = $state("");
  let hits = $state<NcrnaHit[]>([]);
  let total = $state(0);
  let busy = $state(false);
  let more = $state(false);
  let error = $state("");
  let fetching = $state<string | null>(null);
  let rowError = $state<Record<string, string>>({});
  let controller: AbortController | null = null;
  onDestroy(() => controller?.abort());

  async function run(e?: Event) {
    e?.preventDefault();
    const q = term.trim();
    if (!q) return;
    controller?.abort();
    const c = new AbortController();
    controller = c;
    busy = true;
    error = "";
    ran = q;
    hits = [];
    total = 0;
    rowError = {};
    const url = new URL(location.href);
    url.searchParams.set("q", q);
    history.replaceState(history.state, "", url);
    try {
      const r = parseNcrnaSearch(await plainJson(ncrnaSearchUrl({ term: q, type, taxon, start: 0, size: SIZE }), c.signal));
      if (c.signal.aborted) return;
      hits = r.hits;
      total = r.total;
    } catch (err) {
      if (!c.signal.aborted) error = err instanceof Error ? err.message : "RNAcentral did not answer.";
    } finally {
      if (!c.signal.aborted) busy = false;
    }
  }

  async function loadMore() {
    more = true;
    try {
      const r = parseNcrnaSearch(await plainJson(ncrnaSearchUrl({ term: ran, type, taxon, start: hits.length, size: SIZE }), controller!.signal));
      hits = [...hits, ...r.hits];
    } catch (err) {
      error = err instanceof Error ? err.message : "RNAcentral did not answer.";
    } finally {
      more = false;
    }
  }

  /** Gets the RNA from Ensembl and opens it in RNA structure. */
  async function fold(h: NcrnaHit) {
    fetching = h.id;
    rowError = { ...rowError, [h.id]: "" };
    try {
      const seq = parseEnsemblRna(await ensemblJson(ensemblRnaUrl(h.ensemblGene), controller!.signal));
      if (!seq) throw new Error("Ensembl sent no sequence.");
      setHandoff({ kind: "dna", name: `${h.genes[0] || h.urs}.fasta`, text: `>${h.genes[0] || h.urs} ${h.description}\n${seq}\n`, fromTool: "ncrna", toTool: "rna-structure" });
      navigate("/tools/rna-structure");
    } catch (err) {
      rowError = { ...rowError, [h.id]: err instanceof Error ? err.message : "Could not get the sequence." };
    } finally {
      fetching = null;
    }
  }

  function tableCsv(): string {
    return csv([
      ["rnacentral_id", "description", "type", "length", "genes", "databases", "rfam", "link"],
      ...hits.map((h) => [h.id, h.description, h.type, h.length, h.genes.join("; "), h.databases.join("; "), h.rfam.join("; "), rnacentralLink(h)]),
    ]);
  }

  onMount(() => {
    if (term) run();
  });
</script>

<SeqTool toolId="ncrna" {busy} {error}>
  {#snippet controls()}
    <form class="q" onsubmit={run}>
      <label class="field">
        <span>Search non-coding RNAs</span>
        <input type="search" bind:value={term} placeholder="For example mir-21, let-7, 16S rRNA, HOTAIR" autocomplete="off" />
      </label>
      <label class="field">
        <span>RNA type</span>
        <select bind:value={type}>
          <option value="">Any type</option>
          {#each RNA_TYPES as t}<option value={t}>{t}</option>{/each}
        </select>
      </label>
      <label class="field">
        <span>Species</span>
        <select bind:value={taxon}>
          {#each POPULAR_SPECIES as s}<option value={s.taxon}>{s.name}</option>{/each}
        </select>
      </label>
      <button type="submit" class="btn primary start" disabled={!term.trim()}>Search</button>
    </form>
    <p class="note">
      Searches <a href="https://rnacentral.org/" target="_blank" rel="noopener">RNAcentral</a>, which brings together miRBase, Rfam, Ensembl, RefSeq, GtRNAdb, SILVA and other RNA
      databases. Requests go straight from your device to EBI.
    </p>
  {/snippet}

  {#snippet results()}
    {#if !ran}
      <p class="empty">Search for a microRNA, tRNA, rRNA or any non-coding RNA by name or gene.</p>
    {:else if !busy && !error}
      <p class="sum">{total.toLocaleString("en-US")} RNAs for <strong>{ran}</strong>{#if total > hits.length}, showing {hits.length}{/if}.</p>
      {#if hits.length}
        <ul class="hits">
          {#each hits as h (h.id)}
            <li class="panel">
              <div class="top">
                <a class="t" href={rnacentralLink(h)} target="_blank" rel="noopener">{h.description}</a>
                <span class="meta">{h.type}{h.length ? ` · ${h.length.toLocaleString("en-US")} nt` : ""}</span>
              </div>
              {#if h.genes.length}<p class="line"><span>Names</span> {h.genes.join(", ")}</p>{/if}
              <p class="line"><span>In</span> {h.databases.join(", ")}</p>
              <div class="links">
                <a href={rnacentralLink(h)} target="_blank" rel="noopener">RNAcentral {h.urs}</a>
                {#if h.mirbase}<a href={mirbaseLink(h.mirbase)} target="_blank" rel="noopener">miRBase {h.mirbase}</a>{/if}
                {#each h.rfam as r}<a href={rfamLink(r)} target="_blank" rel="noopener">Rfam {r}</a>{/each}
                {#if h.ensemblGene}<a href={`https://www.ensembl.org/id/${h.ensemblGene}`} target="_blank" rel="noopener">Ensembl {h.ensemblGene}</a>{/if}
              </div>
              {#if h.ensemblGene}
                <button type="button" class="btn small" disabled={fetching === h.id} onclick={() => fold(h)}>{fetching === h.id ? "Getting the sequence…" : "Fold in RNA structure"}</button>
              {/if}
              {#if rowError[h.id]}<p class="bad">{rowError[h.id]}</p>{/if}
            </li>
          {/each}
        </ul>
        {#if total > hits.length}
          <button type="button" class="btn more" disabled={more} onclick={loadMore}>{more ? "Loading…" : "Show more"}</button>
        {/if}
        <p class="note">To fold an RNA without an Ensembl link, copy its sequence from RNAcentral and paste it into RNA structure.</p>
        <ResultActions toolId="ncrna" outputs={[{ label: "Results (CSV)", filename: `ncrna_${ran.replace(/[^A-Za-z0-9]+/g, "_").slice(0, 40)}.csv`, mime: "text/csv", text: tableCsv }]} />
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
  .sum {
    margin: 0;
    font-size: 14px;
  }
  .hits {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .hits li {
    display: flex;
    flex-direction: column;
    gap: 4px;
    align-items: flex-start;
  }
  .top {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 10px;
    align-items: baseline;
  }
  .t {
    font-weight: 650;
  }
  .meta {
    font-size: 12.5px;
    color: var(--ink2);
  }
  .line {
    margin: 0;
    font-size: 13.5px;
    overflow-wrap: anywhere;
  }
  .line span {
    color: var(--ink2);
    margin-right: 4px;
  }
  .links {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 14px;
    font-size: 13px;
  }
  .bad {
    margin: 0;
    color: var(--danger);
    font-size: 13px;
  }
  .more {
    align-self: flex-start;
  }
</style>
