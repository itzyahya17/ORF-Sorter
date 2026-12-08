<script lang="ts">
  import { onDestroy, onMount } from "svelte";
  import { getEnv } from "../../lib/desktop";
  import ResultActions from "../sequences/ResultActions.svelte";
  import SeqTool from "../sequences/SeqTool.svelte";
  import SequenceInput, { type InputSummary } from "../sequences/SequenceInput.svelte";
  import { PROTEIN_EXAMPLE } from "../sequences/examples";
  import { baseName, csv, PAGE } from "../sequences/util";
  import {
    alignmentsText,
    DATABASES,
    formatE,
    hitsCsv,
    hitsFasta,
    hspRows,
    parseEbiJson,
    parseNcbiJson,
    PROGRAMS,
    type BlastReport,
    type Hit,
    type Program,
    type Service,
  } from "./blast";
  import { ebiResult, ebiSubmit, ebiWait, ncbiResult, ncbiSubmit, ncbiWait } from "./jobs";
  import PairBlocks from "./PairBlocks.svelte";
  import { clock, RemoteJob } from "./remote.svelte";
  import { createAlignRunner, lineWidth } from "./runner";

  /** The last search, kept so it can be opened again after leaving the page (NCBI keeps results about a day). */
  type Saved = { service: Service; id: string; program: Program; database: string; query: string; startedAt: number; rtoe?: number };
  const SAVE_KEY = "bioloom-blast-last";

  const runner = createAlignRunner();
  const remote = new RemoteJob();
  onDestroy(() => {
    runner.destroy();
    remote.cancel();
  });

  let text = $state("");
  let name = $state("");
  let record = $state(0);
  let summary = $state<InputSummary | null>(null);
  let desktop = $state(false);
  let service = $state<Service>("ebi");
  let program = $state<Program>("blastp");
  let database = $state("uniprotkb_swissprot");
  let maxHits = $state(50);
  let evalue = $state("1e-1");
  let organism = $state("");
  let report = $state.raw<BlastReport | null>(null);
  let saved = $state<Saved | null>(null);
  let selected = $state(0);
  let page = $state(0);

  onMount(async () => {
    desktop = (await getEnv()).desktop;
    if (desktop) service = "ncbi";
    try {
      const s = JSON.parse(localStorage.getItem(SAVE_KEY) || "null") as Saved | null;
      if (s && Date.now() - s.startedAt < 24 * 3600_000 && (s.service === "ebi" || desktop)) saved = s;
    } catch {
      /* ignore */
    }
  });

  const queryKind = $derived<"dna" | "protein">(summary?.kind === "protein" ? "protein" : "dna");
  const programs = $derived(PROGRAMS.filter((p) => p.query === queryKind));
  const prog = $derived(PROGRAMS.find((p) => p.id === program)!);
  const dbs = $derived(DATABASES[service][prog.db]);

  // Program follows the query, database follows the program and service.
  $effect(() => {
    if (!programs.some((p) => p.id === program)) program = programs[0].id;
  });
  $effect(() => {
    if (!dbs.some((d) => d.id === database)) database = dbs[0].id;
  });

  const ncbiBlocked = $derived(service === "ncbi" && !desktop);
  const tooLong = $derived((summary?.records[record]?.length || 0) > (queryKind === "protein" ? 10_000 : 100_000));

  async function querySeq(): Promise<{ id: string; seq: string }> {
    const fasta = await runner.run<string>("plain", "plain", { text });
    const recs = fasta.split(/^>/m).slice(1);
    const r = recs[Math.min(record, recs.length - 1)] || "";
    const nl = r.indexOf("\n");
    return { id: r.slice(0, nl).split(/\s/)[0] || "query", seq: r.slice(nl + 1).replace(/\s/g, "") };
  }

  function store(s: Saved | null) {
    saved = s;
    try {
      if (s) localStorage.setItem(SAVE_KEY, JSON.stringify(s));
      else localStorage.removeItem(SAVE_KEY);
    } catch {
      /* ignore */
    }
  }

  async function search() {
    report = null;
    selected = 0;
    page = 0;
    const q = await querySeq();
    const svc = service;
    const out = await remote.run(async (signal) => {
      if (svc === "ncbi") {
        const params: Record<string, string> = {
          PROGRAM: program,
          DATABASE: database,
          QUERY: `>${q.id}\n${q.seq}`,
          HITLIST_SIZE: String(maxHits),
          EXPECT: evalue || "10",
        };
        if (organism.trim()) params.ENTREZ_QUERY = /\[/.test(organism) ? organism.trim() : `${organism.trim()}[Organism]`;
        if (program === "blastn") params.MEGABLAST = "on";
        const { rid, rtoe } = await ncbiSubmit(params, signal);
        remote.jobId = rid;
        store({ service: svc, id: rid, program, database, query: q.id, startedAt: remote.startedAt, rtoe });
        return await collect(svc, rid, rtoe, signal);
      }
      const params: Record<string, string> = {
        program,
        stype: prog.query === "protein" ? "protein" : "dna",
        database,
        sequence: `>${q.id}\n${q.seq}`,
        alignments: String(maxHits),
        scores: String(maxHits),
        exp: evalue === "1" ? "1.0" : evalue,
      };
      const id = await ebiSubmit("ncbiblast", params, signal);
      remote.jobId = id;
      store({ service: svc, id, program, database, query: q.id, startedAt: remote.startedAt });
      return await collect(svc, id, 0, signal);
    });
    if (out) report = out;
  }

  async function collect(svc: Service, id: string, rtoe: number, signal: AbortSignal): Promise<BlastReport> {
    remote.phase = "waiting";
    const onUpdate = (u: { status: string; nextCheck: number }) => {
      remote.status = u.status;
      remote.nextCheckAt = u.nextCheck ? Date.now() + u.nextCheck : 0;
    };
    if (svc === "ncbi") {
      const hits = await ncbiWait(id, rtoe, signal, onUpdate, remote.startedAt);
      remote.phase = "fetching";
      if (!hits) return { program, database, queryId: saved?.query || "Query", queryLength: summary?.records[record]?.length || 0, hits: [], stats: [] };
      return parseNcbiJson(await ncbiResult(id, signal));
    }
    await ebiWait("ncbiblast", id, signal, onUpdate);
    remote.phase = "fetching";
    return parseEbiJson(await ebiResult("ncbiblast", id, "json", signal), program);
  }

  async function reopen() {
    if (!saved) return;
    const s = saved;
    service = s.service;
    report = null;
    const out = await remote.run(async (signal) => {
      remote.jobId = s.id;
      return await collect(s.service, s.id, s.rtoe || 10, signal);
    }, s.startedAt);
    if (out) report = out;
  }

  const hit = $derived<Hit | null>(report?.hits[selected] ?? null);
  const width = lineWidth();
  const pages = $derived(report ? Math.ceil(report.hits.length / PAGE) : 0);
  const shown = $derived(report ? report.hits.slice(page * PAGE, (page + 1) * PAGE) : []);
  const stem = $derived(`${baseName(name, summary)}_${report?.program || program}`);

  // Hit map: one bar per hit (first 50), coloured by score like NCBI's overview.
  const MAP_HITS = 50;
  function scoreColour(bits: number): string {
    if (bits >= 200) return "#d62728";
    if (bits >= 80) return "#c026d3";
    if (bits >= 50) return "#16a34a";
    if (bits >= 40) return "#2563eb";
    return "#6b7280";
  }

  function statusText(): string {
    if (remote.phase === "submitting") return `Sending to ${service === "ncbi" ? "NCBI" : "EBI"}…`;
    if (remote.phase === "fetching") return "Getting the results…";
    const s = remote.status;
    if (s === "QUEUED") return "Waiting in the queue";
    if (s === "READY" || s === "FINISHED") return "Finished";
    return "Searching";
  }

  function pct(x: number, n: number) {
    return n ? Math.round((100 * x) / n) : 0;
  }
</script>

<SeqTool toolId="blast" busy={false} error={remote.error}>
  {#snippet controls()}
    <SequenceInput {runner} accept={["dna", "protein"]} bind:text bind:name bind:record bind:summary pickRecord example={{ name: "Example", text: PROTEIN_EXAMPLE }} label="Query" />
    <div class="field">
      <span>Service</span>
      <div class="seg" role="group" aria-label="Service">
        <button type="button" aria-pressed={service === "ncbi"} onclick={() => (service = "ncbi")}>NCBI</button>
        <button type="button" aria-pressed={service === "ebi"} onclick={() => (service = "ebi")}>EBI</button>
      </div>
      <span class="note">
        {service === "ncbi"
          ? "NCBI's BLAST server: nr, core_nt, RefSeq and more."
          : "The same NCBI BLAST+ program, run by EBI on UniProt, PDB, AlphaFold and ENA."}
      </span>
    </div>
    {#if ncbiBlocked}
      <p class="note warn">NCBI only answers its own web pages, so NCBI BLAST works in the BioLoom desktop app. Here, use EBI.</p>
    {/if}
    <div class="opts">
      <label class="field wide">
        <span>Program</span>
        <select bind:value={program}>
          {#each programs as p}<option value={p.id}>{p.label}</option>{/each}
        </select>
      </label>
      <label class="field wide">
        <span>Database</span>
        <select bind:value={database}>
          {#each dbs as d}<option value={d.id}>{d.label}</option>{/each}
        </select>
      </label>
      <label class="field">
        <span>Most hits</span>
        <select bind:value={maxHits}>
          {#each [10, 50, 100, 250, 500] as n}<option value={n}>{n}</option>{/each}
        </select>
      </label>
      <label class="field">
        <span>E-value up to</span>
        <select bind:value={evalue}>
          {#each ["1e-10", "1e-5", "1e-3", "1e-2", "1e-1", "1", "10"] as e}<option value={e}>{e}</option>{/each}
        </select>
      </label>
      {#if service === "ncbi"}
        <label class="field wide">
          <span>Organism (optional)</span>
          <input type="text" bind:value={organism} placeholder="For example Homo sapiens or txid1773" />
        </label>
      {/if}
    </div>
    {#if tooLong}<p class="note warn">This query is very long. BLAST may reject it; try a shorter region.</p>{/if}
    <div class="actions">
      <button type="button" class="btn primary" disabled={!summary?.total || remote.busy || ncbiBlocked || tooLong} onclick={search}>Search</button>
      {#if remote.busy}<button type="button" class="btn" onclick={() => remote.cancel()}>Stop waiting</button>{/if}
    </div>
    <p class="note">Your sequence is sent to {service === "ncbi" ? "NCBI" : "EBI"} to be searched. Searches usually take from 20 seconds to a few minutes.</p>
  {/snippet}

  {#snippet results()}
    {#if remote.busy}
      <div class="panel status" role="status">
        <div class="spin" aria-hidden="true"></div>
        <div>
          <h2>{statusText()}</h2>
          <p class="note">
            {#if remote.jobId}{service === "ncbi" ? "Request ID" : "Job"} {remote.jobId}.{" "}{/if}Time so far {clock(remote.elapsed)}.
            {#if remote.phase === "waiting" && remote.nextIn}Next check in {remote.nextIn} s{service === "ncbi" ? " (NCBI asks for one check a minute)" : ""}.{/if}
          </p>
          <p class="note muted">You can leave this page. The search keeps running, and you can open it again here.</p>
        </div>
      </div>
    {:else if !report && saved && !remote.error}
      <div class="panel">
        <h2>Your last search</h2>
        <p class="note">{saved.program} of {saved.query} against {saved.database} at {saved.service === "ncbi" ? "NCBI" : "EBI"}, started {new Date(saved.startedAt).toLocaleString()}.</p>
        <div class="actions">
          <button type="button" class="btn small primary" onclick={reopen}>Show results</button>
          <button type="button" class="btn small" onclick={() => store(null)}>Forget it</button>
        </div>
      </div>
    {/if}

    {#if !report && !remote.busy && !saved}
      <p class="empty">Paste a DNA or protein sequence and press Search. Try the example: Human hemoglobin alpha.</p>
    {/if}

    {#if report}
      <div class="tiles">
        <div class="tile"><span class="k">Hits</span><span class="v">{report.hits.length}</span></div>
        <div class="tile"><span class="k">Query length</span><span class="v">{report.queryLength.toLocaleString("en-US")}</span></div>
        <div class="tile"><span class="k">Program</span><span class="v">{report.program}</span></div>
        {#if report.hits[0]}<div class="tile"><span class="k">Best E-value</span><span class="v">{formatE(report.hits[0].bestE)}</span></div>{/if}
      </div>
      {#if !report.hits.length}
        <p class="empty">No hits below the E-value cut-off. Try a bigger database or a higher E-value.</p>
      {:else}
        <div class="panel">
          <h2>Where hits match the query <span class="muted">· first {Math.min(MAP_HITS, report.hits.length)}</span></h2>
          <svg class="map" viewBox={`0 0 1000 ${24 + Math.min(MAP_HITS, report.hits.length) * 7}`} preserveAspectRatio="none" role="img" aria-label="Hit map">
            <rect x="0" y="4" width="1000" height="8" rx="2" fill="var(--std)" />
            {#each report.hits.slice(0, MAP_HITS) as h, i}
              {#each h.hsps as s}
                <rect
                  x={(1000 * (Math.min(s.qFrom, s.qTo) - 1)) / report.queryLength}
                  y={20 + i * 7}
                  width={Math.max(2, (1000 * (Math.abs(s.qTo - s.qFrom) + 1)) / report.queryLength)}
                  height="5"
                  fill={scoreColour(s.bits)}
                  opacity={i === selected ? 1 : 0.8}
                ><title>{h.accession}: {s.bits.toFixed(0)} bits</title></rect>
              {/each}
            {/each}
          </svg>
          <p class="note legend">
            Score (bits):
            <span style:--c="#6b7280">under 40</span><span style:--c="#2563eb">40 to 50</span><span style:--c="#16a34a">50 to 80</span><span style:--c="#c026d3">80 to 200</span><span style:--c="#d62728">200 and over</span>
          </p>
        </div>

        <div class="panel scroll-x hits">
          <table class="data">
            <thead>
              <tr>
                <th>Description</th>
                <th class="num">Score</th>
                <th class="num">Cover</th>
                <th class="num">E-value</th>
                <th class="num">Identity</th>
                <th>Accession</th>
              </tr>
            </thead>
            <tbody>
              {#each shown as h, i (h.accession + i)}
                {@const idx = page * PAGE + i}
                <tr class="click" class:sel={idx === selected} onclick={() => (selected = idx)}>
                  <td class="desc">
                    <button type="button" class="link" onclick={() => (selected = idx)} aria-pressed={idx === selected}>{h.title || h.accession}</button>
                    {#if h.organism}<span class="muted"> · {h.organism}</span>{/if}
                  </td>
                  <td class="num">{h.bestBits.toFixed(0)}</td>
                  <td class="num">{h.cover.toFixed(0)}%</td>
                  <td class="num">{formatE(h.bestE)}</td>
                  <td class="num">{h.identityPct.toFixed(1)}%</td>
                  <td><a href={h.url} target="_blank" rel="noopener">{h.accession}</a></td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
        {#if pages > 1}
          <div class="actions">
            <button type="button" class="btn small" disabled={page === 0} onclick={() => (page -= 1)}>Previous</button>
            <span class="note">Page {page + 1} of {pages}</span>
            <button type="button" class="btn small" disabled={page >= pages - 1} onclick={() => (page += 1)}>Next</button>
          </div>
        {/if}

        {#if hit}
          <div class="panel">
            <h2>{hit.accession} <span class="muted">· {hit.length.toLocaleString("en-US")} {prog.db === "protein" ? "aa" : "bp"}</span></h2>
            <p class="note">{hit.title}{hit.organism ? ` · ${hit.organism}` : ""}</p>
            {#each hit.hsps as s, k}
              <p class="note hsp">
                <strong>Match {k + 1}:</strong> {s.bits.toFixed(1)} bits, E-value {formatE(s.evalue)}, identities {s.identity}/{s.alignLen} ({pct(s.identity, s.alignLen)}%),
                positives {s.positive}/{s.alignLen} ({pct(s.positive, s.alignLen)}%), gaps {s.gaps}/{s.alignLen}{s.strand ? `, ${s.strand}` : ""}
              </p>
              <PairBlocks rows={hspRows(s, width, report.program).map((r) => ({ aStart: r.qStart, aEnd: r.qEnd, bStart: r.hStart, bEnd: r.hEnd, a: r.q, m: r.m, b: r.h }))} aName="Query" bName="Subject" maxHeight={360} />
            {/each}
          </div>
        {/if}
        {#if report.stats.length}
          <p class="note muted">{report.stats.map((s) => `${s.label}: ${s.value}`).join(" · ")}</p>
        {/if}
        <ResultActions
          toolId="blast"
          outputs={[
            { label: "Hit table (CSV)", filename: `${stem}_hits.csv`, text: () => csv(hitsCsv(report!)) },
            { label: "Alignments (text)", filename: `${stem}_alignments.txt`, text: () => alignmentsText(report!) },
            { label: "Matching parts of hits (FASTA)", filename: `${stem}_hits.fasta`, text: () => hitsFasta(report!) },
          ]}
          open={{ kind: prog.db === "protein" ? "protein" : "dna", label: "matching hits", name: `${stem}_hits.fasta`, text: () => hitsFasta(report!) }}
        />
      {/if}
    {/if}
  {/snippet}
</SeqTool>

<style>
  .actions {
    display: flex;
    gap: 8px;
    align-items: center;
    flex-wrap: wrap;
  }
  .status {
    display: flex;
    gap: 14px;
    align-items: flex-start;
  }
  .status h2 {
    margin-bottom: 4px;
  }
  .status p {
    margin: 2px 0;
  }
  .spin {
    width: 22px;
    height: 22px;
    flex-shrink: 0;
    border-radius: 50%;
    border: 3px solid var(--rule);
    border-top-color: var(--std);
    animation: spin 0.9s linear infinite;
    margin-top: 2px;
  }
  @keyframes spin {
    to {
      transform: rotate(360deg);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .spin {
      animation-duration: 3s;
    }
  }
  .map {
    width: 100%;
    height: auto;
    max-height: 380px;
    display: block;
  }
  .legend {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 12px;
    margin-top: 6px;
  }
  .legend span::before {
    content: "";
    display: inline-block;
    width: 10px;
    height: 10px;
    border-radius: 2px;
    background: var(--c);
    margin-right: 4px;
    vertical-align: -1px;
  }
  .hits {
    max-height: 420px;
    overflow: auto;
    padding: 0;
  }
  .desc {
    min-width: 260px;
  }
  .link {
    border: 0;
    background: none;
    padding: 0;
    color: var(--ink);
    text-align: left;
    font: inherit;
    cursor: pointer;
  }
  .hsp {
    margin: 10px 0 6px;
  }
</style>
