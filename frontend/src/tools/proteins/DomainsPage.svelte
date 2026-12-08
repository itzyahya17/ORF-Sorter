<script lang="ts">
  import { onDestroy } from "svelte";
  import { ebiResult, ebiSubmit, ebiWait } from "../alignment/jobs";
  import { RemoteJob } from "../alignment/remote.svelte";
  import { svgToPng } from "../alignment/treedraw";
  import ResultActions from "../sequences/ResultActions.svelte";
  import SeqTool from "../sequences/SeqTool.svelte";
  import SequenceInput, { type InputSummary } from "../sequences/SequenceInput.svelte";
  import { fmt } from "../sequences/util";
  import { PRINT_COLORS, screenColors } from "./charts";
  import EbiStatus from "./EbiStatus.svelte";
  import { P53_HUMAN } from "./examples";
  import { DB_NAMES, domainMapSvg, fetchInterpro, InterproError, matchesGff, matchesTsv, parseInterproScan, TYPE_INFO, type DomainReport, type Match } from "./interpro";
  import { createProteinRunner } from "./runner";
  import { readId } from "./structure";

  const runner = createProteinRunner();
  const remote = new RemoteJob();
  onDestroy(() => {
    runner.destroy();
    remote.cancel();
    ctrl?.abort();
  });

  let text = $state("");
  let name = $state("");
  let record = $state(0);
  let summary = $state<InputSummary | null>(null);
  let acc = $state("");
  let report = $state.raw<DomainReport | null>(null);
  let members = $state(false);
  let looking = $state(false);
  let error = $state("");
  let picked = $state<Match | null>(null);
  let ctrl: AbortController | null = null;

  /** A UniProt accession in the record's name, such as sp|P04637|P53_HUMAN or "(P04637)". */
  const found = $derived.by(() => {
    const r = summary?.records[Math.min(record, (summary?.records.length || 1) - 1)];
    if (!r) return "";
    const words = [...r.id.split("|"), ...(r.desc.match(/[A-Z0-9]{6,10}/g) || [])];
    for (const w of words) {
      const id = readId(w.replace(/[()]/g, ""));
      if (id.kind === "uniprot") return id.acc;
    }
    return "";
  });

  async function lookUp(a = acc) {
    const id = readId(a);
    if (id.kind !== "uniprot") {
      error = "Type a UniProt accession such as P04637.";
      return;
    }
    acc = id.acc;
    ctrl?.abort();
    remote.cancel();
    const c = (ctrl = new AbortController());
    looking = true;
    error = "";
    try {
      const r = await fetchInterpro(id.acc, c.signal);
      if (!c.signal.aborted) {
        report = r;
        picked = null;
      }
    } catch (e) {
      if (!c.signal.aborted) error = e instanceof InterproError ? e.message : `Something went wrong: ${e instanceof Error ? e.message : e}`;
    } finally {
      if (ctrl === c) looking = false;
    }
  }

  async function scan() {
    ctrl?.abort();
    looking = false;
    error = "";
    const p = await runner.run<{ id: string; desc: string; seq: string } | null>("plain", "plain", { text, record });
    if (!p?.seq) return;
    const out = await remote.run(async (signal) => {
      const id = await ebiSubmit("iprscan5", { sequence: `>${p.id}\n${p.seq}`, stype: "p", goterms: "false", pathways: "false" }, signal);
      remote.jobId = id;
      remote.phase = "waiting";
      await ebiWait("iprscan5", id, signal, (u) => {
        remote.status = u.status;
        remote.nextCheckAt = Date.now() + u.nextCheck;
      });
      remote.phase = "fetching";
      return JSON.parse(await ebiResult("iprscan5", id, "json", signal));
    });
    if (!out) return;
    const parsed = parseInterproScan(out);
    report = { id: p.id, title: p.desc || p.id, length: parsed.length || p.seq.length, entries: parsed.entries, members: parsed.members, source: "interproscan", version: parsed.version };
    picked = null;
  }

  // Map size and colours follow the page and theme.
  let W = $state(720);
  let theme = $state(0);
  $effect(() => {
    const mo = new MutationObserver(() => theme++);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme", "class"] });
    return () => mo.disconnect();
  });
  const shown = $derived(report ? [...report.entries, ...(members || !report.entries.length ? report.members : [])] : []);
  const map = $derived.by(() => {
    void theme;
    return report ? domainMapSvg(report.length, shown, W, screenColors(), `Domain map of ${report.id}`) : null;
  });
  const exportMap = () => domainMapSvg(report!.length, shown, 1000, PRINT_COLORS);

  function onMapClick(e: MouseEvent) {
    if (!map) return;
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * W;
    const y = e.clientY - r.top;
    picked = map.bars.find((b) => x >= b.x0 - 2 && x <= b.x1 + 2 && y >= b.y && y <= b.y + 20)?.match || null;
  }

  const stem = $derived((report?.id || "protein").replace(/[^\w.-]+/g, "_"));
  const busy = $derived(looking || remote.busy);
</script>

<SeqTool toolId="domains" busy={looking} progress={0.5} error={error || remote.error} onCancel={() => (remote.busy ? remote.cancel() : ctrl?.abort())}>
  {#snippet controls()}
    <form
      class="field"
      onsubmit={(e) => {
        e.preventDefault();
        lookUp();
      }}
    >
      <label for="domains-acc">UniProt accession</label>
      <div class="idrow">
        <input id="domains-acc" bind:value={acc} placeholder="For example P04637" autocomplete="off" spellcheck="false" />
        <button type="submit" class="btn primary" disabled={!acc.trim() || busy}>Look up</button>
      </div>
      <span class="note">Instant: InterPro already has the matches for every UniProt protein.</span>
    </form>

    <div class="or"><span>or scan any sequence</span></div>

    <SequenceInput {runner} accept={["protein"]} bind:text bind:name bind:record bind:summary pickRecord example={{ name: "Example", text: P53_HUMAN }} label="Protein" />
    {#if found}
      <p class="note">This is UniProt {found}. <button type="button" class="link" onclick={() => lookUp(found)}>Look it up in InterPro</button> to skip the scan.</p>
    {/if}
    <button type="button" class="btn start" disabled={!summary?.total || busy || summary?.kind !== "protein"} onclick={scan}>Scan with InterProScan</button>
    <p class="note">InterProScan runs at EBI and usually takes 2 to 5 minutes. Your sequence is sent there.</p>
  {/snippet}

  {#snippet results()}
    <EbiStatus {remote} what="InterProScan" />
    {#if looking}<p class="empty" role="status">Asking InterPro…</p>{/if}

    {#if report && map}
      <div class="head">
        <h2>{report.title}</h2>
        <p class="note">
          {report.id}, {fmt(report.length)} amino acids. {report.entries.length} InterPro entr{report.entries.length === 1 ? "y" : "ies"}, {report.members.length} member database match{report.members.length === 1 ? "" : "es"}.
          {report.source === "interpro" ? "From the InterPro API." : `From InterProScan ${report.version || ""} at EBI.`}
        </p>
      </div>
      {#if !report.entries.length && !report.members.length}
        <p class="empty">No domains or families were found for this protein.</p>
      {:else}
        <div class="panel" bind:clientWidth={null, (w) => (W = Math.max(300, (w ?? 0) - 28))}>
          <div class="maphead">
            <label class="check"><input type="checkbox" bind:checked={members} disabled={!report.entries.length} /> Show member database matches (Pfam, CDD, PROSITE …)</label>
          </div>
          <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
          <div class="map" role="img" aria-label="Domain map of {report.id}" onclick={onMapClick}>{@html map.svg}</div>
          <p class="note">Tap a bar to see what it is. Every match is also in the table below.</p>
          {#if picked}
            <div class="picked" role="status">
              <i style:background={TYPE_INFO[picked.type].color}></i>
              <div>
                <b>{picked.name}</b>
                <span>{picked.acc}, {DB_NAMES[picked.db] || picked.db}, {TYPE_INFO[picked.type].label.toLowerCase()}. Positions {picked.spans.map((s) => `${s.start}-${s.end}`).join(", ")}.</span>
                <a href={picked.url} target="_blank" rel="noopener noreferrer">Open in InterPro ↗</a>
              </div>
            </div>
          {/if}
        </div>

        <ResultActions
          toolId="domains"
          send={[{ kind: "protein", name: `${stem}.faa`, label: "same protein", text: () => text }]}
          outputs={[
            { label: "Matches (TSV)", filename: `${stem}_domains.tsv`, mime: "text/tab-separated-values", text: () => matchesTsv(report!, true) },
            { label: "Matches (GFF3)", filename: `${stem}_domains.gff3`, mime: "text/plain", text: () => matchesGff(report!, true) },
            { label: "Domain map (SVG)", filename: `${stem}_domains.svg`, mime: "image/svg+xml", text: () => exportMap().svg },
            { label: "Domain map (PNG)", filename: `${stem}_domains.png`, mime: "image/png", text: () => { const m = exportMap(); return svgToPng(m.svg, 1000, m.height); } },
          ]}
        />

        <div class="panel">
          <h2>All matches</h2>
          <div class="scroll-x">
            <table class="data">
              <thead><tr><th>Name</th><th>Accession</th><th>Database</th><th>Kind</th><th class="num">Positions</th></tr></thead>
              <tbody>
                {#each shown as m}
                  <tr>
                    <td><i class="sw" style:background={TYPE_INFO[m.type].color}></i>{m.name}</td>
                    <td><a href={m.url} target="_blank" rel="noopener noreferrer">{m.acc}</a></td>
                    <td>{DB_NAMES[m.db] || m.db}</td>
                    <td>{TYPE_INFO[m.type].label}</td>
                    <td class="num">{m.spans.map((s) => `${s.start}-${s.end}`).join(", ")}</td>
                  </tr>
                {/each}
              </tbody>
            </table>
          </div>
        </div>
      {/if}
    {:else if !busy && !remote.error && !error}
      <p class="empty">Look up a UniProt accession, or scan a protein sequence. Try the example: Human p53.</p>
    {/if}
  {/snippet}
</SeqTool>

<style>
  .field {
    display: grid;
    gap: 6px;
  }
  .field label {
    font-weight: 600;
    font-size: 14px;
  }
  .idrow {
    display: flex;
    gap: 8px;
  }
  .idrow input {
    flex: 1;
    min-width: 0;
    background: var(--panel);
    color: inherit;
    border: 1px solid var(--rule);
    border-radius: 8px;
    padding: 8px 10px;
    font: inherit;
  }
  .or {
    display: flex;
    align-items: center;
    gap: 10px;
    color: var(--ink3);
    font-size: 13px;
  }
  .or::before,
  .or::after {
    content: "";
    flex: 1;
    height: 1px;
    background: var(--rule);
  }
  .link {
    background: none;
    border: 0;
    padding: 0;
    color: var(--std);
    cursor: pointer;
    font: inherit;
    text-decoration: underline;
    min-height: 0;
  }
  .head h2 {
    margin: 0;
    font-size: 17px;
  }
  .maphead {
    margin-bottom: 8px;
  }
  .check {
    display: inline-flex;
    gap: 8px;
    align-items: center;
    font-size: 14px;
  }
  .map {
    cursor: pointer;
  }
  .map :global(svg) {
    display: block;
  }
  .picked {
    display: flex;
    gap: 10px;
    margin-top: 10px;
    padding: 10px 12px;
    border: 1px solid var(--rule);
    border-radius: 8px;
    font-size: 14px;
  }
  .picked i {
    flex: none;
    width: 12px;
    height: 12px;
    border-radius: 3px;
    margin-top: 4px;
  }
  .picked div {
    display: grid;
    gap: 2px;
  }
  .picked span {
    color: var(--ink2);
  }
  h2 {
    margin: 0 0 10px;
    font-size: 15px;
  }
  .sw {
    display: inline-block;
    width: 10px;
    height: 10px;
    border-radius: 2px;
    margin-right: 8px;
  }
</style>
