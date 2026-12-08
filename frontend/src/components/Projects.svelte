<script lang="ts">
  import { onMount } from "svelte";
  import { getEnv, openFolder, setupFolder } from "../lib/desktop";
  import { setHandoff } from "../lib/handoff";
  import {
    addFile,
    createProject,
    deleteFile,
    deleteProject,
    ensureDefaultProject,
    formatBytes,
    getActiveProjectId,
    getFileBlob,
    listFiles,
    listProjects,
    onProjectsChange,
    projectsNeedSetup,
    renameProject,
    setActiveProjectId,
    type ProjectFile,
    type ProjectMeta,
  } from "../lib/projects";
  import { navigate } from "../lib/router";
  import { getTool, toolsAccepting, type DataKind, type ToolDef } from "../lib/tools";
  import { guessKind, parseSequences } from "../tools/sequences/dna";
  import FolderPicker from "./FolderPicker.svelte";

  let projects = $state<ProjectMeta[]>([]);
  let counts = $state<Record<string, number>>({});
  let files = $state<ProjectFile[]>([]);
  let activeId = $state<string | null>(null);
  let newName = $state("");
  let creating = $state(false);
  let renaming = $state(false);
  let renameValue = $state("");
  let busy = $state(false);
  let error = $state("");
  let note = $state("");
  let desktop = $state(false);
  let needsSetup = $state(false);
  let projectsFolder = $state("");
  let pickerOpen = $state(false);
  let dragging = $state(false);
  let fileInput: HTMLInputElement | undefined = $state();
  /** The file whose "Open in" list is showing, with the tools that can open it. */
  let openFor = $state<{ id: string; kind: DataKind; tools: ToolDef[] } | null>(null);

  const current = $derived(projects.find((p) => p.id === activeId));

  async function refresh() {
    const env = await getEnv();
    desktop = env.desktop;
    projectsFolder = env.projects_folder || "";
    needsSetup = desktop ? await projectsNeedSetup() : false;
    if (needsSetup) {
      projects = [];
      files = [];
      activeId = null;
      return;
    }
    projects = await listProjects();
    activeId = getActiveProjectId();
    if (!activeId && projects[0]) {
      setActiveProjectId(projects[0].id);
      activeId = projects[0].id;
    }
    files = activeId ? await listFiles(activeId) : [];
    const c: Record<string, number> = {};
    for (const p of projects) c[p.id] = p.id === activeId ? files.length : (await listFiles(p.id).catch(() => [])).length;
    counts = c;
  }

  onMount(() => {
    let unsub = () => {};
    (async () => {
      try {
        const env = await getEnv();
        desktop = env.desktop;
        if (!env.desktop || !(await projectsNeedSetup())) await ensureDefaultProject();
        await refresh();
        unsub = onProjectsChange(() => void refresh());
      } catch (e) {
        error = e instanceof Error ? e.message : String(e);
        await refresh().catch(() => {});
      }
    })();
    return () => unsub();
  });

  async function guard(fn: () => Promise<void>) {
    busy = true;
    error = "";
    try {
      await fn();
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
    } finally {
      busy = false;
    }
  }

  const onCreate = () =>
    guard(async () => {
      const p = await createProject(newName.trim() || "New project");
      setActiveProjectId(p.id);
      newName = "";
      creating = false;
      await refresh();
    });

  const onRename = () =>
    guard(async () => {
      if (activeId && renameValue.trim()) await renameProject(activeId, renameValue.trim());
      renaming = false;
      await refresh();
    });

  const onDeleteProject = () => {
    if (!activeId || !current) return;
    if (!confirm(`Delete the project "${current.name}" and all ${files.length} of its files? This cannot be undone.`)) return;
    return guard(async () => {
      await deleteProject(activeId!);
      await ensureDefaultProject();
      await refresh();
    });
  };

  const addAll = (list: File[]) =>
    guard(async () => {
      if (!activeId || !list.length) return;
      for (const file of list) await addFile(activeId, file, file.name);
      note = `Added ${list.length === 1 ? list[0].name : `${list.length} files`}.`;
      await refresh();
    });

  function onPickFiles(ev: Event) {
    const input = ev.currentTarget as HTMLInputElement;
    const list = Array.from(input.files || []);
    input.value = "";
    void addAll(list);
  }

  function onDrop(e: DragEvent) {
    e.preventDefault();
    dragging = false;
    void addAll(Array.from(e.dataTransfer?.files || []));
  }

  async function onDownload(file: ProjectFile) {
    const blob = await getFileBlob(file.id);
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = file.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  async function onRemoveFile(file: ProjectFile) {
    if (!confirm(`Remove ${file.name} from this project? This cannot be undone.`)) return;
    await guard(async () => {
      await deleteFile(file.id);
      await refresh();
    });
  }

  /** A short label for the kind of file, from its name. */
  function fileType(name: string): string {
    const ext = name.toLowerCase().split(".").pop() || "";
    if (["fa", "fasta", "fna", "ffn", "fas", "seq"].includes(ext)) return "FASTA";
    if (ext === "faa") return "Protein FASTA";
    if (["gb", "gbk", "genbank"].includes(ext)) return "GenBank";
    if (["gff", "gff3", "gtf"].includes(ext)) return "Genes (GFF)";
    if (["pdb", "ent"].includes(ext)) return "Structure (PDB)";
    if (["cif", "mmcif"].includes(ext)) return "Structure (mmCIF)";
    if (["aln", "phy", "phylip"].includes(ext)) return "Alignment";
    if (["nwk", "newick", "tree"].includes(ext)) return "Tree";
    if (["csv", "tsv"].includes(ext)) return "Table";
    if (["png", "svg", "jpg", "jpeg"].includes(ext)) return "Picture";
    return ext ? ext.toUpperCase() : "File";
  }

  /** Works out what the file holds and lists the tools that can open it. */
  async function showOpen(file: ProjectFile) {
    if (openFor?.id === file.id) {
      openFor = null;
      return;
    }
    const type = fileType(file.name);
    let kind: DataKind | null = type.startsWith("Structure") ? "structure" : type === "Alignment" ? "alignment" : null;
    if (!kind && ["FASTA", "Protein FASTA", "GenBank", "TXT"].includes(type)) {
      const blob = await getFileBlob(file.id);
      const text = blob ? await blob.slice(0, 200_000).text() : "";
      const recs = parseSequences(text).records;
      if (recs.length) kind = guessKind(recs[0].seq.slice(0, 20000)) === "protein" ? "protein" : "dna";
    }
    if (!kind) {
      note = `${file.name} is not a sequence or structure file, so no tool opens it directly. Use Download.`;
      openFor = null;
      return;
    }
    openFor = { id: file.id, kind, tools: toolsAccepting(kind).filter((t) => t.status === "ready") };
  }

  async function openIn(file: ProjectFile, tool: ToolDef) {
    if (!openFor) return;
    const blob = await getFileBlob(file.id);
    if (!blob) return;
    setHandoff({ kind: openFor.kind, name: file.name, text: await blob.text(), fromTool: "projects", toTool: tool.id });
    navigate(tool.route);
  }

  async function onSetupPick(path: string, create: boolean) {
    error = "";
    try {
      await setupFolder("projects", path, create);
      pickerOpen = false;
      await getEnv(true);
      await ensureDefaultProject();
      await refresh();
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
    }
  }

  const when = (t: number) => new Date(t).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
</script>

<div class="page">
  <header class="top">
    <div>
      <h1>Projects</h1>
      <p class="lead">
        {#if desktop}Your sequences and results, kept in a folder on this computer.{:else}Your sequences and results, kept in this browser only.{/if}
        Every tool can open files from the current project and save into it.
      </p>
    </div>
    {#if !needsSetup}
      {#if creating}
        <form class="create" onsubmit={(e) => { e.preventDefault(); void onCreate(); }}>
          <input bind:value={newName} placeholder="Project name" aria-label="New project name" />
          <button type="submit" class="primary" disabled={busy}>Create</button>
          <button type="button" class="ghost" onclick={() => (creating = false)}>Cancel</button>
        </form>
      {:else}
        <button type="button" class="primary" onclick={() => (creating = true)}>+ New project</button>
      {/if}
    {/if}
  </header>

  {#if error}<p class="err" role="alert">{error}</p>{/if}

  {#if needsSetup}
    <section class="setup">
      <h2>Choose a projects folder</h2>
      <p>The folder starts empty. You add files later with the Add files button.</p>
      <button type="button" class="primary" onclick={() => (pickerOpen = true)}>Set up projects folder</button>
    </section>
  {:else}
    <div class="layout">
      <nav class="list" aria-label="Your projects">
        {#each projects as p (p.id)}
          <button
            type="button"
            class="proj"
            aria-current={p.id === activeId ? "true" : undefined}
            onclick={() => {
              setActiveProjectId(p.id);
              renaming = false;
              openFor = null;
              void refresh();
            }}
          >
            <span class="folder" aria-hidden="true">
              <svg viewBox="0 0 24 24" width="20" height="20"><path d="M3 7.5A1.5 1.5 0 0 1 4.5 6h4.4l2 2h8.6A1.5 1.5 0 0 1 21 9.5v8A1.5 1.5 0 0 1 19.5 19h-15A1.5 1.5 0 0 1 3 17.5z" fill="currentColor" /></svg>
            </span>
            <span class="pn"><b>{p.name}</b><small>{counts[p.id] ?? "…"} {counts[p.id] === 1 ? "file" : "files"} · {when(p.updatedAt)}</small></span>
          </button>
        {/each}
      </nav>

      <section
        class="detail"
        class:drag={dragging}
        aria-label="Current project"
        ondragover={(e) => { e.preventDefault(); dragging = true; }}
        ondragleave={() => (dragging = false)}
        ondrop={onDrop}
      >
        {#if current}
          <div class="dhead">
            {#if renaming}
              <form class="rename" onsubmit={(e) => { e.preventDefault(); void onRename(); }}>
                <input bind:value={renameValue} aria-label="Project name" />
                <button type="submit" class="primary" disabled={busy}>Save</button>
                <button type="button" class="ghost" onclick={() => (renaming = false)}>Cancel</button>
              </form>
            {:else}
              <h2>{current.name}</h2>
              <button type="button" class="ghost small" onclick={() => { renameValue = current.name; renaming = true; }}>Rename</button>
            {/if}
            <span class="grow"></span>
            {#if desktop}
              <button type="button" class="ghost small" disabled={busy} onclick={() => void openFolder("projects", current.path || projectsFolder)}>Open in File Explorer</button>
            {/if}
            <button type="button" class="primary small" onclick={() => fileInput?.click()}>Add files</button>
            <input bind:this={fileInput} type="file" multiple hidden onchange={onPickFiles} />
          </div>

          {#if note}<p class="ok" role="status">{note}</p>{/if}

          {#if files.length === 0}
            <button type="button" class="drop" onclick={() => fileInput?.click()}>
              <svg viewBox="0 0 24 24" width="30" height="30" aria-hidden="true"><path d="M12 16V5m0 0-4 4m4-4 4 4M5 15v3a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-3" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" /></svg>
              <b>No files yet</b>
              <span>Drop files here or tap to choose them. Results you save from a tool also land here.</span>
            </button>
          {:else}
            <ul class="files">
              {#each files as f (f.id)}
                <li>
                  <div class="fmain">
                    <span class="chip">{fileType(f.name)}</span>
                    <div class="fname">
                      <b title={f.name}>{f.name}</b>
                      <small>{formatBytes(f.size)} · {when(f.createdAt)}{#if f.sourceTool} · from {getTool(f.sourceTool)?.name ?? f.sourceTool}{/if}</small>
                    </div>
                    <div class="actions">
                      <button type="button" class="ghost small" aria-expanded={openFor?.id === f.id} onclick={() => showOpen(f)}>Open in…</button>
                      <button type="button" class="ghost small" onclick={() => onDownload(f)}>Download</button>
                      <button type="button" class="ghost small danger" aria-label={`Remove ${f.name}`} onclick={() => onRemoveFile(f)}>Remove</button>
                    </div>
                  </div>
                  {#if openFor?.id === f.id}
                    <div class="openlist">
                      {#each openFor.tools as t (t.id)}
                        <button type="button" class="tchip" onclick={() => openIn(f, t)}><img src={t.icon} width="18" height="18" alt="" />{t.name}</button>
                      {/each}
                    </div>
                  {/if}
                </li>
              {/each}
            </ul>
            <p class="hint">Drop more files anywhere on this panel to add them.</p>
          {/if}

          <div class="danger-zone">
            <button type="button" class="link danger" disabled={busy} onclick={onDeleteProject}>Delete this project</button>
          </div>
        {:else}
          <p class="empty">Create a project to get started.</p>
        {/if}
      </section>
    </div>
  {/if}
</div>

{#if desktop}
  <FolderPicker open={pickerOpen} kind="projects" title="Choose a projects folder" onClose={() => (pickerOpen = false)} onPick={onSetupPick} />
{/if}

<style>
  .page {
    max-width: 1080px;
    display: flex;
    flex-direction: column;
    gap: 16px;
  }
  .top {
    display: flex;
    gap: 16px;
    align-items: flex-end;
    justify-content: space-between;
    flex-wrap: wrap;
  }
  h1 {
    margin: 0 0 4px;
    font-family: var(--disp);
    font-size: 28px;
  }
  .lead {
    margin: 0;
    color: var(--ink2);
    max-width: 62ch;
  }
  .err {
    background: color-mix(in srgb, var(--danger) 12%, var(--panel));
    border: 1px solid color-mix(in srgb, var(--danger) 35%, var(--rule));
    color: var(--danger);
    padding: 10px 12px;
    border-radius: 8px;
    margin: 0;
  }
  .ok {
    margin: 0;
    color: var(--std);
    font-size: 13px;
  }
  .setup {
    background: var(--panel);
    border: 1px solid var(--rule);
    border-radius: var(--radius);
    padding: 18px;
    max-width: 520px;
  }
  .setup p {
    color: var(--ink2);
  }
  .layout {
    display: grid;
    grid-template-columns: minmax(220px, 280px) 1fr;
    gap: 16px;
    align-items: start;
  }
  .list {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .proj {
    display: flex;
    gap: 10px;
    align-items: center;
    width: 100%;
    text-align: left;
    background: var(--panel);
    border: 1px solid var(--rule);
    border-radius: 12px;
    padding: 10px 12px;
    color: inherit;
  }
  .proj:hover {
    border-color: color-mix(in srgb, var(--std) 45%, var(--rule));
  }
  .proj[aria-current="true"] {
    border-color: var(--std);
    box-shadow: inset 3px 0 0 var(--std);
    background: color-mix(in srgb, var(--std) 8%, var(--panel));
  }
  .folder {
    color: var(--std);
    display: grid;
    place-items: center;
    width: 34px;
    height: 34px;
    border-radius: 9px;
    background: color-mix(in srgb, var(--std) 12%, transparent);
    flex: 0 0 auto;
  }
  .pn {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }
  .pn b {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  small {
    color: var(--ink3);
    font-size: 12px;
  }
  .detail {
    background: var(--panel);
    border: 1px solid var(--rule);
    border-radius: var(--radius);
    padding: 16px;
    display: flex;
    flex-direction: column;
    gap: 12px;
    min-width: 0;
    transition: border-color 0.15s, background 0.15s;
  }
  .detail.drag {
    border-color: var(--std);
    border-style: dashed;
    background: color-mix(in srgb, var(--std) 6%, var(--panel));
  }
  .dhead {
    display: flex;
    gap: 8px;
    align-items: center;
    flex-wrap: wrap;
  }
  .dhead h2 {
    margin: 0;
    font-size: 19px;
    font-family: var(--disp);
  }
  .grow {
    flex: 1;
  }
  .create,
  .rename {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
  }
  input {
    border: 1px solid var(--rule);
    background: var(--bg);
    color: var(--ink);
    border-radius: 8px;
    padding: 8px 10px;
    min-width: 180px;
  }
  .primary {
    background: var(--std);
    color: var(--on-std);
    border: 0;
    border-radius: 8px;
    padding: 8px 14px;
    font-weight: 650;
  }
  .ghost {
    background: transparent;
    border: 1px solid var(--rule);
    border-radius: 8px;
    padding: 7px 12px;
    color: inherit;
  }
  .small {
    padding: 5px 10px;
    font-size: 13px;
  }
  .link {
    background: transparent;
    border: 0;
    padding: 4px 0;
    font-size: 13px;
  }
  .danger {
    color: var(--danger);
  }
  .drop {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 6px;
    padding: 34px 16px;
    border: 2px dashed var(--rule);
    border-radius: 12px;
    background: var(--bg);
    color: var(--ink2);
    text-align: center;
  }
  .drop svg {
    color: var(--std);
  }
  .drop b {
    color: var(--ink);
    font-size: 15px;
  }
  .files {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
  }
  .files li {
    border-top: 1px solid var(--rule);
    padding: 10px 0;
  }
  .files li:first-child {
    border-top: 0;
  }
  .fmain {
    display: flex;
    gap: 10px;
    align-items: center;
  }
  .chip {
    flex: 0 0 auto;
    font-size: 11px;
    font-weight: 700;
    padding: 3px 8px;
    border-radius: 999px;
    background: color-mix(in srgb, var(--std) 12%, transparent);
    color: var(--std);
    min-width: 64px;
    text-align: center;
  }
  .fname {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
  }
  .fname b {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .actions {
    display: flex;
    gap: 6px;
    flex: 0 0 auto;
  }
  .openlist {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin: 8px 0 0 74px;
  }
  .tchip {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    border: 1px solid var(--rule);
    background: var(--bg);
    color: var(--ink);
    border-radius: 999px;
    padding: 4px 10px 4px 5px;
    font-size: 13px;
  }
  .tchip:hover {
    border-color: var(--std);
  }
  .hint {
    margin: 0;
    color: var(--ink3);
    font-size: 12.5px;
  }
  .danger-zone {
    border-top: 1px solid var(--rule);
    padding-top: 8px;
  }
  .empty {
    color: var(--ink3);
  }

  @media (max-width: 800px) {
    .layout {
      grid-template-columns: 1fr;
    }
    .list {
      flex-direction: row;
      overflow-x: auto;
      padding-bottom: 4px;
    }
    .proj {
      width: auto;
      min-width: 200px;
    }
    .fmain {
      flex-wrap: wrap;
    }
    .actions {
      width: 100%;
      justify-content: flex-start;
    }
    .openlist {
      margin-left: 0;
    }
    .primary,
    .ghost,
    .tchip,
    .proj {
      min-height: 44px;
    }
  }
</style>
