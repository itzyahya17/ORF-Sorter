<script lang="ts">
  import { onMount } from "svelte";
  import { getEnv, openFolder, setupFolder } from "../lib/desktop";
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
  import FolderPicker from "./FolderPicker.svelte";

  let projects = $state<ProjectMeta[]>([]);
  let files = $state<ProjectFile[]>([]);
  let activeId = $state<string | null>(null);
  let newName = $state("");
  let renameValue = $state("");
  let busy = $state(false);
  let error = $state("");
  let desktop = $state(false);
  let needsSetup = $state(false);
  let projectsFolder = $state("");
  let pickerOpen = $state(false);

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
    const cur = projects.find((p) => p.id === activeId);
    renameValue = cur?.name || "";
  }

  onMount(() => {
    let unsub = () => {};
    (async () => {
      try {
        const env = await getEnv();
        desktop = env.desktop;
        if (!env.desktop || !(await projectsNeedSetup())) {
          await ensureDefaultProject();
        }
        await refresh();
        unsub = onProjectsChange(() => {
          void refresh();
        });
      } catch (e) {
        error = e instanceof Error ? e.message : String(e);
        await refresh().catch(() => {});
      }
    })();
    return () => unsub();
  });

  async function onCreate() {
    busy = true;
    error = "";
    try {
      await createProject(newName || "New project");
      newName = "";
      await refresh();
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
    } finally {
      busy = false;
    }
  }

  async function onRename() {
    if (!activeId) return;
    busy = true;
    error = "";
    try {
      await renameProject(activeId, renameValue);
      await refresh();
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
    } finally {
      busy = false;
    }
  }

  async function onDeleteProject() {
    if (!activeId) return;
    if (!confirm("Delete this project and all of its files?")) return;
    busy = true;
    try {
      await deleteProject(activeId);
      await ensureDefaultProject();
      await refresh();
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
    } finally {
      busy = false;
    }
  }

  async function onPickFiles(ev: Event) {
    const input = ev.currentTarget as HTMLInputElement;
    if (!activeId || !input.files?.length) return;
    busy = true;
    error = "";
    try {
      for (const file of Array.from(input.files)) {
        await addFile(activeId, file, file.name);
      }
      await refresh();
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
    } finally {
      busy = false;
      input.value = "";
    }
  }

  async function onDownload(file: ProjectFile) {
    const blob = await getFileBlob(file.id);
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = file.name;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function onRemoveFile(file: ProjectFile) {
    if (!confirm(`Remove ${file.name} from this project?`)) return;
    await deleteFile(file.id);
    await refresh();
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
</script>

<div class="page">
  <h1>Projects</h1>
  <p class="lead">
    {#if desktop}
      Keep sequences and results in a folder on this computer. Every tool can open files from the current project and save into it.
    {:else}
      Keep sequences and results here. Every tool can open files from the current project and save into it. Stored in this browser only.
    {/if}
  </p>

  {#if error}
    <p class="err" role="alert">{error}</p>
  {/if}

  {#if needsSetup}
    <section class="setup">
      <h2>Choose a projects folder</h2>
      <p>The folder starts empty. You add files later with the Add files button.</p>
      <button type="button" class="primary" onclick={() => (pickerOpen = true)}>Set up projects folder</button>
    </section>
  {:else}
    <div class="layout">
      <section class="list">
        <div class="row">
          <h2>Your projects</h2>
          {#if desktop}
            <button
              type="button"
              class="icon"
              title="Refresh"
              aria-label="Refresh"
              disabled={busy}
              onclick={() => refresh()}
            >
              <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
                <path
                  fill="none"
                  stroke="currentColor"
                  stroke-width="1.75"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  d="M4 12a8 8 0 0 1 13.7-5.7M20 12a8 8 0 0 1-13.7 5.7M4 5v5h5M20 19v-5h-5"
                />
              </svg>
            </button>
          {/if}
        </div>
        <ul>
          {#each projects as p}
            <li>
              <button
                type="button"
                class:on={p.id === activeId}
                onclick={() => {
                  setActiveProjectId(p.id);
                  void refresh();
                }}
              >
                <b>{p.name}</b>
                <span>{new Date(p.updatedAt).toLocaleString()}</span>
              </button>
            </li>
          {/each}
        </ul>
        <div class="create">
          <input bind:value={newName} placeholder="New project name" aria-label="New project name" />
          <button type="button" class="primary" disabled={busy} onclick={onCreate}>Create</button>
        </div>
      </section>

      <section class="detail">
        {#if activeId}
          <div class="row">
            <h2>Current project</h2>
            <button type="button" class="link danger" disabled={busy} onclick={onDeleteProject}>Delete</button>
          </div>
          <div class="rename">
            <input bind:value={renameValue} aria-label="Project name" />
            <button type="button" class="ghost" disabled={busy} onclick={onRename}>Rename</button>
          </div>

          <div class="row files-head">
            <h3>Files</h3>
            <div class="file-actions">
              {#if desktop}
                <button
                  type="button"
                  class="ghost"
                  title="Refresh"
                  aria-label="Refresh files"
                  disabled={busy}
                  onclick={() => refresh()}
                >
                  <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
                    <path
                      fill="none"
                      stroke="currentColor"
                      stroke-width="1.75"
                      stroke-linecap="round"
                      stroke-linejoin="round"
                      d="M4 12a8 8 0 0 1 13.7-5.7M20 12a8 8 0 0 1-13.7 5.7M4 5v5h5M20 19v-5h-5"
                    />
                  </svg>
                </button>
                <button
                  type="button"
                  class="ghost"
                  disabled={busy}
                  onclick={() => {
                    const cur = projects.find((p) => p.id === activeId);
                    void openFolder("projects", cur?.path || projectsFolder);
                  }}
                >
                  Open in File Explorer
                </button>
              {/if}
              <label class="primary filebtn">
                Add files
                <input type="file" multiple hidden onchange={onPickFiles} />
              </label>
            </div>
          </div>

          {#if files.length === 0}
            <p class="empty">No files yet. Add some, or save from a tool.</p>
          {:else}
            <ul class="files">
              {#each files as f}
                <li>
                  <div>
                    <b>{f.name}</b>
                    <span>{formatBytes(f.size)}{#if f.sourceTool} · {f.sourceTool}{/if}</span>
                  </div>
                  <div class="actions">
                    <button type="button" onclick={() => onDownload(f)}>Download</button>
                    <button type="button" class="danger" onclick={() => onRemoveFile(f)}>Remove</button>
                  </div>
                </li>
              {/each}
            </ul>
          {/if}
        {:else}
          <p class="empty">Create a project to get started.</p>
        {/if}
      </section>
    </div>
  {/if}
</div>

{#if desktop}
  <FolderPicker
    open={pickerOpen}
    kind="projects"
    title="Choose a projects folder"
    onClose={() => (pickerOpen = false)}
    onPick={onSetupPick}
  />
{/if}

<style>
  .page {
    max-width: 1000px;
  }
  h1 {
    margin: 0 0 6px;
    font-family: var(--disp);
    font-size: 28px;
  }
  .lead {
    margin: 0 0 20px;
    color: var(--ink2);
    max-width: 60ch;
  }
  .err {
    background: color-mix(in srgb, var(--danger) 12%, var(--panel));
    border: 1px solid color-mix(in srgb, var(--danger) 35%, var(--rule));
    color: var(--danger);
    padding: 10px 12px;
    border-radius: 8px;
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
  section.list,
  section.detail {
    background: var(--panel);
    border: 1px solid var(--rule);
    border-radius: var(--radius);
    padding: 14px;
  }
  .row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    margin-bottom: 10px;
  }
  h2,
  h3 {
    margin: 0;
    font-size: 15px;
  }
  ul {
    list-style: none;
    padding: 0;
    margin: 0;
    display: grid;
    gap: 6px;
  }
  .list button {
    width: 100%;
    text-align: left;
    background: transparent;
    border: 1px solid transparent;
    border-radius: 8px;
    padding: 10px;
    color: inherit;
    display: grid;
    gap: 2px;
  }
  .list button span {
    color: var(--ink3);
    font-size: 12px;
  }
  .list button.on,
  .list button:hover {
    background: color-mix(in srgb, var(--std) 10%, var(--panel));
    border-color: var(--rule);
  }
  .create,
  .rename {
    display: flex;
    gap: 8px;
    margin-top: 12px;
  }
  input {
    flex: 1;
    border: 1px solid var(--rule);
    background: var(--bg);
    color: var(--ink);
    border-radius: 8px;
    padding: 8px 10px;
  }
  button.primary,
  .filebtn {
    background: var(--std);
    color: var(--on-std);
    border: 0;
    border-radius: 8px;
    padding: 8px 12px;
    font-weight: 600;
  }
  .filebtn {
    display: inline-flex;
    align-items: center;
  }
  button.link {
    background: transparent;
    border: 0;
    color: var(--ink2);
    padding: 4px 0;
  }
  .danger {
    color: var(--danger) !important;
  }
  .files li {
    display: flex;
    justify-content: space-between;
    gap: 12px;
    padding: 10px 0;
    border-top: 1px solid var(--rule);
  }
  .files li:first-child {
    border-top: 0;
  }
  .files b {
    display: block;
  }
  .files span {
    color: var(--ink3);
    font-size: 12px;
  }
  .actions,
  .file-actions {
    display: flex;
    gap: 8px;
    flex-shrink: 0;
    align-items: center;
  }
  .actions button,
  .ghost,
  .icon {
    background: transparent;
    border: 1px solid var(--rule);
    border-radius: 8px;
    padding: 6px 10px;
    color: inherit;
  }
  .icon {
    width: 34px;
    height: 34px;
    display: grid;
    place-items: center;
    padding: 0;
  }
  .empty {
    color: var(--ink3);
    margin: 8px 0 0;
  }
  .files-head {
    margin-top: 18px;
  }

  @media (max-width: 800px) {
    .layout {
      grid-template-columns: 1fr;
    }
    .file-actions {
      flex-wrap: wrap;
      justify-content: flex-end;
    }
    h1 {
      font-size: 26px;
    }
  }

  @media (max-width: 520px) {
    .create,
    .rename,
    .files li {
      flex-direction: column;
      align-items: stretch;
    }
    .files li .actions,
    .file-actions {
      justify-content: flex-start;
    }
  }
</style>
