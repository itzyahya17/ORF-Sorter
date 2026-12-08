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
  import { getEnv } from "../../lib/desktop";
  import { needsMobileDataWarning } from "../../lib/network";
  import { navigate } from "../../lib/router";
  import { ORF_EMBED_PATH, ORF_OPEN_KEY } from "../../lib/orf-legacy";
  import { getFileBlob } from "../../lib/projects";

  const LOAD_KEY = "bioloom-orf-load";

  let files = $state<ProjectFile[]>([]);
  let projectId = $state<string | null>(null);
  let status = $state("");
  let panelOpen = $state(true);
  let iframeReady = $state(false);
  let gateReady = $state(false);
  let allowHeavy = $state(false);
  let frame: HTMLIFrameElement | undefined = $state();
  /** Set when the project files cannot be listed, for example before a projects folder is chosen. */
  let filesNote = $state("");

  /** Files sent by another tool (Gene prediction): analyse them as soon as ORF Sorter is up. */
  async function sendPending() {
    // The key stays until ORF Sorter confirms, so a page that is rebuilt before then still gets the files.
    const raw = sessionStorage.getItem(ORF_OPEN_KEY);
    if (!raw || !frame?.contentWindow) return;
    try {
      const ids = JSON.parse(raw) as string[];
      const all = await listFiles(projectId || (await ensureDefaultProject()).id);
      const files = [];
      for (const id of ids) {
        const blob = await getFileBlob(id);
        const meta = all.find((f) => f.id === id);
        if (blob && meta) files.push({ name: meta.name, text: await blob.text() });
      }
      if (!files.length) return;
      status = `Analysing ${files.map((f) => f.name).join(" and ")}…`;
      frame.contentWindow.postMessage({ type: "bioloom-analyse", files }, location.origin);
    } catch (e) {
      status = `Could not open the files: ${e instanceof Error ? e.message : e}`;
    }
  }

  async function refresh() {
    try {
      projectId = getActiveProjectId();
      if (!projectId) {
        const p = await ensureDefaultProject();
        projectId = p.id;
      }
      files = projectId ? await listFiles(projectId) : [];
      filesNote = "";
    } catch (e) {
      files = [];
      filesNote = e instanceof Error ? e.message : String(e);
    }
  }

  onMount(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== location.origin || e.data?.type !== "bioloom-received") return;
      sessionStorage.removeItem(ORF_OPEN_KEY);
      setTimeout(() => (status = ""), 6000);
    };
    window.addEventListener("message", onMessage);
    const stop = () => window.removeEventListener("message", onMessage);
    void (async () => {
      const env = await getEnv();
      const agreed = sessionStorage.getItem(LOAD_KEY) === "1";
      allowHeavy = env.desktop || agreed || !needsMobileDataWarning();
      gateReady = true;
      if (allowHeavy) await refresh();
    })();
    const off = onProjectsChange(() => {
      if (allowHeavy) void refresh();
    });
    return () => {
      off();
      stop();
    };
  });

  function loadHeavy() {
    sessionStorage.setItem(LOAD_KEY, "1");
    allowHeavy = true;
    void refresh();
  }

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
      <p>Sort bacterial genes by start codon. No gene file? Find genes first with <a href="/tools/gene-predict" onclick={(e) => { e.preventDefault(); navigate("/tools/gene-predict"); }}>Gene prediction</a>.</p>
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
    {#if !gateReady}
      <div class="frame-wrap">
        <div class="boot">
          <p>Opening ORF Sorter…</p>
        </div>
      </div>
    {:else if !allowHeavy}
      <div class="warn" role="region" aria-label="Large download">
        <h2>This download is large</h2>
        <p>
          ORF Sorter downloads about 12 MB the first time so the science can run on this device. Later visits reuse the
          saved copy. On mobile data that can take a while.
        </p>
        <div class="warn-actions">
          <button type="button" class="primary" onclick={loadHeavy}>Load ORF Sorter</button>
          <button type="button" class="ghost" onclick={() => navigate("/")}>Not now</button>
        </div>
      </div>
    {:else}
    <div class="frame-wrap">
      {#if !iframeReady}
        <div class="boot">
          <img src="/brand/logos/bioloom-app.svg" width="48" height="48" alt="" />
          <p>Opening ORF Sorter…</p>
        </div>
      {/if}
      <iframe
        bind:this={frame}
        title="ORF Sorter"
        src={ORF_EMBED_PATH}
        onload={() => {
          iframeReady = true;
          void sendPending();
        }}
      ></iframe>
    </div>
    {/if}

    {#if panelOpen}
      <aside class="files" aria-label="Project files">
        <h2>Project files</h2>
        <p class="hint">Export from ORF Sorter, then Save to project to keep copies here.</p>
        {#if filesNote}
          <p class="empty">{filesNote} <a href="/settings" onclick={(e) => { e.preventDefault(); navigate("/settings"); }}>Open Settings</a></p>
        {:else if files.length === 0}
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
    color: var(--on-std);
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

  .warn {
    background: var(--panel);
    border: 1px solid var(--rule);
    border-radius: var(--radius);
    padding: 16px;
    display: grid;
    gap: 8px;
    align-content: start;
  }
  .warn h2 {
    margin: 0;
    font-size: 16px;
  }
  .warn p {
    margin: 0;
    color: var(--ink2);
    font-size: 14px;
  }
  .warn-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-top: 4px;
  }

  @media (max-width: 900px) {
    .tool.panel-open .body {
      grid-template-columns: 1fr;
    }
    iframe {
      min-height: 65vh;
    }
  }

  @media (max-width: 640px) {
    .actions {
      width: 100%;
    }
    .actions > * {
      flex: 1 1 auto;
      justify-content: center;
      min-height: 44px;
    }
  }
</style>
