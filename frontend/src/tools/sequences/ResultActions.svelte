<script lang="ts" module>
  import type { DataKind as Kind } from "../../lib/tools";
  export type OutputFile = {
    label: string;
    filename: string;
    mime?: string;
    /** Text, or a Blob for binary files such as PNG pictures. */
    text: () => string | Blob | Promise<string | Blob>;
  };

  /** Data the next tool can open. `label` says what it is, for example "ORF proteins". */
  export type SendItem = {
    kind: Kind;
    name: string;
    label?: string;
    text: () => string | Promise<string>;
    extra?: () => { name: string; text: string } | undefined;
    second?: () => { name: string; text: string } | undefined;
    /** Only these tools get this item (when two items have the same kind). */
    for?: string[];
  };
</script>

<script lang="ts">
  import { setHandoff } from "../../lib/handoff";
  import { addFile, ensureDefaultProject, formatBytes, getActiveProjectId } from "../../lib/projects";
  import { navigate } from "../../lib/router";
  import { nextTools, toolsAccepting, type DataKind, type ToolDef } from "../../lib/tools";

  let {
    toolId,
    outputs,
    open,
    send = [],
  }: {
    toolId: string;
    outputs: OutputFile[];
    /** Output that other tools can open, for example DNA from Reverse complement. */
    open?: SendItem;
    /** Everything this result can pass on. The first item a tool accepts is the one sent. */
    send?: SendItem[];
  } = $props();

  const items = $derived<SendItem[]>(open ? [open, ...send] : send);
  const itemFor = (t: ToolDef) => items.find((it) => (!it.for || it.for.includes(t.id)) && t.accepts?.includes(it.kind));
  // Suggested next steps first, then any other tool that can open the data.
  const suggested = $derived(nextTools(toolId).filter((t) => itemFor(t)));
  const others = $derived(
    [...new Map(items.flatMap((it) => toolsAccepting(it.kind)).map((t) => [t.id, t])).values()].filter(
      (t) => t.status === "ready" && t.id !== toolId && !suggested.includes(t) && !!itemFor(t),
    ),
  );

  let pick = $state(0);
  let status = $state("");
  let statusError = $state(false);
  let busy = $state(false);

  const current = $derived(outputs[Math.min(pick, outputs.length - 1)]);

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

  async function go(tool: ToolDef) {
    const it = itemFor(tool);
    if (!it) return;
    busy = true;
    try {
      setHandoff({ kind: it.kind, name: it.name, text: await it.text(), fromTool: toolId, toTool: tool.id, extra: it.extra?.(), second: it.second?.() });
      navigate(tool.route);
    } finally {
      busy = false;
    }
  }

  function openIn(e: Event) {
    const sel = e.currentTarget as HTMLSelectElement;
    const tool = others.find((t) => t.id === sel.value);
    sel.value = "";
    if (tool) void go(tool);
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
  </div>
  {#if suggested.length || others.length}
    <div class="next" role="group" aria-label="Next step">
      <span class="next-k">Next step</span>
      {#each suggested as t (t.id)}
        {@const it = itemFor(t)}
        <button type="button" class="next-b" disabled={busy} onclick={() => go(t)} title={`Open ${it?.label ?? "the result"} in ${t.name}`}>
          <img src={t.icon} width="20" height="20" alt="" />
          <span class="nb-t">{t.name}</span>
          {#if it?.label}<span class="nb-s">{it.label}</span>{/if}
          <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><path d="M3 8h9M8.5 4l4 4-4 4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" /></svg>
        </button>
      {/each}
      {#if others.length}
        <label class="which">
          <span class="sr-only">Open the result in another tool</span>
          <select onchange={openIn} value="">
            <option value="" disabled>{suggested.length ? "Other tools…" : "Open in…"}</option>
            {#each others as t}<option value={t.id}>{t.name}</option>{/each}
          </select>
        </label>
      {/if}
    </div>
  {/if}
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
  @media (max-width: 860px) {
    .next-b {
      min-height: 44px;
    }
  }
  .which select {
    width: auto;
    padding: 4px 8px;
    font-size: 13px;
  }
  .next {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    padding: 8px 10px;
    border: 1px dashed color-mix(in srgb, var(--std) 45%, var(--rule));
    border-radius: 10px;
    background: color-mix(in srgb, var(--std) 5%, transparent);
  }
  .next-k {
    font-size: 12px;
    font-weight: 700;
    color: var(--ink2);
    text-transform: uppercase;
    letter-spacing: 0.04em;
    margin-right: 2px;
  }
  .next-b {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    padding: 5px 10px 5px 6px;
    border-radius: 999px;
    border: 1px solid var(--rule);
    background: var(--panel);
    color: var(--ink);
    font-size: 13px;
    font-weight: 650;
    min-height: 34px;
  }
  .next-b:hover:not(:disabled) {
    border-color: var(--std);
  }
  .next-b img {
    border-radius: 5px;
  }
  .nb-s {
    font-weight: 400;
    color: var(--ink2);
    font-size: 12px;
  }
  .next-b svg {
    color: var(--std);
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
