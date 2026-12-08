<script lang="ts" module>
  export type InputSummary = {
    records: { id: string; desc: string; length: number }[];
    total: number;
    kind: "dna" | "rna" | "protein";
    removed: number;
    format: string;
  };

  /** Each input box has its own job channel, so two boxes on one page do not cancel each other. */
  let boxes = 0;
  /** The second sequence of a handoff, kept for the page's second box. */
  let stash: { name: string; text: string; from: string } | null = null;
</script>

<script lang="ts">
  import { onMount, untrack } from "svelte";
  import { takeHandoff, type Handoff } from "../../lib/handoff";
  import { formatBytes, getActiveProjectId, getFileBlob, listFiles, ensureDefaultProject, type ProjectFile } from "../../lib/projects";
  import { getTool, toolFromPath, type DataKind } from "../../lib/tools";
  import { navigate } from "../../lib/router";

  /** Opens Search for this tool, which offers "Use in <tool>" on each result. */
  function findOnline() {
    const here = toolFromPath(location.pathname);
    navigate(here ? `/tools/search?for=${here.id}` : "/tools/search");
  }
  import { Cancelled, type Runner } from "./runner";

  let {
    runner,
    accept = ["dna"],
    text = $bindable(""),
    name = $bindable(""),
    record = $bindable(0),
    summary = $bindable<InputSummary | null>(null),
    pickRecord = false,
    example,
    label = "Sequence",
    compact = false,
    second = false,
    onHandoff,
  }: {
    runner: Runner;
    accept?: DataKind[];
    text?: string;
    name?: string;
    record?: number;
    summary?: InputSummary | null;
    pickRecord?: boolean;
    example?: { name: string; text: string };
    label?: string;
    /** Shorter text box, for pages with two or more inputs. */
    compact?: boolean;
    /** The second box on a page: it gets the second sequence a tool passes on. */
    second?: boolean;
    /** Called with the whole item when this box opens data from another tool. */
    onHandoff?: (h: Handoff) => void;
  } = $props();

  /** Above this size the text box is replaced by a file card, so the page stays fast. */
  const BIG = 200_000;
  const SEQ_FILE = /\.(fa|fasta|fna|ffn|faa|frn|fas|seq|txt|gb|gbk|genbank|embl)$/i;

  let draft = $state("");
  let note = $state("");
  let error = $state("");
  let picking = $state(false);
  let files = $state<ProjectFile[]>([]);
  let filesLoading = $state(false);
  let fileInput: HTMLInputElement | undefined = $state();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const channel = `summary-${++boxes}`;

  const big = $derived(text.length > BIG);
  const wantsDna = $derived(!accept.includes("protein"));
  const kindWarning = $derived(
    summary && summary.total > 0 && wantsDna && summary.kind === "protein"
      ? "This looks like a protein sequence. This tool needs DNA."
      : summary && summary.total > 0 && !accept.includes("dna") && summary.kind !== "protein"
        ? "This looks like DNA. This tool needs a protein sequence."
        : "",
  );

  function setText(t: string, n: string, from = "") {
    text = t;
    name = n;
    record = 0;
    draft = t.length > BIG ? "" : t;
    note = from;
    error = "";
  }

  onMount(() => {
    if (second) {
      if (stash) setText(stash.text, stash.name, stash.from);
      stash = null;
      return;
    }
    const h = takeHandoff(accept);
    if (!h) return;
    const from = `Opened from ${getTool(h.fromTool)?.name ?? (h.fromTool === "projects" ? "Projects" : "another tool")}.`;
    setText(h.text, h.name, from);
    stash = h.second ? { ...h.second, from } : null;
    onHandoff?.(h);
  });

  // Text set from outside (an example button on the page) shows in the box too.
  $effect(() => {
    const t = text;
    untrack(() => {
      if (t.length <= BIG && t !== draft) draft = t;
    });
  });

  // Summary of the input, worked out in the worker a moment after typing stops.
  $effect(() => {
    const t = text;
    clearTimeout(timer);
    if (!t.trim()) {
      summary = null;
      return;
    }
    timer = setTimeout(() => {
      runner
        .run<InputSummary>(channel, "summary", { text: t })
        .then((s) => {
          summary = s;
          if (record >= s.records.length) record = 0;
        })
        .catch((e) => {
          if (!(e instanceof Cancelled)) error = e.message;
        });
    }, t.length > BIG ? 0 : 200);
    return () => clearTimeout(timer);
  });

  function onInput(e: Event) {
    const v = (e.currentTarget as HTMLTextAreaElement).value;
    if (v.length > BIG) {
      setText(v, "Pasted text");
      return;
    }
    draft = v;
    text = v;
    if (!name || name === "Example") name = "";
    note = "";
  }

  async function onFile(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const f = input.files?.[0];
    input.value = "";
    if (!f) return;
    if (f.size > 300_000_000) {
      error = `${f.name} is ${formatBytes(f.size)}. Files over 300 MB are too big for the browser.`;
      return;
    }
    try {
      setText(await f.text(), f.name, "");
    } catch {
      error = `Could not read ${f.name}.`;
    }
  }

  async function openPicker() {
    picking = !picking;
    if (!picking) return;
    filesLoading = true;
    error = "";
    try {
      let id = getActiveProjectId();
      if (!id) id = (await ensureDefaultProject()).id;
      files = (await listFiles(id)).filter((f) => SEQ_FILE.test(f.name));
    } catch (e) {
      error = e instanceof Error ? e.message : "Could not list project files.";
      picking = false;
    } finally {
      filesLoading = false;
    }
  }

  async function pickFile(f: ProjectFile) {
    picking = false;
    const blob = await getFileBlob(f.id);
    if (!blob) {
      error = `Could not open ${f.name}.`;
      return;
    }
    setText(await blob.text(), f.name, "Opened from the project.");
  }

  function clear() {
    setText("", "");
    summary = null;
  }

  function fmt(n: number) {
    return n.toLocaleString("en-US");
  }
</script>

<div class="seq-input">
  <div class="row">
    <span class="lbl">{label}</span>
    <div class="actions">
      <button type="button" class="btn small" onclick={() => fileInput?.click()}>Load file</button>
      <button type="button" class="btn small" aria-expanded={picking} onclick={openPicker}>From project</button>
      <button type="button" class="btn small" title="Find a sequence in NCBI, UniProt, PDB or Ensembl, then bring it back here" onclick={findOnline}>Find online</button>
      {#if example}
        <button type="button" class="btn small" onclick={() => setText(example.text, "Example", "")}>Example</button>
      {/if}
      {#if text}
        <button type="button" class="btn small" onclick={clear}>Clear</button>
      {/if}
    </div>
    <input bind:this={fileInput} type="file" class="sr-only" tabindex="-1" aria-hidden="true" onchange={onFile} />
  </div>

  {#if picking}
    <div class="picker" role="listbox" aria-label="Project files">
      {#if filesLoading}
        <p class="muted">Loading…</p>
      {:else if !files.length}
        <p class="muted">No sequence files in the current project yet. Save some from Search or add them on the Projects page.</p>
      {:else}
        {#each files as f (f.id)}
          <button type="button" role="option" aria-selected="false" class="file" onclick={() => pickFile(f)}>
            <span class="fname">{f.name}</span>
            <span class="muted">{formatBytes(f.size)}</span>
          </button>
        {/each}
      {/if}
    </div>
  {/if}

  {#if big}
    <div class="card">
      <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"
        ><path d="M7 3h7l5 5v13H7z M14 3v5h5" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linejoin="round" /></svg
      >
      <div>
        <strong>{name || "Sequence"}</strong>
        <span class="muted">{formatBytes(text.length)} of text. Too large to edit here, but every tool can use it.</span>
      </div>
    </div>
  {:else}
    <textarea
      class:compact
      aria-label={label}
      spellcheck="false"
      autocomplete="off"
      placeholder={wantsDna ? "Paste DNA or FASTA here, or load a file" : "Paste a DNA or protein sequence or FASTA here"}
      value={draft}
      oninput={onInput}
    ></textarea>
  {/if}

  <div class="status" aria-live="polite">
    {#if error}
      <span class="err">{error}</span>
    {:else if summary && summary.total}
      <span>
        {summary.records.length === 1 ? "1 sequence" : `${fmt(summary.records.length)} sequences`},
        {fmt(summary.total)} {summary.kind === "protein" ? "aa" : "bp"},
        {summary.kind === "protein" ? "protein" : summary.kind === "rna" ? "RNA" : "DNA"}
        {#if name && name !== "Pasted text"}<span class="muted">· {name}</span>{/if}
      </span>
      {#if note}<span class="muted">{note}</span>{/if}
      {#if summary.removed}<span class="warn">{fmt(summary.removed)} characters that are not sequence letters were ignored.</span>{/if}
      {#if kindWarning}<span class="warn">{kindWarning}</span>{/if}
    {:else if text.trim()}
      <span class="muted">Reading…</span>
    {:else}
      <span class="muted">FASTA, GenBank or plain sequence. Files stay on your device.</span>
    {/if}
  </div>

  {#if pickRecord && summary && summary.records.length > 1}
    <label class="pick">
      <span>Use sequence</span>
      <select bind:value={record}>
        {#each summary.records.slice(0, 2000) as r, i}
          <option value={i}>{r.id} ({fmt(r.length)} {summary.kind === "protein" ? "aa" : "bp"})</option>
        {/each}
      </select>
    </label>
  {/if}
</div>

<style>
  .seq-input {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    flex-wrap: wrap;
  }
  .lbl {
    font-weight: 650;
    font-size: 14px;
  }
  .actions {
    display: flex;
    gap: 6px;
    flex-wrap: wrap;
  }
  textarea {
    width: 100%;
    min-height: 120px;
    height: 150px;
    resize: vertical;
    padding: 10px 12px;
    border: 1px solid var(--rule);
    border-radius: 8px;
    background: var(--panel);
    color: var(--ink);
    font: 13px/1.45 ui-monospace, "Cascadia Mono", Consolas, monospace;
    word-break: break-all;
  }
  textarea.compact {
    height: 84px;
    min-height: 72px;
  }
  textarea:focus {
    outline: 2px solid var(--std);
    outline-offset: 0;
    border-color: transparent;
  }
  .card {
    display: flex;
    gap: 10px;
    align-items: center;
    padding: 12px;
    border: 1px solid var(--rule);
    border-radius: 8px;
    background: var(--panel);
    color: var(--std);
  }
  .card div {
    display: flex;
    flex-direction: column;
    gap: 2px;
    color: var(--ink);
    min-width: 0;
  }
  .card strong {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .status {
    display: flex;
    flex-direction: column;
    gap: 2px;
    font-size: 13px;
    min-height: 18px;
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .muted {
    color: var(--ink3);
  }
  .warn {
    color: var(--alt);
  }
  .err {
    color: var(--danger);
  }
  .picker {
    border: 1px solid var(--rule);
    border-radius: 8px;
    background: var(--panel);
    max-height: 220px;
    overflow: auto;
    padding: 4px;
  }
  .picker p {
    margin: 8px;
    font-size: 13px;
  }
  .file {
    display: flex;
    justify-content: space-between;
    gap: 10px;
    width: 100%;
    text-align: left;
    border: 0;
    background: none;
    color: inherit;
    padding: 8px;
    border-radius: 6px;
    font-size: 14px;
  }
  .file:hover {
    background: color-mix(in srgb, var(--std) 10%, transparent);
  }
  .fname {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .pick {
    display: flex;
    flex-direction: column;
    gap: 4px;
    font-size: 13px;
    font-weight: 600;
  }
  .pick select {
    min-width: 0;
  }
</style>
