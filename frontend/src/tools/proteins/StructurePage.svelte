<script lang="ts">
  import { onDestroy, onMount } from "svelte";
  import { takeHandoff } from "../../lib/handoff";
  import { needsMobileDataWarning } from "../../lib/network";
  import { ensureDefaultProject, formatBytes, getActiveProjectId, getFileBlob, listFiles, type ProjectFile } from "../../lib/projects";
  import { getTool } from "../../lib/tools";
  import ResultActions from "../sequences/ResultActions.svelte";
  import SeqTool from "../sequences/SeqTool.svelte";
  import { fmt } from "../sequences/util";
  import StructureView, { type ViewApi } from "./StructureView.svelte";
  import {
    firstChainSequence,
    BIG_ATOMS,
    esmFold,
    ESMFOLD_MAX,
    fetchAlphafold,
    fetchPdbEntry,
    fromFile,
    readId,
    sourceLabel,
    sourceText,
    StructureError,
    type Model,
  } from "./structure";

  type Mode = "id" | "sequence";
  const STRUCT_FILE = /\.(pdb|ent|cif|mmcif)$/i;

  let mode = $state<Mode>("id");
  let query = $state("");
  let seqText = $state("");
  let model = $state.raw<Model | null>(null);
  let busy = $state(false);
  let busyText = $state("");
  let error = $state("");
  let note = $state("");
  let ask = $state<{ atoms: number; resolve: (ok: boolean) => void } | null>(null);
  let picking = $state(false);
  let files = $state<ProjectFile[]>([]);
  let fileInput: HTMLInputElement | undefined = $state();
  let view = $state<ViewApi>();
  let ctrl: AbortController | null = null;

  const plain = $derived(seqText.replace(/^>.*$/gm, "").toUpperCase().replace(/[^A-Z]/g, ""));
  const looksDna = $derived(plain.length >= 20 && /^[ACGTUN]+$/.test(plain));
  const seqName = $derived(seqText.match(/^>(\S+)/m)?.[1] || "");

  onDestroy(() => ctrl?.abort());

  onMount(() => {
    const h = takeHandoff(["structure", "protein"]);
    if (!h) return;
    const from = `Opened from ${getTool(h.fromTool)?.name ?? "another tool"}.`;
    if (h.kind === "structure") {
      try {
        model = fromFile(h.text, h.name);
        note = from;
      } catch (e) {
        error = e instanceof Error ? e.message : String(e);
      }
    } else {
      mode = "sequence";
      seqText = h.text;
      note = `${from} Press Predict to fold it with ESMFold.`;
    }
  });

  async function run(work: (signal: AbortSignal) => Promise<Model>, what: string) {
    ctrl?.abort();
    const c = (ctrl = new AbortController());
    busy = true;
    busyText = what;
    error = "";
    note = "";
    try {
      const m = await work(c.signal);
      if (c.signal.aborted) return;
      model = m;
    } catch (e) {
      if (c.signal.aborted || (e instanceof DOMException && e.name === "AbortError")) return;
      error = e instanceof StructureError ? e.message : e instanceof Error ? `Something went wrong: ${e.message}` : String(e);
    } finally {
      if (ctrl === c) {
        busy = false;
        ask = null;
      }
    }
  }

  /** Big entries (ribosomes, viruses) are slow to download and draw: ask first. */
  function confirmSize(atoms: number): Promise<boolean> {
    const limit = needsMobileDataWarning() ? 20_000 : BIG_ATOMS;
    if (atoms <= limit) return Promise.resolve(true);
    return new Promise((resolve) => (ask = { atoms, resolve }));
  }

  function show(raw = query) {
    const id = readId(raw);
    query = raw.trim();
    if (id.kind === "pdb") return run((s) => fetchPdbEntry(id.id, s, confirmSize), `Getting ${id.id} from RCSB PDB…`);
    if (id.kind === "uniprot") return run((s) => fetchAlphafold(id.acc, s), `Getting the AlphaFold model for ${id.acc}…`);
    error = "Type a PDB ID such as 4HHB, or a UniProt accession such as P69905.";
  }

  function predict() {
    if (looksDna) {
      error = "This looks like DNA. Translate it first, then predict the protein.";
      return;
    }
    run((s) => esmFold(plain, seqName, s), "Predicting with ESMFold. This takes 5 to 30 seconds…");
  }

  function cancel() {
    ctrl?.abort();
    busy = false;
    ask?.resolve(false);
    ask = null;
  }

  function openText(text: string, name: string, from: string) {
    try {
      model = fromFile(text, name);
      error = "";
      note = from;
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
    }
  }

  async function onFile(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const f = input.files?.[0];
    input.value = "";
    if (!f) return;
    openText(await f.text(), f.name, `Opened ${f.name}.`);
  }

  async function openPicker() {
    picking = !picking;
    if (!picking) return;
    try {
      const id = getActiveProjectId() || (await ensureDefaultProject()).id;
      files = (await listFiles(id)).filter((f) => STRUCT_FILE.test(f.name));
    } catch (e) {
      picking = false;
      error = e instanceof Error ? e.message : String(e);
    }
  }

  async function pickFile(f: ProjectFile) {
    picking = false;
    const blob = await getFileBlob(f.id);
    if (blob) openText(await blob.text(), f.name, `Opened ${f.name} from the project.`);
  }

  const chainSeq = $derived(model ? firstChainSequence(model.text, model.format) : { chain: "", seq: "" });
  const stem = $derived(model ? (model.source === "file" ? model.id.replace(/\.[^.]+$/, "") : model.id).replace(/[^\w.-]+/g, "_") : "structure");
</script>

<SeqTool toolId="structure" {busy} progress={0.5} {error} onCancel={cancel}>
  {#snippet controls()}
    <div class="field">
      <span>Get a structure</span>
      <div class="seg" role="group" aria-label="Get a structure">
        <button type="button" aria-pressed={mode === "id"} onclick={() => (mode = "id")}>By ID</button>
        <button type="button" aria-pressed={mode === "sequence"} onclick={() => (mode = "sequence")}>From a sequence</button>
      </div>
    </div>

    {#if mode === "id"}
      <form
        class="idrow"
        onsubmit={(e) => {
          e.preventDefault();
          show();
        }}
      >
        <label class="sr-only" for="structure-id">PDB ID or UniProt accession</label>
        <input id="structure-id" bind:value={query} placeholder="PDB ID or UniProt accession" autocomplete="off" spellcheck="false" />
        <button type="submit" class="btn primary" disabled={!query.trim() || busy}>Show</button>
      </form>
      <p class="note">
        A PDB ID gives the lab structure from RCSB PDB. A UniProt accession gives the AlphaFold model.
        Try <button type="button" class="link" onclick={() => show("4HHB")}>4HHB</button> (haemoglobin) or
        <button type="button" class="link" onclick={() => show("P69905")}>P69905</button> (AlphaFold).
      </p>
    {:else}
      <label class="sr-only" for="structure-seq">Protein sequence</label>
      <textarea id="structure-seq" bind:value={seqText} rows="6" placeholder="Paste a protein sequence (up to {ESMFOLD_MAX} amino acids)" spellcheck="false"></textarea>
      <p class="note" class:warn={plain.length > ESMFOLD_MAX || looksDna}>
        {#if looksDna}This looks like DNA. Translate it first.
        {:else if plain.length}{fmt(plain.length)} amino acids{plain.length > ESMFOLD_MAX ? `: ESMFold here takes up to ${ESMFOLD_MAX}.` : "."}
        {:else}ESMFold (Meta) predicts the structure in a few seconds. The sequence is sent to Meta's ESM Atlas.{/if}
      </p>
      <button type="button" class="btn primary start" disabled={plain.length < 10 || plain.length > ESMFOLD_MAX || looksDna || busy} onclick={predict}>Predict</button>
    {/if}

    <div class="files">
      <button type="button" class="btn small" onclick={() => fileInput?.click()}>Open a file</button>
      <button type="button" class="btn small" aria-expanded={picking} onclick={openPicker}>From project</button>
      <input bind:this={fileInput} type="file" accept=".pdb,.ent,.cif,.mmcif" class="sr-only" tabindex="-1" aria-hidden="true" onchange={onFile} />
    </div>
    {#if picking}
      <div class="picker">
        {#if files.length}
          {#each files as f}
            <button type="button" onclick={() => pickFile(f)}><span>{f.name}</span><span class="muted">{formatBytes(f.size)}</span></button>
          {/each}
        {:else}
          <p class="note">No PDB or mmCIF files in this project yet.</p>
        {/if}
      </div>
    {/if}
    <p class="note muted">PDB and mmCIF files open on your device. IDs and predictions are fetched from RCSB PDB, AlphaFold DB or ESMFold.</p>
  {/snippet}

  {#snippet results()}
    {#if ask}
      <div class="panel ask" role="alertdialog" aria-label="Large structure">
        <h2>This is a large structure</h2>
        <p>It has {fmt(ask.atoms)} atoms. It can take a while to download and may be slow to turn{needsMobileDataWarning() ? ", and it uses mobile data" : ""}.</p>
        <div class="row">
          <button type="button" class="btn primary" onclick={() => ask?.resolve(true)}>Load it</button>
          <button type="button" class="btn" onclick={cancel}>Cancel</button>
        </div>
      </div>
    {:else if busy}
      <p class="empty" role="status">{busyText}</p>
    {/if}

    {#if model}
      <div class="head">
        <h2>{model.title}</h2>
        {#if note}<p class="note">{note}</p>{/if}
      </div>
      <StructureView {model} bind:api={view} />
      <div class="panel src">
        <div class="src-t">
          <b>{sourceLabel(model)}</b>
          {#if model.predicted && model.plddt != null}<span class="chip">Average confidence {model.plddt.toFixed(1)}</span>{/if}
        </div>
        <p class="note">
          {sourceText(model)}
          {model.chains.length ? `${model.chains.length} chain${model.chains.length === 1 ? "" : "s"}.` : ""}
          {model.atoms ? `${fmt(model.atoms)} atoms.` : ""}
        </p>
        <div class="links">
          {#if model.url}<a href={model.url} target="_blank" rel="noopener noreferrer">Open the source page ↗</a>{/if}
          {#if model.acc}<a href="https://www.uniprot.org/uniprotkb/{model.acc}" target="_blank" rel="noopener noreferrer">UniProt {model.acc} ↗</a>{/if}
        </div>
      </div>
      <ResultActions
        toolId="structure"
        outputs={[
          { label: model.format === "cif" ? "Structure (mmCIF)" : "Structure (PDB)", filename: `${stem}.${model.format}`, mime: model.format === "cif" ? "chemical/x-cif" : "chemical/x-pdb", text: () => model!.text },
          { label: "Picture (PNG)", filename: `${stem}_3d.png`, mime: "image/png", text: () => view!.picture() },
        ]}
        send={chainSeq.seq ? [{ kind: "protein", name: `${stem}_${chainSeq.chain}.faa`, label: `chain ${chainSeq.chain} protein`, text: () => `>${stem}_${chainSeq.chain}\n${chainSeq.seq}\n` }] : []}
      />
      <p class="note muted">Structure files open in PyMOL, ChimeraX or molstar.org/viewer.</p>
    {:else if !busy && !ask}
      <p class="empty">Type a PDB ID or UniProt accession, paste a sequence to predict, or open a structure file.</p>
    {/if}
  {/snippet}
</SeqTool>

<style>
  .idrow {
    display: flex;
    gap: 8px;
  }
  .idrow input,
  textarea {
    flex: 1;
    min-width: 0;
    background: var(--panel);
    color: inherit;
    border: 1px solid var(--rule);
    border-radius: 8px;
    padding: 8px 10px;
    font: inherit;
  }
  textarea {
    flex: none;
    min-height: 120px;
    font-family: ui-monospace, Consolas, monospace;
    font-size: 13px;
    resize: vertical;
  }
  .files {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
  }
  .picker {
    display: grid;
    gap: 4px;
    max-height: 220px;
    overflow: auto;
    border: 1px solid var(--rule);
    border-radius: 8px;
    padding: 6px;
  }
  .picker button {
    display: flex;
    justify-content: space-between;
    gap: 10px;
    background: none;
    border: 0;
    padding: 6px 8px;
    border-radius: 6px;
    color: inherit;
    text-align: left;
    cursor: pointer;
  }
  .picker button:hover {
    background: color-mix(in srgb, var(--std) 10%, transparent);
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
  .warn {
    color: var(--danger);
  }
  .head h2 {
    margin: 0;
    font-size: 17px;
  }
  .src {
    display: grid;
    gap: 6px;
  }
  .src-t {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
  }
  .chip {
    font-size: 12px;
    padding: 2px 8px;
    border-radius: 999px;
    background: color-mix(in srgb, var(--std) 14%, transparent);
  }
  .links {
    display: flex;
    gap: 14px;
    flex-wrap: wrap;
    font-size: 14px;
  }
  .ask h2 {
    margin: 0 0 6px;
    font-size: 15px;
  }
  .ask .row {
    display: flex;
    gap: 8px;
    margin-top: 10px;
  }
</style>
