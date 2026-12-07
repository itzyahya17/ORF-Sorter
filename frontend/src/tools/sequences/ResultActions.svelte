<script lang="ts" module>
  export type OutputFile = {
    label: string;
    filename: string;
    mime?: string;
    /** Text, or a Blob for binary files such as PNG pictures. */
    text: () => string | Blob | Promise<string | Blob>;
  };
</script>

<script lang="ts">
  import { setHandoff } from "../../lib/handoff";
  import { addFile, ensureDefaultProject, formatBytes, getActiveProjectId } from "../../lib/projects";
  import { navigate } from "../../lib/router";
  import { toolsAccepting, type DataKind } from "../../lib/tools";

  let {
    toolId,
    outputs,
    open,
  }: {
    toolId: string;
    outputs: OutputFile[];
    /** Output that other tools can open, for example DNA from Reverse complement. */
    open?: { kind: DataKind; name: string; text: () => string | Promise<string> };
  } = $props();

  let pick = $state(0);
  let status = $state("");
  let statusError = $state(false);
  let busy = $state(false);

  const current = $derived(outputs[Math.min(pick, outputs.length - 1)]);
  const targets = $derived(
    open ? toolsAccepting(open.kind).filter((t) => t.status === "ready" && t.id !== toolId) : [],
  );

  function say(msg: string, err = false) {
    status = msg;
    statusError = err;
  }

  async function copy() {
    try {
      const v = await current.text();
      if (v instanceof Blob) {
        if (!v.type.startsWith("image/") || typeof ClipboardItem === "undefined") return say("This file cannot be copied. Use Download instead.", true);
        await navigator.clipboard.write([new ClipboardItem({ [v.type]: v })]);
      } else await navigator.clipboard.writeText(v);
      say("Copied.");
    } catch {
      say("Could not copy. Use Download instead.", true);
    }
  }

  async function download() {
    const v = await current.text();
    const blob = v instanceof Blob ? v : new Blob([v], { type: current.mime || "text/plain" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = current.filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    say(`Downloaded ${current.filename}.`);
  }

  async function save() {
    busy = true;
    try {
      let id = getActiveProjectId();
      if (!id) id = (await ensureDefaultProject()).id;
      const v = await current.text();
      const blob = v instanceof Blob ? v : new Blob([v], { type: current.mime || "text/plain" });
      await addFile(id, blob, current.filename, toolId);
      say(`Saved ${current.filename} (${formatBytes(blob.size)}) to the current project.`);
    } catch (e) {
      say(e instanceof Error ? e.message : "Could not save.", true);
    } finally {
      busy = false;
    }
  }

  async function openIn(e: Event) {
    const sel = e.currentTarget as HTMLSelectElement;
    const tool = targets.find((t) => t.id === sel.value);
    sel.value = "";
    if (!tool || !open) return;
    setHandoff({ kind: open.kind, name: open.name, text: await open.text(), fromTool: toolId });
    navigate(tool.route);
  }
</script>

{#if outputs.length}
  <div class="ra">
    {#if outputs.length > 1}
      <label class="which">
        <span class="sr-only">File to export</span>
        <select bind:value={pick}>
          {#each outputs as o, i}<option value={i}>{o.label}</option>{/each}
        </select>
      </label>
    {/if}
    <button type="button" class="btn small" onclick={copy}>Copy</button>
    <button type="button" class="btn small" onclick={download}>Download</button>
    <button type="button" class="btn small primary" disabled={busy} onclick={save}>Save to project</button>
    {#if targets.length}
      <label class="which">
        <span class="sr-only">Open the result in another tool</span>
        <select onchange={openIn} value="">
          <option value="" disabled>Open in…</option>
          {#each targets as t}<option value={t.id}>{t.name}</option>{/each}
        </select>
      </label>
    {/if}
  </div>
  {#if status}
    <p class="ra-status" class:err={statusError} role="status">{status}</p>
  {/if}
{/if}

<style>
  .ra {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    align-items: center;
  }
  .which select {
    width: auto;
    padding: 4px 8px;
    font-size: 13px;
  }
  .ra-status {
    margin: 0;
    font-size: 13px;
    color: var(--std);
  }
  .ra-status.err {
    color: var(--danger);
  }
</style>
