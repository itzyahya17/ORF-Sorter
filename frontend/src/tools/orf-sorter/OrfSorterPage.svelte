<script lang="ts">
  import { onMount } from "svelte";
  import {
    addFile,
    ensureDefaultProject,
    formatBytes,
    getActiveProjectId,
    listFiles,
    onProjectsChange,
    type ProjectFile,
  } from "../../lib/projects";
  import { ORF_EMBED_PATH } from "../../lib/orf-legacy";

  let files = $state<ProjectFile[]>([]);
  let projectId = $state<string | null>(null);
  let status = $state("");
  let panelOpen = $state(true);
  let iframeReady = $state(false);

  async function refresh() {
    projectId = getActiveProjectId();
    if (!projectId) {
      const p = await ensureDefaultProject();
      projectId = p.id;
    }
    files = projectId ? await listFiles(projectId) : [];
  }

  onMount(() => {
    void refresh();
    return onProjectsChange(() => {
      void refresh();
    });
  });

  async function onSaveToProject(ev: Event) {
    const input = ev.currentTarget as HTMLInputElement;
    if (!projectId || !input.files?.length) return;
    status = "Saving…";
    try {
      for (const file of Array.from(input.files)) {
        await addFile(projectId, file, file.name, "orf-sorter");
      }
      status = `Saved ${input.files.length} file${input.files.length === 1 ? "" : "s"} to the project.`;
      await refresh();
    } catch (e) {
      status = e instanceof Error ? e.message : String(e);
    } finally {
      input.value = "";
    }
  }
</script>

<div class="tool" class:panel-open={panelOpen}>
  <header>
    <div>
      <h1>ORF Sorter</h1>
      <p>Sort bacterial genes by start codon. Science loads in the panel below when you need it.</p>
    </div>
    <div class="actions">
      <label class="primary">
        Save to project
        <input type="file" multiple hidden onchange={onSaveToProject} />
      </label>
      <a class="ghost" href={ORF_EMBED_PATH} target="_blank" rel="noopener">Open full page</a>
      <button type="button" class="ghost" onclick={() => (panelOpen = !panelOpen)}>
        {panelOpen ? "Hide project files" : "Show project files"}
      </button>
    </div>
  </header>

  {#if status}
    <p class="status" role="status">{status}</p>
  {/if}

  <div class="body">
    <div class="frame-wrap">
      {#if !iframeReady}
        <div class="boot">
          <img src="/brand/logos/bioloom-app.svg" width="48" height="48" alt="" />
          <p>Opening ORF Sorter…</p>
        </div>
      {/if}
      <iframe
        title="ORF Sorter"
        src={ORF_EMBED_PATH}
        onload={() => (iframeReady = true)}
      ></iframe>
    </div>

    {#if panelOpen}
      <aside class="files" aria-label="Project files">
        <h2>Project files</h2>
        <p class="hint">Export from ORF Sorter, then Save to project to keep copies here.</p>
        {#if files.length === 0}
          <p class="empty">No files in the current project yet.</p>
        {:else}
          <ul>
            {#each files as f}
              <li>
                <b>{f.name}</b>
                <span>{formatBytes(f.size)}</span>
              </li>
            {/each}
          </ul>
        {/if}
      </aside>
    {/if}
  </div>
</div>

<style>
  .tool {
    height: 100%;
    min-height: 0;
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  header {
    display: flex;
    justify-content: space-between;
    gap: 12px;
    align-items: flex-start;
    flex-wrap: wrap;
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
  .actions {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
  }
  .primary,
  .ghost {
    border-radius: 8px;
    padding: 8px 12px;
    font-weight: 650;
    text-decoration: none;
  }
  .primary {
    background: var(--std);
    color: #fff;
    border: 0;
    display: inline-flex;
    align-items: center;
  }
  .ghost {
    background: var(--panel);
    border: 1px solid var(--rule);
    color: inherit;
    display: inline-flex;
    align-items: center;
  }
  .status {
    margin: 0;
    color: var(--std);
    font-size: 13px;
  }
  .body {
    flex: 1;
    min-height: 0;
    display: grid;
    grid-template-columns: 1fr;
    gap: 10px;
  }
  .tool.panel-open .body {
    grid-template-columns: 1fr minmax(200px, 260px);
  }
  .frame-wrap {
    position: relative;
    min-height: 0;
    border: 1px solid var(--rule);
    border-radius: var(--radius);
    overflow: hidden;
    background: var(--panel);
  }
  iframe {
    width: 100%;
    height: 100%;
    min-height: 70vh;
    border: 0;
    background: var(--bg);
  }
  .boot {
    position: absolute;
    inset: 0;
    display: grid;
    place-content: center;
    justify-items: center;
    gap: 10px;
    color: var(--ink2);
    background: var(--panel);
    z-index: 1;
  }
  .files {
    background: var(--panel);
    border: 1px solid var(--rule);
    border-radius: var(--radius);
    padding: 12px;
    overflow: auto;
  }
  .files h2 {
    margin: 0 0 6px;
    font-size: 14px;
  }
  .hint,
  .empty {
    color: var(--ink3);
    font-size: 13px;
    margin: 0 0 10px;
  }
  ul {
    list-style: none;
    padding: 0;
    margin: 0;
    display: grid;
    gap: 8px;
  }
  li {
    display: grid;
    gap: 2px;
    padding-top: 8px;
    border-top: 1px solid var(--rule);
  }
  li:first-child {
    border-top: 0;
    padding-top: 0;
  }
  li span {
    color: var(--ink3);
    font-size: 12px;
  }

  @media (max-width: 900px) {
    .tool.panel-open .body {
      grid-template-columns: 1fr;
    }
    iframe {
      min-height: 65vh;
    }
  }
</style>
