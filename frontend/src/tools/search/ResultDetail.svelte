<script lang="ts">
  import { setHandoff } from "../../lib/handoff";
  import { needsMobileDataWarning } from "../../lib/network";
  import { addFile, ensureDefaultProject, formatBytes, getActiveProjectId } from "../../lib/projects";
  import { navigate } from "../../lib/router";
  import { toolsAccepting, type ToolDef } from "../../lib/tools";
  import { fetchSave, loadDetails, loadSummary, type Download } from "./client";
  import type { DetailSection } from "./details";
  import { sourceInfo, type DataKind, type Hit, type PdbChain, type SaveOption } from "./sources";

  /** forTool: the tool that sent the user here to find its input; it is offered first. */
  let { hit, onClose, forTool = "" }: { hit: Hit; onClose: () => void; forTool?: string } = $props();

  const BIG = 20_000_000;
  const PHONE_BIG = 2_000_000;
  const KIND_WORD: Record<DataKind, string> = { dna: "DNA", protein: "protein", structure: "structure" };

  let summary = $state<string | undefined>(undefined);
  let summaryLoading = $state(false);
  let sections = $state<DetailSection[]>([]);
  let detailsLoading = $state(false);
  const chains = $derived(hit.source === "pdb" ? ((hit.extra.chains as PdbChain[]) || []).filter((c) => c.sequence) : []);
  let busy = $state<string | null>(null);
  let status = $state("");
  let statusError = $state(false);
  let confirmKey = $state<string | null>(null);
  let controller: AbortController | null = null;
  const cache = new Map<string, Download>();

  const source = $derived(sourceInfo(hit.source));
  const kinds = $derived([...new Set(hit.saves.map((s) => s.kind))]);
  const openTargets = $derived(
    kinds.flatMap((k) => toolsAccepting(k).map((t) => ({ kind: k, tool: t }))).filter(
      (x, i, all) => all.findIndex((y) => y.tool.id === x.tool.id) === i,
    ),
  );

  const readyTargets = $derived(
    openTargets
      .filter((t) => t.tool.status === "ready")
      .sort((a, b) => Number(b.tool.id === forTool) - Number(a.tool.id === forTool)),
  );
  const backTarget = $derived(readyTargets.find((t) => t.tool.id === forTool));
  const soonTargets = $derived(openTargets.filter((t) => t.tool.status !== "ready"));

  $effect(() => {
    const h = hit;
    controller?.abort();
    const c = new AbortController();
    controller = c;
    cache.clear();
    status = "";
    confirmKey = null;
    busy = null;
    summary = h.summary;
    if (h.source === "uniprot") {
      summaryLoading = true;
      loadSummary(h, c.signal)
        .then((s) => {
          if (!c.signal.aborted) summary = s;
        })
        .catch(() => {})
        .finally(() => {
          if (!c.signal.aborted) summaryLoading = false;
        });
    } else summaryLoading = false;
    sections = [];
    detailsLoading = true;
    loadDetails(h, c.signal, (sec) => {
      if (!c.signal.aborted) sections = [...sections, sec];
    }).finally(() => {
      if (!c.signal.aborted) detailsLoading = false;
    });
    return () => c.abort();
  });

  function needsConfirm(opt: SaveOption): boolean {
    const n = opt.approxBytes || 0;
    return n > BIG || (n > PHONE_BIG && needsMobileDataWarning());
  }

  async function get(opt: SaveOption): Promise<Download> {
    const hitCache = cache.get(opt.key);
    if (hitCache) return hitCache;
    const d = await fetchSave(hit, opt, controller!.signal);
    cache.set(opt.key, d);
    return d;
  }

  async function save(opt: SaveOption) {
    if (needsConfirm(opt) && confirmKey !== opt.key) {
      confirmKey = opt.key;
      return;
    }
    confirmKey = null;
    busy = opt.key;
    status = `Downloading ${opt.label.toLowerCase()}…`;
    statusError = false;
    try {
      const d = await get(opt);
      let projectId = getActiveProjectId();
      if (!projectId) projectId = (await ensureDefaultProject()).id;
      const blob = new Blob([d.text], { type: d.mime });
      await addFile(projectId, blob, opt.filename, "search");
      status = `Saved ${opt.filename} (${formatBytes(blob.size)}) to the current project.`;
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") return;
      status = e instanceof Error ? e.message : "Could not save.";
      statusError = true;
    } finally {
      busy = null;
    }
  }

  async function openIn(tool: ToolDef, kind: DataKind) {
    const opt = hit.saves.find((s) => s.kind === kind);
    if (!opt || tool.status !== "ready") return;
    busy = `open-${tool.id}`;
    try {
      const d = await get(opt);
      setHandoff({ kind, name: opt.filename, text: d.text, fromTool: "search", toTool: tool.id });
      navigate(tool.route);
    } catch (e) {
      status = e instanceof Error ? e.message : "Could not open.";
      statusError = true;
    } finally {
      busy = null;
    }
  }
</script>

<aside class="detail" aria-label="Result details">
  <div class="top">
    <button type="button" class="back" onclick={onClose} aria-label="Close details">
      <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"
        ><path d="M15 6l-6 6 6 6" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" /></svg
      >
      <span>Results</span>
    </button>
    <span class="src">{source.name}</span>
  </div>

  <div class="scroll">
    <h2>{hit.title}</h2>
    {#if hit.organism}<p class="org">{hit.organism}</p>{/if}

    <dl>
      {#each hit.fields.filter((f) => f.value) as f}
        <dt>{f.label}</dt>
        <dd>
          {#if f.href}<a href={f.href} target="_blank" rel="noopener noreferrer">{f.value}</a>{:else}{f.value}{/if}
        </dd>
      {/each}
    </dl>

    {#if summaryLoading}
      <p class="summary muted">Loading the description…</p>
    {:else if summary}
      <p class="summary">{summary}</p>
    {/if}

    {#each sections as sec}
      <section class="more">
        <h3>{sec.title}</h3>
        {#if sec.note}<p class="note">{sec.note}</p>{/if}
        <dl>
          {#each sec.items as it}
            <dt>{it.label}</dt>
            <dd>{#if it.href}<a href={it.href} target="_blank" rel="noopener noreferrer">{it.value}</a>{:else}{it.value}{/if}</dd>
          {/each}
        </dl>
      </section>
    {/each}
    {#if detailsLoading && (hit.source === "uniprot" || hit.source === "ncbi-protein" || (hit.source === "ncbi-nucleotide" && hit.extra.insd))}
      <p class="summary muted">Loading more details…</p>
    {/if}

    {#if chains.length}
      <section class="more">
        <h3>Sequences</h3>
        {#each chains as c}
          <details>
            <summary>Chain {c.chains.join(", ")}: {c.name || c.type} ({c.sequence.length})</summary>
            <pre class="seq">{c.sequence}</pre>
          </details>
        {/each}
      </section>
    {/if}

    {#if hit.saves.length}
      <h3>Save to project</h3>
      <div class="saves">
        {#each hit.saves as opt (opt.key)}
          <button type="button" class="save" class:warn={confirmKey === opt.key} disabled={!!busy} onclick={() => save(opt)}>
            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"
              ><path
                d="M12 4v11m0 0l-4-4m4 4l4-4M5 19h14"
                fill="none"
                stroke="currentColor"
                stroke-width="1.75"
                stroke-linecap="round"
                stroke-linejoin="round"
              /></svg
            >
            <span>
              {#if busy === opt.key}Saving…{:else if confirmKey === opt.key}About {formatBytes(opt.approxBytes || 0)}. Tap again to save.{:else}{opt.label}{/if}
            </span>
            {#if opt.approxBytes && confirmKey !== opt.key && busy !== opt.key && opt.approxBytes > 100_000}
              <span class="size">~{formatBytes(opt.approxBytes)}</span>
            {/if}
          </button>
        {/each}
      </div>
    {/if}
    {#if status}
      <p class="status" class:bad={statusError} role="status">{status}</p>
    {/if}

    {#if backTarget}
      <button type="button" class="use" disabled={!!busy} onclick={() => openIn(backTarget.tool, backTarget.kind)}>
        <img src={backTarget.tool.icon} width="22" height="22" alt="" />
        <span>{busy === `open-${backTarget.tool.id}` ? "Opening…" : `Use in ${backTarget.tool.name}`}</span>
      </button>
    {/if}

    {#if openTargets.length}
      <h3>Open in</h3>
      {#if readyTargets.length}
        <div class="open">
          {#each readyTargets as t (t.tool.id)}
            <button
              type="button"
              class="tool"
              disabled={!!busy}
              onclick={() => openIn(t.tool, t.kind)}
              title={`Open the ${KIND_WORD[t.kind]} in ${t.tool.name}`}
            >
              <img src={t.tool.icon} width="18" height="18" alt="" />
              <span>{busy === `open-${t.tool.id}` ? "Opening…" : t.tool.name}</span>
            </button>
          {/each}
        </div>
      {/if}
      {#if soonTargets.length}
        <p class="soon-line">Coming soon: {soonTargets.map((t) => t.tool.name).join(", ")}.</p>
      {/if}
    {/if}

    <a class="site" href={hit.link} target="_blank" rel="noopener noreferrer">View on {source.name} ↗</a>
  </div>
</aside>

<style>
  .use {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 10px;
    width: 100%;
    min-height: 46px;
    margin: 4px 0 6px;
    border: 0;
    border-radius: 10px;
    background: var(--std);
    color: var(--on-std);
    font-weight: 650;
    font-size: 15px;
  }
  .use img {
    border-radius: 6px;
    background: #fff;
  }
  .detail {
    min-height: 0;
    display: flex;
    flex-direction: column;
    background: var(--panel);
    border: 1px solid var(--rule);
    border-radius: var(--radius);
    overflow: hidden;
  }
  .top {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 8px;
    padding: 8px 10px 8px 6px;
    border-bottom: 1px solid var(--rule);
  }
  .back {
    display: inline-flex;
    align-items: center;
    gap: 2px;
    background: none;
    border: 0;
    color: var(--std);
    font-weight: 650;
    padding: 6px;
    border-radius: 6px;
  }
  .src {
    font-size: 12px;
    font-weight: 650;
    color: var(--ink2);
  }
  .scroll {
    overflow: auto;
    padding: 12px 16px 18px;
  }
  h2 {
    margin: 0;
    font-size: 17px;
    line-height: 1.3;
    overflow-wrap: anywhere;
  }
  .org {
    margin: 4px 0 0;
    color: var(--ink2);
    font-style: italic;
    font-size: 14px;
  }
  dl {
    display: grid;
    grid-template-columns: max-content minmax(0, 1fr);
    gap: 6px 12px;
    margin: 14px 0;
    font-size: 13px;
  }
  dt {
    color: var(--ink3);
  }
  dd {
    margin: 0;
    overflow-wrap: anywhere;
  }
  .summary {
    font-size: 13.5px;
    line-height: 1.5;
    color: var(--ink2);
    margin: 0 0 12px;
  }
  .muted {
    color: var(--ink3);
  }
  h3 {
    margin: 16px 0 8px;
    font-size: 13px;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: var(--ink3);
  }
  .saves,
  .open {
    display: grid;
    gap: 6px;
  }
  .save,
  .tool {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 8px 12px;
    border-radius: 8px;
    border: 1px solid var(--rule);
    background: var(--panel);
    color: var(--ink);
    font-weight: 600;
    text-align: left;
  }
  .save {
    border-color: color-mix(in srgb, var(--std) 45%, var(--rule));
    color: var(--std);
  }
  .save span:first-of-type {
    flex: 1;
  }
  .save.warn {
    border-color: var(--alt);
    color: var(--alt);
  }
  .save:disabled,
  .tool:disabled {
    opacity: 0.55;
    cursor: default;
  }
  .size {
    font-size: 12px;
    font-weight: 600;
    color: var(--ink3);
  }
  .soon-line {
    margin: 6px 0 0;
    font-size: 13px;
    color: var(--ink3);
    line-height: 1.45;
  }
  .tool span:first-of-type {
    flex: 1;
  }
  .status {
    margin: 8px 0 0;
    font-size: 13px;
    color: var(--std);
  }
  .status.bad {
    color: var(--danger);
  }
  .site {
    display: inline-block;
    margin-top: 16px;
    font-weight: 600;
    font-size: 14px;
  }
  @media (max-width: 860px) {
    .detail {
      position: fixed;
      inset: 0;
      /* Above the sidebar's icon strip (50): details cover the whole phone screen. */
      z-index: 60;
      border-radius: 0;
      border: 0;
      padding-top: env(safe-area-inset-top);
    }
  }
  .more h3 {
    margin-bottom: 4px;
  }
  .more .note {
    margin: 0 0 6px;
    font-size: 12.5px;
    color: var(--ink2);
  }
  .more details {
    margin: 4px 0;
    font-size: 13.5px;
  }
  .more summary {
    cursor: pointer;
    padding: 4px 0;
  }
  pre.seq {
    margin: 4px 0 8px;
    padding: 8px;
    font-size: 12px;
    white-space: pre-wrap;
    word-break: break-all;
    background: color-mix(in srgb, var(--rule) 35%, transparent);
    border-radius: 6px;
  }
</style>
